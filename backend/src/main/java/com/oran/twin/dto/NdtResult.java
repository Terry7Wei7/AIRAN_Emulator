package com.oran.twin.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * NDT Module 6 + 7 + 8 統一輸出 DTO
 * Spring Boot → React 前端的完整回應
 */
@Data
@Builder
public class NdtResult {

    /** 原始拓樸（1-5 模組輸出，原封不動帶回） */
    private Topology topology;

    /** Module 6：每個 Cell 的特徵向量 */
    private List<CellFeatureVector> cellFeatures;

    /** Module 7：每個 Cell 的 12 個預測標籤 */
    private List<CellPrediction> cellPredictions;

    /** Module 8：KPI 報表 */
    private KpiReport kpiReport;

    /** Module 8：E2 標準介面輸出 */
    @JsonProperty("e2_output")
    private E2Output e2Output;

    /** Module 8：O1 標準介面輸出 */
    @JsonProperty("o1_output")
    private O1Output o1Output;

    private String status;
    private String timestamp;
    private long inferenceTimeMs;

    // ─────────────────────────────────────────────────────────
    // Module 6：Cell Feature Vector
    // ─────────────────────────────────────────────────────────
    @Data
    @Builder
    public static class CellFeatureVector {
        @JsonProperty("cell_id")
        private String cellId;

        @JsonProperty("ue_count")
        private int ueCount;

        @JsonProperty("avg_rsrp")
        private double avgRsrp;

        @JsonProperty("min_rsrp")
        private double minRsrp;

        @JsonProperty("max_rsrp")
        private double maxRsrp;

        @JsonProperty("avg_sinr")
        private double avgSinr;

        @JsonProperty("min_sinr")
        private double minSinr;

        @JsonProperty("avg_rsrq")
        private double avgRsrq;

        @JsonProperty("dl_demand_total_mbps")
        private double dlDemandTotalMbps;

        @JsonProperty("ul_demand_total_mbps")
        private double ulDemandTotalMbps;

        @JsonProperty("high_demand_ue_ratio")
        private double highDemandUeRatio;

        @JsonProperty("interference_intensity")
        private double interferenceIntensity;

        @JsonProperty("neighbor_cell_ids")
        private List<String> neighborCellIds;

        @JsonProperty("prb_util_dl_pct")
        private double prbUtilDlPct;

        @JsonProperty("prb_util_ul_pct")
        private double prbUtilUlPct;
    }

    // ─────────────────────────────────────────────────────────
    // Module 7：12-label 預測結果
    // ─────────────────────────────────────────────────────────
    @Data
    @Builder
    public static class CellPrediction {
        @JsonProperty("cell_id")
        private String cellId;

        private Labels12 labels;

        @JsonProperty("horizon_points")
        private List<Map<String, Object>> horizonPoints;

        @JsonProperty("model_used")
        private String modelUsed;
    }

    @Data
    @Builder
    public static class Labels12 {
        @JsonProperty("dl_throughput_mbps")
        private double dlThroughputMbps;

        @JsonProperty("ul_throughput_mbps")
        private double ulThroughputMbps;

        @JsonProperty("rb_util_dl_pct")
        private double rbUtilDlPct;

        @JsonProperty("rb_util_ul_pct")
        private double rbUtilUlPct;

        @JsonProperty("power_consumption_w")
        private double powerConsumptionW;

        @JsonProperty("total_power_w")
        private double totalPowerW;

        @JsonProperty("coverage_pct")
        private double coveragePct;

        @JsonProperty("rsrp_avg_dbm")
        private double rsrpAvgDbm;

        @JsonProperty("rsrq_avg_db")
        private double rsrqAvgDb;

        @JsonProperty("sinr_avg_db")
        private double sinrAvgDb;

        @JsonProperty("cqi_avg")
        private double cqiAvg;

        @JsonProperty("cell_edge_ue_pct")
        private double cellEdgeUePct;
    }

    // ─────────────────────────────────────────────────────────
    // Module 8：KPI Report
    // ─────────────────────────────────────────────────────────
    @Data
    @Builder
    public static class KpiReport {
        @JsonProperty("total_dl_throughput_mbps")
        private double totalDlThroughputMbps;

        @JsonProperty("total_ul_throughput_mbps")
        private double totalUlThroughputMbps;

        @JsonProperty("avg_rsrp_dbm")
        private double avgRsrpDbm;

        @JsonProperty("avg_sinr_db")
        private double avgSinrDb;

        @JsonProperty("avg_coverage_pct")
        private double avgCoveragePct;

        @JsonProperty("total_power_w")
        private double totalPowerW;

        @JsonProperty("cell_edge_ue_count")
        private int cellEdgeUeCount;

        @JsonProperty("avg_rb_util_dl_pct")
        private double avgRbUtilDlPct;

        @JsonProperty("network_efficiency_score")
        private double networkEfficiencyScore;

        @JsonProperty("per_cell_kpis")
        private List<PerCellKpi> perCellKpis;
    }

    @Data
    @Builder
    public static class PerCellKpi {
        @JsonProperty("cell_id")
        private String cellId;

        @JsonProperty("dl_throughput_mbps")
        private double dlThroughputMbps;

        @JsonProperty("ul_throughput_mbps")
        private double ulThroughputMbps;

        @JsonProperty("rsrp_avg_dbm")
        private double rsrpAvgDbm;

        @JsonProperty("sinr_avg_db")
        private double sinrAvgDb;

        @JsonProperty("coverage_pct")
        private double coveragePct;

        @JsonProperty("total_power_w")
        private double totalPowerW;

        @JsonProperty("rb_util_dl_pct")
        private double rbUtilDlPct;

        @JsonProperty("ue_count")
        private int ueCount;
    }

    // ─────────────────────────────────────────────────────────
    // Module 8：E2 標準介面輸出（O-RAN E2 Service Model 模擬格式）
    // ─────────────────────────────────────────────────────────
    @Data
    @Builder
    public static class E2Output {
        @JsonProperty("e2_interface_version")
        private String e2InterfaceVersion;

        @JsonProperty("ran_function_id")
        private int ranFunctionId;

        @JsonProperty("ran_function_description")
        private String ranFunctionDescription;

        @JsonProperty("indication_header")
        private E2IndicationHeader indicationHeader;

        @JsonProperty("indication_message")
        private E2IndicationMessage indicationMessage;
    }

    @Data
    @Builder
    public static class E2IndicationHeader {
        @JsonProperty("global_enb_id")
        private String globalEnbId;

        @JsonProperty("plmn_id")
        private String plmnId;

        @JsonProperty("indication_type")
        private String indicationType;

        @JsonProperty("ric_indication_sn")
        private int ricIndicationSn;

        private String timestamp;
    }

    @Data
    @Builder
    public static class E2IndicationMessage {
        @JsonProperty("cell_meas_list")
        private List<E2CellMeasurement> cellMeasList;

        @JsonProperty("ue_meas_list")
        private List<E2UeMeasurement> ueMeasList;
    }

    @Data
    @Builder
    public static class E2CellMeasurement {
        @JsonProperty("cell_global_id")
        private String cellGlobalId;

        @JsonProperty("dl_prb_usage_pct")
        private double dlPrbUsagePct;

        @JsonProperty("ul_prb_usage_pct")
        private double ulPrbUsagePct;

        @JsonProperty("connected_ue_count")
        private int connectedUeCount;

        @JsonProperty("dl_throughput_mbps")
        private double dlThroughputMbps;

        @JsonProperty("ul_throughput_mbps")
        private double ulThroughputMbps;

        @JsonProperty("avg_rsrp_dbm")
        private double avgRsrpDbm;

        @JsonProperty("avg_sinr_db")
        private double avgSinrDb;

        @JsonProperty("total_power_w")
        private double totalPowerW;

        @JsonProperty("predicted")
        private boolean predicted;
    }

    @Data
    @Builder
    public static class E2UeMeasurement {
        @JsonProperty("ue_id")
        private String ueId;

        @JsonProperty("serving_cell_id")
        private String servingCellId;

        @JsonProperty("rsrp_dbm")
        private double rsrpDbm;

        @JsonProperty("sinr_db")
        private double sinrDb;

        @JsonProperty("dl_mbps")
        private double dlMbps;

        @JsonProperty("ul_mbps")
        private double ulMbps;
    }

    // ─────────────────────────────────────────────────────────
    // Module 8：O1 標準介面輸出（3GPP O1 YANG-based RESTCONF 模擬格式）
    // ─────────────────────────────────────────────────────────
    @Data
    @Builder
    public static class O1Output {
        @JsonProperty("o1_interface_version")
        private String o1InterfaceVersion;

        @JsonProperty("managed_element")
        private O1ManagedElement managedElement;
    }

    @Data
    @Builder
    public static class O1ManagedElement {
        @JsonProperty("me_id")
        private String meId;

        @JsonProperty("managed_function")
        private O1ManagedFunction managedFunction;
    }

    @Data
    @Builder
    public static class O1ManagedFunction {
        @JsonProperty("gnb_du_function")
        private List<O1GnbDuFunction> gnbDuFunctions;
    }

    @Data
    @Builder
    public static class O1GnbDuFunction {
        @JsonProperty("gnb_du_id")
        private String gnbDuId;

        @JsonProperty("nr_cell_du")
        private List<O1NrCellDu> nrCellDuList;

        /** O1 PM（Performance Measurement）資料 */
        @JsonProperty("pm_data")
        private O1PmData pmData;
    }

    @Data
    @Builder
    public static class O1NrCellDu {
        @JsonProperty("cell_local_id")
        private String cellLocalId;

        @JsonProperty("admin_state")
        private String adminState;

        @JsonProperty("arfcn_dl")
        private int arfcnDl;

        @JsonProperty("n_r_pci")
        private int nrPci;

        @JsonProperty("cell_state")
        private String cellState;

        @JsonProperty("predicted_kpis")
        private O1CellKpi predictedKpis;
    }

    @Data
    @Builder
    public static class O1CellKpi {
        /** 對應 3GPP TS 28.552 PM counter 名稱 */
        @JsonProperty("RRU.PrbUsedDl")
        private double rruPrbUsedDl;

        @JsonProperty("RRU.PrbUsedUl")
        private double rruPrbUsedUl;

        @JsonProperty("DRB.UEThpDl")
        private double drbUeThpDl;

        @JsonProperty("DRB.UEThpUl")
        private double drbUeThpUl;

        @JsonProperty("RRU.PwrConsump")
        private double rruPwrConsump;

        @JsonProperty("MM.RRC.ConnMean")
        private int mmRrcConnMean;

        @JsonProperty("L.Thrp.bits.DL")
        private double lThrpBitsDl;

        @JsonProperty("L.Thrp.bits.UL")
        private double lThrpBitsUl;
    }

    @Data
    @Builder
    public static class O1PmData {
        @JsonProperty("granularity_period_min")
        private int granularityPeriodMin;

        @JsonProperty("begin_time")
        private String beginTime;

        @JsonProperty("end_time")
        private String endTime;

        @JsonProperty("job_id")
        private String jobId;
    }
}
