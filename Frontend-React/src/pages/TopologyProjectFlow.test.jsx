import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TopologyBuilder from './TopologyBuilder';
import { readFloorPlan } from './utils/floorPlanWalls';

jest.mock('./hooks/serverSimulation', () => ({ watchServerSimulation: () => () => {} }));
jest.mock('./hooks/useLidarLayer', () => ({ useLidarLayer: () => ({ map: null, settings: {}, url: null }) }));
jest.mock('./components/TopoCanvas', () => ({
  TopoCanvas: ({ walls, floorPlanWallPreview }) => <div>
    <output aria-label="已套用牆線">{walls.length}</output>
    <output aria-label="平面圖預覽牆線">{floorPlanWallPreview.length}</output>
  </div>
}));
jest.mock('./utils/floorPlanWalls', () => ({
  ...jest.requireActual('./utils/floorPlanWalls'),
  readFloorPlan: jest.fn(),
}));

test('a new scene retains its project when saved and sent to live overview', async () => {
  const originalFetch = global.fetch;
  const onMonitor = jest.fn();
  let saved;
  global.fetch = jest.fn(async (url, options) => {
    if (url === '/api/projects') return { ok: true, json: async () => [{ id: 2, name: '實驗專案' }] };
    if (url === '/api/scenes/save') {
      saved = { ...JSON.parse(options.body), id: 19 };
      return { ok: true, json: async () => ({ scene: saved }) };
    }
    return { ok: true, json: async () => saved ? [saved] : [] };
  });
  try {
    render(<TopologyBuilder openSceneRequest={{ projectId: 2 }} onMonitor={onMonitor} />);
    await screen.findByRole('option', { name: '實驗專案' });
    expect(screen.getByLabelText('所屬專案')).toHaveValue('2');
    expect(screen.getByRole('button', { name: /開始情境模擬/ })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('場景名稱'), { target: { value: '實驗場景' } });
    expect(screen.getByText(/有未儲存變更/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '儲存場景' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '查看即時狀態' })).toBeEnabled());
    expect(saved.projectId).toBe('2');
    expect(await screen.findByText(/實驗場景 · 已儲存/)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '查看即時狀態' }));
    expect(onMonitor).toHaveBeenCalledWith({ sceneId: 19, sceneName: '實驗場景', projectId: '2' });
  } finally {
    global.fetch = originalFetch;
    sessionStorage.removeItem('simulation-project-id');
  }
});

test('imports a floor plan, previews walls and saves only the confirmed geometry', async () => {
  const originalFetch = global.fetch;
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  const luminance = new Uint8Array(100 * 60).fill(255);
  for (let x = 10; x < 90; x++) luminance[20 * 100 + x] = 0;
  readFloorPlan.mockResolvedValue({ name: 'floor.png', width: 100, height: 60, widthM: 100, heightM: 60, luminance });
  URL.createObjectURL = jest.fn(() => 'blob:floor-plan');
  URL.revokeObjectURL = jest.fn();
  let saved;
  global.fetch = jest.fn(async (url, options) => {
    if (url === '/api/scenes/save') {
      saved = JSON.parse(options.body);
      return { ok: true, json: async () => ({ scene: { ...saved, id: 19 } }) };
    }
    return { ok: true, json: async () => [] };
  });

  const view = render(<TopologyBuilder openSceneRequest={{ projectId: 2 }} />);
  try {
    fireEvent.change(screen.getByLabelText('平面圖', { exact: true }), {
      target: { files: [new File(['mock'], 'floor.png', { type: 'image/png' })] },
    });
    fireEvent.click(await screen.findByRole('button', { name: '辨識平面圖牆線' }));
    await waitFor(() => expect(screen.getByLabelText('平面圖預覽牆線')).toHaveTextContent('1'));
    expect(screen.getByLabelText('已套用牆線')).toHaveTextContent('0');
    fireEvent.click(screen.getByRole('button', { name: '套用平面圖牆壁' }));
    expect(screen.getByLabelText('已套用牆線')).toHaveTextContent('1');

    fireEvent.click(screen.getByRole('button', { name: '撤銷平面圖套用' }));
    expect(screen.getByLabelText('已套用牆線')).toHaveTextContent('0');
    fireEvent.click(screen.getByRole('button', { name: '辨識平面圖牆線' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '套用平面圖牆壁' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '套用平面圖牆壁' }));
    fireEvent.change(screen.getByLabelText('場景名稱'), { target: { value: '樓層一' } });
    fireEvent.click(screen.getByRole('button', { name: '儲存場景' }));
    await screen.findByText(/樓層一 · 已儲存/);
    expect(JSON.parse(saved.wallsJson)).toEqual([expect.objectContaining({
      source: 'floor-plan', material: 'concrete', height: 3, thickness: 0.2,
    })]);
  } finally {
    view.unmount();
    global.fetch = originalFetch;
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
  }
});
