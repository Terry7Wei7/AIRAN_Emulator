import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import TopologyBuilder from './TopologyBuilder';
import { watchServerSimulation } from './hooks/serverSimulation';
jest.mock('./hooks/useLidarLayer', () => ({ useLidarLayer: () => ({ map: null, settings: {}, url: null }) }));
jest.mock('./components/TopoCanvas', () => ({ TopoCanvas: ({ onSelect, onBatchSelect, onClickCanvas, ues }) => <div><span>Canvas</span><button onClick={() => onSelect('RU1')}>Canvas 選取 Cell1</button>
  <button onClick={() => onClickCanvas?.(10,10)}>Canvas 放置節點</button><button onClick={() => onBatchSelect?.(ues.map(ue => ue.id),false)}>Canvas 框選 UE</button>
  <output aria-label="測試 UE 配置">{JSON.stringify(ues)}</output></div> }));
jest.mock('./hooks/useSceneManager', () => ({ useSceneManager: (setScene, setRus) => {
  const React = require('react');
  const { DEFAULT_SCENE } = require('./constants');
  React.useEffect(() => { setRus([{ ...DEFAULT_SCENE, id: 'RU1', x: 10, y: 10, height: 3,
    ant_gain: 5, azimuth: 0, tilt: 0, gnb_id: 510, cell_id: 1, nci: 8355841, pci: 511, plmn: '99966' }]); }, [setRus]);
  return { savedScenes: [], sceneName: '', selectedSceneId: 1, setSceneName: jest.fn() };
} }));
jest.mock('./hooks/serverSimulation', () => ({ watchServerSimulation: jest.fn(() => () => {}) }));
jest.mock('./components/ProjectPicker', () => () => null);

beforeEach(() => {
  sessionStorage.setItem('simulation-project-id', '2');
});
afterEach(() => {
  sessionStorage.removeItem('simulation-project-id');
});

test('RU details do not render UE-only behavior controls', () => {
  render(<TopologyBuilder />);
  fireEvent.click(screen.getByText('Cell1'));
  expect(screen.getByText(/Cell1 參數設定/)).toBeTruthy();
  expect(screen.queryByText(/沿用全域移動設定/)).toBeNull();
});
test('Sionna readiness errors are shown and the browser does not perform deployment or runtime writes', async () => {
  const originalFetch = global.fetch;
  const message = 'Sionna 服務尚未就緒';
  const onFocusModeChange = jest.fn();
  global.fetch = jest.fn(async url => url.endsWith('/start')
    ? { ok: false, status: 503, json: async () => ({ message }) }
    : { ok: true, json: async () => [] });
  try {
    render(<TopologyBuilder onFocusModeChange={onFocusModeChange} />);
    fireEvent.change(screen.getByLabelText('無線傳播模型'), { target: { value: 'compare' } });
    fireEvent.click(screen.getByText('▶ 開始情境模擬'));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    const mutations = global.fetch.mock.calls.filter(([, options]) => options?.method);
    expect(onFocusModeChange).not.toHaveBeenCalledWith(true);
    expect(mutations.map(([url]) => url)).toEqual(['/api/simulation-jobs/1/start']);
  } finally { global.fetch = originalFetch; }
});

test('failed KPI calculation does not persist a stale tick from the browser', async () => {
  const originalFetch = global.fetch;
  global.fetch = jest.fn(async url => url.endsWith('/start')
    ? { ok: true, json: async () => ({ status: 'FAILED', tick: 0, error: 'RT failed' }) }
    : { ok: true, json: async () => [] });
  try {
    render(<TopologyBuilder />);
    fireEvent.click(screen.getByText('▶ 開始情境模擬'));
    expect(await screen.findByRole('alert')).toHaveTextContent('後端模擬已停止：RT failed');
    expect(global.fetch.mock.calls.some(([, options]) => options?.method === 'PUT')).toBe(false);
  } finally { global.fetch = originalFetch; }
});
test('simulation removes zone generation and offers UE groups and population curve', () => {
  render(<TopologyBuilder />);
  fireEvent.click(screen.getByText('情境模擬'));
  expect(screen.queryByText(/Zone-based/)).toBeNull();
  expect(screen.getByText('UE Population Curve')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('新群組名稱'), { target: { value: '視訊群組' } });
  fireEvent.click(screen.getByText('＋ Group'));
  fireEvent.click(screen.getByText('視訊群組 · 0 UE'));
  expect(screen.getByLabelText('視訊群組 群組名稱')).toBeTruthy();
});
test('saved scenario previews apply to the current canvas with configured UE demand', async () => {
  const originalFetch = global.fetch;
  const config = { duration: 100, speed: 3, mode: 'random', a3Offset: 4, timeToTrigger: 200,
    dlDemand: 25, ulDemand: 5, timeline: [{ t: 0, count: 4 }], routes: [] };
  global.fetch = jest.fn(async url => ({ ok: true, json: async () => url.endsWith('/status')
    ? { configured: false } : [{ id: 7, name: '情境B', configJson: JSON.stringify(config) }] }));
  try {
    render(<TopologyBuilder />);
    fireEvent.click(screen.getByText('情境模擬'));
    fireEvent.click(screen.getByText('AI 情境生成／情境範本'));
    fireEvent.click(await screen.findByText('載入預覽'));
    fireEvent.click(screen.getByText('套用至目前場景'));
    fireEvent.click(screen.getByLabelText('關閉情境對話框'));
    expect(screen.getByText('目前情境：情境B')).toBeTruthy();
    expect(screen.getByText('UE4')).toBeTruthy();
    expect(screen.queryByText('UE5')).toBeNull();
  } finally { global.fetch = originalFetch; }
});

test('clear UE is disabled while the backend processes a start request', async () => {
  const originalFetch = global.fetch;
  let finishStart;
  global.fetch = jest.fn(url => url.endsWith('/start')
    ? new Promise(resolve => { finishStart = resolve; })
    : Promise.resolve({ ok: true, json: async () => [] }));
  try {
    render(<TopologyBuilder />);
    fireEvent.click(screen.getByText('▶ 開始情境模擬'));
    expect(screen.getByRole('button', { name: /清除全部 UE/ })).toBeDisabled();
    await act(async () => finishStart({ ok: true, json: async () => ({ status: 'STARTING', tick: 0 }) }));
    expect(screen.getByRole('button', { name: '設定' })).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('button', { name: /停止/ })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: '設定' }));
    expect(screen.getByRole('button', { name: /停止/ })).toBeEnabled();
    expect(global.fetch.mock.calls.some(([, options]) => options?.method === 'DELETE')).toBe(false);
  } finally { global.fetch = originalFetch; }
});

test('PM settings and the selected project are sent when a new run starts', async () => {
  const originalFetch = global.fetch;
  const onFocusModeChange = jest.fn();
  global.fetch = jest.fn(async url => url.endsWith('/start')
    ? { ok: true, json: async () => ({ status: 'STARTING', tick: 0, taskId: 'task-1' }) }
    : { ok: true, json: async () => [] });
  try {
    render(<TopologyBuilder onFocusModeChange={onFocusModeChange} />);
    fireEvent.click(screen.getByText('情境模擬'));
    fireEvent.change(screen.getByLabelText('RRC 建立失敗率'), { target: { value: '25' } });
    fireEvent.click(screen.getByText('▶ 開始情境模擬'));
    await waitFor(() => expect(onFocusModeChange).toHaveBeenCalledWith(true));
    const [, options] = global.fetch.mock.calls.find(([url]) => url.endsWith('/start'));
    const payload = JSON.parse(options.body);
    expect(payload.projectId).toBe(2);
    expect(payload.scene.pm_config.rrcFailurePct).toBe(25);
  } finally { global.fetch = originalFetch; }
});

test('deployment validation displays the actionable backend message inline', async () => {
  const originalFetch = global.fetch;
  const message = '場景尚未儲存 RU 資料，請先儲存場景';
  global.fetch = jest.fn(async url => url.endsWith('/start')
    ? { ok: false, status: 400, json: async () => ({ message }) }
    : { ok: true, json: async () => [] });
  try {
    render(<TopologyBuilder />);
    fireEvent.click(screen.getByText('▶ 開始情境模擬'));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByRole('button', { name: /開始情境模擬/ })).toBeEnabled();
  } finally { global.fetch = originalFetch; }
});

test('monitoring shows live KPIs and settings stay open across updates from the same task', () => {
  const originalFetch = global.fetch;
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => [] });
  watchServerSimulation.mockClear();
  try {
    render(<TopologyBuilder />);
    const [, deliver] = watchServerSimulation.mock.calls[0];
    act(() => deliver({ status: 'STARTING', sceneId: 1, taskId: 'task-1' }));
    expect(screen.getByText('等待本輪第一筆 KPI。')).toBeVisible();
    expect(screen.getByText('Canvas')).toBeVisible();
    const result = { status: 'RUNNING', sceneId: 1, taskId: 'task-1', runId: 'run-1', tick: 1,
      data: {
        rus: [{ id: 'RU1', gnb_id: 510 }], walls: [],
        ues: [{ id: 'UE1', servingRuId: 'RU1', dlThroughput: 25, ulThroughput: 4, calculatedSinr: 12, calculatedRsrp: -82 }]
      } };
    act(() => deliver(result));
    expect(screen.getByText('25.00 Mbps')).toBeVisible();
    expect(screen.getByText('12.00 dB')).toBeVisible();
    expect(screen.getByText('DL 吞吐量 · 各 Cell')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '設定' }));
    act(() => deliver({ ...result, tick: 2 }));
    expect(screen.getByRole('button', { name: '設定' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: /停止/ })).toBeVisible();
  } finally { global.fetch = originalFetch; }
});


test('selecting a canvas node opens its details, and position edits can be undone', async () => {
  render(<TopologyBuilder />);
  await act(async () => new Promise(resolve => setTimeout(resolve, 450)));
  fireEvent.click(screen.getByRole('button', { name: 'Canvas 選取 Cell1' }));
  expect(screen.getByText(/Cell1 參數設定/)).toBeTruthy();
  const x = screen.getByLabelText('X 座標');
  fireEvent.focus(x); fireEvent.change(x, { target: { value: '25' } }); fireEvent.blur(x);
  fireEvent.click(screen.getByRole('button', { name: /↶ 復原/ }));
  fireEvent.click(screen.getByRole('button', { name: '清單' }));
  fireEvent.click(screen.getByText('Cell1'));
  expect(screen.getByLabelText('X 座標')).toHaveValue(10);
});

test('running mode locks positions but leaves live radio power editable', () => {
  render(<TopologyBuilder />);
  const deliver = watchServerSimulation.mock.calls.at(-1)[1];
  act(() => deliver({ status: 'RUNNING', sceneId: 1, taskId: 'live-edit-task', runId: 'live-edit-run', tick: 2,
    data: { scene: {}, rus: [{ id: 'RU1', x: 10, y: 10, gnb_id: 510, tx_power: 23 }], ues: [] } }));
  expect(screen.getByRole('button', { name: /停止/ })).toBeVisible();
  expect(screen.getByRole('button', { name: /↶ 復原/ })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: '設定' }));
  fireEvent.click(screen.getByText('Cell1'));
  expect(screen.getByLabelText('X 座標')).toHaveAttribute('readonly');
  expect(screen.getByLabelText('Tx Power')).not.toHaveAttribute('readonly');
});


test('batch selection assigns multiple UEs together and applies group traffic consistently', () => {
  render(<TopologyBuilder />);
  fireEvent.click(screen.getByRole('button',{name:'＋ UE'}));
  fireEvent.click(screen.getByRole('button',{name:'Canvas 放置節點'}));
  fireEvent.click(screen.getByRole('button',{name:'Canvas 放置節點'}));
  fireEvent.click(screen.getByRole('button',{name:'Canvas 框選 UE'}));
  expect(screen.getByText('已選取 2 個 UE')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('新群組名稱'),{target:{value:'批次測試組'}});
  fireEvent.click(screen.getByRole('button',{name:'＋ Group'}));
  const groupId=screen.getAllByRole('option',{name:'批次測試組'})[0].value;
  fireEvent.change(screen.getByLabelText('批次加入群組'),{target:{value:groupId}});
  fireEvent.click(screen.getByRole('button',{name:'套用群組'}));
  let users=JSON.parse(screen.getByLabelText('測試 UE 配置').textContent);
  expect(users).toHaveLength(2);
  expect(users.every(ue=>ue.groupId===groupId)).toBe(true);
  fireEvent.click(screen.getByRole('button',{name:'視訊通話'}));
  fireEvent.click(screen.getByRole('button',{name:'套用流量'}));
  users=JSON.parse(screen.getByLabelText('測試 UE 配置').textContent);
  expect(users.every(ue=>ue.dl_demand===25 && ue.ul_demand===5)).toBe(true);
});
