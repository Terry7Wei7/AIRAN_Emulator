package com.oran.twin.service;

import com.oran.twin.dto.CellFeature;
import com.oran.twin.dto.CellKpiResult;
import org.springframework.stereotype.Service;
import java.util.ArrayList;
import java.util.List;

@Service
public class CellKpiPredictionService {

    public List<CellKpiResult> predictCellKpis(List<CellFeature> features) {
        List<CellKpiResult> kpiResults = new ArrayList<>();

        for (CellFeature feat : features) {
            String cellId = feat.getCellId();

            // 🔮 模擬預測邏輯
            double estimatedPrb = (feat.getConnectedUeCount() * 5) + (feat.getTotalDlDemandMbps() * 0.4);
            double prbUtilizationDlPct = Math.min(100.0, Math.max(0.0, estimatedPrb));

            double baseBler = 15.0 - feat.getAvgSinr() * 0.8 + (feat.getInterferedUeRatio() * 20);
            double blerPct = Math.min(25.0, Math.max(0.1, baseBler));

            double throughputFactor = (100.0 - blerPct) / 100.0;
            double cellThroughputDlMbps = feat.getTotalDlDemandMbps() * throughputFactor;

            double powerW = Math.pow(10, (feat.getTxPowerDbm() - 30) / 10.0) * 4.0;
            if (prbUtilizationDlPct > 50) powerW *= 1.3;
            double energyConsumptionW = powerW;

            // 💡 關鍵修正：完全對齊你的 @Builder 模式，既安全又不會有參數順序錯亂的問題！
            CellKpiResult kpi = CellKpiResult.builder()
                    .cellId(cellId)
                    .prbUtilizationDlPct(prbUtilizationDlPct)
                    .blerPct(blerPct)
                    .cellThroughputDlMbps(cellThroughputDlMbps)
                    .energyConsumptionW(energyConsumptionW)
                    .build();

            kpiResults.add(kpi);
        }
        return kpiResults;
    }
}