import { act, renderHook } from '@testing-library/react';
import { useSionnaCoverage } from './useSionnaCoverage';
import { DEFAULT_SCENE } from '../constants';
const data = { engine: 'sionna-rt', columns: 1, rows: 1, rsrp_dbm: [-80], sinr_db: [15] };
const initial = { scene: DEFAULT_SCENE, rus: [], walls: [], height: 1.5, cellSize: 2, enabled: false };
let originalFetch;
beforeEach(() => { jest.useFakeTimers(); originalFetch = global.fetch; global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => data }); });
afterEach(() => { jest.useRealTimers(); global.fetch = originalFetch; });
const advance = () => act(async () => { jest.advanceTimersByTime(800); });
test('only fetches when shown, caches stable inputs and hides outdated maps immediately', async () => {
  const { result, rerender } = renderHook(props => useSionnaCoverage(props), { initialProps: initial });
  await advance(); expect(global.fetch).not.toHaveBeenCalled();
  rerender({ ...initial, enabled: true }); await advance();
  expect(result.current.data).toEqual(data); expect(global.fetch).toHaveBeenCalledTimes(1);
  rerender({ ...initial, enabled: true, scene: { ...DEFAULT_SCENE } }); await advance();
  expect(global.fetch).toHaveBeenCalledTimes(1);
  rerender({ ...initial, enabled: true, height: 2 });
  expect(result.current.data).toBeNull();
  await advance(); expect(global.fetch).toHaveBeenCalledTimes(2);
  rerender(initial); expect(result.current.data).toBeNull();
  rerender({ ...initial, enabled: true, height: 2 }); await advance();
  expect(global.fetch).toHaveBeenCalledTimes(2);
});
test('reports failures without substituting 3GPP coverage', async () => {
  global.fetch.mockResolvedValue({ ok: false, status: 503 });
  const { result } = renderHook(() => useSionnaCoverage({ ...initial, enabled: true }));
  await advance(); expect(result.current.data).toBeNull(); expect(result.current.error).toMatch(/Sionna 熱力圖計算失敗/);
});
