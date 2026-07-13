package com.oran.twin.dto;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;
import java.util.Map;
@Data @Builder
public class AlertDto {
    /** r = error, y = warning, g = info */
    private String type;
    private String message;
    private String gnbId;
}