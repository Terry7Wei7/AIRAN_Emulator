import { renderHook, act, waitFor } from '@testing-library/react';
import { getSimulationRuntimes } from '../../api/api';
import useRadioControlTrend from './useRadioControlTrend';
import { resetSimulationTrend, recordSimulationTrend } from '../utils/radioControlTrend';
jest.mock('../../api/api', () => ({ getSimulationRuntimes: jest.fn() }));
const snapshot = updatedAt => [{ sceneId: 18, tick: updatedAt === 'before' ? 1 : 2, updatedAt,
  data: { ues: [{ id: 'UE1', servingRuId: 'RU1', dlThroughput: 40 }] } }];
beforeEach(() => {
  sessionStorage.clear();
  jest.useFakeTimers();
  getSimulationRuntimes.mockReset();
  Object.defineProperty(document, 'hidden', { configurable: true, value: false });
});
afterEach(() => { jest.useRealTimers(); });

test('pauses capture while deploying, stores successful targets and restores after remount', async () => {
  getSimulationRuntimes.mockResolvedValue(snapshot('before'));
  const hook = renderHook(() => useRadioControlTrend('18'));
  await waitFor(() => expect(hook.result.current.model.samples).toHaveLength(1));
  act(() => hook.result.current.begin());
  await act(async () => { jest.advanceTimersByTime(1000); });
  expect(getSimulationRuntimes).toHaveBeenCalledTimes(1);
  act(() => hook.result.current.finish({ status: 'DEPLOYED', recordId: 7,
    affectedUes: [{ ruId: 'RU1', ueId: 'UE1' }] }));
  getSimulationRuntimes.mockResolvedValue(snapshot('after'));
  await act(async () => { jest.advanceTimersByTime(1000); });
  expect(hook.result.current.model.samples).toHaveLength(2);
  hook.unmount();
  const restored = renderHook(() => useRadioControlTrend('18'));
  await act(async () => { await Promise.resolve(); });
  await waitFor(() => expect(restored.result.current.model.deployment.recordId).toBe(7));
  expect(restored.result.current.model.samples).toHaveLength(2);
  restored.unmount();
});

test('failed deployment never creates after comparison', async () => {
  getSimulationRuntimes.mockResolvedValue(snapshot('before'));
  const hook = renderHook(() => useRadioControlTrend('18'));
  await waitFor(() => expect(hook.result.current.model.samples).toHaveLength(1));
  act(() => { hook.result.current.begin(); hook.result.current.finish({ status: 'FAILED' }); });
  expect(hook.result.current.model.deployment).toBeNull();
  hook.unmount();
});


test('starting topology simulation resets mounted chart and captures ticks without polling', async () => {
  getSimulationRuntimes.mockResolvedValue(snapshot('before'));
  const hook = renderHook(() => useRadioControlTrend('18'));
  await waitFor(() => expect(hook.result.current.model.samples).toHaveLength(1));
  act(() => {
    hook.result.current.begin();
    hook.result.current.finish({ status: 'DEPLOYED', recordId: 7, affectedUes: [] });
  });
  act(() => resetSimulationTrend('18'));
  expect(hook.result.current.model.deployment).toBeNull();
  expect(hook.result.current.model.samples).toEqual([]);
  await act(async () => { jest.advanceTimersByTime(1000); });
  expect(hook.result.current.model.samples).toEqual([]);
  act(() => recordSimulationTrend('18', { tick: 0, data: { ues: [] } }));
  expect(hook.result.current.model.samples[0].tick).toBe(0);
  hook.unmount();
});

test('a delayed API response cannot roll back ticks already recorded by topology', async () => {
  let resolve;
  getSimulationRuntimes.mockReturnValue(new Promise(done => { resolve = done; }));
  const hook = renderHook(() => useRadioControlTrend('18'));
  act(() => {
    recordSimulationTrend('18', { tick: 0, data: { ues: [] } });
    recordSimulationTrend('18', { tick: 1, data: { ues: [] } });
  });
  await act(async () => { resolve([{ sceneId: 18, tick: 0, data: { ues: [] } }]); });
  expect(hook.result.current.model.samples.map(s => s.tick)).toEqual([0, 1]);
  hook.unmount();
});
