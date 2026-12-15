import { inspectionRequest, fixedPositionAfter, filterPaths, interferenceRows } from './ueRadioInspection';
import { DEFAULT_SCENE } from '../constants';
test('After freezes UE coordinates while applying current RU settings', () => {
  const ue = { id: 'UE1', x: 10, y: 20, height: 1.5, servingRuId: 'RU1' };
  const before = inspectionRequest(DEFAULT_SCENE, [{ id: 'RU1', x: 1, y: 2, tx_power: 30, azimuth: 0, tilt: 6 }], [], ue);
  const current = inspectionRequest(DEFAULT_SCENE, [{ id: 'RU1', x: 1, y: 2, tx_power: 15, azimuth: 180, tilt: 10 }], [], { ...ue, x: 80, y: 50 });
  const after = fixedPositionAfter(current, before, { analysis: { serving_ru_id: 'RU1' } });
  expect(after.topology.ue_list[0].position).toEqual({ x_m: 10, y_m: 20, height_m: 1.5 });
  expect(after.topology.ru_list[0]).toMatchObject({ tx_power_dbm: 15, antenna: { pattern: 'tr38901', azimuth_deg: 180, tilt_deg: 10 } });
  expect(current.topology.ue_list[0].position.x_m).toBe(80);
});
test('path filters and comparison retain a RU switched off after baseline', () => {
  const result = { analysis: { serving_ru_id: 'RU1' }, paths: [{ ru_id: 'RU1' }, { ru_id: 'RU2' }] };
  expect(filterPaths(result, 'serving')).toEqual([{ ru_id: 'RU1' }]);
  expect(filterPaths(result, 'all')).toHaveLength(2);
  expect(interferenceRows({ ranking: [{ ru_id: 'RU2', interference_dbm: -70 }] }, { ranking: [] })).toEqual([{ id: 'RU2', before: { ru_id: 'RU2', interference_dbm: -70 }, after: undefined }]);
});
