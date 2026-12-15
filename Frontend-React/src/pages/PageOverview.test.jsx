import { act, fireEvent, render, screen, within } from '@testing-library/react';
import PageOverview from './PageOverview';
import { fetchRuntime } from './utils/runtimeService';
import { watchServerSimulation } from './hooks/serverSimulation';

jest.mock('./utils/runtimeService', () => ({ fetchRuntime: jest.fn() }));
jest.mock('./hooks/serverSimulation', () => ({ watchServerSimulation: jest.fn(() => () => {}) }));
jest.mock('./components/ServingDistributionChart', () => () => null);
jest.mock('./components/QualityComparisonCharts', () => ({
  QualityGroupedBarChart: () => null, QualityScatterChart: () => null
}));

test('opens the requested scene while waiting for its first KPI and can return to topology', async () => {
  const context = jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  fetchRuntime.mockResolvedValue([
    { sceneId: 19, tick: 10, data: { scene: { name: '實驗場景' }, rus: [], ues: [], pm_run_id: 'old-run' } },
    { sceneId: 21, tick: 10, data: { scene: { name: '其他場景' }, rus: [], ues: [] } }
  ]);
  const back = jest.fn();
  render(<PageOverview scene={{ sceneId: 19, sceneName: '實驗場景' }} onBackToTopology={back} />);
  const scope = await screen.findByLabelText('場景範圍');
  expect(scope).toHaveValue('19');
  const [, deliver] = watchServerSimulation.mock.calls[0];
  act(() => deliver({ status: 'STARTING', sceneId: 19 }));
  expect(screen.getByText('等待本輪模擬的第一筆 KPI。')).toBeVisible();
  act(() => deliver({ status: 'RUNNING', sceneId: 19, runId: 'new-run' }));
  expect(screen.getByText('模擬執行中，等待第一筆 KPI。')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '返回拓樸' }));
  expect(back).toHaveBeenCalledTimes(1);
  context.mockRestore();
});

test('passes the selected RU identity and latest run to strategy', async () => {
  const context = jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  try {
    fetchRuntime.mockResolvedValue([{ sceneId: 19, data: {
      scene: { name: '場景A' }, pm_run_id: 'run-1', rus: [{ id: 'RU1', gnb_id: 510 }], ues: []
    } }]);
    const prepare = jest.fn();
    render(<PageOverview scene={{ sceneId: 19, taskId: 'task-1', runId: 'run-1' }} onPrepareStrategy={prepare} />);
    fireEvent.click(await screen.findByRole('button', { name: '為 RU1 準備策略' }));
    expect(prepare).toHaveBeenCalledWith(expect.objectContaining({ sceneId: 19, runId: 'run-1', ruId: 'RU1', gnbId: 510 }));
  } finally { context.mockRestore(); }
});

test('combines RSRP and SINR in one card with independent measurement totals', async () => {
  fetchRuntime.mockResolvedValue([{ sceneId: 19, data: {
    rus: [],
    ues: [
      { id: 'UE1', calculatedRsrp: -75, calculatedSinr: 15 },
      { id: 'UE2', calculatedRsrp: -95 }
    ]
  } }]);
  render(<PageOverview />);
  expect(await screen.findByRole('img', { name: '外圈 RSRP，內圈 SINR，共 2 台 UE' })).toBeVisible();

  const legend = screen.getByRole('table', { name: 'RSRP 與 SINR 品質分布明細' });
  expect(within(legend).getByRole('columnheader', { name: /RSRP.*2 筆量測/ })).toBeVisible();
  expect(within(legend).getByRole('columnheader', { name: /SINR.*1 筆量測/ })).toBeVisible();
  expect(within(legend).getByRole('row', { name: /Excellent/ })).toHaveTextContent('1 (50%)');
  expect(within(legend).getByRole('row', { name: /Good/ })).toHaveTextContent('1 (100%)');
});
