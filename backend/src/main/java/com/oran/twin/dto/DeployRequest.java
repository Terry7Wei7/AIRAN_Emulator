package com.oran.twin.dto;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;
import java.util.Map;
// ─────────────────────────────────────────────────────────────
// 策略下發請求 / 回應
// ─────────────────────────────────────────────────────────────
@Data
public class DeployRequest {
    private RadioControlConfig radioControl;
    private String strategyKey;
    private String action; // IM: enable / disable
    private Long snapshotId;
    private Long sceneId;
    private String expectedRunId;
    private Integer simScore;
    private String scheduledAt;   // ISO-8601，null = 立即下發
}
