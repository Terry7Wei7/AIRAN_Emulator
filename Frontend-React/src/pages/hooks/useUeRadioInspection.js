import { useEffect, useRef, useState } from 'react';
import { inspectionRequest, fixedPositionAfter, fetchInspection } from '../utils/ueRadioInspection';
export function useUeRadioInspection({ scene, sceneId, rus, walls, ue, enabled }) {
  const key = JSON.stringify(inspectionRequest(scene, rus, walls, ue));
  const canInspect = enabled && !!ue && ue.active !== false;
  const context = `${sceneId ?? 'draft'}:${ue?.id || ''}`;
  const [refreshId, setRefreshId] = useState(0);
  const [state, setState] = useState({});
  const [baseline, setBaseline] = useState(null);
  const [after, setAfter] = useState(null);
  const compareAbort = useRef(null);
  const sequence = useRef(0);
  useEffect(() => {
    if (!canInspect) return;
    const controller = new AbortController();
    setState({ key, loading: true });
    const timer = setTimeout(async () => {
      try {
        const result = await fetchInspection(JSON.parse(key), controller.signal);
        if (!controller.signal.aborted) setState({ key, result, loading: false });
      } catch (error) {
        if (!controller.signal.aborted) setState({ key, loading: false, error: error.message });
      }
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [key, canInspect, refreshId]);
  useEffect(() => () => compareAbort.current?.abort(), [context]);
  const data = canInspect && state.key === key ? state.result ?? null : null;
  const before = baseline?.context === context ? baseline : null;
  const afterResult = before && after?.id === before.id ? after : null;
  return { data, loading: enabled && ue?.active !== false && (state.key !== key || !!state.loading),
    error: enabled && state.key === key ? state.error : '', before, after: afterResult,
    refresh: () => setRefreshId(value => value + 1),
    capture: () => {
      if (!data) return;
      compareAbort.current?.abort();
      setBaseline({ id: ++sequence.current, context, request: JSON.parse(key), result: data, time: Date.now() });
      setAfter(null);
    },
    compare: async () => {
      if (!before || !key || key === 'null') return;
      compareAbort.current?.abort();
      const controller = new AbortController(); compareAbort.current = controller;
      const request = fixedPositionAfter(JSON.parse(key), before.request, before.result);
      setAfter({ id: before.id, loading: true });
      try {
        const result = await fetchInspection(request, controller.signal);
        if (!controller.signal.aborted) setAfter({ id: before.id, result, request, time: Date.now(), loading: false });
      } catch (error) {
        if (!controller.signal.aborted) setAfter({ id: before.id, error: error.message, loading: false });
      }
    },
  };
}
