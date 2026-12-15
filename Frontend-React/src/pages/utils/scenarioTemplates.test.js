import { applyScenario, captureScenario } from './scenarioTemplates';
import { resizeUePopulation } from './ueBehavior';
const config = { duration: 100, speed: 5, mode: 'route', a3Offset: 4, timeToTrigger: 200,
  dlDemand: 25, ulDemand: 5, timeline: [{ t: 0, count: 3 }],
  routes: [{ name: 'A', points: [{ x: .1, y: .2 }, { x: .9, y: .8 }] }] };
test('same template adapts routes and zones across scenes without copying RU identities', () => {
  const source = { area_w: 100, area_h: 50, name: '場地', ue_routes: [{ id: 'manual', points: [] }],
    ue_zones: [{ ruId: 'RU9', radius: 12 }] };
  const small = applyScenario(source, [{ id: 'RU9' }], config, '情境A');
  const large = applyScenario({ area_w: 200, area_h: 100 }, [{ id: 'RU3' }], config, '情境A');
  expect(small.name).toBe('場地');
  expect(small.ue_routes[0].id).toBe('manual');
  expect(small.ue_routes.find(route => route.id === small.default_ue_route_id).points[0]).toEqual({ x: 10, y: 10 });
  expect(large.ue_routes[0].points[0]).toEqual({ x: 20, y: 20 });
  expect(large.ue_zones[0]).toMatchObject({ ruId: 'RU3', dlDemand: 25, count: 1 });
  expect(small.ue_zones[0].radius).toBe(12);
  expect(source.ue_routes).toHaveLength(1);
});
test('capture converts routes to portable normalized coordinates', () => {
  const scene = applyScenario({ area_w: 200, area_h: 100 }, [], config, 'A');
  const captured = captureScenario(scene, { simulationTime: 100, mobilitySpeed: 5, movementMode: 'route',
    a3Offset: 4, timeToTrigger: 200, ueTimeline: config.timeline });
  expect(captured).toEqual(config);
});
test('new automatic fixed/route UEs use template demand rather than the old 100/20 defaults', () => {
  const ues = resizeUePopulation([], 2, { mode: 'static', areaW: 100, areaH: 50, speed: 0,
    dlDemand: 25, ulDemand: 5 }, { nextId: 0, anchor: null });
  expect(ues.every(ue => ue.dl_demand === 25 && ue.ul_demand === 5)).toBe(true);
});
