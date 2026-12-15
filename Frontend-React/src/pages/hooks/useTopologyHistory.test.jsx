import { useState } from 'react';
import { act, renderHook } from '@testing-library/react';
import { useTopologyHistory } from './useTopologyHistory';

const initial = { rus: [{ id: 'RU1', x: 10 }], ues: [{ id: 'UE1' }], walls: [], scene: { ue_defaults: { timeline: [{ t: 0, count: 1 }] } } };
function setup() {
  return renderHook(({ scope = 'one', disabled = false, paused = false } = {}) => {
    const [snapshot, setSnapshot] = useState(initial);
    const history = useTopologyHistory({ snapshot, scope, disabled, paused, onRestore: setSnapshot });
    return { ...history, snapshot, setSnapshot };
  });
}
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());
const settle = () => act(() => jest.advanceTimersByTime(450));

test('undo and redo restore deleted UE together with the population curve', () => {
  const { result } = setup();
  act(() => result.current.setSnapshot({ ...initial, ues: [], scene: { ue_defaults: { timeline: [{ t: 0, count: 0 }] } } }));
  // Undo works before the debounce expires.
  act(() => result.current.undo());
  expect(result.current.snapshot).toEqual(initial);
  expect(result.current.canRedo).toBe(true);
  act(() => result.current.redo());
  expect(result.current.snapshot.ues).toEqual([]);
  expect(result.current.snapshot.scene.ue_defaults.timeline[0].count).toBe(0);
  settle();
  expect(result.current.canUndo).toBe(true);
});

test('continuous edits coalesce and a new edit invalidates redo', () => {
  const { result } = setup();
  for (const x of [11, 12, 15]) act(() => result.current.setSnapshot({ ...initial, rus: [{ id: 'RU1', x }] }));
  settle();
  act(() => result.current.undo());
  expect(result.current.snapshot.rus[0].x).toBe(10);
  act(() => result.current.setSnapshot({ ...initial, walls: [{ x1: 0, y1: 0, x2: 5, y2: 5 }] }));
  settle();
  expect(result.current.canRedo).toBe(false);
});

test('live ticks and scene switches cannot restore another run or scene', () => {
  const { result, rerender } = setup();
  act(() => result.current.setSnapshot({ ...initial, ues: [] })); settle();
  rerender({ disabled: true });
  expect(result.current.canUndo).toBe(false);
  act(() => result.current.setSnapshot({ ...initial, rus: [{ id: 'RU1', x: 99 }] }));
  rerender({ disabled: false });
  expect(result.current.canUndo).toBe(false);
  act(() => result.current.setSnapshot(initial)); settle();
  rerender({ scope: 'another-scene' });
  expect(result.current.canUndo).toBe(false);
  expect(result.current.canRedo).toBe(false);
});

test('an asynchronous clear remains reversible after its request finishes', () => {
  const { result, rerender } = setup();
  rerender({ paused: true });
  act(() => result.current.setSnapshot({ ...initial, ues: [] }));
  expect(result.current.canUndo).toBe(false);
  rerender({ paused: false });
  act(() => result.current.undo());
  expect(result.current.snapshot.ues).toEqual(initial.ues);
});
