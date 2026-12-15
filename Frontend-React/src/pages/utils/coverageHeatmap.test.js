import { buildCoverageGrid, estimateCoverage, countCrossedWalls, coverageColor } from './coverageHeatmap';
const scene = { freq: '4850 MHz', bandwidth: '100 MHz', freq_scs_config: 'FR1_30', tx_power: 30 };
const ru = { id: 'RU1', x: 0, y: 0, height: 10, tx_power: 30, ant_gain: 0 };

test('a crossing wall lowers the estimated RSRP and unclipped single-cell SINR by 10 dB', () => {
  const open = estimateCoverage(80, 0, [ru], [], scene);
  const blocked = estimateCoverage(80, 0, [ru], [{ x1: 40, y1: -10, x2: 40, y2: 10 }], scene);
  expect(open.rsrp - blocked.rsrp).toBeCloseTo(10);
  expect(open.sinr - blocked.sinr).toBeCloseTo(10);
});
test('uses strongest serving RU and adds neighboring RU interference', () => {
  const single = estimateCoverage(50, 0, [ru], [], scene);
  const two = estimateCoverage(50, 0, [ru, { ...ru, id: 'RU2', x: 100 }], [], scene);
  expect(two.rsrp).toBeCloseTo(single.rsrp);
  expect(two.sinr).toBeLessThan(single.sinr);
  expect(estimateCoverage(50, 0, [{ ...ru, tx_power: 40 }], [], scene).rsrp - single.rsrp).toBeCloseTo(10);
});
test('bounds grid size, handles empty or invalid scenes and clamps color scales', () => {
  expect(buildCoverageGrid([], [], scene, 100, 60)).toEqual([]);
  expect(buildCoverageGrid([ru], [], scene, 0, 60)).toEqual([]);
  const cells = buildCoverageGrid([ru], [], scene, 1000, 1000);
  expect(cells).toHaveLength(4800);
  expect(cells.every(c => Number.isFinite(c.rsrp) && Number.isFinite(c.sinr) && c.x >= 0 && c.y >= 0 && c.x < 1 && c.y < 1)).toBe(true);
  expect(coverageColor(-200, 'rsrp')).toBe(coverageColor(-120, 'rsrp'));
  expect(coverageColor(100, 'sinr')).toBe(coverageColor(30, 'sinr'));
});
test('wall joins count once and walls outside the propagation line do not count', () => {
  expect(countCrossedWalls(0, 0, 10, 0, [
    { x1: 5, y1: -5, x2: 5, y2: 0 }, { x1: 5, y1: 0, x2: 5, y2: 5 },
    { x1: 8, y1: 1, x2: 8, y2: 3 },
  ])).toBe(1);
});


test('disabled RU provide neither coverage nor interference', () => {
  expect(buildCoverageGrid([{ ...ru, enabled: false }], [], scene, 100, 60)).toEqual([]);
  const active = estimateCoverage(50, 0, [ru], [], scene);
  const withOff = estimateCoverage(50, 0, [ru, { ...ru, x: 50, enabled: false }], [], scene);
  expect(withOff).toEqual(active);
});
