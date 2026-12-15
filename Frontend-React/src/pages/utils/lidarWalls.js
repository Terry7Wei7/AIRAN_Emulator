import { lidarBounds } from './stcm';

export const WALL_DETECTION_DEFAULTS = { threshold: 70, minLength: 0.8, maxGap: 0.15 };
const MAX_WALLS = 250;

// Grid -> sparse occupancy -> Hough lines -> contiguous supported segments.
// Unknown cells (raw 0, displayed gray 128) are never considered obstacles.
export function detectLidarWalls(map, options = {}) {
  if (!map) throw new Error('請先載入光達圖');
  return detectRasterWalls(map, options, (x, y, threshold) => {
    const raw = map.cells[(map.height - 1 - y) * map.width + x];
    const gray = (raw < 128 ? raw : raw - 256) + 128;
    return raw !== 0 && gray <= threshold;
  });
}

export function detectRasterWalls(map, options, isWallPixel) {
  const opts = { ...WALL_DETECTION_DEFAULTS, ...options };
  if (!map || !Number.isFinite(opts.threshold) || opts.threshold < 1 || opts.threshold > 127
    || !(opts.minLength > 0) || !(opts.maxGap >= 0)) throw new Error('牆線辨識參數無效');
  const stride = Math.max(1, Math.ceil(Math.max(map.width, map.height) / 1200));
  const width = Math.ceil(map.width / stride), height = Math.ceil(map.height / stride);
  const mask = new Uint8Array(width * height);
  for (let row = 0; row < map.height; row++) for (let col = 0; col < map.width; col++) {
    if (isWallPixel(col, row, opts.threshold)) {
      mask[Math.floor(row / stride) * width + Math.floor(col / stride)] = 1;
    }
  }
  // Thin filled obstacle strokes so their two edges do not become duplicate walls.
  for (let iteration = 0; iteration < 40; iteration++) {
    let changed = false;
    for (let pass = 0; pass < 2; pass++) {
      const remove = [];
      for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
        const i = y * width + x;
        if (!mask[i]) continue;
        const n = [mask[i-width], mask[i-width+1], mask[i+1], mask[i+width+1], mask[i+width], mask[i+width-1], mask[i-1], mask[i-width-1]];
        const count = n.reduce((sum, v) => sum + v, 0);
        if (count < 2 || count > 6) continue;
        let transitions = 0;
        for (let k = 0; k < 8; k++) if (!n[k] && n[(k+1)%8]) transitions++;
        if (transitions !== 1) continue;
        if (pass === 0 ? (!n[0] || !n[2] || !n[4]) && (!n[2] || !n[4] || !n[6])
          : (!n[0] || !n[2] || !n[6]) && (!n[0] || !n[4] || !n[6])) remove.push(i);
      }
      remove.forEach(i => { mask[i] = 0; });
      changed = changed || remove.length > 0;
    }
    if (!changed) break;
  }
  const points = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (mask[y*width+x]) points.push({ x, y });
  if (points.length > 60000) throw new Error('深色區域過多，請降低黑色門檻後重試');
  const metricX = stride * map.resolutionX, metricY = stride * map.resolutionY;
  const radius = Math.ceil(Math.hypot(width, height)), bins = radius * 2 + 1;
  const accumulator = new Uint32Array(180 * bins);
  const cos = [], sin = [];
  for (let a = 0; a < 180; a++) {
    cos[a] = Math.cos(a*Math.PI/180); sin[a] = Math.sin(a*Math.PI/180);
    for (const p of points) accumulator[a*bins + Math.round(p.x*cos[a]+p.y*sin[a]) + radius]++;
  }
  const peaks = [];
  const minimum = Math.max(4, Math.floor(opts.minLength / Math.max(metricX,metricY) * 0.35));
  for (let a = 0; a < 180; a++) for (let r = 1; r < bins-1; r++) {
    const i = a*bins+r, score = accumulator[i];
    if (score >= minimum && score >= accumulator[i-1] && score > accumulator[i+1]
      && (a === 0 || score >= accumulator[i-bins]) && (a === 179 || score >= accumulator[i+bins])) peaks.push({ a, rho:r-radius, score });
  }
  peaks.sort((a,b) => b.score-a.score);
  const used = new Uint8Array(points.length), segments = [];
  for (const peak of peaks.slice(0, 3000)) {
    const c = cos[peak.a], s = sin[peak.a];
    const alongM = Math.hypot(s*metricX,c*metricY);
    const gap = Math.max(1.6,opts.maxGap/alongM);
    const candidates = [];
    points.forEach((p,index) => {
      if (!used[index] && Math.abs(p.x*c+p.y*s-peak.rho) <= 1.2) candidates.push({ t:-p.x*s+p.y*c,index });
    });
    candidates.sort((a,b) => a.t-b.t);
    let start = 0;
    for (let end = 1; end <= candidates.length; end++) {
      if (end < candidates.length && candidates[end].t-candidates[end-1].t <= gap) continue;
      if (end-start >= minimum) {
        const left = candidates[start].t, right = candidates[end-1].t;
        if ((right-left)*alongM >= opts.minLength && end-start >= (right-left)*0.35) {
          const toPixel = t => ({ x: Math.min(map.width-0.5,Math.max(0.5,(peak.rho*c-t*s+0.5)*stride)),
            y: Math.min(map.height-0.5,Math.max(0.5,(peak.rho*s+t*c+0.5)*stride)) });
          const a = toPixel(left), b = toPixel(right);
          segments.push({ x1:a.x/map.width, y1:a.y/map.height, x2:b.x/map.width, y2:b.y/map.height });
          for (let i = start; i < end; i++) used[candidates[i].index] = 1;
          if (segments.length >= MAX_WALLS) return { segments, truncated:true, points:points.length };
        }
      }
      start = end;
    }
  }
  return { segments, truncated:false, points:points.length };
}

// Clip imported walls to scene bounds instead of pinning out-of-bounds endpoints.
export function projectLidarWalls(segments, map, settings, areaW, areaH) {
  if (!map || !(areaW > 0 && areaH > 0)) return [];
  const bounds = lidarBounds(map,areaW,areaH,settings);
  return segments.flatMap(s => {
    let x1=bounds.x+s.x1*bounds.width, y1=bounds.y+s.y1*bounds.height;
    const dx=(s.x2-s.x1)*bounds.width, dy=(s.y2-s.y1)*bounds.height;
    let from=0,to=1;
    for (const [p,q] of [[-dx,x1],[dx,areaW-x1],[-dy,y1],[dy,areaH-y1]]) {
      if (Math.abs(p)<1e-12) { if (q<0) return []; }
      else if (p<0) from=Math.max(from,q/p); else to=Math.min(to,q/p);
    }
    if (from>to || Math.hypot(dx,dy)*(to-from)<0.05) return [];
    const round=v=>Math.round(v*1000)/1000;
    return [{ x1:round(x1+from*dx), y1:round(y1+from*dy), x2:round(x1+to*dx), y2:round(y1+to*dy) }];
  });
}
