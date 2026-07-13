package com.oran.twin.dto;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;
import java.util.Map;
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