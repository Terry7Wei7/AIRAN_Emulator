package com.oran.twin.dto;

import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;
import java.util.Map;

// ─────────────────────────────────────────────────────────────
// 上傳回應
// ─────────────────────────────────────────────────────────────
@Data @Builder
public class UploadResponse {
    private Long snapshotId;
    private String filename;
    private Instant snapshotTime;
    private KpiSummary kpi;
    private List<AlertDto> alerts;
}

// ─────────────────────────────────────────────────────────────
// KPI 總覽（對應 V3 extractKPI 輸出）
// ─────────────────────────────────────────────────────────────
@Data @Builder
public class KpiSummary {
    private Instant snapshotTime;
    private Integer totalUeCount;
    private Integer interferedUeCount;
    private Double totalPowerW;
    private String energyMode;
    private String energyModeDesc;
    private List<GnbKpi> gnbs;
    private List<UeInfo> ues;
    private List<BbuInfo> bbus;
    private List<AlertDto> alerts;
}

@Data @Builder
public class GnbKpi {
    private String gnbId;
    private Integer prbUsedDl;
    private Integer prbUsedUl;
    private Integer prbAvail;
    private Double prbDlPct;
    private Double thpDlMbps;
    private Double thpUlMbps;
    private Integer sinrAvg;
    private Integer cqiAvg;
    private Double powerW;
    private Double tempC;
    private Integer ueMax;
    private Integer ueMean;
    private Double blerDlPct;
    private Integer rrcMax;
    private List<Integer> cqiDist;   // CQI 1~15 分布
}

@Data @Builder
public class UeInfo {
    private String ueId;
    private String gnbId;
    private Integer rsrp;
    private Integer rsrq;
    private Integer sinr;
    private Boolean interfered;
    private Integer dlThroughput;
    private Integer ulThroughput;
    private List<Map<String, Object>> neighbors;
}

@Data @Builder
public class BbuInfo {
    private String gnbId;
    private Double cpu;
    private Double cpuTemp;
    private Double mem;
    private Double totalPowerW;
    private Double loadAverage;
}

@Data @Builder
public class AlertDto {
    /** r = error, y = warning, g = info */
    private String type;
    private String message;
    private String gnbId;
}

// ─────────────────────────────────────────────────────────────
// 歷史快照列表
// ─────────────────────────────────────────────────────────────
@Data @Builder
public class SnapshotSummary {
    private Long id;
    private String filename;
    private Instant snapshotTime;
    private Instant uploadedAt;
    private Double totalPowerW;
    private Integer totalUeCount;
    private Integer interferedUeCount;
    private Double maxPrbDlPct;
    private Double maxBlerDlPct;
    private Integer alertCount;
}

// ─────────────────────────────────────────────────────────────
// 策略下發請求 / 回應
// ─────────────────────────────────────────────────────────────
@Data
public class DeployRequest {
    private String strategyKey;
    private Long snapshotId;
    private Integer simScore;
    private String scheduledAt;   // ISO-8601，null = 立即下發
}

@Data @Builder
public class DeployResponse {
    private Long recordId;
    private String status;
    private String message;
}

// ─────────────────────────────────────────────────────────────
// 預測請求（前端傳參數，後端回傳事件列表）
// ─────────────────────────────────────────────────────────────
@Data
public class PredictionRequest {
    private Integer staffCount;
    private Double startHour;
    private Double endHour;
    private Double ueRatio;
    private Long snapshotId;   // 用哪筆資料作為基線
}

@Data @Builder
public class PredictionResult {
    private List<PredEvent> events;
    private List<StrategyTrigger> triggers;
    private Integer confidencePct;
}

@Data @Builder
public class PredEvent {
    private String time;
    private String title;
    private String detail;
    private String color;
    private String actionTag;
}

@Data @Builder
public class StrategyTrigger {
    private String time;
    private String eventName;
    private String strategy;
    private Integer confidencePct;
}

// ─────────────────────────────────────────────────────────────
// WebSocket 推播 Envelope
// ─────────────────────────────────────────────────────────────
@Data @Builder
public class WsMessage {
    /** KPI_UPDATE / ALERT / DEPLOY_LOG / DEPLOY_DONE */
    private String type;
    private Object payload;
    private Instant timestamp;
}
