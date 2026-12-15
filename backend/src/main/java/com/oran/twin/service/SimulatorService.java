package com.oran.twin.service;

import com.oran.twin.dto.*;
import com.oran.twin.dto.Topology.*;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

@Service
public class SimulatorService {

    private static final double THERMAL_NOISE_DENSITY_DBM_PER_HZ = -174.0;
    private static final double DEFAULT_NOISE_FIGURE_DB = 7.0;
    private static final double DEFAULT_UE_HEIGHT_M = 1.5;
    private static final double DEFAULT_A3_OFFSET_DB = 3.0;
    private static final double DEFAULT_A3_HYSTERESIS_DB = 0.0;

    // ============================================================
    // RF Calibration Parameters
    // ============================================================

    // Log-normal shadow fading standard deviation
    // UMi-NLOS 可以先從 4~6 dB 校準
    private static final double SHADOW_FADING_STD_DB = 4.0;

    // 鄰站實際同頻干擾比例
    // 1.0 = 鄰站 100% active
    // 0.5 = 平均約 50% PRB activity
    private static final double DEFAULT_INTERFERENCE_ACTIVITY = 0.50;

    // 額外的 interference margin
    // 用來模擬未建模的干擾來源
    private static final double INTERFERENCE_MARGIN_DB = 2.0;

    // 避免數值異常
    private static final double MIN_SINR_DB = -20.0;
    private static final double MAX_SINR_DB = 35.0;

    // Keep the latest actual handover on the UE so polling cannot miss a one-tick event.
    static CellMeasurementDTO selectServingCell(UserEquipmentDTO ue, List<CellMeasurementDTO> measurements,
                                                double thresholdDb) {
        CellMeasurementDTO strongest = measurements.stream()
                .max(Comparator.comparingDouble(CellMeasurementDTO::getRsrpDbm)).orElseThrow();
        CellMeasurementDTO previous = measurements.stream()
                .filter(m -> Objects.equals(m.getRuId(), ue.getServingRuId()))
                .findFirst().orElse(null);
        CellMeasurementDTO serving = previous == null ? strongest : previous;
        if (previous != null && !Objects.equals(previous.getRuId(), strongest.getRuId())
                && strongest.getRsrpDbm() >= previous.getRsrpDbm() + thresholdDb) {
            serving = strongest;
        }
        if (ue.getServingRuId() != null && !Objects.equals(ue.getServingRuId(), serving.getRuId())) {
            ue.setHandoverTriggered(true);
            ue.setHandoverFromRuId(ue.getServingRuId());
            ue.setHandoverTargetRuId(serving.getRuId());
            ue.setHandoverRsrpDiffDb(previous == null ? null
                    : serving.getRsrpDbm() - previous.getRsrpDbm());
        }
        return serving;
    }

    private final TopologyService topologyService;   // ← 新增
    private final GnbProvisioningEngineService gnbProvisioningEngineService; // ← 1. 新增引擎欄位

    private final RadioRbPolicyService rbPolicy;
    private final UeThroughputService ueThroughput;

    public SimulatorService(TopologyService topologyService, GnbProvisioningEngineService gnbProvisioningEngine, RadioRbPolicyService rbPolicy, UeThroughputService ueThroughput) {  // ← 新增建構子
        this.topologyService = topologyService;
        this.rbPolicy = rbPolicy;
        this.ueThroughput = ueThroughput;
        this.gnbProvisioningEngineService = gnbProvisioningEngine;
    }

    // ══════════════════════════════════════════════════════════════════
    //  3GPP 38.214 Table 5.1.3.1-1：MCS Index 0~28 → {Qm, R×1024}
    // ══════════════════════════════════════════════════════════════════
    private static final int[][] MCS_TABLE = {
        {2, 120}, {2, 157}, {2, 193}, {2, 251}, {2, 308},  // 0-4  QPSK
        {2, 379}, {2, 449}, {2, 526}, {2, 602}, {2, 679},  // 5-9
        {4, 340}, {4, 378}, {4, 434}, {4, 490}, {4, 553},  // 10-14 16QAM
        {4, 616}, {4, 658},                                  // 15-16
        {6, 438}, {6, 466}, {6, 517}, {6, 567}, {6, 616},  // 17-21 64QAM
        {6, 666}, {6, 719}, {6, 772}, {6, 822}, {6, 873},  // 22-26
        {6, 910}, {6, 948},                                  // 27-28
    };
 
    // ══════════════════════════════════════════════════════════════════
    //  3GPP 38.104：PRB 數量表（FR1 + FR2）
    // ══════════════════════════════════════════════════════════════════
    private static final Map<String, Integer> PRB_TABLE;
    static {
        PRB_TABLE = new HashMap<>();
        // FR1 15kHz
        PRB_TABLE.put("5_15", 25);   PRB_TABLE.put("10_15", 52);  PRB_TABLE.put("15_15", 79);
        PRB_TABLE.put("20_15", 106); PRB_TABLE.put("25_15", 133); PRB_TABLE.put("30_15", 160);
        PRB_TABLE.put("35_15", 188); PRB_TABLE.put("40_15", 216); PRB_TABLE.put("45_15", 242);
        PRB_TABLE.put("50_15", 270);
        // FR1 30kHz
        PRB_TABLE.put("5_30", 11);   PRB_TABLE.put("10_30", 24);  PRB_TABLE.put("15_30", 38);
        PRB_TABLE.put("20_30", 51);  PRB_TABLE.put("25_30", 65);  PRB_TABLE.put("30_30", 78);
        PRB_TABLE.put("35_30", 92);  PRB_TABLE.put("40_30", 106); PRB_TABLE.put("45_30", 119);
        PRB_TABLE.put("50_30", 133); PRB_TABLE.put("60_30", 162); PRB_TABLE.put("70_30", 189);
        PRB_TABLE.put("80_30", 217); PRB_TABLE.put("90_30", 245); PRB_TABLE.put("100_30", 273);
        // FR1 60kHz
        PRB_TABLE.put("10_60", 11);  PRB_TABLE.put("15_60", 18);  PRB_TABLE.put("20_60", 24);
        PRB_TABLE.put("25_60", 31);  PRB_TABLE.put("30_60", 38);  PRB_TABLE.put("40_60", 51);
        PRB_TABLE.put("45_60", 58);  PRB_TABLE.put("50_60", 65);  PRB_TABLE.put("60_60", 79);
        PRB_TABLE.put("70_60", 93);  PRB_TABLE.put("80_60", 107); PRB_TABLE.put("90_60", 121);
        PRB_TABLE.put("100_60", 135);
        // FR2 60kHz
        PRB_TABLE.put("50_60_FR2", 66);  PRB_TABLE.put("100_60_FR2", 132); PRB_TABLE.put("200_60_FR2", 264);
        // FR2 120kHz
        PRB_TABLE.put("50_120", 32);  PRB_TABLE.put("100_120", 66);
        PRB_TABLE.put("200_120", 132); PRB_TABLE.put("400_120", 264);
    }
    // ══════════════════════════════════════════════════════════════════
    //  主計算流程
    // ══════════════════════════════════════════════════════════════════

    public Topology runSimulation(Topology inputTopology) {
        return runSimulation(inputTopology, null, true);
    }

    public Map<String, Number> coverageRadioConfig(Topology input) {
        double frequency = parseFrequencyToGhz(input.getMeta().getCarrier().getFrequency());
        int scs = getScsKhz(input);
        return Map.of("n_prb", lookupNPrb(getBandwidthMhz(input), scs, getFreqScsConfig(input).startsWith("FR2") || frequency >= 24.25),
                "scs_khz", scs, "noise_figure_db", getNoiseFigureDb(input), "tx_power_dbm", getTxPowerDbm(input));
    }

    public record RtLink(double channelGainDb, int pathCount) {}
    public record LinkKey(String ueId, String ruId) {}

    public Topology runSimulation(Topology inputTopology, Map<LinkKey, RtLink> rtLinks, boolean publish) {
        return calculateTopology(inputTopology, rtLinks, publish, true);
    }

    /** Stateless Digital Twin prediction: no policy read, publication, deployment or PM write. */
    public Topology predictTopology(Topology inputTopology) {
        return calculateTopology(inputTopology, null, false, false);
    }

    private Topology calculateTopology(Topology inputTopology, Map<LinkKey, RtLink> rtLinks, boolean publish, boolean applyControl) {
        List<RadioUnitDTO> ruList = inputTopology.getRuList();
        List<UserEquipmentDTO> ueList = inputTopology.getUeList();

        if (ruList == null || ruList.isEmpty()) {
            return inputTopology;
        }
        if (ueList == null) {
            ueList = new ArrayList<>();
        }

        // ====== 讀取基礎配置 ======
        String freqStr = inputTopology.getMeta().getCarrier().getFrequency();
        double carrierFreqGhz = parseFrequencyToGhz(freqStr);

        double cellBandwidthMhz = getBandwidthMhz(inputTopology);
        int scsKhz = getScsKhz(inputTopology);
        double noiseFigureDb = getNoiseFigureDb(inputTopology);
        String tddPattern = getTddPattern(inputTopology);
        double a3OffsetDb = getA3OffsetDb(inputTopology);
        double a3HysteresisDb = getA3HysteresisDb(inputTopology);

        //int prbCount = calculatePrbCount(cellBandwidthMhz, scsKhz);
        double totalCellTxPowerDbm = getTxPowerDbm(inputTopology);

        // ── [修正3] 從 meta 取得前端傳入的 MIMO / MCS / FR config ──
        int    mimoLayersDl  = getMimoLayersDl(inputTopology);   // 前端 mimo_layers_dl
        int    mimoLayersUl  = getMimoLayersUl(inputTopology);   // 前端 mimo_layers_ul
        int    mcsIndex      = getMcsIndex(inputTopology);       // 前端 mcs_index（或由 modulation 轉）
        String freqScsConfig = getFreqScsConfig(inputTopology);  // 前端 freq_scs_config
        double scalingFactor = getScalingFactor(inputTopology);  // 前端 scaling_factor
        int    caCount       = getCaCount(inputTopology);        // 前端 ca_count

        boolean isFR2 = freqScsConfig.startsWith("FR2") || carrierFreqGhz >= 24.25;
        // PRB 數（優先查 FR2 表）
        int nPrb = lookupNPrb(cellBandwidthMhz, scsKhz, isFR2);
 
        // 3GPP 38.306 Cell 峰值 Throughput
        double[] cellPeak = calcCellPeakThroughput(
            nPrb, scsKhz, mcsIndex, mimoLayersDl, mimoLayersUl,
            scalingFactor, caCount, tddPattern, isFR2
        );
        double cellDlPeakMbps = cellPeak[0];
        double cellUlPeakMbps = cellPeak[1];

        // ====== 初始化 RU 設定值：PLMN / PCI / ARFCN / Tx Power / TDD ======
        initializeRuStaticConfig(
                inputTopology,
                carrierFreqGhz,
                totalCellTxPowerDbm,
                cellBandwidthMhz,
                scsKhz,
                tddPattern
        );

        List<Edge> newEdges = new ArrayList<>();

        // ====== 每個 UE 計算 serving / neighbor / SINR / A3 HO ======
        for (UserEquipmentDTO ue : ueList) {
            // 初始化 cellMeasurements（避免 NullPointerException）
            if (ue.getCellMeasurements() == null) {
                ue.setCellMeasurements(new ArrayList<>());
            }
            List<CellMeasurementDTO> measurements = new ArrayList<>();

            // 先算所有 cell 的 path loss / RSRP
            for (RadioUnitDTO ru : ruList) {
                if (Boolean.FALSE.equals(ru.getEnabled()) || Boolean.FALSE.equals(ue.getActive())) continue;
                WallPropagation.Result wallLoss = WallPropagation.calculate(
                        ru.getPosition().getXM(), ru.getPosition().getYM(),
                        ue.getPosition().getXM(), ue.getPosition().getYM(),
                        inputTopology.getTopology() == null ? null : inputTopology.getTopology().getWalls());
                RtLink rt = rtLinks == null ? null : rtLinks.get(new LinkKey(ue.getUeId(), ru.getRuId()));
                if (rtLinks != null && rt == null) throw new IllegalArgumentException("Missing Sionna link for " + ue.getUeId() + "/" + ru.getRuId());
                if (rt != null && rt.pathCount() == 0) continue;
                double pathLossDb = calculate3GppPathLoss(ru, ue, parseFrequencyToGhz(ru.getFrequency())) + wallLoss.lossDb();
                if (rt != null) pathLossDb = -rt.channelGainDb();
                double txPowerDbm =
                        ru.getTxPowerDbm() != null
                                ? ru.getTxPowerDbm()
                                : totalCellTxPowerDbm;
                // 單一 PRB 功率 = 總發射功率 - 10log10(PRB數)
                // 注意：這裡是「每 RB」的簡化模型
                double rbTxPowerDbm = txPowerDbm - 10.0 * Math.log10(nPrb);

                double shadowFadingDb =
                        calculateShadowFading(ru, ue);

                double rsrpDbm = rbTxPowerDbm
                        - pathLossDb
                        + safeAntennaGain(ru)
                        + shadowFadingDb;

                CellMeasurementDTO m = new CellMeasurementDTO();
                m.setRuId(ru.getRuId());
                m.setPlmn(ru.getPlmn());
                m.setPci(ru.getPci());
                m.setArfcn(ru.getArfcn());
                m.setFrequency(ru.getFrequency());
                // Sionna gain already contains EM wall effects; never add fixed wall losses/shadow twice.
                if (rt != null) rsrpDbm = rbTxPowerDbm + rt.channelGainDb() + safeAntennaGain(ru);
                m.setPathLossDb(pathLossDb);
                m.setChannelGainDb(-pathLossDb);
                m.setPathCount(rt == null ? null : rt.pathCount());
                m.setWallCount(wallLoss.count());
                m.setWallLossDb(rt == null ? wallLoss.lossDb() : null);
                m.setRsrpDbm(rsrpDbm);
                m.setServing(false);
                m.setNeighbor(true);
                measurements.add(m);
            }
            if (measurements.isEmpty()) {
                ue.setCellMeasurements(measurements);
                ue.setServingRuId(null);
                ue.setCalculatedRsrp(null); ue.setCalculatedSinr(null);
                ue.setCqi(0); ue.setMcsIndex(null); ue.setSpectralEfficiency(0.0);
                continue;
            }

            CellMeasurementDTO serving = selectServingCell(
                    ue, measurements, a3OffsetDb + a3HysteresisDb);

            // noise floor：依照「單一 RB」帶寬計算
            double rbBandwidthHz = 12.0 * scsKhz * 1000.0;
            double noiseFloorDbm = calculateNoiseFloorDbm(rbBandwidthHz, noiseFigureDb);

            // 先把每個 cell 的 SINR 算出來
            for (CellMeasurementDTO target : measurements) {
                double signalW = dbmToWatt(target.getRsrpDbm());
                double interferenceW = measurements.stream()
                    .filter(m -> !m.getRuId().equals(target.getRuId()))
                    .filter(m -> Math.abs(RadioFrequency.parseMhz(m.getFrequency()) - RadioFrequency.parseMhz(target.getFrequency())) < 0.001)
                    .mapToDouble(m -> dbmToWatt(m.getRsrpDbm())* DEFAULT_INTERFERENCE_ACTIVITY)
                    .sum();
                //double interferenceW = 0.0;
                //for (CellMeasurementDTO other : measurements) {
                    //if (!other.getRuId().equals(target.getRuId())) {
                        //interferenceW += dbmToWatt(other.getRsrpDbm());
                    //}
                //}

                double noiseW = dbmToWatt(noiseFloorDbm);
                double rawSinrDb =
                    wattToDb(
                            signalW /
                            (interferenceW + noiseW)
                    );
                double sinrDb =
                        rawSinrDb - INTERFERENCE_MARGIN_DB;

                sinrDb = Math.max(
                        MIN_SINR_DB,
                        Math.min(MAX_SINR_DB, sinrDb)
                );
                target.setSinrDb(sinrDb);
            }

            // 標記 serving / neighbor
            for (CellMeasurementDTO m : measurements) {
                boolean isServing = m.getRuId().equals(serving.getRuId());
                m.setServing(isServing);
                m.setNeighbor(!isServing);
            }
            // 回填 UE

            ue.setCalculatedRsrp(serving.getRsrpDbm());
            ue.setCalculatedSinr(serving.getSinrDb());
            LinkAdaptation.Result link = LinkAdaptation.fromSinr(serving.getSinrDb());
            ue.setCqi(link.cqi());
            ue.setMcsIndex(link.mcsIndex());
            ue.setSpectralEfficiency(link.spectralEfficiency());
            ue.setCellMeasurements(measurements);
            ue.setServingRuId(serving.getRuId());

            // ====================== 新增：吞吐量與 RB 資源分配計算 ======================
            //calculateUePerformanceMetrics(ue, serving, cellBandwidthMhz, scsKhz, tddPattern, prbCount ,28);
            //////applyUePerformanceMetrics(ue, serving, cellDlPeakMbps, cellUlPeakMbps, nPrb);
            // Throughput / PRB 不在這裡逐 UE 計算。
            // 等所有 UE 完成 Serving Cell selection 後，
            // 再由 Cell Scheduler 統一分配。
            // ==========================================================================

            // 建立 serving edge
            Edge edge = new Edge();
            edge.setUe(ue.getUeId());
            edge.setServingRu(serving.getRuId());
            newEdges.add(edge);
        }
        // ============================================================
        // Cell Resource Scheduling
        //
        // 所有 UE 已完成：
        // RSRP / SINR / Serving RU / HO
        //
        // 現在才依 Serving RU(Cell) 統一分配 PRB / Throughput
        // ============================================================
        try {
            if (applyControl) rbPolicy.applyTopology(inputTopology, nPrb);
            ueThroughput.applyTopology(inputTopology);
        } catch (Exception e) {
            throw new IllegalStateException("UE RB／吞吐量計算失敗", e);
        }
        // ====== 更新 topology ======
        TopologyData topologyData = new TopologyData();
        topologyData.setNRu(ruList.size());
        topologyData.setNUe(ueList.size());
        topologyData.setEdgeList(newEdges);

        // ==================== 新增：存入 TopologyService ====================
        if (publish) topologyService.setCurrentTopology(inputTopology);
        // ================================================================
        // ==================== 🔥 新增：同步部署到 K8s 叢集 ====================
        //try {
            // 當前 inputTopology 內部的 RU 已經被 initializeRuStaticConfig 補滿了 PCI, PLMN 等參數
            //gnbProvisioningEngineService.deployTopology(inputTopology);
        //} catch (Exception e) {
            // 用 try-catch 包起來，避免 K8s 環境有問題時連帶導致模擬功能壞掉
            //System.err.println("🚨 K8s 自動部署失敗，但模擬計算仍正常回傳: " + e.getMessage());
            //e.printStackTrace();
        //}
        // ====================================================================
        topologyData.setWalls(inputTopology.getTopology() == null ? null : inputTopology.getTopology().getWalls());
        inputTopology.setTopology(topologyData);
        return inputTopology;
    }

    // ══════════════════════════════════════════════════════════════════
    //  [修正2] 3GPP TS 38.306 精確 Throughput 計算
    // ══════════════════════════════════════════════════════════════════
 
    /**
     * 計算整個 Cell 的 DL / UL 峰值 Throughput（38.306 公式）
     *
     * data_rate = 10⁻⁶ × J × v × Qm × f × Rmax × (N_PRB × 12 / Tμ) × (1 - OH) × TDD_ratio
     */
    private double[] calcCellPeakThroughput(int nPrb, int scsKhz, int mcsIdx,
                                            int mimosDl, int mimosUl,
                                            double f, int J,
                                            String tddPattern, boolean isFR2) {
        int    mu     = scsToMu(scsKhz);
        double tMu    = 1e-3 / (14.0 * Math.pow(2, mu));
        int[]  mcsRow = MCS_TABLE[Math.min(mcsIdx, 28)];
        int    qm     = mcsRow[0];
        double rmax   = mcsRow[1] / 1024.0;
 
        double ohDl = isFR2 ? 0.18 : 0.14;
        double ohUl = isFR2 ? 0.10 : 0.08;
 
        // [修正4] TDD ratio 含 S slot 0.7 DL 貢獻
        double dlRatio = calcTddDlRatio(tddPattern);
        double ulRatio = calcTddUlRatio(tddPattern);
 
        double base = J * f * (nPrb * 12.0 / tMu) * rmax * 1e-6;
        double dl   = base * qm * mimosDl * (1 - ohDl) * dlRatio;
        double ul   = base * qm * mimosUl * (1 - ohUl) * ulRatio;
 
        return new double[]{dl, ul};
    }
    
    /**
     * Cell-level Resource Scheduler
     *
     * 1 RU = 1 Cell
     *
     * 同一 Cell 的所有 UE 共用：
     * - DL Cell Peak Throughput
     * - UL Cell Peak Throughput
     * - PRB Pool
     *
     * 保證：
     * Σ UE DL Throughput <= Cell DL Capacity
     * Σ UE UL Throughput <= Cell UL Capacity
     */
    public static int configuredPrbCount(int bandwidthMhz, int scsKhz, boolean fr2) {
        return PRB_TABLE.getOrDefault(bandwidthMhz + "_" + scsKhz + (fr2 ? "_FR2" : ""), -1);
    }

    /**
     * Max-Min Fair Throughput Allocation
     *
     * capacityMbps:
     * Cell 可用總 Throughput
     *
     * downlink:
     * true  -> DL demand
     * false -> UL demand
     */
    private Map<UserEquipmentDTO, Double> maxMinAllocate(
            List<UserEquipmentDTO> users,
            double capacityMbps,
            boolean downlink) {

        Map<UserEquipmentDTO, Double> allocation =
                new LinkedHashMap<>();

        if (users == null ||
            users.isEmpty() ||
            capacityMbps <= 0) {

            return allocation;
        }

        for (UserEquipmentDTO ue : users) {
            allocation.put(ue, 0.0);
        }

        List<UserEquipmentDTO> remaining =
                new ArrayList<>(users);

        double remainingCapacity =
                capacityMbps;

        while (!remaining.isEmpty() &&
            remainingCapacity > 1e-9) {

            double fairShare =
                    remainingCapacity /
                    remaining.size();

            double allocatedThisRound =
                    0.0;

            List<UserEquipmentDTO> nextRound =
                    new ArrayList<>();

            for (UserEquipmentDTO ue : remaining) {

                if (ue.getTraffic() == null) {
                    continue;
                }

                double demand =
                        downlink
                        ? ue.getTraffic().getDlDemandMbps()
                        : ue.getTraffic().getUlDemandMbps();

                double alreadyAllocated =
                        allocation.getOrDefault(
                                ue,
                                0.0
                        );

                double remainingDemand =
                        Math.max(
                                0.0,
                                demand - alreadyAllocated
                        );

                double amount =
                        Math.min(
                                fairShare,
                                remainingDemand
                        );

                allocation.put(
                        ue,
                        alreadyAllocated + amount
                );

                allocatedThisRound += amount;

                if (remainingDemand - amount > 1e-9) {
                    nextRound.add(ue);
                }
            }

            remainingCapacity -=
                    allocatedThisRound;

            if (allocatedThisRound <= 1e-9) {
                break;
            }

            remaining =
                    nextRound;
        }

        return allocation;
    }
    private double round2(double value) {
        return Math.round(value * 100.0) / 100.0;
    }
     /**
     * 把 Cell 峰值分配給 UE，依照 UE 需求計算實際速率和 RB 使用率
     */
    private void applyUePerformanceMetrics(UserEquipmentDTO ue,
                                           CellMeasurementDTO serving,
                                           double cellDlPeakMbps,
                                           double cellUlPeakMbps,
                                           int nPrb) {
        if (ue == null || serving == null) return;
        if (ue.getTraffic() == null) return;
 
        double dlDemand = ue.getTraffic().getDlDemandMbps();
        double ulDemand = ue.getTraffic().getUlDemandMbps();
 
        // 每個 PRB 能提供的速率
        double dlPerPrb = cellDlPeakMbps / Math.max(1, nPrb);
        double ulPerPrb = cellUlPeakMbps / Math.max(1, nPrb);
 
        // 需要的 PRB 數
        int neededDlPrb = (int) Math.ceil(dlDemand / Math.max(dlPerPrb, 1e-9));
        int neededUlPrb = (int) Math.ceil(ulDemand / Math.max(ulPerPrb, 1e-9));
        neededDlPrb = Math.min(neededDlPrb, nPrb);
        neededUlPrb = Math.min(neededUlPrb, nPrb);
 
        // 實際可達速率（受需求與 Cell 容量雙重限制）
        double actualDl = Math.min(dlDemand, neededDlPrb * dlPerPrb);
        double actualUl = Math.min(ulDemand, neededUlPrb * ulPerPrb);
 
        // RB 使用率
        double rbUtilDl = Math.min(100.0, neededDlPrb * 100.0 / nPrb);
        double rbUtilUl = Math.min(100.0, neededUlPrb * 100.0 / nPrb);
 
        ue.setDlThroughput(Math.round(actualDl  * 10) / 10.0);
        ue.setUlThroughput(Math.round(actualUl  * 10) / 10.0);
        ue.setRbUtilDl   (Math.round(rbUtilDl   * 10) / 10.0);
        ue.setRbUtilUl   (Math.round(rbUtilUl   * 10) / 10.0);
        ue.setRbStart    (0);
        ue.setRbWidth    (neededDlPrb);
    }   

    // ══════════════════════════════════════════════════════════════════
    //  [修正4] TDD DL / UL Ratio（含 S slot 貢獻）
    // ══════════════════════════════════════════════════════════════════
 
    private double calcTddDlRatio(String tddPattern) {
        if (tddPattern == null || tddPattern.isBlank()) return 0.75;
        String p = tddPattern.trim().toUpperCase();
        int d = 0, s = 0, total = p.length();
        for (char c : p.toCharArray()) {
            if (c == 'D') d++;
            else if (c == 'S') s++;
        }
        // S slot 中 DL symbols 約 74.28%（Vendor Advanced Format:32，10DL+2G+2UL / 14）
        return total > 0 ? (d + s * 0.7428) / total : 0.75;
    }
 
    private double calcTddUlRatio(String tddPattern) {
        if (tddPattern == null || tddPattern.isBlank()) return 0.25;
        String p = tddPattern.trim().toUpperCase();
        int u = 0, s = 0, total = p.length();
        for (char c : p.toCharArray()) {
            if (c == 'U') u++;
            else if (c == 'S') s++;
        }
        return total > 0 ? (u + s * 0.2572) / total : 0.25;
    }
 
    // ══════════════════════════════════════════════════════════════════
    //  PRB 查表（FR1 / FR2）
    // ══════════════════════════════════════════════════════════════════
 
    private int lookupNPrb(double bwMhz, int scsKhz, boolean isFR2) {
        if (isFR2) {
            String fr2Key = (int) bwMhz + "_" + scsKhz + "_FR2";
            if (PRB_TABLE.containsKey(fr2Key)) return PRB_TABLE.get(fr2Key);
        }
        String key = (int) bwMhz + "_" + scsKhz;
        if (PRB_TABLE.containsKey(key)) return PRB_TABLE.get(key);
        // fallback
        double rbBwKhz   = 12.0 * scsKhz;
        double usableKhz = bwMhz * 1000.0 * 0.9;
        return Math.max(1, (int) Math.floor(usableKhz / rbBwKhz));
    }

    private int scsToMu(int scsKhz) {
        return switch (scsKhz) {
            case 15  -> 0;
            case 30  -> 1;
            case 60  -> 2;
            case 120 -> 3;
            default  -> 1;
        };
    }

    // ══════════════════════════════════════════════════════════════════
    //  [修正3] 從 meta 取得前端傳入的新參數
    // ══════════════════════════════════════════════════════════════════
 
    private int getMimoLayersDl(Topology t) {
        if (t.getMeta() != null && t.getMeta().getMimoLayersDl() != null)
            return t.getMeta().getMimoLayersDl();
        return 4;
    }
 
    private int getMimoLayersUl(Topology t) {
        if (t.getMeta() != null && t.getMeta().getMimoLayersUl() != null)
            return t.getMeta().getMimoLayersUl();
        return 2;
    }
 
    /**
     * [修正5] 優先用前端明確傳入的 mcs_index；
     * 若沒有，則從 modulation 字串轉換（與前端 calculatePeakThroughput 一致）
     */
    private int getMcsIndex(Topology t) {
        if (t.getMeta() == null) return 28;
        if (t.getMeta().getMcsIndex() != null) return t.getMeta().getMcsIndex();
        // 從 modulation 轉換（對齊前端邏輯）
        String mod = t.getMeta().getModulation();
        if (mod == null) return 28;
        return switch (mod.toUpperCase()) {
            case "QPSK"   -> 9;   // MCS9  QPSK   Qm=2  R=679/1024
            case "16QAM"  -> 16;  // MCS16 16QAM  Qm=4  R=616/1024
            case "64QAM"  -> 22;  // MCS22 64QAM  Qm=6  R=666/1024（前端用926→但38.214 MCS22=666）
            case "256QAM" -> 28;  // MCS28 64QAM  Qm=6  R=948/1024（38.214 Table最高是64QAM MCS28）
            default       -> 28;
        };
    }

    private String getFreqScsConfig(Topology t) {
        if (t.getMeta() != null && t.getMeta().getFreqScsConfig() != null)
            return t.getMeta().getFreqScsConfig();
        return "FR1_30";
    }
 
    private double getScalingFactor(Topology t) {
        if (t.getMeta() != null && t.getMeta().getScalingFactor() != null)
            return t.getMeta().getScalingFactor();
        return 1.0;
    }
 
    private int getCaCount(Topology t) {
        if (t.getMeta() != null && t.getMeta().getCaCount() != null)
            return t.getMeta().getCaCount();
        return 1;
    }



    private void initializeRuStaticConfig(
            Topology topology,
            double carrierFreqGhz,
            double totalTxPowerDbm,
            double bandwidthMhz,
            int scsKhz,
            String tddPattern) {

        String plmn = getPlmn(topology);
        //int arfcn = calculateNrarfcn(carrierFreqGhz);

        List<RadioUnitDTO> ruList = topology.getRuList();
        for (int i = 0; i < ruList.size(); i++) {
            RadioUnitDTO ru = ruList.get(i);

            if (ru.getFrequency() == null || ru.getFrequency().isBlank()) {
                ru.setFrequency(carrierFreqGhz * 1000.0 + " MHz");
            }

            // PLMN：通常是設定值，不是算出來的
            if (ru.getPlmn() == null || ru.getPlmn().isBlank()) {
                ru.setPlmn(plmn);
            }

            // PCI：通常是規劃值，這裡先用簡單分配避免重複
            if (ru.getPci() == null) {
                ru.setPci((i * 3) % 1008);
            }

            // Frequency is authoritative; derive the nearest NR global raster channel.
            ru.setArfcn(RadioFrequency.toArfcn(parseFrequencyToGhz(ru.getFrequency()) * 1000.0));

            // Tx Power：若未設定，沿用 topology 的設定值
            if (ru.getTxPowerDbm() == null) {
                ru.setTxPowerDbm(totalTxPowerDbm);
            }

            // 帶寬 / SCS / TDD
            if (ru.getBandwidthMhz() == null) {
                ru.setBandwidthMhz(bandwidthMhz);
            }
            if (ru.getScsKhz() == null) {
                ru.setScsKhz(scsKhz);
            }
            if (ru.getTddPattern() == null || ru.getTddPattern().isBlank()) {
                ru.setTddPattern(tddPattern);
            }
        }
    }

    private double calculate3GppPathLoss(RadioUnitDTO ru, UserEquipmentDTO ue, double freqGhz) {
        double dx = ru.getPosition().getXM() - ue.getPosition().getXM();
        double dy = ru.getPosition().getYM() - ue.getPosition().getYM();

        double ruHeight = ru.getPosition().getHeightM() > 0 ? ru.getPosition().getHeightM() : 10.0;
        Double configuredHeight = ue.getPosition().getHeightM();
        double ueHeight = configuredHeight != null && Double.isFinite(configuredHeight) && configuredHeight > 0
                ? configuredHeight : DEFAULT_UE_HEIGHT_M;
        double dz = ruHeight - ueHeight;

        double d3d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        d3d = Math.max(d3d, 10.0);

        // 簡化版 3GPP UMi-NLOS
        return 35.3 * Math.log10(d3d)
                + 22.4
                + 21.3 * Math.log10(freqGhz)
                - 0.3 * (ueHeight - 1.5);
    }

    private double calculateNoiseFloorDbm(double bandwidthHz, double noiseFigureDb) {
        return THERMAL_NOISE_DENSITY_DBM_PER_HZ
                + 10.0 * Math.log10(bandwidthHz)
                + noiseFigureDb;
    }
    private double calculateShadowFading(
            RadioUnitDTO ru,
            UserEquipmentDTO ue) {

        if (SHADOW_FADING_STD_DB <= 0) {
            return 0.0;
        }

        // 使用固定 seed，避免每次 simulation 結果完全亂跳
        String key =
                String.valueOf(ru.getRuId())
                + "_"
                + String.valueOf(ue.getUeId());

        long seed = key.hashCode();

        Random random = new Random(seed);

        return random.nextGaussian() * SHADOW_FADING_STD_DB;
    }
    private double dbmToWatt(double dbm) {
        return Math.pow(10.0, (dbm - 30.0) / 10.0);
    }

    private double wattToDb(double ratio) {
        return 10.0 * Math.log10(ratio);
    }

    private double safeAntennaGain(RadioUnitDTO ru) {
        if (ru.getAntenna() == null || ru.getAntenna().getGainDbi() == null) {
            return 0.0;
        }
        return ru.getAntenna().getGainDbi();
    }

    private double parseFrequencyToGhz(String frequency) {
        if (frequency == null || frequency.isBlank()) {
            throw new IllegalArgumentException("frequency 不能為空");
        }

        String f = frequency.trim().toLowerCase(Locale.ROOT);

        Matcher matcher = Pattern.compile("([0-9]+(?:\\.[0-9]+)?)\\s*(ghz|mhz)?")
                .matcher(f);

        if (!matcher.find()) {
            throw new IllegalArgumentException("無法解析頻率: " + frequency);
        }

        double value = Double.parseDouble(matcher.group(1));
        String unit = matcher.group(2);

        if (unit == null || unit.equals("ghz")) {
            return value;
        }
        if (unit.equals("mhz")) {
            return value / 1000.0;
        }

        return value;
    }


    private int getPrbCount(double bandwidthMhz, int scsKhz) {
        String key = (int)bandwidthMhz + "_" + scsKhz;
        return PRB_TABLE.getOrDefault(key, 273); // 預設 100MHz 30kHz
    }

    private double getSpectralEfficiencyFromMcs(int mcs, boolean is256QamSupported) {
        // 簡化版 MCS → Spectral Efficiency (bits/symbol)
        if (mcs <= 4) return 0.2344;      // QPSK
        if (mcs <= 10) return 0.6016;     // 16QAM
        if (mcs <= 16) return 1.3262;     // 64QAM
        if (mcs <= 25) return 2.5703;     // 64QAM higher
        if (mcs <= 27) return 3.9023;     // 256QAM
        return 5.5547;                    // 高階
    }



    //private int calculateNrarfcn(double frequencyGhz) {
        // 簡化估算：適合你目前做模擬配置使用
        // 若你已知 band，建議直接由 band table 給值
        //double frequencyMhz = frequencyGhz * 1000.0;

        // n78 常見區間大約 3300~3800 MHz
        //if (frequencyMhz >= 3300.0 && frequencyMhz <= 3800.0) {
            // 粗略線性 mapping，足夠做 simulator config
            //return (int) Math.round((frequencyMhz - 3300.0) * 5.0 + 620000);
        //}

        // generic fallback
        //return (int) Math.round((frequencyMhz - 3000.0) * 66.6667 + 600000);
    //}

    private double getTxPowerDbm(Topology topology) {
        if (topology.getMeta() != null && topology.getMeta().getTxPowerDbm() != null) {
            return topology.getMeta().getTxPowerDbm();
        }
        return 46.0;
    }

    private double getBandwidthMhz(Topology topology) {

        if (topology.getMeta() != null
            && topology.getMeta().getCarrier() != null
            && topology.getMeta().getCarrier().getBandwidth() != null) {

            String bw =
                topology.getMeta()
                        .getCarrier()
                        .getBandwidth();

            return parseBandwidthToMhz(bw);
        }

        return 100.0;
    }
    private double parseBandwidthToMhz(String bandwidth) {

        if (bandwidth == null || bandwidth.isBlank()) {
            return 100.0;
        }

        String bw = bandwidth.trim().toLowerCase(Locale.ROOT);

        Matcher matcher = Pattern.compile(
            "([0-9]+(?:\\.[0-9]+)?)\\s*(mhz|ghz)?")
            .matcher(bw);

        if (!matcher.find()) {
            throw new IllegalArgumentException(
                "無法解析 bandwidth: " + bandwidth);
        }

        double value =
             Double.parseDouble(matcher.group(1));

        String unit = matcher.group(2);

        if (unit == null || unit.equals("mhz")) {
            return value;
        }

        if (unit.equals("ghz")) {
            return value * 1000.0;
        }

        return value;
    }


    private int getScsKhz(Topology topology) {

        if (topology.getMeta() != null
            && topology.getMeta().getCarrier() != null
            && topology.getMeta()
            .getCarrier()
            .getScsKhz() != null) {

            return topology.getMeta()
                .getCarrier()
                .getScsKhz();
        }

        return 30;
    }

    private double getNoiseFigureDb(Topology topology) {
        if (topology.getMeta() != null && topology.getMeta().getNoiseFigureDb() != null) {
            return topology.getMeta().getNoiseFigureDb();
        }
        return DEFAULT_NOISE_FIGURE_DB;
    }

    private String getTddPattern(Topology topology) {

        if (topology.getMeta() != null
            && topology.getMeta().getCarrier() != null
            && topology.getMeta()
            .getCarrier()
            .getTddPattern() != null
            && !topology.getMeta()
            .getCarrier()
            .getTddPattern()
            .isBlank()) {

            return topology.getMeta()
                .getCarrier()
                .getTddPattern()
                .trim()
                .toUpperCase(Locale.ROOT);
        }

        return "DDDSU";
    }

    private double getA3OffsetDb(Topology topology) {
        if (topology.getMeta() != null && topology.getMeta().getA3OffsetDb() != null) {
            return topology.getMeta().getA3OffsetDb();
        }
        return DEFAULT_A3_OFFSET_DB;
    }

    private double getA3HysteresisDb(Topology topology) {
        if (topology.getMeta() != null && topology.getMeta().getA3HysteresisDb() != null) {
            return topology.getMeta().getA3HysteresisDb();
        }
        return DEFAULT_A3_HYSTERESIS_DB;
    }

    private String getPlmn(Topology topology) {
        if (topology.getMeta() != null
                && topology.getMeta().getPlmn() != null
                && !topology.getMeta().getPlmn().isBlank()) {
            return topology.getMeta().getPlmn().trim();
        }
        return "99966";
    }
    private Integer getArfcn(Topology topology) {
        if (topology.getMeta() != null
                && topology.getMeta().getCarrier() != null
                && topology.getMeta().getCarrier().getArfcn() != null) {
            
            // 如果 Carrier 裡面的 arfcn 是 Integer
            return topology.getMeta().getCarrier().getArfcn();
            
            // 💡 如果 Carrier 裡面的 arfcn 是 String，請改用下面這行進行轉換：
            // return Integer.parseInt(topology.getMeta().getCarrier().getArfcn().trim());
        }
        return 620000; // 預設 ARFCN 整數值（例如 n78 頻段）
    }
    /**
     * 計算 UE 的 DL/UL Throughput、RB Utilization 與資源分配
     */
    private void calculateUePerformanceMetrics(UserEquipmentDTO ue, 
                                               CellMeasurementDTO servingCell,
                                               double bandwidthMhz, 
                                               int scsKhz,
                                               String tddPattern,
                                               int mcsIndex,
                                               int totalPrbCount) {
        if (ue == null || servingCell == null) return;      

        int prbCount = getPrbCount(bandwidthMhz, scsKhz);
        double se = getSpectralEfficiencyFromMcs(mcsIndex, true); // Spectral Efficiency
        double tddDlRatio = getTddDlRatio(tddPattern);
    
        double overhead = 0.14; // 控制通道開銷 (3GPP 38.306 建議值)          
        
        
        double sinrDb = servingCell.getSinrDb() != null ? servingCell.getSinrDb() : 0.0;
        double dlDemandMbps = ue.getTraffic() != null ? ue.getTraffic().getDlDemandMbps() : 50.0;
        double ulDemandMbps = ue.getTraffic() != null ? ue.getTraffic().getUlDemandMbps() : 10.0;

        // 1. 根據 SINR 估計 Spectral Efficiency (bits/s/Hz)
        double spectralEfficiency = getSpectralEfficiencyFromSinr(sinrDb);

        // 2. TDD 比例
        double dlRatio = getTddDlRatio(tddPattern);   // DDDSU ≈ 0.8
        double ulRatio = 1.0 - dlRatio;

        // 3. 計算 Throughput (Mbps)
        double theoreticalDlMbps = bandwidthMhz * spectralEfficiency * dlRatio * 0.85; // 85% 效率 (overhead)
        double theoreticalUlMbps = bandwidthMhz * spectralEfficiency * ulRatio * 0.80;

        double dlThroughput = prbCount * 12 * 14 * (1000.0 / (10 * Math.pow(2, scsKhz == 15 ? 0 : scsKhz == 30 ? 1 : 2))) 
                        * 1.0 /* MIMO layers */ 
                        * se * (1 - overhead) * tddDlRatio / 1000.0;
        double ulThroughput = dlThroughput * 0.4 * (1 - tddDlRatio) / tddDlRatio;
        // 5. RB 資源分配 (簡化連續分配)// RB Utilization (根據業務需求)
        double requiredDlRb = (ue.getTraffic().getDlDemandMbps() / dlThroughput) * prbCount;
        double requiredUlRb = (ue.getTraffic().getUlDemandMbps() / ulThroughput) * prbCount;

        // 4. RB Utilization 計算
        double dlRbUtil = (dlDemandMbps / Math.max(1.0, theoreticalDlMbps)) * 100.0;
        double ulRbUtil = (ulDemandMbps / Math.max(1.0, theoreticalUlMbps)) * 100.0;
        
        double rbUtilDl = Math.min(100.0, (requiredDlRb / prbCount) * 100);
        double rbUtilUl = Math.min(100.0, (requiredUlRb / prbCount) * 100);
        //dlRbUtil = Math.min(98.0, Math.max(0.0, dlRbUtil));
        //ulRbUtil = Math.min(95.0, Math.max(0.0, ulRbUtil));



        int rbStart = 0;                    // 從最低 RB 開始分配
        int rbWidth = (int) Math.ceil(requiredDlRb);
        //int rbWidthDl = Math.min(requiredDlRb, totalPrbCount);
        //int rbWidthUl = Math.min(requiredUlRb, (int)(totalPrbCount * 0.3)); // UL 通常分配較少
        // 寫回 UE
        ue.setDlThroughput(Math.round(dlThroughput * 10) / 10.0);
        ue.setUlThroughput(Math.round(ulThroughput * 10) / 10.0);
        ue.setRbUtilDl(Math.round(rbUtilDl * 10) / 10.0);
        ue.setRbUtilUl(Math.round(rbUtilUl * 10) / 10.0);
        ue.setRbStart(rbStart);
        ue.setRbWidth(rbWidth);
        // 回填到 UE
        //ue.setDlThroughput(dlThroughput);
        //ue.setUlThroughput(ulThroughput);
        //ue.setRbUtilDl(dlRbUtil);
        //ue.setRbUtilUl(ulRbUtil);
        //ue.setRbStart(rbStart);
        //ue.setRbWidth(rbWidthDl);           // 先以 DL 為主顯示
    }

    /**
     * SINR → Spectral Efficiency 對應表 (較合理近似)
     */
    private double getSpectralEfficiencyFromSinr(double sinrDb) {
        if (sinrDb < -5) return 0.3;
        if (sinrDb < 0) return 0.8;
        if (sinrDb < 5) return 1.5;
        if (sinrDb < 10) return 2.8;
        if (sinrDb < 15) return 4.2;
        if (sinrDb < 20) return 5.8;
        if (sinrDb < 25) return 7.2;
        return 8.5; // 高 SINR 上限
    }

    /**
     * 根據 TDD Pattern 計算 DL 比例
     */
    private double getTddDlRatio(String tddPattern) {
        if (tddPattern == null) return 0.75; 
        int d = (int) tddPattern.chars().filter(c -> c == 'D').count();
        int total = tddPattern.length();
        return total > 0 ? (double) d / total : 0.75;
    }
}
