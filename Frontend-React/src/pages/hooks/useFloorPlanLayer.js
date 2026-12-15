import { useCallback, useEffect, useRef, useState } from 'react';
import { readFloorPlan } from '../utils/floorPlanWalls';

const defaults = { visible: true, opacity: 0.5, sizeMode: 'fit', scale: 1, offsetX: 0, offsetY: 0 };

export function useFloorPlanLayer() {
  const [layer, setLayer] = useState(null);
  const [settings, setSettings] = useState(defaults);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(0);

  useEffect(() => () => { request.current++; }, []);
  useEffect(() => {
    if (!layer) return;
    return () => URL.revokeObjectURL(layer.url);
  }, [layer]);

  const clear = useCallback(() => {
    request.current++;
    setLayer(null);
    setLoading(false);
    setError('');
  }, []);

  const upload = async file => {
    if (!file) return;
    if (!/\.(?:png|jpe?g)$/i.test(file.name) && !['image/png', 'image/jpeg'].includes(file.type)) {
      setError('請選擇 PNG 或 JPEG 平面圖。');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError('平面圖檔案上限為 20 MB。');
      return;
    }
    const id = ++request.current;
    const url = URL.createObjectURL(file);
    let retain = false;
    setLoading(true);
    setError('');
    try {
      const map = await readFloorPlan(url, file.name);
      if (request.current !== id) return;
      retain = true;
      setLayer({ map, url });
      setSettings(defaults);
    } catch (e) {
      if (request.current === id) setError(e.message);
    } finally {
      if (!retain) URL.revokeObjectURL(url);
      if (request.current === id) setLoading(false);
    }
  };

  return { map: layer?.map, url: layer?.url, settings, setSettings, loading, error, upload, clear };
}
