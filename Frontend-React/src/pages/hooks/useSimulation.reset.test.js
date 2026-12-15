import { act, renderHook } from '@testing-library/react';
import { useSimulation } from './useSimulation';

test('reset removes all UE and resets time and handovers while keeping movement settings', () => {
  const setUes = jest.fn();
  const scene = { area_w: 100, area_h: 60 };
  const { result } = renderHook(() => useSimulation(scene, [], setUes));
  act(() => { result.current.startSimulation(); });
  expect(setUes.mock.calls.at(-1)[0]).toHaveLength(3);
  act(() => {
    result.current.setCurrentTime(10);
    result.current.recordHandovers([{ id: 'UE1', servingRuId: 'RU1' }],
      [{ id: 'UE1', servingRuId: 'RU2', handoverTriggered: true, handoverFromRuId: 'RU1', handoverTargetRuId: 'RU2' }], 10);
  });
  expect(result.current.handoverEvents).toHaveLength(1);
  act(() => { result.current.resetSimulation(); });
  expect(setUes.mock.calls.at(-1)[0]).toEqual([]);
  expect(result.current.isRunning).toBe(false);
  expect(result.current.currentTime).toBe(0);
  expect(result.current.handoverEvents).toEqual([]);
  expect(result.current.movementMode).toBe('random');
});
