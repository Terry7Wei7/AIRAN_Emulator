import { getServingMeasurement } from './servingMeasurement';

test('returns only the current serving RU and follows a handover', () => {
  const rows = [{ ru_id: 'RU1', serving: true, sinr_db: 9.72 }, { ru_id: 'RU2', neighbor: true, sinr_db: -7.7 }];
  expect(getServingMeasurement({ servingRuId: 'RU1', cell_measurements: rows })).toMatchObject({ ru_id: 'RU1', sinr_db: 9.72 });
  expect(getServingMeasurement({ servingRuId: 'RU2', cell_measurements: rows })).toMatchObject({ ru_id: 'RU2', serving: true, neighbor: false });
});

test('returns one flagged serving measurement when serving RU ID is absent', () => {
  expect(getServingMeasurement({ cell_measurements: [{ ru_id: 'RU1', serving: true }, { ru_id: 'RU2', serving: true }] }).ru_id).toBe('RU1');
});

test('does not substitute a neighbor when current serving measurement is missing', () => {
  expect(getServingMeasurement({ servingRuId: 'RU3', cell_measurements: [{ ru_id: 'RU1', serving: true }] })).toBeNull();
  expect(getServingMeasurement({})).toBeNull();
});
