import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import PageStrategy from './PageStrategy';
import useOranStore from '../hooks/useOranStore';
import { deployStrategy, getSavedScenes, getRadioControlTargets } from '../api/api';
jest.mock('../api/api', () => ({ deployStrategy: jest.fn(), getSavedScenes: jest.fn(), getRadioControlTargets: jest.fn(), previewRadioControl: jest.fn() }));
jest.mock('./hooks/useRadioControlTrend', () => () => ({
  model: { samples: [], deployment: null }, error: '', begin: jest.fn(), finish: jest.fn(),
}));
jest.mock('./hooks/useImComparison', () => () => ({ model: null, error: '', pending: false, target: 'all', direction: 'dl', begin: jest.fn(), finish: jest.fn(), setTarget: jest.fn(), setDirection: jest.fn() }));
jest.mock('./components/ImComparisonChart', () => () => <div>IM comparison chart</div>);
jest.mock('./components/RadioControlThroughputChart', () => () => <div>Throughput chart</div>);

test('keeps deploy locked until HTTP completes even if websocket marks deployment done early', async () => {
  sessionStorage.clear();
  useOranStore.setState({ deployStatus: 'idle', deployLogs: [] });
  getSavedScenes.mockResolvedValue([{ id: 18, name: 'Test' }]);
  getRadioControlTargets.mockResolvedValue({ hasRuntime: true, tick: 1,
    rus: [{ id: 'RU1', gnb_id: 510, pci: 511, plmn: '99966' }],
    ues: [{ id: 'UE1', servingRuId: 'RU1', active: true }] });
  let resolve;
  deployStrategy.mockReturnValue(new Promise(done => { resolve = done; }));
  render(<PageStrategy />);
  const button = screen.getByRole('button', { name: /確認下發/ });
  await screen.findByRole('option', { name: '510' });
  fireEvent.change(screen.getByLabelText('Radio Control gNB'), { target: { value: '510' } });
  fireEvent.change(screen.getByLabelText('Radio Control RU'), { target: { value: 'RU1' } });
  fireEvent.click(screen.getByRole('button', { name: /新增 RB 區塊/ }));
  fireEvent.click(screen.getByLabelText('區塊 1 UE1'));
  await waitFor(() => expect(button.disabled).toBe(false));
  fireEvent.click(button);
  act(() => useOranStore.getState().setDeployStatus('done'));
  expect(button.disabled).toBe(true);
  fireEvent.click(button);
  expect(deployStrategy).toHaveBeenCalledTimes(1);
  expect(deployStrategy.mock.calls[0][0].radioControl).toMatchObject({ gnbId: 510, ruId: 'RU1',
    blocks: [{ rbStart: 0, rbWidth: 50, interfered: 0, ueIds: ['UE1'] }] });
  await act(async () => { resolve({ status: 'DEPLOYED', recordId: 1 }); });
  expect(button.disabled).toBe(false);
  expect(screen.getByText('Throughput chart')).toBeTruthy();
});


test('IM observes the selected scene, switches charts and stays locked during execution', async () => {
  jest.clearAllMocks();
  sessionStorage.clear();
  useOranStore.setState({ deployStatus: 'idle', deployLogs: [] });
  getSavedScenes.mockResolvedValue([{ id: 18, name: 'Test' }]);
  getRadioControlTargets.mockResolvedValue({ rus: [], ues: [] });
  let resolve;
  deployStrategy.mockReturnValueOnce(new Promise(done => { resolve = done; }));
  render(<PageStrategy />);
  fireEvent.click(screen.getByText('Interference Management'));
  await waitFor(() => expect(screen.getByLabelText('觀察場景').value).toBe('18'));
  expect(screen.getByText('IM · UE Throughput Before / After')).toBeInTheDocument();
  expect(screen.getByText('IM comparison chart')).toBeInTheDocument();
  expect(screen.queryByText('Radio Control · UE Throughput Before / After')).toBeNull();
  const start = screen.getByRole('button', { name: /開啟 IM/ });
  const stop = screen.getByRole('button', { name: /關閉 IM/ });
  fireEvent.click(start);
  expect(deployStrategy).toHaveBeenCalledWith({ strategyKey: 'interference-management', action: 'enable', sceneId: 18 });
  act(() => useOranStore.getState().setDeployStatus('done'));
  expect(start.disabled).toBe(true);
  expect(stop.disabled).toBe(true);
  fireEvent.click(stop);
  expect(deployStrategy).toHaveBeenCalledTimes(1);
  await act(async () => { resolve({ status: 'DEPLOYED', recordId: 2, message: 'started' }); });
  expect(screen.getByRole('status').textContent).toContain('開啟 IM 腳本已成功執行');
  deployStrategy.mockResolvedValueOnce({ status: 'FAILED', recordId: 3, message: 'stop failed' });
  fireEvent.click(stop);
  await waitFor(() => expect(screen.getByRole('status').textContent).toContain('關閉 IM 失敗'));
  expect(deployStrategy).toHaveBeenLastCalledWith({ strategyKey: 'interference-management', action: 'disable', sceneId: 18 });
  expect(stop.disabled).toBe(false);
});

test('IM requires a scene for opening but still allows global stop without one', async () => {
  jest.clearAllMocks();sessionStorage.clear();useOranStore.setState({deployStatus:'idle',deployLogs:[]});
  getSavedScenes.mockResolvedValue([]);getRadioControlTargets.mockResolvedValue({rus:[],ues:[]});deployStrategy.mockResolvedValue({status:'DEPLOYED',recordId:4,message:'stopped'});
  render(<PageStrategy />);fireEvent.click(screen.getByText('Interference Management'));
  await waitFor(()=>expect(screen.getByLabelText('觀察場景').value).toBe(''));
  expect(screen.getByRole('button',{name:/開啟 IM/})).toBeDisabled();fireEvent.click(screen.getByRole('button',{name:/關閉 IM/}));
  await waitFor(()=>expect(deployStrategy).toHaveBeenCalledWith({strategyKey:'interference-management',action:'disable'}));
});

test('prefills a specific scene and RU, and only sends the strategy after manual confirmation', async () => {
  jest.clearAllMocks();
  sessionStorage.setItem('radio-control-selected-scene', '21');
  useOranStore.setState({ deployStatus: 'idle', deployLogs: [] });
  getSavedScenes.mockResolvedValue([{ id: 18, name: '場景A' }, { id: 21, name: '其他場景' }]);
  getRadioControlTargets.mockResolvedValue({ hasRuntime: true, tick: 1, runId: 'run-1',
    rus: [{ id: 'RU1', gnb_id: 510, pci: 511, plmn: '99966' }],
    ues: [{ id: 'UE1', servingRuId: 'RU1', active: true }] });
  deployStrategy.mockResolvedValue({ status: 'DEPLOYED', recordId: 1 });

  render(<PageStrategy target={{ sceneId: 18, gnbId: 510, ruId: 'RU1', runId: 'run-1' }} />);
  await screen.findByRole('option', { name: 'RU1 · PCI 511' });
  expect(screen.getByLabelText('目標場景')).toHaveValue('18');
  expect(screen.getByLabelText('Radio Control gNB')).toHaveValue('510');
  expect(screen.getByLabelText('Radio Control RU')).toHaveValue('RU1');
  const button = screen.getByRole('button', { name: /確認下發/ });
  expect(button).toBeDisabled();
  expect(deployStrategy).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: /新增 RB 區塊/ }));
  fireEvent.click(screen.getByLabelText('區塊 1 UE1'));
  expect(button).toBeEnabled();
  fireEvent.click(button);
  await waitFor(() => expect(deployStrategy).toHaveBeenCalledWith(expect.objectContaining({
    sceneId: 18, expectedRunId: 'run-1', radioControl: expect.objectContaining({ gnbId: 510, ruId: 'RU1' })
  })));
  await waitFor(() => expect(button).toBeEnabled());
});
