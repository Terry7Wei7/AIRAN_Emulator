package com.oran.twin.dto;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;
import java.util.Map;
@Data @Builder
public class StrategyTrigger {
    private String time;
    private String eventName;
    private String strategy;
    private Integer confidencePct;
}