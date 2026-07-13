package com.oran.twin.dto;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;
import java.util.Map;
@Data @Builder
public class PredEvent {
    private String time;
    private String title;
    private String detail;
    private String color;
    private String actionTag;
}