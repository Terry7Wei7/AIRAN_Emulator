import { buildTopologyJson, normalizeUeFromApi } from './nrCalculator';
import { DEFAULT_SCENE } from '../constants';

test('transmits per-RU frequency and PLMN with compatibility for uppercase Frequency', () => {
  const rus = [{ id: 'RU1', frequency: '4850 MHz', plmn: '99966', gnb_id: 110 },
    { id: 'RU2', Frequency: '4850 MHz', plmn: '99966', gnb_id: 110 }];
  const body = JSON.parse(JSON.stringify(buildTopologyJson(DEFAULT_SCENE, rus, [], [], '中文場景')));
  expect(body.ru_list.map((ru) => ru.frequency)).toEqual(['4850 MHz', '4850 MHz']);
  expect(body.ru_list.map((ru) => ru.plmn)).toEqual(['99966', '99966']);
  expect(body.ru_list[0]).not.toHaveProperty('arfcn');
  expect(body.meta.carrier.frequency).toBe('4850 MHz');
});

test('keeps frequency and PLMN from API measurements for runtime persistence', () => {
  const ue = normalizeUeFromApi({ cell_measurements: [{ ru_id: 'RU1', frequency: '4850 MHz', plmn: '99966', arfcn: 723333 }] });
  expect(ue.cell_measurements[0]).toMatchObject({ frequency: '4850 MHz', plmn: '99966', arfcn: 723333 });
});

test('carries previous serving cell and latest handover through API round trips', () => {
  const api = { serving_ru_id: 'RU1', handover_triggered: true,
    handover_from_ru_id: 'RU2', handover_target_ru_id: 'RU1', handover_rsrp_diff_db: 3.2 };
  const ue = { id: 'UE1', ...normalizeUeFromApi(api) };
  expect(buildTopologyJson(DEFAULT_SCENE, [], [ue]).ue_list[0]).toMatchObject(api);
  expect(normalizeUeFromApi(ue)).toMatchObject({
    servingRuId: 'RU1', handoverTriggered: true, handoverFromRuId: 'RU2',
    handoverTargetRuId: 'RU1', handoverRsrpDiffDb: 3.2 });
});


test('retains per-cell wall attenuation from backend measurements', () => {
  const ue = normalizeUeFromApi({ cell_measurements: [
    { ru_id: 'RU1', path_loss_db: 100, wall_count: 2, wall_loss_db: 20 },
  ] });
  expect(ue.cell_measurements[0]).toMatchObject({ path_loss_db: 100, wall_count: 2, wall_loss_db: 20 });
});

test('sends each wall material with its geometry to the simulator', () => {
  const body = buildTopologyJson(DEFAULT_SCENE, [], [], [
    { x1: 1, y1: 0, x2: 1, y2: 10, material: 'concrete' },
    { x1: 2, y1: 0, x2: 2, y2: 10, material: 'calcium_silicate' },
  ]);
  expect(body.topology.walls.map(w => w.material)).toEqual(['concrete', 'calcium_silicate']);
  expect(body.topology.walls[0].x1_m).toBe(1);
});

test('transmits propagation model, UE height and 3D wall dimensions with legacy defaults', () => {
  const body = buildTopologyJson({ ...DEFAULT_SCENE, propagation_model: 'compare' }, [], [{ id: 'UE1', x: 1, y: 2, height: 2 }], [
    { x1: 0, y1: 0, x2: 10, y2: 0, height: 4, thickness: .3 },
    { x1: 1, y1: 0, x2: 1, y2: 10 },
  ]);
  expect(body.propagation_model).toBe('compare');
  expect(body.ue_list[0].position.height_m).toBe(2);
  expect(body.topology.walls[0]).toMatchObject({ height_m: 4, thickness_m: .3 });
  expect(body.topology.walls[1]).toMatchObject({ height_m: 3, thickness_m: .2 });
  expect(normalizeUeFromApi({ cell_measurements: [{ channel_gain_db: -80, path_count: 2 }] }).cell_measurements[0]).toMatchObject({ channel_gain_db: -80, path_count: 2 });
});
