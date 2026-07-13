package com.oran.twin.dto;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;
import java.util.Map;
@Data @Builder
public class GnbKpi {
    private String gnbId;
    private Integer prbUsedDl;
    private Integer prbUsedUl;
    private Integer prbAvail;
    private Double prbDlPct;
    private Double thpDlMbps;
    private Double thpUlMbps;
    private Integer sinrAvg;
    private Integer cqiAvg;
    private Double powerW;
    private Double tempC;
    private Integer ueMax;
    private Integer ueMean;
    private Double blerDlPct;
    private Integer rrcMax;
    private List<Integer> cqiDist;   // CQI 1~15 分布
}