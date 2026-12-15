// src/pages/TopologyBuilder/utils/nrCalculator.js
// 純計算函式，無 React 依賴，可單獨寫測試
import { THREEGPP_BW_MAP } from '../constants';

const MCS_MAP = {
  QPSK:    { qm: 2, codeRate: 679 / 1024, displayMcs: "9 (QPSK 最高效率)"    },
  "16QAM": { qm: 4, codeRate: 616 / 1024, displayMcs: "16 (16QAM 最高效率)"  },
  "64QAM": { qm: 6, codeRate: 926 / 1024, displayMcs: "22 (64QAM 最高效率)"  },
  "256QAM":{ qm: 8, codeRate: 948 / 1024, displayMcs: "28 (256QAM 最高效率)" },
};
const MCS_INDEX_MAP = { QPSK: 9, "16QAM": 16, "64QAM": 22, "256QAM": 28 };
const SCS_MAP = { FR1_15: 15, FR1_30: 30, FR1_60: 60, FR2_60: 60, FR2_120: 120 };

export function calculatePeakThroughput(scene) {
  const configKey  = scene.freq_scs_config || "FR1_30";
  const currentBw  = scene.bandwidth || "100 MHz";
  const scs        = SCS_MAP[configKey] || 30;
  const availableBws = THREEGPP_BW_MAP[configKey] || [];
  const matchedBw    = availableBws.find(b => b.value === currentBw)
                    || availableBws[availableBws.length - 1];
  const prbCount = matchedBw?.prb ?? 273;
  const mu   = scs === 15 ? 0 : scs === 30 ? 1 : scs === 60 ? 2 : 3;
  const tsMu = 1e-3 / (14 * Math.pow(2, mu));
  const f    = parseFloat(scene.scaling_factor) || 1.0;
  const J    = parseInt(scene.ca_count) || 1;
  const { qm, codeRate, displayMcs } = MCS_MAP[scene.modulation] || MCS_MAP["256QAM"];
  const dlOverhead = configKey.startsWith("FR1") ? 0.14 : 0.18;
  const ulOverhead = configKey.startsWith("FR1") ? 0.08 : 0.10;
  const tdd      = scene.tdd_pattern || "DDDSU";
  const dCount   = (tdd.match(/D/g) || []).length;
  const sCount   = (tdd.match(/S/g) || []).length;
  const uCount   = (tdd.match(/U/g) || []).length;
  const totalSym = tdd.length || 1;
  const dlRatio  = (dCount + sCount * 0.7428) / totalSym;
  const ulRatio  = (uCount + sCount * 0.2572) / totalSym;
  const calcRate = (mimo, overhead, ratio) => {
    const rateBps = J * f * mimo * qm * codeRate * ((prbCount * 12) / tsMu) * (1 - overhead);
    return (rateBps * 1e-6 * ratio).toFixed(1);
  };
  return {
    dl: calcRate(scene.mimo_dl || 4, dlOverhead, dlRatio),
    ul: calcRate(scene.mimo_ul || 2, ulOverhead, ulRatio),
    currentPrb: prbCount,
    mcs:        displayMcs,
    efficiency: (qm * codeRate).toFixed(2),
    dlRatio:    dlRatio.toFixed(4),
    ulRatio:    ulRatio.toFixed(4),
  };
}

export function buildTopologyJson(scene, rus, ues, walls = [], sceneName = "", sceneId) {
  const scsKhz   = SCS_MAP[scene.freq_scs_config] || 30;
  const mcsIndex = MCS_INDEX_MAP[scene.modulation] ?? 28;
  const name     = sceneName || scene.name || scene.label || "default";
  return {
    propagation_model: scene.propagation_model || '3gpp',
    scene_name: name,
    scene_id: sceneId,
    meta: {
      generated_at: new Date().toISOString(),
      scene_name:   name,
      scenario:     scene.label,
      environment:  scene.env,
      area:         { width_m: scene.area_w, height_m: scene.area_h },
      carrier: {
        frequency:   scene.freq,
        bandwidth:   scene.bandwidth,
        tdd_pattern: scene.tdd_pattern,
        scs_khz:     scsKhz,
      },
      freq_scs_config: scene.freq_scs_config,
      mimo_layers_dl:  scene.mimo_dl || 4,
      mimo_layers_ul:  scene.mimo_ul || 2,
      modulation:      scene.modulation || "256QAM",
      mcs_index:       mcsIndex,
      ca_count:        parseInt(scene.ca_count)        || 1,
      scaling_factor:  parseFloat(scene.scaling_factor) || 1.0,
      tx_power_dbm:    scene.tx_power,
    },
    ru_list: rus.map(ru => ({
      ru_id:         ru.id,
      enabled:       ru.enabled !== false,
      position:      { x_m: ru.x, y_m: ru.y, height_m: ru.height },
      antenna:       { pattern: ru.antenna_pattern || 'tr38901', azimuth_deg: ru.azimuth, tilt_deg: ru.tilt, gain_dbi: ru.ant_gain },
      // ===== gNB =====
      gnb_id: Number(ru.gnb_id),

      // ===== Cell =====
      cell_id: ru.cell_id != null
        ? Number(ru.cell_id)
        : null,

      nci: ru.nci != null
        ? Number(ru.nci)
        : null,
      pci: Number(ru.pci),
      // ===== Radio =====
      frequency: ru.frequency ?? ru.Frequency ?? scene.freq,
      arfcn: ru.arfcn == null ? undefined : Number(ru.arfcn),
      plmn: ru.plmn || "99966",

      tx_power_dbm: Number(ru.tx_power),
      bandwidth_mhz: Number(ru.bandwidth_mhz),
      scs_khz: Number(ru.scs_khz),
      tdd_pattern: ru.tdd_pattern,
    })),
    ue_list: ues.map(ue => ({
      ue_id:    ue.id,
      serving_ru_id: ue.servingRuId,
      handover_triggered: ue.handoverTriggered,
      handover_from_ru_id: ue.handoverFromRuId,
      handover_target_ru_id: ue.handoverTargetRuId,
      handover_rsrp_diff_db: ue.handoverRsrpDiffDb,
      position: { x_m: ue.x, y_m: ue.y, height_m: ue.height ?? 1.5 },
      mobility: { speed_kmh: ue.speed },
      traffic:  { dl_demand_mbps: ue.dl_demand, ul_demand_mbps: ue.ul_demand },
    })),
    topology: {
      n_ru:      rus.length,
      n_ue:      ues.length,
      walls:     walls.map(w => ({ x1_m: w.x1, y1_m: w.y1, x2_m: w.x2, y2_m: w.y2, material: w.material, height_m: w.height ?? 3, thickness_m: w.thickness ?? 0.2 })),
      edge_list: ues.map(ue => {
        const ru = rus.reduce((best, r) =>
          Math.hypot(r.x - ue.x, r.y - ue.y) <
          Math.hypot(best.x - ue.x, best.y - ue.y) ? r : best, rus[0]);
        return { ue: ue.id, serving_ru: ru?.id };
      }),
    },
  };
}

export function normalizeUeFromApi(apiUe) {
  const rawM = apiUe.cellMeasurements || apiUe.cell_measurements || [];
  return {
    cell_measurements: rawM.map(m => ({
      ru_id:        m.ruId        || m.ru_id,
      frequency:    m.frequency   ?? m.Frequency,
      pci:          m.pci,
      arfcn:        m.arfcn,
      plmn:         m.plmn,
      rsrp_dbm:     m.rsrpDbm    ?? m.rsrp_dbm,
      sinr_db:      m.sinrDb     ?? m.sinr_db,
      path_loss_db: m.pathLossDb ?? m.path_loss_db,
      channel_gain_db: m.channelGainDb ?? m.channel_gain_db,
      path_count: m.pathCount ?? m.path_count,
      wall_count: m.wallCount ?? m.wall_count,
      wall_loss_db: m.wallLossDb ?? m.wall_loss_db,
      serving:      m.serving,
      neighbor:     m.neighbor,
    })),
    dlThroughput:       apiUe.dlThroughput      ?? apiUe.dl_throughput,
    ulThroughput:       apiUe.ulThroughput      ?? apiUe.ul_throughput,
    rbUtilDl:           apiUe.rbUtilDl          ?? apiUe.rb_util_dl,
    rbUtilUl:           apiUe.rbUtilUl          ?? apiUe.rb_util_ul,
    rbStart:            apiUe.rbStart            ?? apiUe.rb_start,
    rbWidth:            apiUe.rbWidth            ?? apiUe.rb_width,
    rbStartUl:          apiUe.rbStartUl          ?? apiUe.rb_start_ul,
    rbWidthUl:          apiUe.rbWidthUl          ?? apiUe.rb_width_ul,
    rbControlled:       apiUe.rbControlled       ?? apiUe.rb_controlled,
    requiredPrbsDl:     apiUe.requiredPrbsDl     ?? apiUe.required_prbs_dl,
    requiredPrbsUl:     apiUe.requiredPrbsUl     ?? apiUe.required_prbs_ul,
    rbCongested:        apiUe.rbCongested        ?? apiUe.rb_congested,
    servingRuId:        apiUe.servingRuId        ?? apiUe.serving_ru_id,
    calculatedRsrp:     apiUe.calculatedRsrp     ?? apiUe.calculated_rsrp,
    calculatedSinr:     apiUe.calculatedSinr     ?? apiUe.calculated_sinr,
    cqi:                apiUe.cqi,
    mcsIndex:           apiUe.mcsIndex           ?? apiUe.mcs_index,
    spectralEfficiency: apiUe.spectralEfficiency ?? apiUe.spectral_efficiency,
    handoverFromRuId: apiUe.handoverFromRuId ?? apiUe.handover_from_ru_id,
    handoverRsrpDiffDb: apiUe.handoverRsrpDiffDb ?? apiUe.handover_rsrp_diff_db,
    handoverTriggered:  apiUe.handoverTriggered  ?? apiUe.handover_triggered,
    handoverTargetRuId: apiUe.handoverTargetRuId ?? apiUe.handover_target_ru_id,
  };
}
