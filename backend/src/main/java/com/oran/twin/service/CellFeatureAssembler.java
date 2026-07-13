package com.oran.twin.service;

import com.oran.twin.dto.*;
import org.springframework.stereotype.Service;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class CellFeatureAssembler {

    public List<CellFeature> assembleFeatures(Topology topology) {
        if (topology == null || topology.getRuList() == null || topology.getUeList() == null) {
            return Collections.emptyList();
        }

        List<Topology.UserEquipmentDTO> ues = topology.getUeList(); // 💡 修正：對齊內部類別
        List<Topology.RadioUnitDTO> rus = topology.getRuList();   // 💡 修正：對齊內部類別
        
        // 建立 RU 查找 Map
        Map<String, Topology.RadioUnitDTO> ruMap = rus.stream()
                .collect(Collectors.toMap(Topology.RadioUnitDTO::getRuId, r -> r));

        // 💡 優化：先建立 UE 到 Serving RU 的快速對照 Map，避免巢狀 Stream 造成效能低下或崩潰
        Map<String, String> ueToRuMap = new HashMap<>();
        if (topology.getTopology() != null && topology.getTopology().getEdgeList() != null) {
            for (Topology.Edge edge : topology.getTopology().getEdgeList()) {
                if (edge.getUe() != null && edge.getServingRu() != null) {
                    ueToRuMap.put(edge.getUe(), edge.getServingRu());
                }
            }
        }

        // 💡 按 Serving RU 分組 UE (使用剛才建立的對照 Map，安全且不崩潰)
        Map<String, List<Topology.UserEquipmentDTO>> ueGroups = ues.stream()
                .filter(ue -> ueToRuMap.containsKey(ue.getUeId()))
                .collect(Collectors.groupingBy(ue -> ueToRuMap.get(ue.getUeId())));

        List<CellFeature> cellFeatures = new ArrayList<>();

        for (Topology.RadioUnitDTO ru : rus) {
            String cellId = "CELL_" + ru.getRuId();
            List<Topology.UserEquipmentDTO> cellUes = ueGroups.getOrDefault(ru.getRuId(), new ArrayList<>());

            CellFeature feature = new CellFeature();
            feature.setCellId(cellId);
            feature.setConnectedUeCount(cellUes.size());

            // 1. 聚合流量需求 (防禦型設計：加入交通流量是否為 null 的安全檢查)
            double totalDlDemand = cellUes.stream()
                    .mapToDouble(u -> u.getTraffic() != null ? u.getTraffic().getDlDemandMbps() : 0.0)
                    .sum();
            double totalUlDemand = cellUes.stream()
                    .mapToDouble(u -> u.getTraffic() != null ? u.getTraffic().getUlDemandMbps() : 0.0)
                    .sum();
            feature.setTotalDlDemandMbps(totalDlDemand);
            feature.setTotalUlDemandMbps(totalUlDemand);

            // 2. 聚合無線訊號特徵 (RSRP / SINR)
            if (!cellUes.isEmpty()) {
                double avgRsrp = cellUes.stream().mapToDouble(Topology.UserEquipmentDTO::getCalculatedRsrp).average().orElse(-100);
                double avgSinr = cellUes.stream().mapToDouble(Topology.UserEquipmentDTO::getCalculatedSinr).average().orElse(0);
                feature.setAvgRsrp(avgRsrp);
                feature.setAvgSinr(avgSinr);

                // 統計受干擾嚴重用戶數 (SINR < 3dB)
                long interferedCount = cellUes.stream().filter(u -> u.getCalculatedSinr() < 3.0).count();
                feature.setInterferedUeRatio((double) interferedCount / cellUes.size());
            } else {
                feature.setAvgRsrp(-120.0); // 無人連線時的極低預設值
                feature.setAvgSinr(-5.0);
                feature.setInterferedUeRatio(0.0);
            }

            // 3. 帶入硬體靜態特徵 (加入 Meta 與 Antenna 的空值防護)
            double txPower = (topology.getMeta() != null) ? topology.getMeta().getTxPowerDbm() : 0.0;
            double tilt = (ru.getAntenna() != null) ? ru.getAntenna().getTiltDeg() : 0.0;
            
            feature.setTxPowerDbm(txPower);
            feature.setAntennaTilt(tilt);

            cellFeatures.add(feature);
        }
        return cellFeatures;
    }
}