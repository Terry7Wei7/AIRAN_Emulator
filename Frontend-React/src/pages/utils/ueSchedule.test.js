import { inactiveUe, ueActivityAt, validUeSchedule } from './ueSchedule';
const manual = { populationSource: 'manual', behavior: { mode: 'inherit', startTime: 30, endTime: 180 } };
test('uses an inclusive start and exclusive end for manual UE', () => {
  expect([0, 29, 30, 179, 180, 200].map(tick => ueActivityAt(manual, tick, 300)))
    .toEqual(['waiting', 'waiting', 'active', 'active', 'departed', 'departed']);
  expect(ueActivityAt({ populationSource: 'manual' }, 300, 300)).toBe('departed');
  expect(ueActivityAt({ populationSource: 'manual' }, 0, 300)).toBe('active');
  expect(ueActivityAt({ populationSource: 'auto', behavior: { mode: 'inherit', startTime: 99 } }, 0)).toBe('active');
});
test('validates intervals and clears stale metrics without losing configuration or location', () => {
  expect(validUeSchedule({ startTime: 0, endTime: null })).toBe(true);
  for (const behavior of [{ startTime: -1 }, { startTime: 0.5 }, { startTime: 10, endTime: 10 }, { startTime: 10, endTime: 5 }]) expect(validUeSchedule(behavior)).toBe(false);
  const cleared = inactiveUe({ ...manual, id: 'UE1', x: 10, y: 20, servingRuId: 'RU1', dlThroughput: 100, rbWidth: 100, calculatedSinr: 20 }, 'waiting');
  expect(cleared).toMatchObject({ id: 'UE1', x: 10, y: 20, active: false, activityStatus: 'waiting', dlThroughput: 0, rbWidth: 0, calculatedSinr: null, servingRuId: null });
  expect(cleared.behavior).toEqual(manual.behavior);
});
