import { useEffect, useRef, useState } from 'react';
import { sionnaCoverageRequest } from '../utils/sionnaCoverage';
import { API_HEADERS } from '../constants';

export function useSionnaCoverage({ scene, rus, walls, cellSize, height, enabled }) {
  const key = JSON.stringify(sionnaCoverageRequest(scene, rus, walls, cellSize, height));
  const cache = useRef(new Map());
  const [refreshId, setRefreshId] = useState(0);
  const [state, setState] = useState({ key: null, data: null, loading: false, error: '' });
  useEffect(() => {
    if (!enabled) return;
    if (cache.current.has(key)) {
      setState({ key, data: cache.current.get(key), loading: false, error: '' }); return;
    }
    const controller = new AbortController();
    let timer;
    setState({ key, data: null, loading: true, error: '' });
    const run = async (attempt = 0) => {
      try {
        const response = await fetch('/api/topology/propagation/coverage', {
          method: 'POST', headers: API_HEADERS, body: key, signal: controller.signal,
        });
        if (response.status === 429 && attempt < 3) {
          timer = setTimeout(() => run(attempt + 1), 2000); return;
        }
        if (!response.ok) throw new Error(response.status === 429 ? 'Sionna 忙碌中，請稍後按更新熱力圖。' : `Sionna 熱力圖計算失敗（HTTP ${response.status}），請檢查 Python 服務。`);
        const data = await response.json();
        if (data.engine !== 'sionna-rt' || !Number.isInteger(data.columns) || !Number.isInteger(data.rows) || data.columns < 1 || data.rows < 1
          || data.columns * data.rows > 1024 || data.rsrp_dbm?.length !== data.columns * data.rows || data.sinr_db?.length !== data.columns * data.rows)
          throw new Error('Sionna 熱力圖資料不完整。');
        if (controller.signal.aborted) return;
        cache.current.set(key, data);
        if (cache.current.size > 4) cache.current.delete(cache.current.keys().next().value);
        setState({ key, data, loading: false, error: '' });
      } catch (error) {
        if (!controller.signal.aborted) setState({ key, data: null, loading: false, error: error.message });
      }
    };
    timer = setTimeout(run, 700);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [key, enabled, refreshId]);
  return { data: enabled && state.key === key ? state.data : null,
    loading: enabled && (state.key !== key || state.loading), error: enabled && state.key === key ? state.error : '',
    refresh: () => { cache.current.delete(key); setRefreshId(value => value + 1); } };
}
