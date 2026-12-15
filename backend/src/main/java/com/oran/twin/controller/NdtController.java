package com.oran.twin.controller;

import com.oran.twin.dto.NdtResult;
import com.oran.twin.dto.Topology;
import com.oran.twin.service.CellFeatureAggregatorService;
import com.oran.twin.service.InferenceClientService;
import com.oran.twin.service.NdtOutputService;
import com.oran.twin.service.SimulatorService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;

/**
 * NDT Module 6 + 7 + 8 Controller
 *
 * POST /api/ndt/run
 *   → 接收拓樸輸入（與 /api/topology/simulate 相同格式）
 *   → Module 6：Cell Feature Aggregation
 *   → Module 7：12-label 推論（呼叫 Python FastAPI）
 *   → Module 8：KPI Report + E2 + O1 輸出
 *   → 回傳完整 NdtResult
 *
 * GET /api/ndt/e2/{runId}   → 只回傳 E2 格式
 * GET /api/ndt/o1/{runId}   → 只回傳 O1 格式
 * GET /api/ndt/kpi/{runId}  → 只回傳 KPI Report
 */
@Slf4j
@RestController
@RequestMapping("/api/ndt")
//@CrossOrigin(origins = {"http://localhost:3000", "http://localhost:5173"})
@CrossOrigin(origins = "*")
@RequiredArgsConstructor
public class NdtController {

    private final com.oran.twin.service.PropagationSimulationService simulatorService;
    private final CellFeatureAggregatorService  cellFeatureAggregator;
    private final InferenceClientService        inferenceClient;
    private final NdtOutputService              ndtOutputService;

    private static final DateTimeFormatter ISO_FMT =
            DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss'Z'").withZone(ZoneOffset.UTC);

    // 簡單的 in-memory 快取（生產環境替換成 Redis 或 DB）
    private final java.util.concurrent.ConcurrentHashMap<String, NdtResult> resultCache
            = new java.util.concurrent.ConcurrentHashMap<>();

    // ─────────────────────────────────────────────────────────
    //  POST /api/ndt/run
    //  完整 6→7→8 流程
    // ─────────────────────────────────────────────────────────
    @PostMapping("/run")
    public ResponseEntity<NdtResult> run(@RequestBody Topology inputTopology) {
        long t0 = System.currentTimeMillis();
        log.info("[NDT] 收到 run 請求：{} RUs, {} UEs",
                inputTopology.getRuList() != null ? inputTopology.getRuList().size() : 0,
                inputTopology.getUeList() != null ? inputTopology.getUeList().size() : 0);

        try {
            // ── Step 1-5：執行 Simulation（已有 SimulatorService）
            Topology simResult = simulatorService.simulate(inputTopology);

            // ── Module 6：Cell Feature Aggregation
            List<NdtResult.CellFeatureVector> cellFeatures =
                    cellFeatureAggregator.aggregate(simResult);
            log.info("[NDT] Module6 完成：{} cell features", cellFeatures.size());

            // ── Module 7：12-label 推論
            List<NdtResult.CellPrediction> predictions =
                    inferenceClient.predict(cellFeatures, simResult);
            log.info("[NDT] Module7 完成：{} cell predictions", predictions.size());

            // ── Module 8：KPI + E2 + O1 輸出
            NdtResult.KpiReport  kpiReport = ndtOutputService.buildKpiReport(predictions, cellFeatures, simResult);
            NdtResult.E2Output   e2Output  = ndtOutputService.buildE2Output (predictions, cellFeatures, simResult);
            NdtResult.O1Output   o1Output  = ndtOutputService.buildO1Output (predictions, cellFeatures, simResult);
            log.info("[NDT] Module8 完成：KPI score={}", kpiReport.getNetworkEfficiencyScore());

            long elapsed = System.currentTimeMillis() - t0;
            String ts    = ISO_FMT.format(Instant.now());
            String runId = "NDT-" + System.currentTimeMillis();

            NdtResult result = NdtResult.builder()
                    .topology        (simResult)
                    .cellFeatures    (cellFeatures)
                    .cellPredictions (predictions)
                    .kpiReport       (kpiReport)
                    .e2Output        (e2Output)
                    .o1Output        (o1Output)
                    .status          ("ok")
                    .timestamp       (ts)
                    .inferenceTimeMs (elapsed)
                    .build();

            // 快取，供後續 GET 查詢
            resultCache.put(runId, result);
            // 只保留最近 10 筆
            if (resultCache.size() > 10) {
                resultCache.remove(resultCache.keys().nextElement());
            }

            log.info("[NDT] 完整流程耗時 {} ms", elapsed);
            return ResponseEntity.ok(result);

        } catch (Exception e) {
            log.error("[NDT] 執行失敗", e);
            return ResponseEntity.internalServerError().body(
                    NdtResult.builder()
                            .status   ("error: " + e.getMessage())
                            .timestamp(ISO_FMT.format(Instant.now()))
                            .build()
            );
        }
    }

    // ─────────────────────────────────────────────────────────
    //  POST /api/ndt/run-from-sim
    //  接收 /api/topology/simulate 的回傳值直接進 Module 6-8
    //  （前端先呼叫 /simulate 取得完整拓樸，再送這裡）
    // ─────────────────────────────────────────────────────────
    @PostMapping("/run-from-sim")
    public ResponseEntity<NdtResult> runFromSim(@RequestBody Topology simResult) {
        long t0 = System.currentTimeMillis();
        log.info("[NDT] run-from-sim：直接從 simulate 結果進入 Module 6-8");
        try {
            List<NdtResult.CellFeatureVector> cellFeatures =
                    cellFeatureAggregator.aggregate(simResult);
            List<NdtResult.CellPrediction> predictions =
                    inferenceClient.predict(cellFeatures, simResult);
            NdtResult.KpiReport  kpiReport = ndtOutputService.buildKpiReport(predictions, cellFeatures, simResult);
            NdtResult.E2Output   e2Output  = ndtOutputService.buildE2Output (predictions, cellFeatures, simResult);
            NdtResult.O1Output   o1Output  = ndtOutputService.buildO1Output (predictions, cellFeatures, simResult);

            return ResponseEntity.ok(NdtResult.builder()
                    .topology        (simResult)
                    .cellFeatures    (cellFeatures)
                    .cellPredictions (predictions)
                    .kpiReport       (kpiReport)
                    .e2Output        (e2Output)
                    .o1Output        (o1Output)
                    .status          ("ok")
                    .timestamp       (ISO_FMT.format(Instant.now()))
                    .inferenceTimeMs (System.currentTimeMillis() - t0)
                    .build());

        } catch (Exception e) {
            log.error("[NDT] run-from-sim 失敗", e);
            return ResponseEntity.internalServerError().body(
                    NdtResult.builder().status("error: " + e.getMessage()).build());
        }
    }

    // ─────────────────────────────────────────────────────────
    //  GET /api/ndt/health  →  系統健康狀態（含 Python 服務）
    // ─────────────────────────────────────────────────────────
    @GetMapping("/health")
    public ResponseEntity<Map<String, Object>> health() {
        return ResponseEntity.ok(Map.of(
                "status",          "ok",
                "modules",         List.of("M6-CellFeatureAggregator", "M7-InferenceClient", "M8-OutputService"),
                "inference_url",   "http://localhost:8000",
                "timestamp",       ISO_FMT.format(Instant.now())
        ));
    }
}
