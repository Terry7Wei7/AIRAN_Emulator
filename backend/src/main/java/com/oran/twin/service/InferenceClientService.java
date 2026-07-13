package com.oran.twin.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.oran.twin.dto.NdtResult;
import com.oran.twin.dto.Topology;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.stereotype.Service;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestTemplate;

import java.util.*;

/**
 * Module 7：Inference Client
 *
 * Spring Boot → Python FastAPI POST /predict
 * 若 Python 服務不可用，自動 fallback 到 rule-based 估算
 */
@Slf4j
@Service
public class InferenceClientService {

    @Value("${ndt.inference.url:http://localhost:8000}")
    private String inferenceBaseUrl;

    @Value("${ndt.inference.timeout-ms:5000}")
    private int timeoutMs;

    private final RestTemplate restTemplate;
    private final ObjectMapper objectMapper;

    public InferenceClientService() {
        this.restTemplate = new RestTemplate();
        this.objectMapper = new ObjectMapper();
    }

    // ─────────────────────────────────────────────────────────
    //   主要入口：呼叫 Python 推論
    // ─────────────────────────────────────────────────────────

    public List<NdtResult.CellPrediction> predict(
            List<NdtResult.CellFeatureVector> cellFeatures,
            Topology topology) {

        // 1. 先嘗試呼叫 Python FastAPI
        try {
            return callPythonInference(cellFeatures, topology);
        } catch (ResourceAccessException e) {
            log.warn("[Module7] Python 推論服務無法連線（{}），使用 rule-based fallback", e.getMessage());
        } catch (Exception e) {
            log.warn("[Module7] Python 推論發生錯誤（{}），使用 rule-based fallback", e.getMessage());
        }

        // 2. Fallback：rule-based 估算
        return ruleBased(cellFeatures, topology);
    }

    // ─────────────────────────────────────────────────────────
    //   呼叫 Python FastAPI
    // ─────────────────────────────────────────────────────────

    private List<NdtResult.CellPrediction> callPythonInference(
            List<NdtResult.CellFeatureVector> cellFeatures,
            Topology topology) throws Exception {

        // 建立請求 body（對應 inference_server.py PredictRequest）
        Map<String, Object> requestBody = buildPythonRequest(cellFeatures, topology);

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        HttpEntity<Map<String, Object>> entity = new HttpEntity<>(requestBody, headers);

        ResponseEntity<JsonNode> resp = restTemplate.exchange(
                inferenceBaseUrl + "/predict",
                HttpMethod.POST,
                entity,
                JsonNode.class
        );

        if (!resp.getStatusCode().is2xxSuccessful() || resp.getBody() == null) {
            throw new RuntimeException("Python 推論回傳非 2xx");
        }

        return parsePythonResponse(resp.getBody());
    }

    // ─────────────────────────────────────────────────────────
    //   建立 Python 請求 body
    // ─────────────────────────────────────────────────────────

    private Map<String, Object> buildPythonRequest(
            List<NdtResult.CellFeatureVector> cellFeatures,
            Topology topology) {

        // UE map for quick lookup
        // 💡 修正：將 Topology.UeInfo 改為 Topology.UserEquipmentDTO
        Map<String, Topology.UserEquipmentDTO> ueById = new HashMap<>();
        if (topology.getUeList() != null) {
            for (Topology.UserEquipmentDTO ue : topology.getUeList()) {
                ueById.put(ue.getUeId(), ue);
            }
        }

        // serving_ru → [UE...] map
        Map<String, List<String>> ruToUeIds = new HashMap<>();
        // 💡 修正：將 topology.getEdgeList() 改為 topology.getTopology().getEdgeList()
        if (topology.getTopology() != null && topology.getTopology().getEdgeList() != null) {
            for (Topology.Edge e : topology.getTopology().getEdgeList()) {
                ruToUeIds.computeIfAbsent(e.getServingRu(), k -> new ArrayList<>()).add(e.getUe());
            }
        }

        double txPower = topology.getMeta() != null ? topology.getMeta().getTxPowerDbm() : 23.0;
        String env     = topology.getMeta() != null ? topology.getMeta().getEnvironment() : "InH";
        String bw      = topology.getMeta() != null && topology.getMeta().getCarrier() != null
                ? topology.getMeta().getCarrier().getBandwidth() : "100 MHz";
        double bwMhz   = parseBandwidthMhz(bw);

        List<Map<String, Object>> cellFeatureList = new ArrayList<>();

        for (NdtResult.CellFeatureVector cf : cellFeatures) {
            List<String> ueIds = ruToUeIds.getOrDefault(cf.getCellId(), List.of());

            List<Map<String, Object>> ueMetrics = new ArrayList<>();
            for (String ueId : ueIds) {
                // 💡 修正：將 Topology.UeInfo 改為 Topology.UserEquipmentDTO
                Topology.UserEquipmentDTO ue = ueById.get(ueId);
                if (ue == null) continue;

                Map<String, Object> uem = new HashMap<>();
                uem.put("ue_id",         ueId);
                uem.put("rsrp",          ue.getCalculatedRsrp());
                uem.put("sinr",          ue.getCalculatedSinr());
                uem.put("dl_demand_mbps", ue.getTraffic() != null ? ue.getTraffic().getDlDemandMbps() : 0.0);
                uem.put("ul_demand_mbps", ue.getTraffic() != null ? ue.getTraffic().getUlDemandMbps() : 0.0);
                uem.put("serving_ru",    cf.getCellId());
                ueMetrics.add(uem);
            }

            Map<String, Object> cellMap = new HashMap<>();
            cellMap.put("cell_id",         cf.getCellId());
            cellMap.put("ue_list",         ueMetrics);
            cellMap.put("prb_util_dl",     cf.getPrbUtilDlPct());
            cellMap.put("prb_util_ul",     cf.getPrbUtilUlPct());
            cellMap.put("neighbor_cells",  cf.getNeighborCellIds());
            cellMap.put("environment",     env);
            cellMap.put("tx_power_dbm",    txPower);
            cellMap.put("bandwidth_mhz",   bwMhz);
            cellFeatureList.add(cellMap);
        }

        Map<String, Object> body = new HashMap<>();
        body.put("cell_features", cellFeatureList);
        body.put("horizon_min",   360);
        body.put("timestamp",     new java.util.Date().toInstant().toString());
        return body;
    }

    // ─────────────────────────────────────────────────────────
    //   解析 Python 回應
    // ─────────────────────────────────────────────────────────

    private List<NdtResult.CellPrediction> parsePythonResponse(JsonNode root) {
        List<NdtResult.CellPrediction> result = new ArrayList<>();
        JsonNode preds = root.path("cell_predictions");
        String modelUsed = root.path("model_used").asText("rule-based-fallback");

        for (JsonNode pred : preds) {
            JsonNode lbl = pred.path("labels");

            NdtResult.Labels12 labels = NdtResult.Labels12.builder()
                    .dlThroughputMbps (lbl.path("dl_throughput_mbps").asDouble())
                    .ulThroughputMbps (lbl.path("ul_throughput_mbps").asDouble())
                    .rbUtilDlPct      (lbl.path("rb_util_dl_pct").asDouble())
                    .rbUtilUlPct      (lbl.path("rb_util_ul_pct").asDouble())
                    .powerConsumptionW(lbl.path("power_consumption_w").asDouble())
                    .totalPowerW      (lbl.path("total_power_w").asDouble())
                    .coveragePct      (lbl.path("coverage_pct").asDouble())
                    .rsrpAvgDbm       (lbl.path("rsrp_avg_dbm").asDouble())
                    .rsrqAvgDb        (lbl.path("rsrq_avg_db").asDouble())
                    .sinrAvgDb        (lbl.path("sinr_avg_db").asDouble())
                    .cqiAvg           (lbl.path("cqi_avg").asDouble())
                    .cellEdgeUePct    (lbl.path("cell_edge_ue_pct").asDouble())
                    .build();

            // horizon_points
            List<Map<String, Object>> hzPoints = new ArrayList<>();
            JsonNode hzNode = pred.path("horizon_points");
            if (hzNode.isArray()) {
                for (JsonNode pt : hzNode) {
                    Map<String, Object> m = new LinkedHashMap<>();
                    pt.fields().forEachRemaining(e -> m.put(e.getKey(), e.getValue().asDouble()));
                    hzPoints.add(m);
                }
            }

            result.add(NdtResult.CellPrediction.builder()
                    .cellId       (pred.path("cell_id").asText())
                    .labels       (labels)
                    .horizonPoints(hzPoints)
                    .modelUsed    (modelUsed)
                    .build());
        }
        return result;
    }

    // ─────────────────────────────────────────────────────────
    //   Rule-based Fallback（Spring Boot 側，無需 Python）
    // ─────────────────────────────────────────────────────────

    private List<NdtResult.CellPrediction> ruleBased(
            List<NdtResult.CellFeatureVector> cellFeatures,
            Topology topology) {

        double txPower = topology.getMeta() != null ? topology.getMeta().getTxPowerDbm() : 23.0;
        List<NdtResult.CellPrediction> result = new ArrayList<>();

        for (NdtResult.CellFeatureVector cf : cellFeatures) {
            double sinr      = cf.getAvgSinr();
            double spectralEff = Math.log(1 + Math.pow(10, sinr / 10)) / Math.log(2);
            double maxThpMbps  = spectralEff * 100;  // 100 MHz

            double dlThp = Math.min(cf.getDlDemandTotalMbps(), maxThpMbps * (1 - cf.getPrbUtilDlPct() / 100) * 0.7);
            double ulThp = Math.min(cf.getUlDemandTotalMbps(), maxThpMbps * 0.2 * 0.5);

            double txW       = Math.pow(10, (txPower - 30.0) / 10) * 1000;
            double totalPwrW = txW * 3.5 + 20.0;

            double coveragePct   = cf.getUeCount() > 0
                    ? Math.min(100.0, 100.0 - cf.getInterferenceIntensity() * 30) : 0.0;
            double cellEdgePct   = cf.getMinRsrp() < -100 ? 30.0 : 10.0;
            double cqiAvg        = Math.max(1, Math.min(15, Math.floor(sinr / 2) + 7));

            NdtResult.Labels12 labels = NdtResult.Labels12.builder()
                    .dlThroughputMbps (r(dlThp))
                    .ulThroughputMbps (r(ulThp))
                    .rbUtilDlPct      (r(cf.getPrbUtilDlPct()))
                    .rbUtilUlPct      (r(cf.getPrbUtilUlPct()))
                    .powerConsumptionW(r(txW * 2.5))
                    .totalPowerW      (r(totalPwrW))
                    .coveragePct      (r(coveragePct))
                    .rsrpAvgDbm       (r(cf.getAvgRsrp()))
                    .rsrqAvgDb        (r(cf.getAvgRsrq()))
                    .sinrAvgDb        (r(sinr))
                    .cqiAvg           (r(cqiAvg))
                    .cellEdgeUePct    (r(cellEdgePct))
                    .build();

            result.add(NdtResult.CellPrediction.builder()
                    .cellId       (cf.getCellId())
                    .labels       (labels)
                    .horizonPoints(buildSimpleHorizon(labels))
                    .modelUsed    ("rule-based-fallback")
                    .build());
        }
        return result;
    }

    private List<Map<String, Object>> buildSimpleHorizon(NdtResult.Labels12 base) {
        List<Map<String, Object>> pts = new ArrayList<>();
        Random rnd = new Random(42);
        for (int i = 1; i <= 72; i++) {
            double noise = 1 + (rnd.nextDouble() - 0.5) * 0.08;
            Map<String, Object> pt = new LinkedHashMap<>();
            pt.put("horizon",             "t+" + (i * 5) + "min");
            pt.put("dl_throughput_mbps",  r(base.getDlThroughputMbps() * noise));
            pt.put("ul_throughput_mbps",  r(base.getUlThroughputMbps() * noise));
            pt.put("rsrp_avg_dbm",        r(base.getRsrpAvgDbm() + (rnd.nextDouble()-0.5)*2));
            pt.put("sinr_avg_db",         r(base.getSinrAvgDb()  + (rnd.nextDouble()-0.5)*1));
            pt.put("rb_util_dl_pct",      r(Math.min(base.getRbUtilDlPct() * noise, 100)));
            pt.put("total_power_w",       r(base.getTotalPowerW() * (1 + (rnd.nextDouble()-0.5)*0.05)));
            pts.add(pt);
        }
        return pts;
    }

    private double parseBandwidthMhz(String bw) {
        try { return Double.parseDouble(bw.replace("MHz","").trim()); }
        catch (Exception e) { return 100.0; }
    }

    private double r(double v) {
        return Math.round(v * 1000.0) / 1000.0;
    }
}