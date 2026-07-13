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
    private String strategyKey;
    private Long snapshotId;
    private Integer simScore;
    private String scheduledAt;   // ISO-8601，null = 立即下發
}