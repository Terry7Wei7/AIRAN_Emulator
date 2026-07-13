package com.oran.twin.dto;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;
import java.util.Map;
@Data @Builder
public class UeInfo {
    private String ueId;
    private String gnbId;
    private Integer rsrp;
    private Integer rsrq;
    private Integer sinr;
    private Boolean interfered;
    private Integer dlThroughput;
    private Integer ulThroughput;
    private List<Map<String, Object>> neighbors;
}