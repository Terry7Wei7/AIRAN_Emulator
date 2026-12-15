import { act, renderHook, waitFor } from '@testing-library/react';
import { useLidarLayer } from './useLidarLayer';
import { parseStcm, stcmImage } from '../utils/stcm';
jest.mock('../utils/stcm', () => ({ parseStcm: jest.fn(), stcmImage: jest.fn() }));
beforeEach(() => {
  global.fetch = jest.fn();
  parseStcm.mockReset(); stcmImage.mockReset();
  parseStcm.mockReturnValue({ width: 10, height: 10 });
  stcmImage.mockReturnValue('data:image/png;base64,test');
});
test('loads bundled map automatically, supports uploads, and clears safely', async () => {
  fetch.mockResolvedValue({ ok: true, arrayBuffer: async () => new ArrayBuffer(2) });
  const hook = renderHook(() => useLidarLayer());
  await waitFor(() => expect(hook.result.current.map?.name).toBe('good-20261006.stcm'));
  expect(hook.result.current.settings.visible).toBe(true);
  act(() => hook.result.current.upload({ name: 'new.stcm', size: 2, arrayBuffer: async () => new ArrayBuffer(2) }));
  await waitFor(() => expect(hook.result.current.map.name).toBe('new.stcm'));
  act(() => hook.result.current.upload({ name: 'bad.png', size: 2 }));
  expect(hook.result.current.error).toContain('.stcm');
  expect(hook.result.current.map.name).toBe('new.stcm');
  act(() => hook.result.current.clear());
  expect(hook.result.current.map).toBeNull();
  expect(hook.result.current.url).toBeNull();
  hook.unmount();
});
test('late default download cannot overwrite a more recent uploaded map', async () => {
  let resolveDefault;
  fetch.mockReturnValue(new Promise(resolve => { resolveDefault = resolve; }));
  const hook = renderHook(() => useLidarLayer());
  act(() => hook.result.current.upload({ name: 'custom.stcm', size: 2, arrayBuffer: async () => new ArrayBuffer(2) }));
  await waitFor(() => expect(hook.result.current.map?.name).toBe('custom.stcm'));
  await act(async () => { resolveDefault({ ok: true, arrayBuffer: async () => new ArrayBuffer(2) }); });
  expect(hook.result.current.map.name).toBe('custom.stcm');
  hook.unmount();
});
