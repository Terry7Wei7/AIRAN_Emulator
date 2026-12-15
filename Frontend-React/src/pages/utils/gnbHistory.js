export const HISTORY_WINDOW_MS = 5 * 60 * 1000;

export function appendGnbHistory(history, timestamp, gnbs) {
  const sample = { timestamp, gnbs: gnbs.map(({ key, sceneId, gnbId, ueCount, dlThroughput, ulThroughput, avgSinr }) => (
    { key, sceneId, gnbId, ueCount, dlThroughput, ulThroughput, avgSinr }
  )) };
  return [...history.filter((row) => row.timestamp > timestamp - HISTORY_WINDOW_MS), sample].slice(-301);
}

export function buildGnbSeries(history, selectedScene) {
  const series = new Map();
  history.forEach((sample) => sample.gnbs.forEach((gnb) => {
    if (selectedScene !== 'all' && String(gnb.sceneId) !== selectedScene) return;
    if (!series.has(gnb.key)) series.set(gnb.key, {
      key: gnb.key,
      label: `S${gnb.sceneId} / gNB-${gnb.gnbId}`
    });
  }));
  return Array.from(series.values()).map((item) => ({
    ...item,
    points: history.map((sample) => ({
      timestamp: sample.timestamp,
      value: sample.gnbs.find((gnb) => gnb.key === item.key) || null
    }))
  }));
}
