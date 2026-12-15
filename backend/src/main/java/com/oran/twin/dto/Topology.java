package com.oran.twin.dto;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.annotation.JsonAlias;
import lombok.Data;

import java.util.List;

@Data 
public class Topology {

    // 💡 接收 JSON 最外層的 scene_name (例如 "5f")
    @JsonProperty("scene_name")
    private String sceneName;

    @JsonProperty("scene_id")
    private Long sceneId;

    @JsonProperty("radio_control_reservations")
    private com.fasterxml.jackson.databind.JsonNode radioControlReservations;

    @JsonProperty("propagation_model")
    private String propagationModel;

    @JsonProperty("propagation_comparison")
    private com.fasterxml.jackson.databind.JsonNode propagationComparison;

    @JsonProperty("propagation_details")
    private com.fasterxml.jackson.databind.JsonNode propagationDetails;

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
        
        // 💡 同時於 meta 內接收 scene_name
        @JsonProperty("scene_name")
        private String sceneName;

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

        private Integer arfcn;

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

        private Boolean enabled;

        @JsonProperty("ru_id")
        private String ruId;

        private Position3D position;

        private Antenna antenna;
        // ===== gNB Config =====

        @JsonProperty("gnb_id")
        private Integer gnbId;

        // ===== 5G Cell Config =====

        // 例如 46692
        private String plmn;

        // Physical Cell ID
        private Integer pci;
        // Cell Local ID
        @JsonProperty("cell_id")
        private Integer cellId;

        // NR Cell Identity
        private Long nci;
        
        // 一個 gNB 可以服務多個 Cell
        @JsonProperty("served_cells")
        private List<ServedCellDTO> servedCells;

        // NR Absolute RF Channel Number
        private Integer arfcn;

        @JsonAlias("Frequency")
        private String frequency;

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
    // SERVED CELL
    // =========================================================
    @Data
    public static class ServedCellDTO {

        // NR Cell Identity
        private Long nci;

        // Physical Cell ID
        private Integer pci;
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

        private String pattern;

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

        private Boolean active;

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

        private Integer cqi;

        @JsonProperty("mcs_index")
        private Integer mcsIndex;

        @JsonProperty("spectral_efficiency")
        private Double spectralEfficiency;
        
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

        @JsonProperty("rb_start_ul")
        private Integer rbStartUl;
        @JsonProperty("rb_width_ul")
        private Integer rbWidthUl;
        @JsonProperty("rb_controlled")
        private Boolean rbControlled;
        @JsonProperty("required_prbs_dl")
        private Long requiredPrbsDl;
        @JsonProperty("required_prbs_ul")
        private Long requiredPrbsUl;
        @JsonProperty("rb_congested")
        private Boolean rbCongested;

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

        @JsonProperty("handover_from_ru_id")
        private String handoverFromRuId;

        @JsonProperty("handover_rsrp_diff_db")
        private Double handoverRsrpDiffDb;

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

        @JsonProperty("height_m")
        private Double heightM;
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

        @JsonAlias("Frequency")
        private String frequency;

        // ===== Cell Type =====

        private Boolean serving;

        private Boolean neighbor;

        @JsonProperty("a3_candidate")
        private Boolean a3Candidate;

        // ===== Radio Metrics =====

        @JsonProperty("path_loss_db")
        private Double pathLossDb;

        @JsonProperty("channel_gain_db")
        private Double channelGainDb;

        @JsonProperty("path_count")
        private Integer pathCount;

        @JsonProperty("wall_count")
        private Integer wallCount;

        @JsonProperty("wall_loss_db")
        private Double wallLossDb;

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

        private String material;

        @JsonProperty("height_m")
        private Double heightM;

        @JsonProperty("thickness_m")
        private Double thicknessM;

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
