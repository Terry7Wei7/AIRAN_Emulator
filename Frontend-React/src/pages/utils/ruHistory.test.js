import { aggregateRuMetrics, appendRuHistory, buildRuSeries } from './ruHistory';

const rus = [{ sceneId: 18, id: 'RU1', gnb_id: 510 }, { sceneId: 18, id: 'RU2', gnb_id: 510 }];
const ue = (servingRuId, dl, sinr, sceneId = 18) => ({ sceneId, servingRuId, dlThroughput: dl, ulThroughput: dl / 5, calculatedSinr: sinr });

test('two RUs on one gNB have independent counts, throughput and mean SINR', () => {
  const rows = aggregateRuMetrics(rus, [ue('RU1', 100, 10), ue('RU1', 200, 20), ue('RU2', 50, -3)]);
  expect(rows[0]).toMatchObject({ ueCount: 2, dlThroughput: 300, ulThroughput: 60, avgSinr: 15 });
  expect(rows[1]).toMatchObject({ ueCount: 1, dlThroughput: 50, ulThroughput: 10, avgSinr: -3 });
  expect(buildRuSeries(appendRuHistory([], 1000, rows), 'all')).toHaveLength(2);
});

test('same RU ID in different scenes is isolated and an empty RU has no fabricated SINR', () => {
  const rows = aggregateRuMetrics([...rus, { sceneId: 19, id: 'RU1', gnb_id: 510 }], [ue('RU1', 10, 0), ue('RU1', 20, 5, 19)]);
  expect(rows[0].dlThroughput).toBe(10);
  expect(rows[2].dlThroughput).toBe(20);
  expect(rows[1]).toMatchObject({ ueCount: 0, dlThroughput: 0, avgSinr: null });
  expect(buildRuSeries(appendRuHistory([], 1000, rows), '19')).toHaveLength(1);
});

test('handover moves UE metrics to the new RU while preserving both histories', () => {
  let history = appendRuHistory([], 1000, aggregateRuMetrics(rus, [ue('RU1', 100, 10)]));
  history = appendRuHistory(history, 2000, aggregateRuMetrics(rus, [ue('RU2', 100, 12)]));
  const series = buildRuSeries(history, 'all');
  expect(series[0].points.map((point) => point.value.ueCount)).toEqual([1, 0]);
  expect(series[1].points.map((point) => point.value.ueCount)).toEqual([0, 1]);
});

test('missing samples leave gaps and history expires after five minutes', () => {
  let history = appendRuHistory([], 1000, aggregateRuMetrics(rus, []));
  history = appendRuHistory(history, 2000, []);
  expect(buildRuSeries(history, 'all')[0].points[1].value).toBeNull();
  history = appendRuHistory(history, 302001, []);
  expect(buildRuSeries(history, 'all')).toEqual([]);
});
