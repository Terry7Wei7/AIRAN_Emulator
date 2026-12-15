// src/api/api.js
// 所有 API 呼叫集中在此，對應 Spring Boot Controllers

//const BASE = process.env.REACT_APP_API_URL || 'http://localhost:8080';
const BASE = process.env.REACT_APP_API_URL || '';

// ── Generic fetch wrapper ─────────────────────────────────────
async function req(path, init) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init && init.headers) },
    ...init,
  });
  if (!res.ok) {
    const err = await res.text();
    throw new Error(err || `HTTP ${res.status}`);
  }
  return res.json();
}
// Topology Builder：執行拓樸模擬 + 自動部署 E2 Agent
export const runTopologySimulation = (sceneId, topology) =>
  req(`/api/topology/simulate?sceneId=${sceneId}`, {
    method: 'POST',
    body: JSON.stringify(topology),
  });
// ── API functions ─────────────────────────────────────────────

// 1. Telemetry
export const uploadJson = (file) => {
  const fd = new FormData();
  fd.append('file', file);
  return fetch(`${BASE}/api/telemetry/upload`, {
    method: 'POST',
    body: fd,
  }).then(r => r.json());
};

export const getLatestKpi = () => req('/api/telemetry/latest');

export const getKpiById = (id) => req(`/api/telemetry/${id}`);

export const getHistory = (limit = 30) =>
  req(`/api/telemetry/history?limit=${limit}`);

// 2. Prediction
export const runPrediction = (params) =>
  req('/api/prediction/run', {
    method: 'POST',
    body: JSON.stringify(params),
  });

// 3. Simulation
export const runSimulation = (params) =>
  req('/api/simulation/run', {
    method: 'POST',
    body: JSON.stringify(params),
  });

// 4. Strategy
export const deployStrategy = (params) =>
  req('/api/strategy/deploy', {
    method: 'POST',
    body: JSON.stringify(params),
  });

export const getStrategyRecords = (limit = 20) =>
  req(`/api/strategy/records?limit=${limit}`);
export const getSavedScenes = () => req('/api/scenes');
export const getSimulationRuntimes = () => req('/api/simulation-runtime');

export const getRadioControlTargets = sceneId => req(`/api/strategy/radio-control/targets/${sceneId}`);
export const previewRadioControl = (sceneId, radioControl, expectedRunId) => req('/api/strategy/radio-control/preview', {
  method: 'POST', body: JSON.stringify({ sceneId: Number(sceneId), radioControl, expectedRunId }),
});
