export const QUALITY_LEVELS = ['Excellent', 'Good', 'Fair', 'Poor'];
export const QUALITY_COLORS = ['#80e1b7', '#75dded', '#ffd28d', '#ff9c9c'];
const rsrpLabels = ['Excellent ≥ -80', 'Good -90~-80', 'Fair -100~-90', 'Poor < -100'];
const sinrLabels = ['Excellent ≥ 20', 'Good 13~20', 'Fair 0~13', 'Poor < 0'];
const numeric = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
const grade = (value, thresholds) => {
  const index = thresholds.findIndex(threshold => value >= threshold);
  return index < 0 ? 3 : index;
};

export function buildQualityDistribution(ues) {
  const qualityCounts = QUALITY_LEVELS.map(level => ({ level, rsrp: 0, sinr: 0 }));
  const qualityPoints = [];
  for (const ue of ues) {
    const rsrp = numeric(ue.calculatedRsrp);
    const sinr = numeric(ue.calculatedSinr);
    if (rsrp !== null) qualityCounts[grade(rsrp, [-80, -90, -100])].rsrp++;
    if (sinr !== null) qualityCounts[grade(sinr, [20, 13, 0])].sinr++;
    if (rsrp !== null && sinr !== null) qualityPoints.push({
      key: ue.uniqueId || `${ue.sceneId}:${ue.id}`, sceneId: ue.sceneId, ueId: ue.id,
      ruId: ue.servingRuId, rsrp, sinr, quality: grade(sinr, [20, 13, 0]),
    });
  }
  return { qualityCounts, qualityPoints,
    rsrpDistribution: Object.fromEntries(rsrpLabels.map((label, index) => [label, qualityCounts[index].rsrp])),
    sinrDistribution: Object.fromEntries(sinrLabels.map((label, index) => [label, qualityCounts[index].sinr])),
  };
}
