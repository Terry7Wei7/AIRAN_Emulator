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
