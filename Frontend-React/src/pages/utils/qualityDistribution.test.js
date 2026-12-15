import { buildQualityDistribution } from './qualityDistribution';

test('uses the same inclusive thresholds for bar counts and existing pie distributions', () => {
  const result = buildQualityDistribution([
    { calculatedRsrp: -80, calculatedSinr: 20 },
    { calculatedRsrp: -90, calculatedSinr: 13 },
    { calculatedRsrp: -100, calculatedSinr: 0 },
    { calculatedRsrp: -101, calculatedSinr: -1 },
  ]);
  expect(result.qualityCounts.map(row => [row.rsrp, row.sinr])).toEqual([[1, 1], [1, 1], [1, 1], [1, 1]]);
  expect(Object.values(result.rsrpDistribution)).toEqual([1, 1, 1, 1]);
  expect(Object.values(result.sinrDistribution)).toEqual([1, 1, 1, 1]);
});

test('counts each valid metric independently but plots only UE with both measurements', () => {
  const result = buildQualityDistribution([
    { sceneId: 18, id: 'UE1', servingRuId: 'RU1', calculatedRsrp: '-85', calculatedSinr: 0 },
    { calculatedRsrp: -75, calculatedSinr: null },
    { calculatedRsrp: '', calculatedSinr: 25 },
    { calculatedRsrp: NaN, calculatedSinr: Infinity },
  ]);
  expect(result.qualityCounts.reduce((n, row) => n + row.rsrp, 0)).toBe(2);
  expect(result.qualityCounts.reduce((n, row) => n + row.sinr, 0)).toBe(2);
  expect(result.qualityPoints).toEqual([{ key: '18:UE1', sceneId: 18, ueId: 'UE1', ruId: 'RU1', rsrp: -85, sinr: 0, quality: 2 }]);
  expect(buildQualityDistribution([]).qualityPoints).toEqual([]);
});
