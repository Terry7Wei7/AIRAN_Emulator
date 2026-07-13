package com.oran.twin.service;

import com.oran.twin.dto.NdtResult;
import com.oran.twin.dto.Topology;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.Collectors;

/**
 * Module 8：NDT Results & KPI Output
 *
 * 負責：
 * 1. KPI Report 彙總（per-cell + overall）
 * 2. E2 標準介面輸出（O-RAN E2 Service Model 模擬格式）
 * 3. O1 標準介面輸出（3GPP O1 / TS 28.552 PM Counter 格式）
 */
@Slf4j
@Service
public class NdtOutputService {

    private static final String E2_VERSION    = "E2SM-KPM-v02.02";
    private static final String O1_VERSION    = "O1-3GPP-TS28.552-v17";
    private static final String PLMN_ID       = "46692";      // 台灣 FarEasTone 示範值，可設定
    private static final int    RAN_FUNC_ID   = 2;            // E2SM-KPM function ID
    private static final int    ARFCN_DL_3500 = 620000;       // 3.5 GHz NR-ARFCN 示範值
    private static final AtomicInteger IND_SEQ = new AtomicInteger(1);

    private final DateTimeFormatter ISO_FMT =
            DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss'Z'").withZone(ZoneOffset.UTC);

    // ══════════════════════════════════════════════════════════
    //  Module 8-A：KPI Report
    // ══════════════════════════════════════════════════════════

    public NdtResult.KpiReport buildKpiReport(
            List<NdtResult.CellPrediction> predictions,
            List<NdtResult.CellFeatureVector> cellFeatures,
            Topology topology) {

        if (predictions == null || predictions.isEmpty()) {
            return NdtResult.KpiReport.builder()
                    .perCellKpis(Collections.emptyList())
                    .build();
        }

        // ── Per-cell KPI ─────────────────────────────────────
        Map<String, NdtResult.CellFeatureVector> featureMap = cellFeatures.stream()
                .collect(Collectors.toMap(NdtResult.CellFeatureVector::getCellId, f -> f));

        List<NdtResult.PerCellKpi> perCellKpis = predictions.stream().map(pred -> {
            NdtResult.Labels12 lbl = pred.getLabels();
            NdtResult.CellFeatureVector cf = featureMap.getOrDefault(pred.getCellId(),
                    NdtResult.CellFeatureVector.builder().ueCount(0).build());
            return NdtResult.PerCellKpi.builder()
                    .cellId          (pred.getCellId())
                    .dlThroughputMbps(lbl.getDlThroughputMbps())
                    .ulThroughputMbps(lbl.getUlThroughputMbps())
                    .rsrpAvgDbm      (lbl.getRsrpAvgDbm())
                    .sinrAvgDb       (lbl.getSinrAvgDb())
                    .coveragePct     (lbl.getCoveragePct())
                    .totalPowerW     (lbl.getTotalPowerW())
                    .rbUtilDlPct     (lbl.getRbUtilDlPct())
                    .ueCount         (cf.getUeCount())
                    .build();
        }).collect(Collectors.toList());

        // ── Overall ──────────────────────────────────────────
        double totalDl  = predictions.stream().mapToDouble(p -> p.getLabels().getDlThroughputMbps()).sum();
        double totalUl  = predictions.stream().mapToDouble(p -> p.getLabels().getUlThroughputMbps()).sum();
        double avgRsrp  = predictions.stream().mapToDouble(p -> p.getLabels().getRsrpAvgDbm()).average().orElse(-95);
        double avgSinr  = predictions.stream().mapToDouble(p -> p.getLabels().getSinrAvgDb()).average().orElse(0);
        double avgCov   = predictions.stream().mapToDouble(p -> p.getLabels().getCoveragePct()).average().orElse(0);
        double totalPwr = predictions.stream().mapToDouble(p -> p.getLabels().getTotalPowerW()).sum();
        double avgRbDl  = predictions.stream().mapToDouble(p -> p.getLabels().getRbUtilDlPct()).average().orElse(0);

        // Cell-edge UE 數量（cellEdgeUePct × ueCount）
        int edgeUeCount = (int) predictions.stream().mapToDouble(p -> {
            NdtResult.CellFeatureVector cf = featureMap.get(p.getCellId());
            int n = cf != null ? cf.getUeCount() : 0;
            return p.getLabels().getCellEdgeUePct() / 100.0 * n;
        }).sum();

        // 網路效率評分（0~100）：綜合 SINR、覆蓋率、PRB 使用率
        double effScore = calcEfficiencyScore(avgSinr, avgCov, avgRbDl,
                predictions.stream().mapToDouble(p -> p.getLabels().getCellEdgeUePct()).average().orElse(0));

        log.info("[Module8-KPI] DL={:.1f}Mbps  UL={:.1f}Mbps  RSRP={:.1f}dBm  Score={:.0f}",
                totalDl, totalUl, avgRsrp, effScore);

        return NdtResult.KpiReport.builder()
                .totalDlThroughputMbps   (r(totalDl))
                .totalUlThroughputMbps   (r(totalUl))
                .avgRsrpDbm              (r(avgRsrp))
                .avgSinrDb               (r(avgSinr))
                .avgCoveragePct          (r(avgCov))
                .totalPowerW             (r(totalPwr))
                .cellEdgeUeCount         (edgeUeCount)
                .avgRbUtilDlPct          (r(avgRbDl))
                .networkEfficiencyScore  (r(effScore))
                .perCellKpis             (perCellKpis)
                .build();
    }

    private double calcEfficiencyScore(double sinr, double coverage, double rbUtil, double edgePct) {
        // SINR 貢獻：sinr > 20 滿分，< -3 零分
        double sinrScore   = Math.max(0, Math.min(100, (sinr + 3) / 23.0 * 40));
        // 覆蓋率貢獻
        double covScore    = coverage * 0.30;
        // PRB 使用率：50-80% 最佳
        double rbScore     = rbUtil >= 50 && rbUtil <= 80 ? 20 : rbUtil < 50 ? rbUtil / 50.0 * 20 : Math.max(0, 20 - (rbUtil - 80) * 0.5);
        // Cell-edge 懲罰
        double edgePenalty = edgePct * 0.1;
        return Math.max(0, Math.min(100, sinrScore + covScore + rbScore - edgePenalty));
    }

    // ══════════════════════════════════════════════════════════
    //  Module 8-B：E2 標準介面輸出
    //  對應 O-RAN WG3 E2SM-KPM v2.02 Indication Message 格式
    // ══════════════════════════════════════════════════════════

    public NdtResult.E2Output buildE2Output(
            List<NdtResult.CellPrediction> predictions,
            List<NdtResult.CellFeatureVector> cellFeatures,
            Topology topology) {

        String now = ISO_FMT.format(Instant.now());

        // ── Indication Header ─────────────────────────────────
        NdtResult.E2IndicationHeader header = NdtResult.E2IndicationHeader.builder()
                .globalEnbId     (resolveGnbId(topology))
                .plmnId          (PLMN_ID)
                .indicationType  ("REPORT")
                .ricIndicationSn (IND_SEQ.getAndIncrement())
                .timestamp       (now)
                .build();

        // ── Cell Measurement List ─────────────────────────────
        Map<String, NdtResult.CellFeatureVector> featureMap = cellFeatures.stream()
                .collect(Collectors.toMap(NdtResult.CellFeatureVector::getCellId, f -> f));

        List<NdtResult.E2CellMeasurement> cellMeasList = predictions.stream().map(pred -> {
            NdtResult.Labels12 lbl = pred.getLabels();
            NdtResult.CellFeatureVector cf = featureMap.getOrDefault(pred.getCellId(),
                    NdtResult.CellFeatureVector.builder().ueCount(0).prbUtilDlPct(0).prbUtilUlPct(0).build());
            return NdtResult.E2CellMeasurement.builder()
                    .cellGlobalId   (PLMN_ID + "_" + pred.getCellId())
                    .dlPrbUsagePct  (r(lbl.getRbUtilDlPct()))
                    .ulPrbUsagePct  (r(lbl.getRbUtilUlPct()))
                    .connectedUeCount(cf.getUeCount())
                    .dlThroughputMbps(r(lbl.getDlThroughputMbps()))
                    .ulThroughputMbps(r(lbl.getUlThroughputMbps()))
                    .avgRsrpDbm     (r(lbl.getRsrpAvgDbm()))
                    .avgSinrDb      (r(lbl.getSinrAvgDb()))
                    .totalPowerW    (r(lbl.getTotalPowerW()))
                    .predicted      (true)
                    .build();
        }).collect(Collectors.toList());

        // ── UE Measurement List ───────────────────────────────
        List<NdtResult.E2UeMeasurement> ueMeasList = new ArrayList<>();
        if (topology.getUeList() != null && topology.getTopology() != null && topology.getTopology().getEdgeList() != null) {
            Map<String, String> ueToRu = topology.getTopology().getEdgeList().stream()
                    .collect(Collectors.toMap(Topology.Edge::getUe, Topology.Edge::getServingRu,
                            (a, b) -> a));

            Map<String, NdtResult.Labels12> cellLabels = predictions.stream()
                    .collect(Collectors.toMap(NdtResult.CellPrediction::getCellId,
                            NdtResult.CellPrediction::getLabels));

            for (Topology.UserEquipmentDTO ue : topology.getUeList()) {
                String ruId  = ueToRu.getOrDefault(ue.getUeId(), "UNKNOWN");
                
                // 💡 修正：ue.getTraffic() 回傳的內部數值為 double 基本型態，移除 != null 的無效檢查
                double dlMbps = (ue.getTraffic() != null) ? ue.getTraffic().getDlDemandMbps() : 0;
                double ulMbps = (ue.getTraffic() != null) ? ue.getTraffic().getUlDemandMbps() : 0;

                // 💡 修正：ue.getCalculatedRsrp() 與 getCalculatedSinr() 為 double，不可與 null 比較
                ueMeasList.add(NdtResult.E2UeMeasurement.builder()
                        .ueId          (ue.getUeId())
                        .servingCellId (PLMN_ID + "_" + ruId)
                        .rsrpDbm       (r(ue.getCalculatedRsrp()))
                        .sinrDb        (r(ue.getCalculatedSinr()))
                        .dlMbps        (r(dlMbps))
                        .ulMbps        (r(ulMbps))
                        .build());
            }
        }

        NdtResult.E2IndicationMessage message = NdtResult.E2IndicationMessage.builder()
                .cellMeasList(cellMeasList)
                .ueMeasList  (ueMeasList)
                .build();

        log.info("[Module8-E2] 產生 E2 輸出：{} cells，{} UEs", cellMeasList.size(), ueMeasList.size());

        return NdtResult.E2Output.builder()
                .e2InterfaceVersion    (E2_VERSION)
                .ranFunctionId         (RAN_FUNC_ID)
                .ranFunctionDescription("E2SM-KPM NDT Prediction Report")
                .indicationHeader      (header)
                .indicationMessage     (message)
                .build();
    }

    // ══════════════════════════════════════════════════════════
    //  Module 8-C：O1 標準介面輸出
    //  對應 3GPP TS 28.552 PM Counter + O-RAN O1 YANG model
    // ══════════════════════════════════════════════════════════

    public NdtResult.O1Output buildO1Output(
            List<NdtResult.CellPrediction> predictions,
            List<NdtResult.CellFeatureVector> cellFeatures,
            Topology topology) {

        String gnbId = resolveGnbId(topology);
        String now   = ISO_FMT.format(Instant.now());
        String begin = ISO_FMT.format(Instant.now().minusSeconds(900)); // 15 分鐘前

        Map<String, NdtResult.CellFeatureVector> featureMap = cellFeatures.stream()
                .collect(Collectors.toMap(NdtResult.CellFeatureVector::getCellId, f -> f));

        // ── NrCellDu 清單（每個 RU 對應一個 NR Cell）────────────
        List<NdtResult.O1NrCellDu> nrCellDuList = predictions.stream().map(pred -> {
            NdtResult.Labels12 lbl = pred.getLabels();
            NdtResult.CellFeatureVector cf = featureMap.getOrDefault(pred.getCellId(),
                    NdtResult.CellFeatureVector.builder().ueCount(0).build());

            // PM Counter 值（對應 TS 28.552 counters）
            NdtResult.O1CellKpi kpi = NdtResult.O1CellKpi.builder()
                    // RRU.PrbUsedDl：DL PRB 平均使用數量
                    .rruPrbUsedDl  (r(lbl.getRbUtilDlPct() / 100.0 * 273))
                    // RRU.PrbUsedUl：UL PRB 平均使用數量
                    .rruPrbUsedUl  (r(lbl.getRbUtilUlPct() / 100.0 * 273))
                    // DRB.UEThpDl：DL 用戶面吞吐量（kbps）
                    .drbUeThpDl    (r(lbl.getDlThroughputMbps() * 1000))
                    // DRB.UEThpUl：UL 用戶面吞吐量（kbps）
                    .drbUeThpUl    (r(lbl.getUlThroughputMbps() * 1000))
                    // RRU.PwrConsump：射頻功耗（W）
                    .rruPwrConsump (r(lbl.getPowerConsumptionW()))
                    // MM.RRC.ConnMean：平均 RRC 連線數
                    .mmRrcConnMean (cf.getUeCount())
                    // L.Thrp.bits.DL：DL 吞吐量（bits，15分鐘）
                    .lThrpBitsDl   (r(lbl.getDlThroughputMbps() * 1e6 * 900))
                    // L.Thrp.bits.UL：UL 吞吐量（bits，15分鐘）
                    .lThrpBitsUl   (r(lbl.getUlThroughputMbps() * 1e6 * 900))
                    .build();

            // NR Cell PCI（從 cell_id 最後 3 碼 hex 轉換）
            int pci = parsePci(pred.getCellId());

            return NdtResult.O1NrCellDu.builder()
                    .cellLocalId  (pred.getCellId())
                    .adminState   ("UNLOCKED")
                    .arfcnDl      (ARFCN_DL_3500)
                    .nrPci        (pci)
                    .cellState    ("IDLE")
                    .predictedKpis(kpi)
                    .build();
        }).collect(Collectors.toList());

        // ── PM Data 區塊 ──────────────────────────────────────
        NdtResult.O1PmData pmData = NdtResult.O1PmData.builder()
                .granularityPeriodMin(15)
                .beginTime           (begin)
                .endTime             (now)
                .jobId               ("NDT-PREDICT-" + System.currentTimeMillis())
                .build();

        // ── 組裝整體 O1 結構 ──────────────────────────────────
        NdtResult.O1GnbDuFunction gnbDuFunc = NdtResult.O1GnbDuFunction.builder()
                .gnbDuId     (gnbId)
                .nrCellDuList(nrCellDuList)
                .pmData      (pmData)
                .build();

        NdtResult.O1ManagedFunction mf = NdtResult.O1ManagedFunction.builder()
                .gnbDuFunctions(List.of(gnbDuFunc))
                .build();

        NdtResult.O1ManagedElement me = NdtResult.O1ManagedElement.builder()
                .meId            ("ManagedElement=" + gnbId)
                .managedFunction (mf)
                .build();

        log.info("[Module8-O1] 產生 O1 輸出：{} NrCellDu", nrCellDuList.size());

        return NdtResult.O1Output.builder()
                .o1InterfaceVersion(O1_VERSION)
                .managedElement    (me)
                .build();
    }

    // ── 工具 ──────────────────────────────────────────────────

    private String resolveGnbId(Topology topology) {
        if (topology.getRuList() != null && !topology.getRuList().isEmpty()) {
            return "gNB-" + topology.getRuList().get(0).getRuId().replaceAll("[^0-9]", "");
        }
        return "gNB-001";
    }

    private int parsePci(String cellId) {
        try {
            String hex = cellId.replaceAll("[^0-9a-fA-F]", "");
            if (hex.length() >= 3) {
                return Integer.parseInt(hex.substring(hex.length() - 3), 16) % 1008;
            }
        } catch (Exception ignored) {}
        return new Random(cellId.hashCode()).nextInt(1008);
    }

    private double r(double v) {
        return Math.round(v * 1000.0) / 1000.0;
    }
}