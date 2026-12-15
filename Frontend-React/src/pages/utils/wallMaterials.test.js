import { wallAttenuation, wallMaterial } from './wallMaterials';
import { estimateCoverage } from './coverageHeatmap';
const wall = (x, material) => ({ x1: x, y1: -10, x2: x, y2: 10, material });
test('material losses add and coincident crossings use the highest loss only once', () => {
  expect(wallMaterial(wall(3, 'concrete')).lossDb).toBe(30);
  expect(wallMaterial(wall(3, 'calcium_silicate')).lossDb).toBe(9);
  expect(wallMaterial(wall(3)).lossDb).toBe(10);
  expect(wallAttenuation(0, 0, 10, 0, [wall(3, 'concrete'), wall(7, 'calcium_silicate')])).toEqual({ count: 2, lossDb: 39 });
  expect(wallAttenuation(0, 0, 10, 0, [wall(3, 'calcium_silicate'), wall(3, 'concrete')])).toEqual({ count: 1, lossDb: 30 });
});
test('heatmap applies the same material loss to RSRP', () => {
  const scene = { freq: '4850 MHz', freq_scs_config: 'FR1_30', bandwidth: '100 MHz', tx_power: 30 };
  const ru = { id: 'RU1', x: 0, y: 0, height: 10, tx_power: 30 };
  const open = estimateCoverage(80, 0, [ru], [], scene);
  for (const [material, loss] of [['concrete', 30], ['calcium_silicate', 9]]) {
    const blocked = estimateCoverage(80, 0, [ru], [wall(40, material)], scene);
    expect(open.rsrp - blocked.rsrp).toBeCloseTo(loss);
  }
});
