import { act, renderHook } from '@testing-library/react';
import { useSimulation } from './useSimulation';
import { applySpeedOverrides, seedUeSpeedOverrides } from '../utils/ueSpeed';

const scene = { area_w: 100, area_h: 60, tx_power: 23 };
const ue = (id, speed) => ({ id, speed, x: 10, y: 10 });

test('fixed population follows curve and retains its anchor across zero population', () => {
  const setUes = jest.fn();
  const { result } = renderHook(() => useSimulation(scene, [], setUes));
  act(() => {
    result.current.setMovementMode('static');
    result.current.setUeTimeline([{ t: 0, count: 2 }, { t: 10, count: 4 }, { t: 20, count: 0 }, { t: 30, count: 3 }]);
  });
  const placed = [{ ...ue('UE1', 0), x: 20, y: 12 }];
  let initial;
  act(() => { initial = result.current.startSimulation(placed); });
  expect(initial).toHaveLength(2);
  const added = result.current.stepSimulation(initial, 10);
  expect(added).toHaveLength(4);
  expect(added.every(item => item.x === 20 && item.y === 12)).toBe(true);
  const empty = result.current.stepSimulation(added, 20);
  expect(empty).toEqual([]);
  const restored = result.current.stepSimulation(empty, 30);
  expect(restored).toHaveLength(3);
  expect(restored.every(item => item.x === 20 && item.y === 12)).toBe(true);
  expect(restored.map(item => item.id)).toEqual(['UE5', 'UE6', 'UE7']);
});

test('random movement uses each UE speed and zero speed stays still', () => {
  jest.spyOn(Math, 'random').mockReturnValue(0);
  try {
    const { result } = renderHook(() => useSimulation(scene, [], jest.fn()));
    const next = result.current.stepSimulation([ue('UE1', 3.6), ue('UE2', 36), ue('UE3', 0)], 1);
    expect(next.map((item) => item.x)).toEqual([11, 20, 10]);
    expect(next.map((item) => item.speed)).toEqual([3.6, 36, 0]);
  } finally { jest.restoreAllMocks(); }
});

test('route movement also uses each UE speed while static mode does not move', () => {
  const route = [{ x: 10, y: 10 }, { x: 90, y: 10 }];
  const { result } = renderHook(() => useSimulation(scene, [], jest.fn(), route));
  act(() => result.current.setMovementMode('route'));
  const current = [ue('UE1', 3.6), ue('UE2', 36), ue('UE3', 0)];
  expect(result.current.stepSimulation(current, 1).map((item) => item.x)).toEqual([11, 20, 10]);
  act(() => result.current.setMovementMode('static'));
  expect(result.current.stepSimulation(current, 1).map((item) => item.x)).toEqual([10, 10, 10]);
});

test('a speed edit made while KPI is pending survives the old response and affects the next tick', async () => {
  jest.spyOn(Math, 'random').mockReturnValue(0);
  try {
    const { result } = renderHook(() => useSimulation(scene, [], jest.fn()));
    const overrides = new Map();
    const oldSnapshot = [ue('UE1', 3), ue('UE2', 3), ue('UE3', 3)];
    const pendingResponse = Promise.resolve(oldSnapshot.map((item) => ({ ...item, dlThroughput: 100 })));
    overrides.set('UE1', 36);
    const updated = applySpeedOverrides(await pendingResponse, overrides);
    expect(updated[0].speed).toBe(36);
    expect(updated[0].dlThroughput).toBe(100);
    expect(updated[1].speed).toBe(3);
    expect(result.current.stepSimulation(updated, 1)[0].x).toBe(20);
  } finally { jest.restoreAllMocks(); }
});


test('route population grows past three and old fixed UE4 does not freeze the new UE4', () => {
  const route = [{ x: 10, y: 10 }, { x: 90, y: 10 }];
  const { result } = renderHook(() => useSimulation(scene, [], jest.fn(), route));
  act(() => {
    result.current.setMovementMode('route');
    result.current.setMobilitySpeed(3.6);
    result.current.setUeTimeline([{ t: 0, count: 3 }, { t: 1, count: 4 }, { t: 2, count: 6 }, { t: 3, count: 8 }]);
  });
  const previous = [ue('UE1', 3.6), ue('UE2', 3.6), ue('UE3', 3.6), ue('UE4', 0)];
  const overrides = new Map();
  seedUeSpeedOverrides(previous, overrides, 'route');
  let current;
  act(() => { current = applySpeedOverrides(result.current.startSimulation(previous), overrides); });
  for (const [time, count] of [[1, 4], [2, 6], [3, 8]]) {
    current = applySpeedOverrides(result.current.stepSimulation(current, time), overrides);
    expect(current).toHaveLength(count);
    expect(current.every(item => item.x > route[0].x && item.y === route[0].y && item.speed > 0)).toBe(true);
  }
  expect(current.find(item => item.id === 'UE4').x).toBe(13);
});

test('fixed speeds and explicit zero speed edits remain supported', () => {
  const fixed = new Map();
  seedUeSpeedOverrides([ue('UE4', 0)], fixed, 'static');
  expect(fixed.get('UE4')).toBe(0);
  const explicit = new Map([['UE4', 0]]);
  seedUeSpeedOverrides([ue('UE4', 3)], explicit, 'route');
  expect(explicit.get('UE4')).toBe(0);
});

test('mixed manually configured UE survive curve shrink and latest global controls reach running ticks', () => {
  const route = [{ x: 10, y: 10 }, { x: 90, y: 10 }];
  const mixedScene = { ...scene, ue_routes: [{ id: 'a', name: 'A', points: route }] };
  const { result } = renderHook(() => useSimulation(mixedScene, [], jest.fn(), route));
  act(() => {
    result.current.setMovementMode('static');
    result.current.setUeTimeline([{ t: 0, count: 2 }, { t: 1, count: 0 }]);
  });
  let current;
  act(() => { current = result.current.startSimulation([
    { ...ue('UE1', 0), populationSource: 'manual', behavior: { mode: 'static' } },
    { ...ue('UE2', 3.6), populationSource: 'manual', behavior: { mode: 'route', routeId: 'a', speed: 3.6 } },
  ]); });
  expect(current).toHaveLength(4);
  current = result.current.stepSimulation(current, 1);
  expect(current.map(item => item.id)).toEqual(['UE1', 'UE2']);
  expect(current[0].x).toBe(10);
  expect(current[1].x).toBe(11);
  const oldStep = result.current.stepSimulation;
  act(() => result.current.setMobilitySpeed(36));
  expect(oldStep(current, 2)[1].x).toBe(12); // Individual speed remains 3.6 km/h.
});

test('three saved routes run concurrently with independent trajectories and speed', () => {
  const routes = [
    { id: 'a', name: 'A', points: [{ x: 0, y: 0 }, { x: 90, y: 0 }] },
    { id: 'b', name: 'B', points: [{ x: 0, y: 10 }, { x: 0, y: 50 }] },
    { id: 'c', name: 'C', points: [{ x: 20, y: 0 }, { x: 10, y: 10 }] },
  ];
  const { result } = renderHook(() => useSimulation({ ...scene, ue_routes: routes }, [], jest.fn()));
  act(() => result.current.setUeTimeline([{ t: 0, count: 0 }]));
  let current;
  act(() => { current = result.current.startSimulation(routes.map((route, index) => ({
    id: `UE${index + 1}`, x: 50, y: 50, populationSource: 'manual',
    behavior: { mode: 'route', routeId: route.id, speed: index === 2 ? 7.2 : 3.6 },
  }))); });
  for (let tick = 1; tick <= 3; tick++) current = result.current.stepSimulation(current, tick);
  expect(current).toHaveLength(3);
  expect([current[0].x, current[0].y]).toEqual([3, 0]);
  expect([current[1].x, current[1].y]).toEqual([0, 13]);
  expect(current[2].x).toBeCloseTo(20 - 3 * Math.SQRT2);
  expect(current[2].y).toBeCloseTo(3 * Math.SQRT2);
});

test('scheduled route UE stay idle until activation, start at route origin, and leave exactly at end', () => {
  const route = [{ x: 10, y: 10 }, { x: 90, y: 10 }];
  const { result } = renderHook(() => useSimulation({ ...scene, ue_routes: [{ id: 'a', points: route }] }, [], jest.fn()));
  act(() => result.current.setUeTimeline([{ t: 0, count: 0 }]));
  let users;
  act(() => { users = result.current.startSimulation([{ id: 'UE1', x: 50, y: 50, populationSource: 'manual',
    behavior: { mode: 'route', routeId: 'a', speed: 3.6, startTime: 2, endTime: 4 }, dl_demand: 100, ul_demand: 20,
    dlThroughput: 100, rbWidth: 50 }]); });
  expect(users[0]).toMatchObject({ active: false, activityStatus: 'waiting', dlThroughput: 0, rbWidth: 0 });
  users = result.current.stepSimulation(users, 1);
  expect(users[0].x).toBe(10);
  users = result.current.stepSimulation(users, 2);
  expect(users[0]).toMatchObject({ active: true, x: 10, y: 10 });
  users = result.current.stepSimulation(users, 3);
  expect(users[0].x).toBe(11);
  users = result.current.stepSimulation(users, 4);
  expect(users[0]).toMatchObject({ active: false, activityStatus: 'departed', x: 11, servingRuId: null, dlThroughput: 0 });
  expect(result.current.stepSimulation(users, 5)[0].x).toBe(11);
  expect(users).toHaveLength(1);
});

test('legacy zones no longer control generation; group members survive a zero population curve', () => {
  const grouped = { ...ue('UE8', 3.6), groupId: 'g', populationSource: 'manual', behavior: { mode: 'route', routeId: 'a', speed: 3.6 } };
  const saved = { ...scene, ue_zones: [{ ruId: 'RU1', count: 50 }],
    ue_routes: [{ id: 'a', points: [{ x: 10, y: 10 }, { x: 90, y: 10 }] }] };
  const { result } = renderHook(() => useSimulation(saved, [{ id: 'RU1', x: 20, y: 20 }], jest.fn()));
  act(() => result.current.setUeTimeline([{ t: 0, count: 0 }]));
  let users;
  act(() => { users = result.current.startSimulation([grouped]); });
  expect(users).toHaveLength(1);
  expect(result.current.stepSimulation(users, 1)[0]).toMatchObject({ groupId: 'g', x: 11, y: 10 });
});
