import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { detectLidarWalls, projectLidarWalls, WALL_DETECTION_DEFAULTS } from '../utils/lidarWalls';

const LIDAR_SOURCE = {
  id: 'lidar',
  label: '光達',
  metadataKey: 'lidar_import',
  detect: detectLidarWalls,
  defaults: WALL_DETECTION_DEFAULTS,
};

export function useLidarWalls(props) {
  return useMapWalls(props, LIDAR_SOURCE);
}

export function useMapWalls({ layer, areaW, areaH, sceneId, walls, setWalls, setScene, sceneImport, disabled, detectionScale }, source) {
  const [options, setOptions] = useState(source.defaults);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [undo, setUndo] = useState(null);
  const [message, setMessage] = useState('');
  const request = useRef(0), timer = useRef(null);
  const key = JSON.stringify([options, detectionScale]);
  const invalidate = useCallback(() => { request.current++; clearTimeout(timer.current); }, []);
  useEffect(() => {
    invalidate(); setResult(null); setBusy(false); setError(''); setMessage(''); setUndo(null);
    return invalidate;
  }, [layer.map, key, sceneId, invalidate]);
  const valid = result?.map === layer.map && result?.key === key && result?.sceneId === sceneId;
  const preview = useMemo(() => valid ? projectLidarWalls(result.segments, layer.map, layer.settings, areaW, areaH) : [],
    [valid, result, layer.map, layer.settings, areaW, areaH]);
  const analyze = () => {
    if (disabled || !layer.map) return;
    const id = ++request.current;
    setBusy(true); setError(''); setMessage(''); setResult(null);
    // Paint the processing state before bounded grid/Hough processing begins.
    timer.current = setTimeout(() => {
      try {
        const found = source.detect(layer.map, options, detectionScale);
        if (id === request.current) setResult({ ...found, map:layer.map, key, sceneId });
      } catch (e) { if (id === request.current) setError(e.message); }
      finally { if (id === request.current) setBusy(false); }
    },30);
  };
  const apply = () => {
    if (disabled || !preview.length) return;
    const batch = `${source.id}-${Date.now()}-${Math.random().toString(36).slice(2,8)}`;
    const imported = preview.map((line,index) => ({ ...line, id:`${batch}-${index}`, source:source.id,
      material:'concrete', height:3, thickness:0.2 }));
    const next = [...walls.filter(w => w.source !== source.id), ...imported];
    setWalls(next); setUndo({ before:walls, after:next, beforeImport:sceneImport });
    setMessage(`已套用 ${imported.length} 段牆線；可點選端點調整或在已繪牆面刪除，再切換 3D 預覽。`);
    setScene(previous => ({ ...previous, [source.metadataKey]: { name:layer.map.name, settings:{...layer.settings},
      detection:{...options}, wallCount:imported.length, importedAt:new Date().toISOString() } }));
    setResult(null);
  };
  return { options, setOptions, analyze, preview, busy, error, message, truncated:valid && result.truncated,
    hasResult:valid, detectedCount:valid ? result.segments.length : 0, apply,
    canUndo:!!undo && walls === undo.after && !disabled,
    undo:() => { if (undo && walls === undo.after && !disabled) { setWalls(undo.before); setScene(previous => { const next={...previous}; if (undo.beforeImport === undefined) delete next[source.metadataKey]; else next[source.metadataKey]=undo.beforeImport; return next; }); setUndo(null); setMessage(`已撤銷本次${source.label}牆線套用。`); } },
    cancel:() => { request.current++; clearTimeout(timer.current); setResult(null); setBusy(false); } };
}
