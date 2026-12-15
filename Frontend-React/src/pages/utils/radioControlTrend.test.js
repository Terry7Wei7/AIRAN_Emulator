import { appendRuntime, emptyTrend, trendPoints, throughputSummary, trendTargets, resetSimulationTrend, recordSimulationTrend, loadTrend } from './radioControlTrend';
const runtime = (tick, ues) => ({ tick, data: { ues } });
const deployment = { beforeTick: 1, targets: [{ ueId: 'UE1', ruId: 'RU1' }] };
beforeEach(() => sessionStorage.clear());

test('uses measured throughput, preserves zero and never substitutes demand', () => {
  const model = appendRuntime(emptyTrend(), runtime(0, [
    { id: 'UE1', servingRuId: 'RU1', dlThroughput: 0, ulThroughput: 12, dl_demand: 100 },
    { ue_id: 'UE2', serving_ru_id: 'RU1', dl_throughput: 8, ul_throughput: 2 },
    { id: 'UE3', servingRuId: 'RU1', dl_demand: 100 },
  ]));
  expect(model.samples[0].users.map(u => u.dl)).toEqual([0, 8, null]);
});

test('one point per tick; before/after remain distinct and exclude other RU and UE', () => {
  let model = appendRuntime(emptyTrend(), runtime(1, [{ id: 'UE1', servingRuId: 'RU1', dlThroughput: 40 }]));
  expect(appendRuntime(model, runtime(1, []))).toBe(model);
  model = { ...model, deployment };
  model = appendRuntime(model, runtime(2, [
    { id: 'UE1', servingRuId: 'RU1', dlThroughput: 70 },
    { id: 'UE2', servingRuId: 'RU1', dlThroughput: 999 },
  ]));
  model = appendRuntime(model, runtime(3, [{ id: 'UE1', servingRuId: 'RU2', dlThroughput: 90 }]));
  expect(trendPoints(model, deployment.targets[0], 'dl')).toEqual([
    { tick: 1, before: 40, after: null }, { tick: 2, before: null, after: 70 },
    { tick: 3, before: null, after: null },
  ]);
});

test('new simulation clears comparison and captures from tick zero outside strategy page', () => {
  resetSimulationTrend(18);
  recordSimulationTrend(18, runtime(99, []));
  expect(loadTrend(18).samples).toHaveLength(0);
  recordSimulationTrend(18, runtime(0, []));
  recordSimulationTrend(18, runtime(1, []));
  expect(loadTrend(18).samples.map(s => s.tick)).toEqual([0, 1]);
  const runId = loadTrend(18).runId;
  resetSimulationTrend(18);
  expect(loadTrend(18).runId).not.toBe(runId);
  expect(loadTrend(18).samples).toEqual([]);
  expect(loadTrend(18).deployment).toBeNull();
});

test('retains full tick history and ignores delayed lower ticks', () => {
  let model = emptyTrend();
  for (let tick = 0; tick < 200; tick++) model = appendRuntime(model, runtime(tick, []));
  expect(model.samples).toHaveLength(200);
  model = appendRuntime({ ...model, deployment }, runtime(0, []));
  expect(model.samples).toHaveLength(200);
  expect(model.deployment).toEqual(deployment);
});

test('summary reports valid means, absolute delta, percentage, decreases and zero baselines', () => {
  expect(throughputSummary([
    { before: 10, after: null }, { before: 30, after: null },
    { before: null, after: 40 }, { before: null, after: 60 },
    { before: null, after: null },
  ])).toEqual({ beforeAvg: 20, afterAvg: 50, delta: 30, deltaPct: 150, beforeCount: 2, afterCount: 2 });
  expect(throughputSummary([{ before: 100, after: 50 }]).deltaPct).toBe(-50);
  expect(throughputSummary([{ before: 0, after: 10 }]).deltaPct).toBeNull();
  expect(throughputSummary([{ before: 0, after: 0 }]).deltaPct).toBe(0);
  expect(throughputSummary([]).delta).toBeNull();
});


test('shows baseline UE before deployment and restricts selection to controlled UE afterwards', () => {
  const model = appendRuntime(emptyTrend(), runtime(0, [
    { id: 'UE1', servingRuId: 'RU1', dlThroughput: 10 },
    { id: 'UE2', servingRuId: 'RU2', dlThroughput: 20 },
  ]));
  expect(trendTargets(model)).toHaveLength(2);
  expect(trendPoints(model, trendTargets(model)[0], 'dl')).toEqual([{ tick: 0, before: 10, after: null }]);
  expect(trendTargets({ ...model, deployment })).toEqual(deployment.targets);
});

test('waiting and departed UE are not throughput samples', () => {
  const result = appendRuntime(emptyTrend(), runtime(0, [{ id: 'UE1', active: false, servingRuId: 'RU1', dlThroughput: 100 }, { id: 'UE2', active: true, servingRuId: 'RU1', dlThroughput: 20 }]));
  expect(result.samples[0].users.map(ue => ue.ueId)).toEqual(['UE2']);
});
