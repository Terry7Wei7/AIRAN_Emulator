export function positiveDimension(value, fallback) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : fallback;
}
export function wallGeometry(wall) {
  const { x1, y1, x2, y2 } = wall;
  if (![x1, y1, x2, y2].every(value => Number.isFinite(Number(value)))) return null;
  const dx = x2 - x1, dz = y2 - y1;
  const length = Math.hypot(dx, dz);
  if (length < 0.001) return null;
  return { length, height: positiveDimension(wall.height, 3), thickness: positiveDimension(wall.thickness, 0.2), x: (Number(x1) + Number(x2)) / 2, z: (Number(y1) + Number(y2)) / 2, rotation: -Math.atan2(dz, dx) };
}
