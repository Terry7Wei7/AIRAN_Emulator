export function captureScenario(scene, sim) {
  return {
    duration: sim.simulationTime, speed: sim.mobilitySpeed, mode: sim.movementMode,
    a3Offset: sim.a3Offset, timeToTrigger: sim.timeToTrigger,
    dlDemand: scene.ue_defaults?.dlDemand ?? 100, ulDemand: scene.ue_defaults?.ulDemand ?? 20,
    timeline: sim.ueTimeline.filter(slot => slot.t <= sim.simulationTime).map(slot => ({ ...slot })),
    routes: [...(scene.ue_routes || [])].sort((a, b) => (a.id === scene.default_ue_route_id ? -1 : 0) - (b.id === scene.default_ue_route_id ? -1 : 0)).map(route => ({ name: route.name,
      points: route.points.map(point => ({ x: Math.max(0, Math.min(1, point.x / scene.area_w)),
        y: Math.max(0, Math.min(1, point.y / scene.area_h)) })) })),
  };
}
export function applyScenario(scene, rus, config, name) {
  const existing = scene.ue_routes || [];
  const used = new Set(existing.map(route => route.id));
  const routes = config.routes.map((route, index) => {
    let id = `preset-route-${index + 1}`;
    while (used.has(id)) id += '-copy';
    used.add(id);
    return { id, name: route.name,
    points: route.points.map(point => ({ x: point.x * scene.area_w, y: point.y * scene.area_h })) }; });
  return { ...scene, applied_scenario_name: name,
    ue_defaults: { ...scene.ue_defaults, duration: config.duration, speed: config.speed, mode: config.mode,
      a3Offset: config.a3Offset, timeToTrigger: config.timeToTrigger, timeline: config.timeline,
      dlDemand: config.dlDemand, ulDemand: config.ulDemand },
    ue_routes: [...existing, ...routes], default_ue_route_id: routes[0]?.id ?? null,
    ue_zone_population_curve: true,
    ue_zones: rus.map(ru => ({ ...(scene.ue_zones || []).find(zone => zone.ruId === ru.id),
      ruId: ru.id, enabled: ru.enabled !== false, generation: 'count', count: 1,
      dlDemand: config.dlDemand, ulDemand: config.ulDemand, speed: config.speed })),
  };
}
