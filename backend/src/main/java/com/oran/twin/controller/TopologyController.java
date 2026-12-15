package com.oran.twin.controller;

import com.oran.twin.dto.*;
import com.oran.twin.service.StrategyService;
import com.oran.twin.service.TelemetryService;
import com.oran.twin.service.GnbProvisioningEngineService;
import com.oran.twin.service.SceneService;


import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import com.oran.twin.dto.Topology;
import com.oran.twin.service.SimulatorService;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.List;
import java.util.Map;

// ─────────────────────────────────────────────────────────────
// 1. 資料上傳 & KPI 查詢
// ─────────────────────────────────────────────────────────────
@RestController
@RequestMapping("/api/telemetry")
@RequiredArgsConstructor
class TelemetryController {

    private final TelemetryService service;

    /**
     * POST /api/telemetry/upload
     * 上傳每日 JSON → 解析 + 存 DB + WebSocket 推播
     */
    @PostMapping(value = "/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<UploadResponse> upload(@RequestParam("file") MultipartFile file) throws Exception {
        return ResponseEntity.ok(service.upload(file));
    }

    /**
     * GET /api/telemetry/latest
     * 取得最新快照 KPI（Dashboard 頁面初始載入用）
     */
    @GetMapping("/latest")
    public ResponseEntity<KpiSummary> latest() {
        return ResponseEntity.ok(service.getLatest());
    }

    /**
     * GET /api/telemetry/{id}
     * 取得指定快照 KPI
     */
    @GetMapping("/{id}")
    public ResponseEntity<KpiSummary> getById(@PathVariable Long id) {
        return ResponseEntity.ok(service.getById(id));
    }

    /**
     * GET /api/telemetry/history?limit=30
     * 歷史快照列表（趨勢圖用）
     */
    @GetMapping("/history")
    public ResponseEntity<List<SnapshotSummary>> history(
            @RequestParam(defaultValue = "30") int limit) {
        return ResponseEntity.ok(service.listHistory(limit));
    }
}

// ─────────────────────────────────────────────────────────────
// 2. 預測引擎
// ─────────────────────────────────────────────────────────────
@RestController
@RequestMapping("/api/prediction")
@RequiredArgsConstructor
class PredictionController {

    private final com.oran.twin.service.PredictionService service;

    /**
     * POST /api/prediction/run
     * 輸入: staffCount, startHour, endHour, ueRatio, snapshotId
     * 輸出: 24h 事件列表 + 策略觸發表
     */
    @PostMapping("/run")
    public ResponseEntity<PredictionResult> run(@RequestBody PredictionRequest req) {
        return ResponseEntity.ok(service.predict(req));
    }
}

// ─────────────────────────────────────────────────────────────
// 3. 模擬 (Simulation)
// ─────────────────────────────────────────────────────────────
@RestController
@RequestMapping("/api/simulation")
@RequiredArgsConstructor
class SimulationController {

    private final TelemetryService telemetryService;

    /**
     * POST /api/simulation/run
     * 輸入: gnb power%, ruA on/off, hour, snapshotId
     * 輸出: 模擬前後 KPI diff + 評分
     */
    @PostMapping("/run")
    public ResponseEntity<Map<String, Object>> run(@RequestBody Map<String, Object> params) {
        Long snapId = params.get("snapshotId") != null
                ? Long.parseLong(params.get("snapshotId").toString()) : null;
        KpiSummary baseline = snapId != null
                ? telemetryService.getById(snapId) : telemetryService.getLatest();

        double maxPrb  = baseline.getGnbs().stream()
                .mapToDouble(g -> g.getPrbDlPct() != null ? g.getPrbDlPct() : 0).max().orElse(0);
        int interfered = baseline.getInterferedUeCount();
        double avgRsrp = baseline.getUes().stream()
                .mapToInt(u -> u.getRsrp() != null ? u.getRsrp() : -100)
                .average().orElse(-95);
        double totalPow= baseline.getGnbs().stream()
                .mapToDouble(g -> g.getPowerW() != null ? g.getPowerW() : 0).sum();
        double maxBler = baseline.getGnbs().stream()
                .mapToDouble(g -> g.getBlerDlPct() != null ? g.getBlerDlPct() : 0).max().orElse(0);

        boolean ruA = Boolean.TRUE.equals(params.get("ruAEnabled"));

        double newPrb  = Math.round(Math.max(38, maxPrb - (ruA ? 30 : 10)));
        int newInt     = Math.max(0, interfered - (ruA ? 3 : 1));
        double newRsrp = Math.min(-78, avgRsrp + (ruA ? 7 : 2));
        double newPow  = Math.round(totalPow * (ruA ? 1.15 : 0.95));
        double newBler = Math.max(1, maxBler - (ruA ? 4 : 2));
        int score = Math.min(99, 50 + (ruA ? 20 : 5)
                + (maxPrb >= 90 ? 15 : 5) + Math.min(15, interfered * 3));

        return ResponseEntity.ok(Map.of(
                "before", Map.of("prbPct", maxPrb, "interferedUe", interfered,
                        "avgRsrp", avgRsrp, "powerW", totalPow, "blerPct", maxBler),
                "after",  Map.of("prbPct", newPrb, "interferedUe", newInt,
                        "avgRsrp", newRsrp, "powerW", newPow, "blerPct", newBler),
                "score", score,
                "recommendation", score >= 75 ? "建議套用至策略下發" : "建議調整參數後重試"
        ));
    }
}

// ─────────────────────────────────────────────────────────────
// 4. 策略下發 & 追蹤
// ─────────────────────────────────────────────────────────────
@RestController
@RequestMapping("/api/strategy")
@RequiredArgsConstructor
class StrategyController {

    private final StrategyService service;

    /**
     * GET /api/strategy/options
     * 取得可用策略清單（含基於實測資料的動態建議）
     */
    @GetMapping("/options")
    public ResponseEntity<Map<String, Object>> options() {
        return ResponseEntity.ok(Map.of("strategies", StrategyService.STRATEGY_NAMES));
    }

    /**
     * POST /api/strategy/deploy
     * 立即下發 or 排程下發
     */
    @PostMapping("/deploy")
    public ResponseEntity<DeployResponse> deploy(@RequestBody DeployRequest req) {
        return ResponseEntity.ok(service.deploy(req));
    }

    /**
     * GET /api/strategy/records?limit=20
     * 下發歷史紀錄
     */
    @GetMapping("/records")
    public ResponseEntity<List<?>> records(
            @RequestParam(defaultValue = "20") int limit) {
        return ResponseEntity.ok(service.listRecent(limit));
    }
}

// ─────────────────────────────────────────────────────────────
// 拓樸設定、信號模擬與 vGNB 生態系部署 Controller
// ─────────────────────────────────────────────────────────────

@RestController
@RequestMapping("/api/topology")
@CrossOrigin(originPatterns = "*", allowCredentials = "true") // 允許前端跨域請求
@RequiredArgsConstructor
public class TopologyController {

    private final SimulatorService simulatorService;
    private final com.oran.twin.service.PropagationSimulationService propagationSimulationService;
    private final com.oran.twin.service.SionnaClient sionnaClient;

    @GetMapping("/propagation/health")
    public ResponseEntity<?> propagationHealth() { return ResponseEntity.ok(sionnaClient.health()); }
    public record CoverageRequest(Topology topology,
            @com.fasterxml.jackson.annotation.JsonProperty("cell_size_m") Double cellSize,
            @com.fasterxml.jackson.annotation.JsonProperty("sample_height_m") Double height) {}

    @PostMapping("/propagation/coverage")
    public ResponseEntity<?> coverage(@RequestBody CoverageRequest request) {
        double cellSize = request.cellSize() == null ? 2 : request.cellSize();
        double height = request.height() == null ? 1.5 : request.height();
        if (request.topology() == null || request.topology().getMeta() == null || request.topology().getMeta().getCarrier() == null
                || !Double.isFinite(cellSize) || cellSize < .5 || cellSize > 20 || !Double.isFinite(height) || height < .1 || height > 100)
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.BAD_REQUEST, "Invalid coverage parameters");
        return ResponseEntity.ok(sionnaClient.coverage(request.topology(), cellSize, height, simulatorService.coverageRadioConfig(request.topology())));
    }

    public record InspectionRequest(Topology topology,
            @com.fasterxml.jackson.annotation.JsonProperty("ue_id") String ueId) {}

    @PostMapping("/propagation/inspect")
    public ResponseEntity<?> inspect(@RequestBody InspectionRequest request) {
        if (request.topology() == null || request.topology().getMeta() == null || request.topology().getMeta().getCarrier() == null
            || request.ueId() == null || request.topology().getUeList() == null
            || request.topology().getUeList().stream().noneMatch(ue -> request.ueId().equals(ue.getUeId()) && !Boolean.FALSE.equals(ue.getActive())))
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.BAD_REQUEST, "Invalid selected UE");
        return ResponseEntity.ok(sionnaClient.inspect(request.topology(), request.ueId(), simulatorService.coverageRadioConfig(request.topology())));
    }

    private final GnbProvisioningEngineService provisioningService;

    /**
     * 1. 觸發拓樸與信號干擾模擬
     * API Endpoint: POST /api/v1/topology/simulate
     */
    @PostMapping("/simulate")
    public ResponseEntity<Topology> triggerSimulation(
            //@RequestParam Long sceneId,
            @RequestBody Topology currentTopology) {
       // System.out.println("[Simulation] 開始執行 Scene ID=" + (sceneId));
        Topology result = propagationSimulationService.simulate(currentTopology);
        // 2. 從 saved_scenes DB 讀取該場景
        // 3. 根據 rusJson 自動建立 / 更新 E2 Agent
        //provisioningService.deployE2AgentsFromScene(sceneId);
        //System.out.println(
            //"[Simulation] Scene ID=" + sceneId
            //+ " 模擬 + E2 Agent 部署完成"
        //);
        return ResponseEntity.ok(result);
    }

    /**
     * 2. 部署 vGNB 生態系 (同步進行 DB 寫入與 K8s 資源建置)
     * API Endpoint: POST /api/v1/topology/deploy
     */
    @PostMapping("/deploy")
    public ResponseEntity<String> deployTopology(@RequestBody Topology topology) {
        // 呼叫 Service：完成 DB 寫入與 K8s 部署
        provisioningService.deployTopology(topology);
        return ResponseEntity.ok("vGNB 生態系部署與拓撲資料持久化完成！");
    }

}

// ─────────────────────────────────────────────────────────────
// 6. O1 Agent / IRM 模組 (PM FTP 設定)
// ─────────────────────────────────────────────────────────────
@RestController
@RequestMapping("/irm")
@RequiredArgsConstructor
class IrmController {

    private final com.oran.twin.service.IrmService irmService;

    /**
     * POST /irm/updatePmFtpInfoByComp
     * 設定與啟動 PM FTP 資料採集任務
     */
    @PostMapping("/updatePmFtpInfoByComp")
    public ResponseEntity<Map<String, Object>> updatePmFtpInfoByComp(@RequestBody Map<String, Object> req) {
        System.out.println(">>> 收到 O1 Agent PM FTP 設定: " + req);

        // 1. 呼叫 IrmService 寫入 DB 並啟動背景任務
        var savedConfig = irmService.saveOrUpdateFtpConfig(req);

        // 2. 回傳成功狀態與持久化後的 DB 資料
        return ResponseEntity.ok(Map.of(
            "status", "success",
            "message", "PM FTP Info updated and saved successfully",
            "configId", savedConfig.getId(),
            "data", req
        ));
    }
}


@RestController
@RequestMapping("/api/test")
class TestController {

    private final GnbProvisioningEngineService provisioningService;

    public TestController(GnbProvisioningEngineService provisioningService) {
        this.provisioningService = provisioningService;
    }

    @PostMapping("/deploy")
    public ResponseEntity<String> deploy(@RequestBody String topologyJson) {
        provisioningService.deployTopologyFromJson(topologyJson);
        return ResponseEntity.ok("Topology deployed");
    }
}

