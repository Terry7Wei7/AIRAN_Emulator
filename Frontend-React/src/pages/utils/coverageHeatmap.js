import { wallAttenuation } from './wallMaterials';
import { calculatePeakThroughput } from './nrCalculator';
export const HEATMAP_SCALES = {
  rsrp: { label: 'RSRP', unit: 'dBm', min: -120, max: -60 },
  sinr: { label: 'SINR', unit: 'dB', min: -20, max: 30 },
};
const COLORS = [[2, 132, 199], [34, 197, 94], [250, 204, 21], [245, 158, 11], [220, 38, 38]];
export const HEATMAP_GRADIENT = 'linear-gradient(to right, #0284c7, #22c55e, #facc15, #f59e0b, #dc2626)';
const num = (value, fallback) => Number.isFinite(parseFloat(value)) ? parseFloat(value) : fallback;
export function countCrossedWalls(rx, ry, ux, uy, walls) {
  return wallAttenuation(rx, ry, ux, uy, walls).count;
}
function frequencyGhz(value) {
  const frequency = num(value, 4.85);
  return /mhz/i.test(String(value)) ? frequency / 1000 : frequency;
}
// Spatial estimate using the simulator's path-loss, wall-loss and interference assumptions.
// Unlike actual UE measurements this does not include per-UE seeded shadow fading or A3 history.
export function estimateCoverage(x, y, rus, walls, scene, prbs = calculatePeakThroughput(scene).currentPrb) {
  rus = rus.filter(ru => ru.enabled !== false);
  if (!rus.length) return null;
  const powers = rus.map(ru => {
    const height = num(ru.height, 10) > 0 ? num(ru.height, 10) : 10;
    const distance = Math.max(10, Math.hypot(x - ru.x, y - ru.y, height - 1.5));
    const frequency = Math.max(0.001, frequencyGhz(ru.frequency ?? ru.Frequency ?? scene.freq ?? '4850 MHz'));
    const pathLoss = 35.3 * Math.log10(distance) + 22.4 + 21.3 * Math.log10(frequency)
      + wallAttenuation(ru.x, ru.y, x, y, walls).lossDb;
    return num(ru.tx_power, num(scene.tx_power, 23)) - 10 * Math.log10(prbs)
      - pathLoss + num(ru.ant_gain, 0);
  });
  const rsrp = Math.max(...powers);
  const watts = powers.map(power => Math.pow(10, (power - 30) / 10));
  const bestIndex = powers.indexOf(rsrp);
  const scs = num(scene.scs_khz, Number(String(scene.freq_scs_config || 'FR1_30').split('_')[1]) || 30);
  const noiseDbm = -174 + 10 * Math.log10(12 * scs * 1000) + 7;
  const interference = watts.reduce((sum, power, index) => sum + (index === bestIndex ? 0 : power * 0.5), 0);
  const sinr = Math.max(-20, Math.min(35, 10 * Math.log10(watts[bestIndex] / (interference + Math.pow(10, (noiseDbm - 30) / 10))) - 2));
  return { rsrp, sinr };
}
export function coverageColor(value, metric) {
  const scale = HEATMAP_SCALES[metric];
  const position = Math.max(0, Math.min(1, (value - scale.min) / (scale.max - scale.min))) * (COLORS.length - 1);
  const index = Math.min(COLORS.length - 2, Math.floor(position)), fraction = position - index;
  return `rgb(${COLORS[index].map((channel, i) => Math.round(channel + (COLORS[index + 1][i] - channel) * fraction)).join(',')})`;
}
export function buildCoverageGrid(rus, walls, scene, areaW, areaH) {
  rus = rus.filter(ru => ru.enabled !== false);
  if (!rus.length || !(areaW > 0) || !(areaH > 0)) return [];
  const columns = Math.min(80, Math.max(1, Math.ceil(areaW / 2)));
  const rows = Math.min(60, Math.max(1, Math.ceil(areaH / 2)));
  const cells = [];
  const prbs = calculatePeakThroughput(scene).currentPrb;
  for (let row = 0; row < rows; row++) for (let col = 0; col < columns; col++) {
    cells.push({ x: col / columns, y: row / rows, width: 1 / columns, height: 1 / rows,
      ...estimateCoverage((col + 0.5) / columns * areaW, (row + 0.5) / rows * areaH, rus, walls, scene, prbs) });
  }
  return cells;
}
