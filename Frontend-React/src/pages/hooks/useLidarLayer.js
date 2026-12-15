import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import defaultSource from '../good-20261006.stcm';
import { parseStcm, stcmImage } from '../utils/stcm';
export const DEFAULT_LIDAR_SETTINGS = { visible: true, opacity: 0.75, mode: 'obstacles', sizeMode: 'fit', scale: 1, offsetX: 0, offsetY: 0 };
export function useLidarLayer() {
  const [map, setMap] = useState(null);
  const [settings, setSettings] = useState(DEFAULT_LIDAR_SETTINGS);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const request = useRef(0);
  const load = useCallback(async (read, name) => {
    const id = ++request.current;
    setLoading(true); setError('');
    try {
      const buffer = await read();
      if (id !== request.current) return;
      const parsed = parseStcm(buffer);
      setMap({ ...parsed, name });
      setSettings(DEFAULT_LIDAR_SETTINGS);
    } catch (err) { if (id === request.current) setError(err.message || '光達圖載入失敗'); }
    finally { if (id === request.current) setLoading(false); }
  }, []);
  const loadDefault = useCallback(() => load(async () => {
    const response = await fetch(defaultSource);
    if (!response.ok) throw new Error(`預設光達圖載入失敗：HTTP ${response.status}`);
    return response.arrayBuffer();
  }, 'good-20261006.stcm'), [load]);
  const cancel = useCallback(() => { request.current++; }, []);
  useEffect(() => { loadDefault(); return cancel; }, [loadDefault, cancel]);
  const upload = file => {
    if (!file) return;
    if (!/\.stcm$/i.test(file.name)) { setError('請選擇 .stcm 檔案'); return; }
    if (file.size > 50 * 1024 * 1024) { setError('STCM 檔案上限為 50 MB'); return; }
    load(() => file.arrayBuffer(), file.name);
  };
  const image = useMemo(() => {
    if (!map) return { url: null, error: '' };
    try { return { url: stcmImage(map, settings.mode), error: '' }; }
    catch (err) { return { url: null, error: err.message }; }
  }, [map, settings.mode]);
  const clear = () => { request.current++; setMap(null); setLoading(false); setError(''); };
  return { map, settings, setSettings, url: image.url, error: error || image.error, loading, upload, clear, loadDefault };
}
