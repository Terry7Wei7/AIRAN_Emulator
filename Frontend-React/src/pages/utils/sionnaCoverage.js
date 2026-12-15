import { buildTopologyJson } from './nrCalculator';
import { coverageColor } from './coverageHeatmap';

export function sionnaCoverageRequest(scene, rus, walls, cellSize = 2, height = 1.5) {
  const payload = buildTopologyJson(scene, rus, [], walls);
  return { topology: {
    meta: { carrier: payload.meta.carrier, area: payload.meta.area, tx_power_dbm: payload.meta.tx_power_dbm,
      freq_scs_config: payload.meta.freq_scs_config, noise_figure_db: scene.noise_figure_db ?? 7 },
    ru_list: payload.ru_list, topology: { walls: payload.topology.walls },
  }, cell_size_m: cellSize, sample_height_m: height };
}

// Texture row 0 is scene y=0. See mesh UVs in Topology3D (V=0 maps to z=0).
export function coveragePixels(map, metric) {
  const count = map.columns * map.rows;
  const values = metric === 'sinr' ? map.sinr_db : map.rsrp_dbm;
  if (!Array.isArray(values) || values.length !== count) throw new Error('Invalid Sionna coverage grid');
  const pixels = new Uint8Array(count * 4);
  values.forEach((value, index) => {
    if (typeof value !== 'number' || !Number.isFinite(value)) return;
    const rgb = coverageColor(value, metric).match(/\d+/g).map(Number);
    pixels.set([...rgb, 255], index * 4);
  });
  return pixels;
}
