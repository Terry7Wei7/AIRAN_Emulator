import { API_HEADERS } from '../constants';
import { sionnaCoverageRequest } from './sionnaCoverage';
import { buildTopologyJson } from './nrCalculator';
export const PATH_STYLES = {
  los: { label: '直達', color: '#0284c7' }, reflection: { label: '反射', color: '#8b5cf6' },
  refraction: { label: '穿透／折射', color: '#f97316' }, mixed: { label: '混合', color: '#db2777' },
};
export function inspectionRequest(scene, rus, walls, ue) {
  if (!ue) return null;
  const { topology } = sionnaCoverageRequest(scene, rus, walls);
  topology.ue_list = buildTopologyJson(scene, rus, [ue], walls).ue_list.map(row => ({ ...row, active: ue.active !== false }));
  return { topology, ue_id: ue.id };
}
export function fixedPositionAfter(current, before, beforeResult) {
  const request = JSON.parse(JSON.stringify(current));
  const ue = JSON.parse(JSON.stringify(before.topology.ue_list[0]));
  ue.serving_ru_id = beforeResult.analysis.serving_ru_id;
  request.topology.ue_list = [ue];
  request.ue_id = before.ue_id;
  return request;
}
export function filterPaths(result, ruFilter) {
  if (!result) return [];
  const ruId = ruFilter === 'serving' ? result.analysis.serving_ru_id : ruFilter;
  return (result.paths || []).filter(path => ruId === 'all' || path.ru_id === ruId);
}
export function interferenceRows(before, after) {
  const beforeMap = new Map((before?.ranking || []).map(row => [row.ru_id, row]));
  const afterMap = new Map((after?.ranking || []).map(row => [row.ru_id, row]));
  return [...new Set([...beforeMap.keys(), ...afterMap.keys()])].map(id => ({ id, before: beforeMap.get(id), after: afterMap.get(id) }));
}
export async function fetchInspection(request, signal) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await fetch('/api/topology/propagation/inspect', { method: 'POST',
      headers: API_HEADERS, body: JSON.stringify(request), signal });
    if (response.status === 429 && attempt < 3) {
      await new Promise((resolve, reject) => {
        const abort = () => { clearTimeout(timer); reject(new DOMException('Aborted', 'AbortError')); };
        const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, 1000);
        signal.addEventListener('abort', abort, { once: true });
        if (signal.aborted) abort();
      });
      continue;
    }
    if (!response.ok) throw new Error(response.status === 429 ? 'Sionna 忙碌中，請稍後更新 UE 分析。' : `Sionna UE 分析失敗（HTTP ${response.status}），請檢查 Python 服務。`);
    const data = await response.json();
    if (data.engine !== 'sionna-rt' || data.ue_id !== request.ue_id || !data.analysis || !Array.isArray(data.paths)) throw new Error('UE 多徑分析資料不完整。');
    return data;
  }
}
