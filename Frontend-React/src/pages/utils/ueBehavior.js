import { distributePopulation, findUeZone, insideZone, moveInZone, sampleZone } from './ueZones';
import { getUeSpeed } from './ueSpeed';
export const MODE_LABELS = { inherit: '沿用全域', static: '固定位置', random: '隨機移動', route: '指定路線' };
export const MODE_ICONS = { static: '⌖', random: '⤨', route: '↝' };
export const isManualUe = ue => !!ue.groupId || ue.populationSource === 'manual' || (ue.behavior?.mode && ue.behavior.mode !== 'inherit');
export function resolveUeBehavior(ue, config) {
  const behavior = ue.behavior || {};
  const inherited = !behavior.mode || behavior.mode === 'inherit';
  const mode = inherited ? config.mode : behavior.mode;
  const route = inherited ? ((config.routes || []).find(item => item.id === config.defaultRouteId) || { id: 'global', name: '全域路線', points: config.route || [] })
    : (config.routes || []).find(item => item.id === behavior.routeId);
  const zone = mode === 'random' ? findUeZone(ue, config.zones || []) : null;
  let speed = inherited && behavior.mode === 'inherit' ? config.speed : getUeSpeed({ speed: behavior.speed ?? ue.speed }, config.speed);
  if (zone?.speed != null && inherited) speed = zone.speed;
  return { mode, inherited, zone, speed: mode === 'static' ? 0 : speed,
    points: mode === 'route' ? route?.points || [] : [], routeId: route?.id, routeColor: route?.color, routeName: route?.name || '未選擇路線',
    loop: inherited ? true : behavior.loop !== false,
    routeKey: JSON.stringify([mode, route?.id, route?.points, inherited ? true : behavior.loop !== false]) };
}
export function moveUe(ue, config) {
  const resolved = resolveUeBehavior(ue, config);
  const base = { ...ue, speed: resolved.speed };
  if (resolved.mode === 'static') return { ...base, routeKey: null };
  if (resolved.mode === 'random') {
    if (config.zones?.length) {
      if (!resolved.zone || resolved.zone.area <= 1e-6) return { ...base, routeKey: null };
      return { ...base, ...moveInZone(ue, resolved.zone, resolved.speed), zoneRuId: resolved.zone.ruId, routeKey: null };
    }
    const angle = Math.random() * Math.PI * 2, step = resolved.speed / 3.6;
    return { ...base, x: Math.max(0, Math.min(config.areaW, ue.x + Math.cos(angle) * step)),
      y: Math.max(0, Math.min(config.areaH, ue.y + Math.sin(angle) * step)), routeKey: null };
  }
  const points = resolved.points;
  if (points.length < 2) return base; // Missing/deleted route must not silently become random movement.
  let current = base;
  if (ue.routeKey !== resolved.routeKey) current = { ...base, x: points[0].x, y: points[0].y, routeIndex: 1 };
  const index = Math.max(1, current.routeIndex ?? 1);
  if (index >= points.length) return resolved.loop && resolved.speed > 0
    ? { ...current, x: points[0].x, y: points[0].y, routeIndex: 1, routeKey: resolved.routeKey }
    : { ...current, speed: resolved.loop ? resolved.speed : 0, routeKey: resolved.routeKey };
  const target = points[index], distance = Math.hypot(target.x - current.x, target.y - current.y);
  const step = resolved.speed / 3.6;
  if (step === 0) return { ...current, routeKey: resolved.routeKey };
  if (distance <= step) return { ...current, x: target.x, y: target.y, routeIndex: index + 1, routeKey: resolved.routeKey };
  return { ...current, x: current.x + (target.x - current.x) * step / distance,
    y: current.y + (target.y - current.y) * step / distance, routeIndex: index, routeKey: resolved.routeKey };
}
export function resizeUePopulation(current, count, config, state) {
  if (config.mode === 'random' && config.zones?.length) return resizeZonePopulation(current, count, config, state);
  current.forEach(ue => { state.nextId = Math.max(state.nextId, Number(/^UE(\d+)$/.exec(ue.id)?.[1]) || 0); });
  const manual = current.filter(isManualUe);
  const automatic = current.filter(ue => !isManualUe(ue)).slice(0, Math.max(0, Math.floor(Number(count) || 0)));
  const anchor = manual[0] || current[0] || { x: config.areaW / 2, y: config.areaH / 2 };
  if (!state.anchor) state.anchor = { x: anchor.x, y: anchor.y };
  while (automatic.length < Math.max(0, Math.floor(Number(count) || 0))) {
    const origin = config.mode === 'static' ? state.anchor : config.mode === 'route' && config.route.length >= 2
      ? config.route[0] : { x: Math.random() * config.areaW, y: Math.random() * config.areaH };
    automatic.push({ id: `UE${++state.nextId}`, x: origin.x, y: origin.y, populationSource: 'auto',
      behavior: { mode: 'inherit' }, speed: config.mode === 'static' ? 0 : config.speed,
      dl_demand: config.dlDemand ?? 100, ul_demand: config.ulDemand ?? 20, servingRuId: null, routeIndex: 1 });
  }
  return [...manual, ...automatic];
}
function resizeZonePopulation(current, count, config, state) {
  current.forEach(ue => { state.nextId = Math.max(state.nextId, Number(/^UE(\d+)$/.exec(ue.id)?.[1]) || 0); });
  const manual = current.filter(isManualUe);
  const total = config.zonePopulationCurve ? count : config.zones.reduce((sum, zone) => sum+zone.target, 0);
  const targets = distributePopulation(config.zones, Math.min(total, Math.max(0, 512-manual.length)));
  const automatic = [];
  targets.forEach(zone => {
    const existing = current.filter(ue => !isManualUe(ue) && ue.zoneRuId === zone.ruId).slice(0, zone.population);
    while (existing.length < zone.population) {
      const origin = sampleZone(zone); if (!origin) break;
      existing.push({ id: `UE${++state.nextId}`, ...origin, zoneRuId: zone.ruId, populationSource: 'auto',
        behavior: { mode: 'inherit' }, speed: zone.speed ?? config.speed, servingRuId: null });
    }
    automatic.push(...existing.map(ue => ({ ...ue, dl_demand: zone.dlDemand, ul_demand: zone.ulDemand })));
  });
  return [...manual, ...automatic];
}

export function initializeUe(ue, config) {
  const behavior = resolveUeBehavior(ue, config);
  let origin = behavior.mode === 'route' && behavior.points.length >= 2 ? behavior.points[0] : ue;
  if (behavior.mode === 'random' && behavior.zone && !insideZone(ue, behavior.zone)) origin = sampleZone(behavior.zone) || ue;
  return { ...ue, ...(behavior.zone ? { zoneRuId: behavior.zone.ruId } : {}), x: origin.x, y: origin.y, speed: behavior.speed,
    routeIndex: 1, routeKey: behavior.mode === 'route' ? behavior.routeKey : null,
    servingRuId: null, handoverTriggered: false, handoverFromRuId: null, handoverTargetRuId: null, handoverRsrpDiffDb: null };
}

export function ueTrafficIcon(ue) {
  if (Number(ue.dl_demand) === 2 && Number(ue.ul_demand) === 1) return '💬';
  if (Number(ue.dl_demand) === 25 && Number(ue.ul_demand) === 5) return '📹';
  if (Number(ue.dl_demand) === 100 && Number(ue.ul_demand) === 20) return '▶';
  return '⚙';
}
