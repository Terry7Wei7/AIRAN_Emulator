package com.oran.twin.dto;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;
import java.util.Map;
@Data @Builder
public class PredictionResult {
    private List<PredEvent> events;
    private List<StrategyTrigger> triggers;
    private Integer confidencePct;
}
