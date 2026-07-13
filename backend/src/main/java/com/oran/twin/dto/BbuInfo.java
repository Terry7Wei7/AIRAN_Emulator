package com.oran.twin.dto;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;
import java.util.Map;
@Data @Builder
public class BbuInfo {
    private String gnbId;
    private Double cpu;
    private Double cpuTemp;
    private Double mem;
    private Double totalPowerW;
    private Double loadAverage;
}
