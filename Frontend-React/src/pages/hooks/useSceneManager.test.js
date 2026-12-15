import { act, renderHook } from '@testing-library/react';
import { useSceneManager } from './useSceneManager';

beforeEach(() => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => [] });
  jest.spyOn(window, 'alert').mockImplementation(() => {});
});
afterEach(() => { jest.restoreAllMocks(); delete global.fetch; });

test('saving synchronizes backend-generated RU identity into current canvas state', async () => {
  const setters = Array.from({ length: 6 }, () => jest.fn());
  const { result } = renderHook(() => useSceneManager(...setters));
  await act(async () => {});
  act(() => result.current.setSceneName('場景'));
  const ru = { id: 'RU1', gnb_id: 140, cell_id: 1, nci: 2293761, frequency: '4850 MHz', plmn: '99966' };
  fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ scene: { id: 17, rusJson: JSON.stringify([ru]) } }) });
  await act(async () => result.current.saveCurrentScene({}, [{ id: 'RU1', gnb_id: 140 }], [], []));
  expect(setters[1]).toHaveBeenCalledWith([ru]);
});

test('saves and reloads Chinese names without replacing characters', async () => {
  const setters = Array.from({ length: 6 }, () => jest.fn());
  const { result } = renderHook(() => useSceneManager(...setters));
  await act(async () => {});
  act(() => result.current.setSceneName('  51館3樓  '));
  fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ scene: { id: 15, name: '51館3樓' } }) });
  await act(async () => result.current.saveCurrentScene({ area_w: 100 }, [], [], []));
  const [url, options] = fetch.mock.calls.find(([path]) => path === '/api/scenes/save');
  expect(url).toBe('/api/scenes/save');
  expect(options.headers['Content-Type']).toContain('charset=UTF-8');
  const body = JSON.parse(options.body);
  expect(body.name).toBe('51館3樓');
  expect(JSON.parse(body.sceneJson).name).toBe('51館3樓');
  expect(result.current.selectedSceneId).toBe(15);
  act(() => result.current.loadScene({ id: 15, name: body.name, sceneJson: body.sceneJson, rusJson: '[]', uesJson: '[]', wallsJson: '[]' }));
  expect(result.current.sceneName).toBe('51館3樓');
});

test('shows backend encoding errors instead of hiding the reason save failed', async () => {
  const { result } = renderHook(() => useSceneManager(...Array.from({ length: 6 }, () => jest.fn())));
  await act(async () => {});
  act(() => result.current.setSceneName('中文場景'));
  fetch.mockResolvedValueOnce({ ok: false, status: 400, text: async () => JSON.stringify({ message: 'Incorrect string value for column name' }) });
  jest.spyOn(console, 'error').mockImplementation(() => {});
  await act(async () => result.current.saveCurrentScene({}, [], [], []));
  expect(window.alert).toHaveBeenCalledWith(expect.stringContaining('Incorrect string value'));
});

test('round trips shared routes and per-UE behavior and migrates legacy UE as protected manual UE', async () => {
  const setters = Array.from({ length: 6 }, () => jest.fn());
  const { result } = renderHook(() => useSceneManager(...setters));
  await act(async () => {});
  act(() => result.current.setSceneName('混合 UE'));
  const scene = { ue_groups: [{ id: 'g', name: '視訊群組', behavior: { mode: 'route', routeId: 'a' }, dl_demand: 25, ul_demand: 5 }], ue_routes: [{ id: 'a', name: '走廊 A', points: [{ x: 0, y: 0 }, { x: 20, y: 0 }] }],
    ue_defaults: { mode: 'random', speed: 3, timeline: [{ t: 0, count: 2 }] } };
  const users = [{ id: 'UE1', groupId: 'g', populationSource: 'manual', behavior: { mode: 'route', routeId: 'a', speed: 6, loop: false }, dl_demand: 25, ul_demand: 5 },
    { id: 'UE2', populationSource: 'auto', behavior: { mode: 'inherit' } }, { id: 'UE3' }];
  fetch.mockResolvedValueOnce({ ok: true, json: async () => ({ id: 20 }) });
  await act(async () => result.current.saveCurrentScene(scene, [], users, []));
  const body = JSON.parse(fetch.mock.calls.find(([url]) => url === '/api/scenes/save')[1].body);
  expect(JSON.parse(body.sceneJson).ue_routes).toEqual(scene.ue_routes);
  expect(JSON.parse(body.sceneJson).ue_groups).toEqual(scene.ue_groups);
  act(() => result.current.loadScene({ ...body, id: 20 }));
  const restored = setters[2].mock.calls.at(-1)[0];
  expect(restored[0]).toEqual(users[0]);
  expect(restored[1].populationSource).toBe('auto');
  expect(restored[2].populationSource).toBe('manual');
});

test('Digital Twin bindings are saved per scene and restore without MQTT measurements', async () => {
  const setters=Array.from({length:6},()=>jest.fn());
  const {result}=renderHook(()=>useSceneManager(...setters));await act(async()=>{});
  act(()=>result.current.setSceneName('Twin 場景'));
  const scene={digital_twin:{enabled:true,ueBindings:{UE1:{gnbId:'610',ueId:'27'}},ruBindings:{RU1:{gnbId:'610',cellId:'abc'}},throughputUnits:{610:'kbps'}}};
  fetch.mockResolvedValueOnce({ok:true,json:async()=>({scene:{id:21}})});
  await act(async()=>result.current.saveCurrentScene(scene,[],[],[]));
  const body=JSON.parse(fetch.mock.calls.find(([url])=>url==='/api/scenes/save')[1].body);
  expect(JSON.parse(body.sceneJson).digital_twin).toEqual(scene.digital_twin);
  act(()=>result.current.loadScene({id:21,name:'Twin 場景',sceneJson:body.sceneJson,rusJson:'[]',uesJson:'[]',wallsJson:'[]'},{silent:true}));
  expect(setters[0]).toHaveBeenLastCalledWith(expect.objectContaining(scene));
  act(()=>result.current.loadScene({id:22,name:'模擬場景',sceneJson:'{}',rusJson:'[]',uesJson:'[]',wallsJson:'[]'},{silent:true}));
  expect(setters[0].mock.calls.at(-1)[0].digital_twin).toBeUndefined();
});
