import { appendGnbHistory, buildGnbSeries, HISTORY_WINDOW_MS } from './gnbHistory';

const gnb = (sceneId, dlThroughput = 10) => ({ key: `${sceneId}:110`, sceneId, gnbId: 110, ueCount: 8, dlThroughput, ulThroughput: 2, avgSinr: -3 });

test('keeps different scenes separate and filters existing history without losing it', () => {
  let history = appendGnbHistory([], 1000, [gnb(1), gnb(2, 20)]);
  history = appendGnbHistory(history, 2000, [gnb(1, 30), gnb(2, 40)]);
  expect(buildGnbSeries(history, 'all')).toHaveLength(2);
  const selected = buildGnbSeries(history, '2');
  expect(selected).toHaveLength(1);
  expect(selected[0].points.map((point) => point.value.dlThroughput)).toEqual([20, 40]);
  expect(selected[0].points[0].value.avgSinr).toBe(-3);
});

test('missing gNB samples and failed requests create gaps instead of zero values', () => {
  let history = appendGnbHistory([], 1000, [gnb(1)]);
  history = appendGnbHistory(history, 2000, []);
  history = appendGnbHistory(history, 3000, [gnb(1)]);
  expect(buildGnbSeries(history, 'all')[0].points.map((point) => point.value?.ueCount ?? null)).toEqual([8, null, 8]);
});

test('expires old samples and handles empty history', () => {
  const history = appendGnbHistory(appendGnbHistory([], 1000, [gnb(1)]), HISTORY_WINDOW_MS + 1001, [gnb(2)]);
  expect(history).toHaveLength(1);
  expect(buildGnbSeries(history, 'all')[0].key).toBe('2:110');
  expect(buildGnbSeries([], 'all')).toEqual([]);
});
