package com.oran.twin.dto;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;
import java.util.Map;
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
