import { AuthContext } from './auth/AuthContext';
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import App from './App';

jest.mock('./auth/AuthGate', () => ({ children }) => <>{children}</>);

jest.mock('./hooks/useWebSocket', () => ({ useWebSocket: jest.fn() }));
jest.mock('./api/api', () => ({
  getLatestKpi: () => Promise.resolve(null),
  getHistory: () => Promise.resolve([]),
  uploadJson: jest.fn()
}));
jest.mock('./pages/PageOverview', () => ({ scene, onBackToTopology, onPrepareStrategy }) => <div>
  Overview content
  <span data-testid="monitor-scene">{scene?.sceneId}</span>
  {scene && <button onClick={() => onPrepareStrategy({ ...scene, ruId: "RU1", gnbId: 510 })}>為 RU1 準備策略</button>}
  {onBackToTopology && <button onClick={onBackToTopology}>返回拓樸</button>}
</div>);
jest.mock('./pages/PagePrediction', () => () => null);
jest.mock('./pages/PageSimulation', () => () => null);
jest.mock('./pages/PageStrategy', () => ({ target }) => <div>{target?.ruId} · {target?.gnbId}</div>);
jest.mock('./pages/PageProjects', () => ({ onOpenScene }) => <button onClick={() => onOpenScene({ sceneId: 19, projectId: 2 })}>開啟專案場景</button>);
jest.mock('./pages/TopologyBuilder', () => {
  const React = require('react');
  return function MockTopology({ isActive, openSceneRequest, onMonitor, onFocusModeChange }) {
    const [name, setName] = React.useState('');
    const [running, setRunning] = React.useState(false);
    const [tick, setTick] = React.useState(0);
    React.useEffect(() => {
      if (!running) return;
      const timer = setInterval(() => setTick(value => value + 1), 1000);
      return () => clearInterval(timer);
    }, [running]);
    return <div data-testid="topology-state" data-active={String(isActive)}>
      <span data-testid="requested-scene">{openSceneRequest?.sceneId}</span>
      <button onClick={() => onMonitor({ sceneId: openSceneRequest.sceneId, projectId: openSceneRequest.projectId })}>查看即時狀態</button>
      <button onClick={() => onFocusModeChange(true)}>模擬已啟動</button>
      <button onClick={() => onFocusModeChange(false)}>設定</button>
      <input aria-label="scene name" value={name} onChange={event => setName(event.target.value)} />
      <button onClick={() => setRunning(value => !value)}>{running ? 'Stop simulation' : 'Start simulation'}</button>
      <span data-testid="tick">{tick}</span>
    </div>;
  };
});

afterEach(() => {
  jest.useRealTimers();
  window.history.replaceState(null, '', '/');
});

test('preserves topology state and ongoing simulation while switching to overview and back', async () => {
  jest.useFakeTimers();
  render(<App />);
  await act(async () => {});
  expect(screen.queryByTestId('topology-state')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '拓樸設定' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'scene name' }), { target: { value: '51館5樓' } });
  fireEvent.click(screen.getByRole('button', { name: 'Start simulation' }));
  act(() => jest.advanceTimersByTime(1000));
  fireEvent.click(screen.getByRole('button', { name: '即時總覽' }));
  expect(screen.getByTestId('topology-state')).not.toBeVisible();
  expect(screen.getByTestId('topology-state')).toHaveAttribute('data-active', 'false');
  act(() => jest.advanceTimersByTime(2000));
  fireEvent.click(screen.getByRole('button', { name: '拓樸設定' }));
  expect(screen.getByRole('textbox', { name: 'scene name' })).toHaveValue('51館5樓');
  expect(screen.getByTestId('tick')).toHaveTextContent('3');
  expect(screen.getByRole('button', { name: 'Stop simulation' })).toBeVisible();
});


test('project task navigation opens the requested scene in topology settings', async () => {
  render(<App />);await act(async () => {});
  fireEvent.click(screen.getByRole('button', { name: '專案管理' }));
  fireEvent.click(screen.getByRole('button', { name: '開啟專案場景' }));
  expect(screen.getByTestId('requested-scene')).toHaveTextContent('19');
  expect(screen.getByTestId('topology-state')).toHaveAttribute('data-active', 'true');
  fireEvent.click(screen.getByRole('button', { name: '查看即時狀態' }));
  expect(screen.getByTestId('monitor-scene')).toHaveTextContent('19');
  expect(new URL(window.location.href).searchParams.get('scene')).toBe('19');
  fireEvent.click(screen.getByRole('button', { name: '返回拓樸' }));
  expect(screen.getByTestId('requested-scene')).toHaveTextContent('19');
});

test('account controls share the navigation row and open a separate management page', async () => {
  const previousFetch=global.fetch;global.fetch=jest.fn().mockResolvedValue({ok:true,json:async()=>[]});
  window.history.replaceState(null,'','/');
  try {
    render(<AuthContext.Provider value={{user:{id:1,username:'admin'},busy:false,error:'',logout:jest.fn()}}><App/></AuthContext.Provider>);
    await act(async()=>{});
    const button=screen.getByRole('button',{name:'帳號管理'});
    expect(button.closest('nav')).toHaveTextContent('RAN EMULATOR');
    fireEvent.click(button);
    await screen.findByRole('heading',{name:'管理員帳號'});
    expect(window.location.hash).toBe('#/accounts');
    expect(screen.queryByText('Overview content')).toBeNull();
    fireEvent.click(screen.getByRole('link',{name:'← 返回原頁面'}));
    expect(screen.queryByRole('heading',{name:'管理員帳號'})).toBeNull();
    expect(screen.getByRole('button', { name: '開啟專案場景' })).toBeVisible();
  } finally {global.fetch=previousFetch;window.history.replaceState(null,'','/');}
});

test('a direct link restores a selected scene without going through the project list again', async () => {
  window.history.replaceState(null, '', '/?view=topology&project=2&scene=19');
  render(<App />);
  await act(async () => {});
  expect(screen.getByTestId('requested-scene')).toHaveTextContent('19');
});

test('focused simulation hides navigation and the overview still opens a scoped strategy page', async () => {
  render(<App />);
  await act(async () => {});
  fireEvent.click(screen.getByRole('button', { name: '開啟專案場景' }));
  fireEvent.click(screen.getByRole('button', { name: '模擬已啟動' }));
  expect(screen.getByTestId('topology-state')).toBeVisible();
  expect(screen.queryByRole('navigation')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '設定' }));
  expect(screen.getByRole('navigation')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '查看即時狀態' }));
  expect(screen.getByTestId('monitor-scene')).toHaveTextContent('19');
  fireEvent.click(screen.getByRole('button', { name: '為 RU1 準備策略' }));
  expect(screen.getByText('RU1 · 510')).toBeVisible();
});
