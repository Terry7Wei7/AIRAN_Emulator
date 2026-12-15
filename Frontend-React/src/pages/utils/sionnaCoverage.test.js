import { sionnaCoverageRequest, coveragePixels } from './sionnaCoverage';
import { DEFAULT_SCENE } from '../constants';
test('coverage request is stable across ticks and uses wall height/thickness and RU power', () => {
  const ru = { id: 'RU1', x: 2, y: 3, height: 5, tx_power: 30, ant_gain: 2 };
  const wall = { x1: 10, y1: 0, x2: 10, y2: 20, material: 'concrete', height: 4, thickness: .3 };
  const a = sionnaCoverageRequest(DEFAULT_SCENE, [ru], [wall], 2, 1.5);
  const b = sionnaCoverageRequest({ ...DEFAULT_SCENE, propagation_model: 'sionna', ue_defaults: { speed: 10 } }, [{ ...ru }], [wall], 2, 1.5);
  expect(a).toEqual(b);
  expect(a.topology.topology.walls[0]).toMatchObject({ height_m: 4, thickness_m: .3 });
  expect(a.topology.ru_list[0]).toMatchObject({ tx_power_dbm: 30 });
  expect(a.topology.meta).not.toHaveProperty('generated_at');
});
test('texture preserves row-major orientation, hides no-path cells and supports both metrics', () => {
  const map = { columns: 2, rows: 2, rsrp_dbm: [-120, -60, null, -120], sinr_db: [30, -20, null, 0] };
  const rsrp = coveragePixels(map, 'rsrp');
  expect([...rsrp.slice(0, 4)]).toEqual([2, 132, 199, 255]);
  expect([...rsrp.slice(4, 8)]).toEqual([220, 38, 38, 255]);
  expect([...rsrp.slice(8, 12)]).toEqual([0, 0, 0, 0]);
  expect([...coveragePixels(map, 'sinr').slice(0, 4)]).toEqual([220, 38, 38, 255]);
});
