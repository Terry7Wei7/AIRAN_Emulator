import { useEffect, useRef, useState } from 'react';
import { getSimulationRuntimes } from '../../api/api';
import { appendRuntime, emptyTrend, loadTrend, saveTrend, TREND_EVENT } from '../utils/radioControlTrend';

export default function useRadioControlTrend(sceneId) {
  const [view, setView] = useState({ sceneId, model: emptyTrend() });
  const [error, setError] = useState('');
  const modelRef = useRef(emptyTrend());
  const captureRef = useRef(null);
  useEffect(() => {
    let alive = true, timer;
    const update = model => { modelRef.current = model; setView({ sceneId, model }); };
    update(loadTrend(sceneId));
    setError('');
    const onUpdate = event => {
      if (event.detail.sceneId === String(sceneId)) update(event.detail.model);
    };
    window.addEventListener(TREND_EVENT, onUpdate);
    const poll = async () => {
      try {
        const model = modelRef.current;
        if (sceneId && !document.hidden && !model.pending && !model.awaitingTickZero) {
          const rows = await getSimulationRuntimes();
          if (!alive || modelRef.current.pending || model.runId !== modelRef.current.runId) return;
          const row = rows.find(item => String(item.sceneId) === String(sceneId));
          const currentTick = modelRef.current.samples.at(-1)?.tick;
          if (row && Number(row.tick) < currentTick && currentTick !== model.samples.at(-1)?.tick) return;
          saveTrend(sceneId, appendRuntime(modelRef.current, row));
          setError(row ? '' : '此場景尚無模擬資料，請先開始模擬。');
        }
      } catch (err) { if (alive) setError('吞吐量資料讀取失敗：' + err.message); }
      finally { if (alive && sceneId) timer = setTimeout(poll, 1000); }
    };
    if (sceneId) poll();
    return () => { alive = false; clearTimeout(timer); window.removeEventListener(TREND_EVENT, onUpdate); };
  }, [sceneId]);

  const begin = () => {
    const model = modelRef.current;
    captureRef.current = { sceneId, runId: model.runId, beforeTick: model.samples.at(-1)?.tick ?? -1 };
    saveTrend(sceneId, { ...model, pending: true });
  };
  const finish = result => {
    const capture = captureRef.current;
    if (!capture) return;
    const model = loadTrend(capture.sceneId);
    if (model.runId !== capture.runId) return; // A new simulation supersedes an old deployment response.
    saveTrend(capture.sceneId, { ...model, pending: false,
      deployment: result?.status === 'DEPLOYED' ? {
        beforeTick: capture.beforeTick, recordId: result.recordId, targets: result.affectedUes || [],
      } : model.deployment,
    });
    captureRef.current = null;
  };
  return { model: view.sceneId === sceneId ? view.model : emptyTrend(), error, begin, finish };
}
