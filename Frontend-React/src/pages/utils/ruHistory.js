const HISTORY_WINDOW_MS = 5 * 60 * 1000;

export function aggregateRuMetrics(rus, ues) {
  const groups = new Map();
  ues.filter(ue => ue.active !== false).forEach((ue) => {
    const key = `${ue.sceneId}:${ue.servingRuId}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(ue);
  });
  return rus.map((ru) => {
    const connected = groups.get(`${ru.sceneId}:${ru.id}`) || [];
    const sinrs = connected.map((ue) => ue.calculatedSinr)
      .filter((value) => value != null && Number.isFinite(Number(value))).map(Number);
    const total = (metric) => connected.reduce((sum, ue) => {
      const value = Number(ue[metric]);
      return sum + (Number.isFinite(value) ? value : 0);
    }, 0);
    return {
      key: `${ru.sceneId}:${ru.gnb_id}:${ru.id}`,
      sceneId: ru.sceneId, runId: ru.runId, gnbId: ru.gnb_id, ruId: ru.id,
      ueCount: connected.length,
      dlThroughput: total('dlThroughput'),
      ulThroughput: total('ulThroughput'),
      avgSinr: sinrs.length ? sinrs.reduce((sum, value) => sum + value, 0) / sinrs.length : null
    };
  });
}

export function appendRuHistory(history, timestamp, rus) {
  return [...history.filter((sample) => sample.timestamp > timestamp - HISTORY_WINDOW_MS),
    { timestamp, rus }].slice(-301);
}

export function buildRuSeries(history, selectedScene, runId) {
  const inScope = ru => (selectedScene === 'all' || String(ru.sceneId) === selectedScene)
    && (!runId || ru.runId === runId);
  const series = new Map();
  history.forEach((sample) => sample.rus.forEach((ru) => {
    if (!inScope(ru)) return;
    if (!series.has(ru.key)) series.set(ru.key, {
      key: ru.key, label: `S${ru.sceneId} / gNB-${ru.gnbId ?? '-'} / ${ru.ruId}`
    });
  }));
  return Array.from(series.values()).map((item) => ({
    ...item,
    points: history.map((sample) => ({
      timestamp: sample.timestamp,
      value: sample.rus.find((ru) => ru.key === item.key && inScope(ru)) || null
    }))
  }));
}
