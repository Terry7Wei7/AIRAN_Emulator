package com.oran.twin.dto;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor   // ⚡ 自動生成無參建構子
@AllArgsConstructor  // ⚡ 自動生成 9 參數建構子，滿足 Assembler 的 new 語法
public class CellFeature {
    private String cellId;               // 小區識別碼 (e.g., CELL_RU1)
    private int connectedUeCount;        // 連線用戶數
    private double totalDlDemandMbps;    // 總下行頻寬需求
    private double totalUlDemandMbps;    // 總上行頻寬需求
    private double avgRsrp;              // 平均訊號強度
    private double avgSinr;              // 平均訊號品質
    private double interferedUeRatio;    // 受干擾邊緣用戶比例 (SINR < 3dB)
    private double txPowerDbm;           // 基地台發射功率 (靜態特徵)
    private double antennaTilt;          // 天線下傾角 (靜態特徵)
    
    // 💡 這裡原本手寫的 public CellFeature() 必須整個刪掉！否則依然會衝突
}