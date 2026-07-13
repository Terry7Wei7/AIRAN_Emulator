package com.oran.twin.dto;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;
import java.util.Map;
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
