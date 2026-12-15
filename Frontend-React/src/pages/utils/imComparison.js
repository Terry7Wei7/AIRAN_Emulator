export function imSummary(points, prefix, percent = false) {
  const before = points.map(p => p[`${prefix}Before`]).filter(Number.isFinite);
  const after = points.map(p => p[`${prefix}After`]).filter(Number.isFinite);
  const mean = rows => rows.length ? rows.reduce((a,b) => a+b,0)/rows.length : null;
  const beforeAvg = mean(before), afterAvg = mean(after), delta = beforeAvg === null || afterAvg === null ? null : afterAvg-beforeAvg;
  return { beforeAvg, afterAvg, delta, deltaPct: percent && delta !== null && beforeAvg !== 0 ? delta/beforeAvg*100 : null, beforeCount:before.length,afterCount:after.length };
}
