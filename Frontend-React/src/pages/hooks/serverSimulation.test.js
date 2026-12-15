import { watchServerSimulation } from './serverSimulation';
const flush = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
beforeEach(() => { jest.useFakeTimers();global.fetch = jest.fn(); });
afterEach(() => jest.useRealTimers());
test('subscribes to current backend ticks and disposal never sends stop', async () => {
  fetch.mockResolvedValue({ ok: true, json: async () => ({ status: 'RUNNING', tick: 9 }) });
  const update = jest.fn(), stop = watchServerSimulation(18, update, jest.fn());
  await flush();expect(update).toHaveBeenCalledWith({ status: 'RUNNING', tick: 9 });
  jest.advanceTimersByTime(1000);await flush();expect(fetch).toHaveBeenCalledTimes(2);
  stop();jest.advanceTimersByTime(5000);await flush();expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls.every(([path, options]) => path === '/api/simulation-jobs/18' && options === undefined)).toBe(true);
});
test('ignores pending updates after logout or switching scenes', async () => {
  let resolve;fetch.mockReturnValue(new Promise(done => { resolve = done; }));
  const update = jest.fn(), stop = watchServerSimulation(18, update, jest.fn());stop();
  resolve({ ok: true, json: async () => ({ tick: 10 }) });await flush();expect(update).not.toHaveBeenCalled();
});
test('network errors do not stop the server and polling recovers', async () => {
  fetch.mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ ok: true, json: async () => ({ tick: 20 }) });
  const error = jest.fn(), update = jest.fn(), stop = watchServerSimulation(18, update, error);
  await flush();expect(error).toHaveBeenCalled();jest.advanceTimersByTime(1000);await flush();expect(update).toHaveBeenCalledWith({ tick: 20 });stop();
});
