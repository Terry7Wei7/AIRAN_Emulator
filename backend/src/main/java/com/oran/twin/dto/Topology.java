package com.oran.twin.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.Data;

import java.util.List;

@Data 
public class Topology {

    private Meta meta;

    @JsonProperty("ru_list")
    private List<RadioUnitDTO> ruList;

    @JsonProperty("ue_list")
    private List<UserEquipmentDTO> ueList;

    private TopologyData topology;

    // =========================================================
    // META
    // =========================================================
    @Data
    public static class Meta {

        @JsonProperty("generated_at")
        private String generatedAt;

        private String scenario;

        private String environment;

        private Area area;

        private Carrier carrier;

        // ===== 基站總功率 =====
        @JsonProperty("tx_power_dbm")
        private Double txPowerDbm;

        // ===== 新增 =====

        // PLMN (例如 46692)
        private String plmn;

        // Receiver Noise Figure
        @JsonProperty("noise_figure_db")
        private Double noiseFigureDb;

        // A3 Event Offset
        @JsonProperty("a3_offset_db")
        private Double a3OffsetDb;

        // Hysteresis
        @JsonProperty("a3_hysteresis_db")
        private Double a3HysteresisDb;

        // ══════════════════════════════════════════════════════════════════
        // 🚀 ✨ 這裡開始是新增的連動欄位：用來修正 SimulatorService 的編譯錯誤 ✨
        // ══════════════════════════════════════════════════════════════════

        // 下行 MIMO 層數 (例如 4)
        @JsonProperty("mimo_layers_dl")
        private Integer mimoLayersDl;

        // 上行 MIMO 層數 (例如 2)
        @JsonProperty("mimo_layers_ul")
        private Integer mimoLayersUl;

        // 前端傳入的明確 MCS Index (例如 28)
        @JsonProperty("mcs_index")
        private Integer mcsIndex;

        // 調變技術字串 (例如 "QPSK", "16QAM", "64QAM", "256QAM")
        private String modulation;

        // 前端頻段與 SCS 組合配置 (例如 "FR1_30", "FR2_120")
        @JsonProperty("freq_scs_config")
        private String freqScsConfig;

        // 3GPP 縮放因子 f (例如 1.0, 0.75)
        @JsonProperty("scaling_factor")
        private Double scalingFactor;

        // 載波聚合數量 J (例如 1)
        @JsonProperty("ca_count")
        private Integer caCount;
    }

    // =========================================================
    // AREA
    // =========================================================
    @Data
    public static class Area {

        @JsonProperty("width_m")
        private Double widthM;

        @JsonProperty("height_m")
        private Double heightM;
    }

    // =========================================================
    // CARRIER
    // =========================================================
    @Data
    public static class Carrier {

        // 建議格式:
        // "3.5 GHz"
        // "3500 MHz"
        private String frequency;

        // 建議格式:
        // "100 MHz"
        private String bandwidth;

        // 15 / 30 / 60
        @JsonProperty("scs_khz")
        private Integer scsKhz;

        // DDDSU / DSUUU / DDDSUDDSUU
        @JsonProperty("tdd_pattern")
        private String tddPattern;
    }

    // =========================================================
    // RADIO UNIT
    // =========================================================
    @Data
    public static class RadioUnitDTO {

        @JsonProperty("ru_id")
        private String ruId;

        private Position3D position;

        private Antenna antenna;

        // ===== 5G Cell Config =====

        // 例如 46692
        private String plmn;

        // Physical Cell ID
        private Integer pci;

        // NR Absolute RF Channel Number
        private Integer arfcn;

        @JsonProperty("tx_power_dbm")
        private Double txPowerDbm;

        @JsonProperty("bandwidth_mhz")
        private Double bandwidthMhz;

        @JsonProperty("scs_khz")
        private Integer scsKhz;

        @JsonProperty("tdd_pattern")
        private String tddPattern;
    }

    // =========================================================
    // RU POSITION
    // =========================================================
    @Data
    public static class Position3D {

        @JsonProperty("x_m")
        private Double xM;

        @JsonProperty("y_m")
        private Double yM;

        @JsonProperty("height_m")
        private Double heightM;
    }

    // =========================================================
    // ANTENNA
    // =========================================================
    @Data
    public static class Antenna {

        @JsonProperty("azimuth_deg")
        private Double azimuthDeg;

        @JsonProperty("tilt_deg")
        private Double tiltDeg;

        @JsonProperty("gain_dbi")
        private Double gainDbi;
    }

    // =========================================================
    // USER EQUIPMENT
    // =========================================================
    @Data
    public static class UserEquipmentDTO {

        @JsonProperty("ue_id")
        private String ueId;

        private Position2D position;

        private Mobility mobility;

        private Traffic traffic;

        // =====================================================
        // Serving Cell KPI
        // =====================================================

        @JsonProperty("calculated_rsrp")
        private Double calculatedRsrp;

        @JsonProperty("calculated_sinr")
        private Double calculatedSinr;
        
        // =====================================================
        // 新增：Performance Metrics (吞吐量與 RB 資源分配)
        // =====================================================

        @JsonProperty("dl_throughput")
        private Double dlThroughput;

        @JsonProperty("ul_throughput")
        private Double ulThroughput;

        @JsonProperty("rb_util_dl")
        private Double rbUtilDl;

        @JsonProperty("rb_util_ul")
        private Double rbUtilUl;

        @JsonProperty("rb_start")
        private Integer rbStart;

        @JsonProperty("rb_width")
        private Integer rbWidth;

        // =====================================================
        // Serving Cell Info
        // =====================================================

        @JsonProperty("serving_ru_id")
        private String servingRuId;

        // =====================================================
        // Handover
        // =====================================================

        @JsonProperty("handover_triggered")
        private Boolean handoverTriggered;

        @JsonProperty("handover_target_ru_id")
        private String handoverTargetRuId;

        // =====================================================
        // Neighbor Measurements
        // =====================================================

        @JsonProperty("cell_measurements")
        private List<CellMeasurementDTO> cellMeasurements;
    }

    // =========================================================
    // UE POSITION
    // =========================================================
    @Data
    public static class Position2D {

        @JsonProperty("x_m")
        private Double xM;

        @JsonProperty("y_m")
        private Double yM;
    }

    // =========================================================
    // MOBILITY
    // =========================================================
    @Data
    public static class Mobility {

        @JsonProperty("speed_kmh")
        private Double speedKmh;
    }

    // =========================================================
    // TRAFFIC
    // =========================================================
    @Data
    public static class Traffic {

        @JsonProperty("dl_demand_mbps")
        private Double dlDemandMbps;

        @JsonProperty("ul_demand_mbps")
        private Double ulDemandMbps;
    }

    // =========================================================
    // CELL MEASUREMENT
    // =========================================================
    @Data
    public static class CellMeasurementDTO {

        // RU ID
        @JsonProperty("ru_id")
        private String ruId;

        // ===== Cell Config =====
        private String plmn;

        private Integer pci;

        private Integer arfcn;

        // ===== Cell Type =====

        private Boolean serving;

        private Boolean neighbor;

        @JsonProperty("a3_candidate")
        private Boolean a3Candidate;

        // ===== Radio Metrics =====

        @JsonProperty("path_loss_db")
        private Double pathLossDb;

        @JsonProperty("rsrp_dbm")
        private Double rsrpDbm;

        @JsonProperty("sinr_db")
        private Double sinrDb;
    }

    // =========================================================
    // TOPOLOGY DATA
    // =========================================================
    @Data
    public static class TopologyData {

        @JsonProperty("n_ru")
        private Integer nRu;

        @JsonProperty("n_ue")
        private Integer nUe;

        // 🚀 新增接收前端的牆壁陣列
        @JsonProperty("walls")
        private List<WallDTO> walls;

        @JsonProperty("edge_list")
        private List<Edge> edgeList;
    }

    // =========================================================
    // WALL (新增牆壁結構)
    // =========================================================
    @Data
    public static class WallDTO {

        @JsonProperty("x1_m")
        private Double x1M;

        @JsonProperty("y1_m")
        private Double y1M;

        @JsonProperty("x2_m")
        private Double x2M;

        @JsonProperty("y2_m")
        private Double y2M;
    }
    // =========================================================
    // EDGE
    // =========================================================
    @Data
    public static class Edge {

        private String ue;

        @JsonProperty("serving_ru")
        private String servingRu;

        @JsonProperty("neighbor_ru")
        private String neighborRu;

        // SERVING / NEIGHBOR / A3_HO
        @JsonProperty("edge_type")
        private String edgeType;
    }
}
