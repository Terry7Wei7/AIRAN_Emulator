// src/hooks/useOranStore.js
import { create } from 'zustand';

const useOranStore = create((set) => ({
  kpi: null,
  snapshotId: null,
  history: [],
  alerts: [],
  deployLogs: [],
  deployStatus: 'idle',
  deployRecordId: null,
  simAfter: null,
  simScore: null,
  sceneId: null,
  runtime: null,
  setSceneId: (sceneId) => set({ sceneId }),

  setRuntime: (runtime) => set({ runtime }),
  
  setKpi: (kpi) => set({ kpi }),

  setSnapshotId: (id) => set({ snapshotId: id }),

  setHistory: (h) => set({ history: h }),

  addAlert: (a) =>
    set((s) => ({
      alerts: [a, ...s.alerts].slice(0, 20),
    })),

  addDeployLog: (type, message) =>
    set((s) => ({
      deployLogs: [
        ...s.deployLogs,
        {
          type,
          message,
          ts: new Date().toLocaleTimeString(),
        },
      ],
    })),

  setDeployStatus: (status) => set({ deployStatus: status }),

  setDeployRecordId: (id) => set({ deployRecordId: id }),

  setSimResult: (after, score) =>
    set({
      simAfter: after,
      simScore: score,
    }),

  clearDeployLogs: () =>
    set({
      deployLogs: [],
      deployStatus: 'idle',
    }),
}));

export default useOranStore;