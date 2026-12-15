import { initializeUe, moveUe, resizeUePopulation, resolveUeBehavior } from './ueBehavior';
const route = [{ x: 10, y: 10 }, { x: 12, y: 10 }];
const config = { mode: 'random', speed: 3.6, route, routes: [{ id: 'a', name: '走廊 A', points: route }], areaW: 100, areaH: 60 };
const manual = (id, mode, extra = {}) => ({ id, x: 20, y: 15, speed: 3.6, populationSource: 'manual', behavior: { mode, speed: 3.6, ...extra }, dl_demand: 25, ul_demand: 5 });

test('manual fixed, route and random UE move together independently', () => {
  jest.spyOn(Math, 'random').mockReturnValue(0);
  try {
    const fixed = manual('UE1', 'static'), routed = initializeUe(manual('UE2', 'route', { routeId: 'a' }), config), random = manual('UE3', 'random');
    const next = [fixed, routed, random].map(ue => moveUe(ue, config));
    expect(next.map(ue => [ue.x, ue.y])).toEqual([[20, 15], [11, 10], [21, 15]]);
    expect(next.map(ue => ue.dl_demand)).toEqual([25, 25, 25]);
  } finally { jest.restoreAllMocks(); }
});
test('population curve changes only automatic UE and IDs never collide or regress', () => {
  const state = { nextId: 0, anchor: null };
  const protectedUe = manual('UE5', 'static');
  const grown = resizeUePopulation([protectedUe], 2, config, state);
  expect(grown.map(ue => ue.id)).toEqual(['UE5', 'UE6', 'UE7']);
  const emptyAuto = resizeUePopulation(grown, 0, config, state);
  expect(emptyAuto).toEqual([protectedUe]);
  expect(resizeUePopulation(emptyAuto, 1, config, state).map(ue => ue.id)).toEqual(['UE5', 'UE8']);
});
test('route stop and loop behave differently at the final waypoint', () => {
  const run = loop => {
    let ue = initializeUe(manual('UE2', 'route', { routeId: 'a', loop }), config);
    for (let i = 0; i < 3; i++) ue = moveUe(ue, config);
    return ue;
  };
  expect(run(false).x).toBe(12);
  expect(run(true).x).toBe(10);
});
test('live route assignment resets progression once and missing routes stay still', () => {
  const ue = manual('UE2', 'route', { routeId: 'a' });
  const first = moveUe(ue, config), second = moveUe(first, config);
  expect(first.x).toBe(11); expect(second.x).toBe(12);
  const missing = moveUe({ ...ue, behavior: { mode: 'route', routeId: 'missing' } }, config);
  expect(missing.x).toBe(ue.x);
});
test('inherited movement uses global settings; individual settings override them', () => {
  const inherited = manual('UE1', 'inherit');
  expect(resolveUeBehavior(inherited, { ...config, mode: 'static' }).speed).toBe(0);
  expect(resolveUeBehavior(inherited, { ...config, speed: 12 }).speed).toBe(12);
  expect(resolveUeBehavior(manual('UE2', 'random'), { ...config, mode: 'static' }).mode).toBe('random');
});
