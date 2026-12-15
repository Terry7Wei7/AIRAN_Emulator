export const emptyTrend = () => ({ samples: [], deployment: null, pending: false });
export const trendStorageKey = sceneId => `radio-control-trend-v3:${sceneId}`;
export const TREND_EVENT = 'radio-control-trend-updated';
export function loadTrend(sceneId) {
  try {
    const saved = JSON.parse(sessionStorage.getItem(trendStorageKey(sceneId)));
    return saved && Array.isArray(saved.samples) ? saved : emptyTrend();
  } catch { return emptyTrend(); }
}
export function saveTrend(sceneId, model) {
  try { sessionStorage.setItem(trendStorageKey(sceneId), JSON.stringify(model)); } catch { /* Storage may be unavailable. */ }
  window.dispatchEvent(new CustomEvent(TREND_EVENT, { detail: { sceneId: String(sceneId), model } }));
}
export function resetSimulationTrend(sceneId) {
  saveTrend(sceneId, { ...emptyTrend(), runId: `${Date.now()}-${Math.random()}`, awaitingTickZero: true });
}
// Called by the topology page for every successfully saved tick, even when Strategy is hidden.
export function recordSimulationTrend(sceneId, runtime) {
  const model = loadTrend(sceneId);
  if (model.awaitingTickZero && Number(runtime.tick) !== 0) return;
  saveTrend(sceneId, appendRuntime({ ...model, awaitingTickZero: false }, runtime));
}

export function appendRuntime(model, runtime) {
  if (!runtime?.data || model.pending || model.awaitingTickZero) return model;
  const tick = Number(runtime.tick);
  if (!Number.isInteger(tick) || tick < 0) return model;
  const last = model.samples[model.samples.length - 1];
  // One value per simulation tick, never duplicate points from polling or policy activation.
  if (last?.tick === tick) return model;
  if (last && tick < last.tick) return model; // Delayed snapshots cannot reset the current run.
  const rows = runtime.data.ues || runtime.data.ue_list || [];
  const users = rows.filter(ue => ue.active !== false).map(ue => ({
    ueId: ue.id ?? ue.ue_id ?? ue.ueId, ruId: ue.servingRuId ?? ue.serving_ru_id,
    dl: finite(ue.dlThroughput ?? ue.dl_throughput ?? ue.dl_throughput_mbps),
    ul: finite(ue.ulThroughput ?? ue.ul_throughput ?? ue.ul_throughput_mbps),
  }));
  return { ...model, samples: [...model.samples, { tick, users }] };
}
function finite(value) {
  return value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
}
export function trendPoints(model, target, direction) {
  if (!target) return [];
  return model.samples.map(sample => {
    const user = sample.users.find(u => u.ueId === target.ueId && u.ruId === target.ruId);
    const value = user?.[direction] ?? null;
    return { tick: sample.tick,
      before: !model.deployment || sample.tick <= model.deployment.beforeTick ? value : null,
      after: model.deployment && sample.tick > model.deployment.beforeTick ? value : null };
  });
}
export function throughputSummary(points) {
  const before = points.map(p => p.before).filter(Number.isFinite);
  const after = points.map(p => p.after).filter(Number.isFinite);
  const average = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
  const beforeAvg = average(before), afterAvg = average(after);
  const delta = beforeAvg !== null && afterAvg !== null ? afterAvg - beforeAvg : null;
  const deltaPct = delta === null ? null : beforeAvg === 0 ? (afterAvg === 0 ? 0 : null) : delta / beforeAvg * 100;
  return { beforeAvg, afterAvg, delta, deltaPct, beforeCount: before.length, afterCount: after.length };
}

export function trendTargets(model) {
  if (model.deployment) return model.deployment.targets || [];
  const targets = new Map();
  for (const sample of model.samples) for (const user of sample.users) {
    if (user.ueId && user.ruId) targets.set(`${user.ruId}:${user.ueId}`, { ruId: user.ruId, ueId: user.ueId });
  }
  return [...targets.values()];
}
