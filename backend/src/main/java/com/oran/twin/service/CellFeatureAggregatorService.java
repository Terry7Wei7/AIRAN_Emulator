package com.oran.twin.service;

import com.oran.twin.dto.NdtResult;
import com.oran.twin.dto.Topology;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.stream.Collectors;

/**
 * Module 6：Cell Feature Aggregator
 *
 * 將 1-5 模組輸出的 UE 層級指標，
 * 聚合成每個 Cell（RU）的特徵向量，
 * 作為 Module 7（12-label Model）的輸入。
 *
 * 聚合策略：
 * rsrp / sinr  → mean / min / max
 * dl/ul demand → sum（全 cell 加總）
 * interference → 被干擾 UE 比例
 * prb_util     → UE 數量估算（實際有 PM 資料時替換）
 */
@Slf4j
@Service
public class CellFeatureAggregatorService {

    private static final int    PRB_MAX         = 273;   // 5G NR 100MHz
    private static final double PRB_PER_UE_DL   = 15.0;  // 每 UE 平均 DL PRB 估算
    private static final double PRB_PER_UE_UL   = 8.0;   // 每 UE 平均 UL PRB 估算
    private static final double HIGH_DEMAND_THRESH = 150.0; // Mbps，高需求 UE 門檻

    /**
     * 主要入口：從 Topology 輸出聚合成 Cell 特徵向量清單
     *
     * @param topology  1-5 模組輸出的完整拓樸物件
     * @return          每個 Cell（RU）的特徵向量清單
     */
    public List<NdtResult.CellFeatureVector> aggregate(Topology topology) {
        if (topology == null || topology.getRuList() == null || topology.getRuList().isEmpty()) {
            log.warn("[Module6] topology 為空，回傳空清單");
            return Collections.emptyList();
        }

        // ── 建立 RU → UE 的服務對應 Map ────────────────────────── (改為 UserEquipmentDTO)
        Map<String, List<Topology.UserEquipmentDTO>> ruToUeMap = buildRuUeMap(topology);

        // ── 建立 RU → 鄰居 RU 的 Map（共同服務區域的 RU 互為鄰居）─
        Map<String, List<String>> neighborMap = buildNeighborMap(topology);

        // ── 對每個 RU 聚合特徵 ──────────────────────────────────── (改為 RadioUnitDTO)
        List<NdtResult.CellFeatureVector> features = new ArrayList<>();
        for (Topology.RadioUnitDTO ru : topology.getRuList()) {
            String ruId = ru.getRuId();
            List<Topology.UserEquipmentDTO> ues = ruToUeMap.getOrDefault(ruId, Collections.emptyList());
            features.add(aggregateCell(ruId, ues, neighborMap.getOrDefault(ruId, List.of()), topology));
        }

        log.info("[Module6] 聚合完成，共 {} 個 Cell 特徵向量", features.size());
        return features;
    }

    // ── 建立 RU → [UE...] Map ─────────────────────────────────────
    private Map<String, List<Topology.UserEquipmentDTO>> buildRuUeMap(Topology topology) {
        Map<String, List<Topology.UserEquipmentDTO>> map = new HashMap<>();

        // 💡 修正：edgeList 是在 topology 屬性 (TopologyData) 裡面
        if (topology.getTopology() == null || topology.getTopology().getEdgeList() == null || topology.getUeList() == null) {
            return map;
        }

        // UE ID → UE Info 快速查找 (改為 UserEquipmentDTO)
        Map<String, Topology.UserEquipmentDTO> ueById = topology.getUeList().stream()
                .collect(Collectors.toMap(Topology.UserEquipmentDTO::getUeId, u -> u, (a, b) -> a));

        // 依 edge_list 分組
        for (Topology.Edge edge : topology.getTopology().getEdgeList()) {
            String ruId = edge.getServingRu();
            String ueId = edge.getUe();
            if (ruId != null && ueId != null && ueById.containsKey(ueId)) {
                map.computeIfAbsent(ruId, k -> new ArrayList<>()).add(ueById.get(ueId));
            }
        }
        return map;
    }

    // ── 建立 RU 鄰居 Map（距離 < 閾值的 RU 互為鄰居）───────────────
    private Map<String, List<String>> buildNeighborMap(Topology topology) {
        Map<String, List<String>> map = new HashMap<>();
        List<Topology.RadioUnitDTO> rus = topology.getRuList(); // 改為 RadioUnitDTO
        if (rus == null || rus.size() < 2) return map;

        // 場域對角線長度的 60% 視為鄰居閾值
        double areaW = topology.getMeta() != null && topology.getMeta().getArea() != null
                ? topology.getMeta().getArea().getWidthM() : 200.0;
        double areaH = topology.getMeta() != null && topology.getMeta().getArea() != null
                ? topology.getMeta().getArea().getHeightM() : 200.0;
        double threshold = Math.hypot(areaW, areaH) * 0.6;

        for (int i = 0; i < rus.size(); i++) {
            for (int j = 0; j < rus.size(); j++) {
                if (i == j) continue;
                Topology.RadioUnitDTO a = rus.get(i);
                Topology.RadioUnitDTO b = rus.get(j);
                double dist = distance(a, b);
                if (dist < threshold) {
                    map.computeIfAbsent(a.getRuId(), k -> new ArrayList<>()).add(b.getRuId());
                }
            }
        }
        return map;
    }

    // ── 單一 Cell 聚合 ────────────────────────────────────────────
    private NdtResult.CellFeatureVector aggregateCell(
            String cellId,
            List<Topology.UserEquipmentDTO> ues, // 改為 UserEquipmentDTO
            List<String> neighborCells,
            Topology topology) {

        int n = ues.size();

        if (n == 0) {
            // 空 cell：填預設值
            return NdtResult.CellFeatureVector.builder()
                    .cellId(cellId)
                    .ueCount(0)
                    .avgRsrp(-100.0)
                    .minRsrp(-120.0)
                    .maxRsrp(-100.0)
                    .avgSinr(0.0)
                    .minSinr(-5.0)
                    .avgRsrq(-12.0)
                    .dlDemandTotalMbps(0.0)
                    .ulDemandTotalMbps(0.0)
                    .highDemandUeRatio(0.0)
                    .interferenceIntensity(0.0)
                    .neighborCellIds(neighborCells)
                    .prbUtilDlPct(0.0)
                    .prbUtilUlPct(0.0)
                    .build();
        }

        // RSRP 統計 (💡 修正：移除原生型態 double 的 != null 判斷)
        double[] rsrps = ues.stream()
                .mapToDouble(Topology.UserEquipmentDTO::getCalculatedRsrp)
                .toArray();
        double avgRsrp = Arrays.stream(rsrps).average().orElse(-100.0);
        double minRsrp = Arrays.stream(rsrps).min().orElse(-120.0);
        double maxRsrp = Arrays.stream(rsrps).max().orElse(-80.0);

        // SINR 統計 (💡 修正：移除原生型態 double 的 != null 判斷)
        double[] sinrs = ues.stream()
                .mapToDouble(Topology.UserEquipmentDTO::getCalculatedSinr)
                .toArray();
        double avgSinr = Arrays.stream(sinrs).average().orElse(0.0);
        double minSinr = Arrays.stream(sinrs).min().orElse(-10.0);

        // RSRQ 估算：RSRQ ≈ RSRP - (RSRP + 10*log10(N_PRB))
        int nPrb = Math.max(n * 12, 1);
        double avgRsrq = avgRsrp - (avgRsrp + 10 * Math.log10(nPrb));

        // 流量需求加總
        double dlDemand = ues.stream()
                .mapToDouble(u -> u.getTraffic() != null ? u.getTraffic().getDlDemandMbps() : 0.0)
                .sum();
        double ulDemand = ues.stream()
                .mapToDouble(u -> u.getTraffic() != null ? u.getTraffic().getUlDemandMbps() : 0.0)
                .sum();

        // 高需求 UE 比例
        long highDemandCount = ues.stream()
                .filter(u -> u.getTraffic() != null && u.getTraffic().getDlDemandMbps() >= HIGH_DEMAND_THRESH)
                .count();
        double highDemandRatio = (double) highDemandCount / n;

        // 干擾強度：sinr < 0 的 UE 比例
        long interferedCount = Arrays.stream(sinrs).filter(s -> s < 0).count();
        double interferenceIntensity = (double) interferedCount / n;

        // PRB 使用率估算
        double prbUtilDl = Math.min((n * PRB_PER_UE_DL / PRB_MAX) * 100.0, 100.0);
        double prbUtilUl = Math.min((n * PRB_PER_UE_UL / PRB_MAX) * 100.0, 100.0);

        return NdtResult.CellFeatureVector.builder()
                .cellId(cellId)
                .ueCount(n)
                .avgRsrp(round(avgRsrp))
                .minRsrp(round(minRsrp))
                .maxRsrp(round(maxRsrp))
                .avgSinr(round(avgSinr))
                .minSinr(round(minSinr))
                .avgRsrq(round(avgRsrq))
                .dlDemandTotalMbps(round(dlDemand))
                .ulDemandTotalMbps(round(ulDemand))
                .highDemandUeRatio(round(highDemandRatio))
                .interferenceIntensity(round(interferenceIntensity))
                .neighborCellIds(neighborCells)
                .prbUtilDlPct(round(prbUtilDl))
                .prbUtilUlPct(round(prbUtilUl))
                .build();
    }

    // ── 工具：兩 RU 之間的歐式距離 ─────────────────────────────── (改為 RadioUnitDTO)
    private double distance(Topology.RadioUnitDTO a, Topology.RadioUnitDTO b) {
        if (a.getPosition() == null || b.getPosition() == null) return Double.MAX_VALUE;
        double dx = a.getPosition().getXM() - b.getPosition().getXM();
        double dy = a.getPosition().getYM() - b.getPosition().getYM();
        return Math.hypot(dx, dy);
    }

    private double round(double v) {
        return Math.round(v * 1000.0) / 1000.0;
    }
}