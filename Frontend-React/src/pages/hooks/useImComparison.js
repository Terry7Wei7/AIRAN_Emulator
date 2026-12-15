import { useEffect, useRef, useState } from 'react';
const BASE = process.env.REACT_APP_API_URL || '';
export default function useImComparison(sceneId, enabled = true) {
  const [model, setModel] = useState(null), [error, setError] = useState(''), [pending, setPending] = useState(false);
  const [target, setTarget] = useState('all'), [direction, setDirection] = useState('dl');
  const pendingRef = useRef(false), refreshRef = useRef(() => {}), requestVersion = useRef(0);
  useEffect(() => { setTarget('all');setModel(null);setError(''); }, [sceneId]);
  useEffect(() => {
    let alive = true, timer;
    const refresh = async () => {
      const version = ++requestVersion.current;
      if (!alive || !enabled || !sceneId || pendingRef.current || document.hidden) return;
      try {
        const response = await fetch(`${BASE}/api/im-comparison/${sceneId}?target=${encodeURIComponent(target)}&direction=${direction}`);
        const body = await response.json();
        if (!alive || pendingRef.current || version !== requestVersion.current) return;
        if (!response.ok) throw new Error(body.message || body.error || `HTTP ${response.status}`);
        setModel(body);setError('');
        if (body.ready && body.target !== target) setTarget(body.target);
      } catch(e) {if(alive && version === requestVersion.current)setError(`IM 比較資料讀取失敗：${e.message}`);}
    };
    refreshRef.current = refresh;
    const poll = async () => {await refresh();if(alive && enabled && sceneId)timer = setTimeout(poll,1000);};
    poll();
    return () => {alive = false;requestVersion.current += 1;clearTimeout(timer);};
  }, [sceneId, enabled, target, direction]);
  const begin = () => {pendingRef.current = true;requestVersion.current += 1;setPending(true);};
  const finish = () => {pendingRef.current = false;setPending(false);refreshRef.current();};
  return {model,error,pending,target,setTarget,direction,setDirection,begin,finish};
}
