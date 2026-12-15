import { resolveZones, insideZone, sampleZone, moveInZone, distributePopulation, zoneOutline } from './ueZones';
import { initializeUe, moveUe, resizeUePopulation } from './ueBehavior';
const rus = [{ id: 'RU1', x: 20, y: 20, tx_power: 23 }, { id: 'RU2', x: 70, y: 30, enabled: false }];
const settings = [{ ruId: 'RU1', radius: 10, count: 3, dlDemand: 25, ulDemand: 5 }, { ruId: 'RU2', radius: 15, count: 4, speed: 7.2 }];
const config = () => ({ mode: 'random', speed: 3.6, areaW: 100, areaH: 60, zones: resolveZones(rus, settings, 100, 60) });
test('counts, density and clipped usable area work even if RU radio is off', () => {
  const zones = resolveZones(rus, [{ ruId: 'RU1', radius: 10, generation: 'density', density: 4 }], 100, 60);
  expect(zones[0].area).toBeCloseTo(Math.PI*100);
  expect(zones[0].target).toBe(13); expect(zones[1].target).toBe(3);
  const corner = resolveZones([{ id: 'RU1', x: 0, y: 0 }], [{ ruId: 'RU1', radius: 10, generation: 'density', density: 4 }], 100, 60)[0];
  expect(corner.area).toBeCloseTo(Math.PI*25, 0); expect(corner.target).toBe(3);
  const outside = resolveZones([{ id: 'RU3', x: -100, y: -100 }], [{ ruId: 'RU3', radius: 1 }], 100, 60)[0];
  expect(outside.target).toBe(0);
});
test('uniform placement and reflected random walks remain within circle and field', () => {
  const zones = resolveZones([{ id: 'RU1', x: 1, y: 1 }], [{ ruId: 'RU1', radius: 8 }], 20, 10);
  const zone = zones[0];
  let ue = sampleZone(zone);
  for (let i = 0; i < 1500; i++) {
    expect(insideZone(ue, zone)).toBe(true);
    ue = moveInZone(ue, zone, i % 3 === 0 ? 360 : 36);
  }
  const outline = zoneOutline(zone);
  expect(outline.length).toBeGreaterThan(3);
  expect(outline.every(point => insideZone(point, zone))).toBe(true);
  const huge = resolveZones([{ id: 'RU1', x: 10, y: 5 }], [{ ruId: 'RU1', radius: 100 }], 20, 10)[0];
  expect(zoneOutline(huge)).toHaveLength(4);
});
test('largest remainder allocation has exact total and disabled zones receive no users', () => {
  const zones = [{ target: 3 }, { target: 4 }, { target: 0 }];
  expect(distributePopulation(zones, 3).map(zone => zone.population)).toEqual([1, 2, 0]);
  expect(distributePopulation([{ target: 1 }, { target: 1 }, { target: 1 }], 2).map(zone => zone.population)).toEqual([1, 1, 0]);
});
test('per-RU generation keeps count, demand and IDs; static and route users survive', () => {
  const state = { nextId: 0 };
  const manual = [{ id: 'UE10', x: 2, y: 2, populationSource: 'manual', behavior: { mode: 'static' }, dl_demand: 2, ul_demand: 1 }];
  let users = resizeUePopulation(manual, 99, config(), state);
  expect(users).toHaveLength(8); expect(users[0]).toEqual(manual[0]);
  expect(users.filter(ue => ue.zoneRuId === 'RU1')).toHaveLength(3);
  expect(users.filter(ue => ue.zoneRuId === 'RU2')).toHaveLength(4);
  expect(users.filter(ue => ue.zoneRuId === 'RU1').every(ue => ue.dl_demand === 25 && ue.ul_demand === 5)).toBe(true);
  expect(users.slice(1).every(ue => insideZone(ue, config().zones.find(zone => zone.ruId === ue.zoneRuId)))).toBe(true);
  const small = { ...config(), zones: config().zones.map(zone => ({ ...zone, target: 0 })) };
  expect(resizeUePopulation(users, 99, small, state)).toEqual(manual);
  const restored = resizeUePopulation(manual, 99, config(), state);
  expect(Number(restored[1].id.slice(2))).toBeGreaterThan(17);
  expect(new Set(restored.map(ue => ue.id)).size).toBe(restored.length);
});
test('weighted curve, per-UE zone binding and mixed movement coexist', () => {
  const cfg = { ...config(), zonePopulationCurve: true, routes: [{ id: 'a', points: [{ x: 0, y: 0 }, { x: 90, y: 0 }] }] };
  const manual = [
    { id: 'UE1', x: 0, y: 0, populationSource: 'manual', behavior: { mode: 'static' } },
    { id: 'UE2', x: 0, y: 0, populationSource: 'manual', behavior: { mode: 'route', routeId: 'a', speed: 3.6 } },
    { id: 'UE3', x: 5, y: 5, populationSource: 'manual', behavior: { mode: 'random', zoneRuId: 'RU2', speed: 3.6 } },
  ];
  let users = resizeUePopulation(manual, 3, cfg, { nextId: 0 }).map(ue => initializeUe(ue, cfg));
  expect(users).toHaveLength(6);
  users = users.map(ue => moveUe(ue, cfg));
  expect(users[0].x).toBe(0); expect(users[1].x).toBe(1);
  expect(users[2].zoneRuId).toBe('RU2'); expect(insideZone(users[2], cfg.zones[1])).toBe(true);
  expect(users.filter(ue => ue.populationSource === 'auto' && ue.zoneRuId === 'RU1')).toHaveLength(1);
  expect(users.filter(ue => ue.populationSource === 'auto' && ue.zoneRuId === 'RU2')).toHaveLength(2);
  const shrunk = resizeUePopulation(users, 0, cfg, { nextId: 6 }); expect(shrunk).toHaveLength(3);
});
