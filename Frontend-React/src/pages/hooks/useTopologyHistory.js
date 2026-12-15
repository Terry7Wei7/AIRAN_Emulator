import { useEffect, useRef, useState } from 'react';

// History belongs to one editing session; live ticks never become undo steps.
export function useTopologyHistory({ snapshot, scope, disabled, paused, onRestore }) {
  const value = JSON.stringify(snapshot);
  const latest = useRef(value);
  latest.current = value;
  const restore = useRef(onRestore);
  restore.current = onRestore;
  const state = useRef({ scope, past: [], current: value, future: [] });
  const [revision, refresh] = useState(0);
  const pending = useRef(false);
  const restoring = useRef(null);
  useEffect(() => {
    const history = state.current;
    if (history.scope !== scope || disabled) {
      state.current = { scope, past: [], current: value, future: [] };
      pending.current = false;
      refresh(n => n + 1);
      return;
    }
    if (paused) return;
    if (restoring.current === value) { restoring.current = null; return; }
    if (value === history.current) return;
    pending.current = true;
    refresh(n => n + 1);
    const timer = setTimeout(() => {
      history.past = [...history.past, history.current].slice(-40);
      history.current = value;
      history.future = [];
      pending.current = false;
      refresh(n => n + 1);
    }, 400);
    return () => clearTimeout(timer);
  }, [value, scope, disabled, paused]);

  const move = direction => {
    if (disabled || paused || state.current.scope !== scope) return;
    const history = state.current;
    // Include the last keystroke/drag, even before its debounce expires.
    if (latest.current !== history.current) {
      history.past = [...history.past, history.current].slice(-40);
      history.current = latest.current;
      history.future = [];
    }
    const source = direction === 'undo' ? history.past : history.future;
    if (!source.length) return;
    const destination = direction === 'undo' ? history.future : history.past;
    destination.push(history.current);
    history.current = source.pop();
    pending.current = false;
    restoring.current = history.current;
    restore.current(JSON.parse(history.current));
    refresh(n => n + 1);
  };
  // revision schedules a render after refs change.
  void revision;
  return {
    canUndo: !disabled && !paused && (pending.current || state.current.past.length > 0),
    canRedo: !disabled && !paused && !pending.current && state.current.future.length > 0,
    undo: () => move('undo'), redo: () => move('redo'),
  };
}
