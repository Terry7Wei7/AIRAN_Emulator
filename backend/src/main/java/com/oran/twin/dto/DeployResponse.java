package com.oran.twin.dto;

import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;
import java.util.Map;
@Data @Builder
public class DeployResponse {
    private Long recordId;
    private String status;
    private String message;
    private List<Map<String, String>> affectedUes;
}
