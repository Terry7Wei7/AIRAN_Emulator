// Polling is a view subscription. Disposing it never changes a backend job.
export function watchServerSimulation(sceneId, onUpdate, onError, delay = 1000) {
  let alive = true, timer;
  const poll = async () => {
    try {
      const response = await fetch(`/api/simulation-jobs/${sceneId}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const result = await response.json();
      if (alive) onUpdate(result);
    } catch (error) { if (alive) onError(error); }
    if (alive) timer = setTimeout(poll, delay);
  };
  poll();
  return () => { alive = false; clearTimeout(timer); };
}
