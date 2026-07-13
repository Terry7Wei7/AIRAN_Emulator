package com.oran.twin.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor   // 💡 補上這個，允許其他地方用 new CellKpiResult()
@AllArgsConstructor  // 💡 補上這個，Lombok 的 @Builder 才能正常編譯
public class CellKpiResult {
    private String cellId;
    private double prbUtilizationDlPct;   // DL PRB 利用率 (%)
    private double blerPct;               // 區塊錯誤率 (%)
    private double cellThroughputDlMbps;  // 小區實際總下行吞吐量 (Mbps)
    private double energyConsumptionW;    // 基地台運行能耗 (瓦特 W)
}