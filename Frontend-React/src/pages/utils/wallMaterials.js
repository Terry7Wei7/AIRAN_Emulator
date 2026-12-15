export const WALL_MATERIALS = [
  { id: 'concrete', label: '標準混凝土實心牆', lossDb: 30, color: '#475569', width: 5 },
  { id: 'calcium_silicate', label: '雙面矽酸鈣輕隔間', lossDb: 9, color: '#d97706', width: 3 },
];
const LEGACY = { id: '', label: '舊版未指定材質', lossDb: 10, color: '#334155', width: 4 };
export const wallMaterial = wall => WALL_MATERIALS.find(item => item.id === wall?.material) || LEGACY;
const cross = (ax, ay, bx, by) => ax * by - ay * bx;
export function wallAttenuation(rx, ry, ux, uy, walls = []) {
  const hits = [];
  for (const wall of walls) {
    if (![wall.x1, wall.y1, wall.x2, wall.y2].every(Number.isFinite)) continue;
    const dx = ux - rx, dy = uy - ry, wx = wall.x2 - wall.x1, wy = wall.y2 - wall.y1;
    const denominator = cross(dx, dy, wx, wy);
    if (Math.abs(denominator) < 1e-9) continue;
    const ax = wall.x1 - rx, ay = wall.y1 - ry;
    const t = cross(ax, ay, wx, wy) / denominator, u = cross(ax, ay, dx, dy) / denominator;
    if (t <= 1e-9 || t >= 1 - 1e-9 || u < -1e-9 || u > 1 + 1e-9) continue;
    const existing = hits.find(hit => Math.abs(hit.t - t) < 1e-9);
    const loss = wallMaterial(wall).lossDb;
    if (existing) existing.loss = Math.max(existing.loss, loss);
    else hits.push({ t, loss });
  }
  return { count: hits.length, lossDb: hits.reduce((sum, hit) => sum + hit.loss, 0) };
}
