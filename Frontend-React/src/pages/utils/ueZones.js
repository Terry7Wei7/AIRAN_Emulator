export const MAX_ZONE_UES = 512;
const num = (value, fallback) => Number.isFinite(Number(value)) && value !== null && value !== '' ? Number(value) : fallback;
export function ruCoverageRadius(ru) {
  const power = num(ru.txPower ?? ru.tx_power ?? ru.power, 23);
  return Math.max(.1, Math.min(100000, 20 * 10 ** ((power - 23) / 20)));
}
export function insideZone(point, zone, tolerance = 1e-7) {
  return point.x >= -tolerance && point.y >= -tolerance && point.x <= zone.areaW + tolerance && point.y <= zone.areaH + tolerance
    && Math.hypot(point.x-zone.x, point.y-zone.y) <= zone.radius + tolerance;
}
export function zoneArea(zone) {
  const { x, y, radius: r, areaW: w, areaH: h } = zone;
  if (!(w > 0 && h > 0 && r > 0)) return 0;
  const left = Math.max(0, x-r), right = Math.min(w, x+r);
  if (right <= left || y+r <= 0 || y-r >= h) return 0;
  if (x-r >= 0 && x+r <= w && y-r >= 0 && y+r <= h) return Math.PI*r*r;
  if ([[0, 0], [w, 0], [0, h], [w, h]].every(([px, py]) => Math.hypot(px-x, py-y) <= r)) return w*h;
  // Integrate the circle clipped to the field (Simpson rule). Density uses usable area.
  const steps = 256, dx = (right-left)/steps;
  const span = px => {
    const half = Math.sqrt(Math.max(0, r*r-(px-x)**2));
    return Math.max(0, Math.min(h, y+half)-Math.max(0, y-half));
  };
  let sum = span(left)+span(right);
  for (let i = 1; i < steps; i++) sum += (i % 2 ? 4 : 2)*span(left+i*dx);
  return sum*dx/3;
}
export function resolveZones(rus = [], settings = [], areaW = 100, areaH = 60) {
  settings = Array.isArray(settings) ? settings : [];
  return rus.map(ru => {
    const saved = settings.find(zone => zone.ruId === ru.id) || {};
    const zone = { ...saved, ruId: ru.id, x: num(ru.x, 0), y: num(ru.y, 0), areaW, areaH,
      radius: Math.max(.1, Math.min(100000, num(saved.radius, ruCoverageRadius(ru)))),
      enabled: saved.enabled !== false, generation: saved.generation === 'density' ? 'density' : 'count',
      count: Math.max(0, Math.min(MAX_ZONE_UES, Math.floor(num(saved.count, 3)))),
      density: Math.max(0, num(saved.density, 1)), dlDemand: Math.max(0, num(saved.dlDemand, 100)),
      ulDemand: Math.max(0, num(saved.ulDemand, 20)), speed: saved.speed == null ? null : Math.max(0, num(saved.speed, 3)),
    };
    zone.area = zoneArea(zone);
    zone.target = !zone.enabled || zone.area <= 1e-6 ? 0 : zone.generation === 'density'
      ? Math.min(MAX_ZONE_UES, Math.round(zone.density*zone.area/100)) : zone.count;
    return zone;
  });
}
export function distributePopulation(zones, total) {
  const sum = zones.reduce((value, zone) => value+zone.target, 0);
  if (!sum) return zones.map(zone => ({ ...zone, population: 0 }));
  total = Math.max(0, Math.min(MAX_ZONE_UES, Math.floor(total)));
  const quotas = zones.map(zone => total*zone.target/sum);
  const counts = quotas.map(Math.floor);
  const order = quotas.map((value, index) => ({ index, fraction: value-counts[index] }))
    .sort((a, b) => b.fraction-a.fraction || a.index-b.index);
  const remaining = total-counts.reduce((a, b) => a+b, 0);
  for (let i = 0; i < remaining; i++) counts[order[i].index]++;
  return zones.map((zone, index) => ({ ...zone, population: counts[index] }));
}
export function projectIntoZone(point, zone) {
  const bounded = { x: Math.max(0, Math.min(zone.areaW, point.x)), y: Math.max(0, Math.min(zone.areaH, point.y)) };
  if (insideZone(bounded, zone)) return bounded;
  const anchor = { x: Math.max(0, Math.min(zone.areaW, zone.x)), y: Math.max(0, Math.min(zone.areaH, zone.y)) };
  if (!insideZone(anchor, zone)) return null;
  let low = 0, high = 1;
  for (let i = 0; i < 40; i++) {
    const t = (low+high)/2;
    if (insideZone({ x: anchor.x+(bounded.x-anchor.x)*t, y: anchor.y+(bounded.y-anchor.y)*t }, zone, 0)) low=t;
    else high=t;
  }
  return { x: anchor.x+(bounded.x-anchor.x)*low, y: anchor.y+(bounded.y-anchor.y)*low };
}
export function sampleZone(zone) {
  if (zone.area <= 1e-6) return null;
  const left = Math.max(0, zone.x-zone.radius), right = Math.min(zone.areaW, zone.x+zone.radius);
  const top = Math.max(0, zone.y-zone.radius), bottom = Math.min(zone.areaH, zone.y+zone.radius);
  for (let i = 0; i < 96; i++) {
    const point = { x: left+Math.random()*(right-left), y: top+Math.random()*(bottom-top) };
    if (insideZone(point, zone, 0)) return point;
  }
  return projectIntoZone({ x: zone.x, y: zone.y }, zone);
}
export function findUeZone(ue, zones) {
  const id = ue.behavior?.zoneRuId || ue.zoneRuId;
  if (id) return zones.find(zone => zone.ruId === id) || null;
  return zones.filter(zone => zone.area > 1e-6).reduce((best, zone) => !best || Math.hypot(zone.x-ue.x, zone.y-ue.y) < Math.hypot(best.x-ue.x, best.y-ue.y) ? zone : best, null);
}
export function moveInZone(ue, zone, speed) {
  let point = projectIntoZone(ue, zone);
  if (!point || speed <= 0) return point || { x: ue.x, y: ue.y };
  let remaining = speed/3.6;
  const angle = Math.random()*Math.PI*2;
  let vx = Math.cos(angle), vy = Math.sin(angle);
  for (let bounce = 0; bounce < 16 && remaining > 1e-8; bounce++) {
    const dx = point.x-zone.x, dy = point.y-zone.y;
    const dot = dx*vx+dy*vy;
    const circle = Math.max(0, -dot+Math.sqrt(Math.max(0, dot*dot-(dx*dx+dy*dy-zone.radius**2))));
    const edgeX = Math.abs(vx) < 1e-12 ? Infinity : Math.max(0, ((vx > 0 ? zone.areaW : 0)-point.x)/vx);
    const edgeY = Math.abs(vy) < 1e-12 ? Infinity : Math.max(0, ((vy > 0 ? zone.areaH : 0)-point.y)/vy);
    const distance = Math.min(remaining, circle, edgeX, edgeY);
    point = { x: point.x+vx*distance, y: point.y+vy*distance };
    remaining -= distance;
    if (remaining <= 1e-8) break;
    if (Math.abs(distance-circle) < 1e-7) {
      const nx = (point.x-zone.x)/zone.radius, ny = (point.y-zone.y)/zone.radius;
      const projection = vx*nx+vy*ny;
      vx -= 2*projection*nx; vy -= 2*projection*ny;
    }
    if (Math.abs(distance-edgeX) < 1e-7) vx = -vx;
    if (Math.abs(distance-edgeY) < 1e-7) vy = -vy;
    point = projectIntoZone(point, zone) || point;
  }
  return projectIntoZone(point, zone) || { x: ue.x, y: ue.y };
}

export function zoneOutline(zone, segments = 96) {
  let points = Array.from({ length: segments }, (_, i) => ({ x: zone.x+zone.radius*Math.cos(2*Math.PI*i/segments), y: zone.y+zone.radius*Math.sin(2*Math.PI*i/segments) }));
  for (const [axis, bound, minimum] of [['x', 0, true], ['x', zone.areaW, false], ['y', 0, true], ['y', zone.areaH, false]]) {
    const input = points;
    const output = [];
    const inside = point => minimum ? point[axis] >= bound : point[axis] <= bound;
    input.forEach((end, index) => {
      const start = input[(index+input.length-1)%input.length];
      if (inside(start) !== inside(end)) {
        const t = (bound-start[axis])/(end[axis]-start[axis]);
        output.push({ x: start.x+t*(end.x-start.x), y: start.y+t*(end.y-start.y) });
      }
      if (inside(end)) output.push(end);
    });
    points = output;
  }
  return points;
}
