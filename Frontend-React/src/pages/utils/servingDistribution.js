// Group RU slices within their scene and serving gNB so both rings share boundaries.
export function buildServingDistribution(ues) {
  const groups = new Map();
  for (const ue of ues) {
    const key = JSON.stringify([ue.sceneId, ue.gnbId ?? null]);
    if (!groups.has(key)) groups.set(key, {
      key, label: `S${ue.sceneId} / ${ue.gnbId == null ? '未知 gNB' : `gNB-${ue.gnbId}`}`,
      value: 0, rus: new Map(),
    });
    const group = groups.get(key);
    const ruId = ue.servingRuId || '未連線';
    if (!group.rus.has(ruId)) group.rus.set(ruId, { key: `${key}:${ruId}`, label: ruId, value: 0 });
    group.value++;
    group.rus.get(ruId).value++;
  }
  return [...groups.values()].map(group => ({ ...group, rus: [...group.rus.values()] }));
}
