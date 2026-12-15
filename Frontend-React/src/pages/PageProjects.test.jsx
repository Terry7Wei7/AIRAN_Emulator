import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import PageProjects from './PageProjects';
import { projectRequest } from '../api/projects';
jest.mock('../api/projects', () => ({projectRequest: jest.fn(), ACTIVE_TASK_STATUSES:['STARTING','RUNNING'],TASK_STATUS_LABELS:{STARTING:'啟動中',RUNNING:'執行中',STOPPED:'已停止',COMPLETED:'已完成',FAILED:'失敗'}}));
const task = (id, status, sceneId) => ({ id, projectId:1, sceneId, sceneName:`場景${sceneId}`,status,tick:10,duration:300,startedAt:'2026-11-25T02:00:00Z',data:{scene:{area_w:100,area_h:60},rus:[{id:'RU1',x:20,y:20,gnb_id:510}],walls:[],ues:[{id:'UE1',x:10,y:10,active:true,servingRuId:'RU1',dlThroughput:25,ulThroughput:5,calculatedSinr:12}]}});
beforeEach(()=>jest.clearAllMocks());
test('project hierarchy shows 3D tasks with SINR hotspots and stop/remove never delete original scenes',async()=>{
 let rows=[task('running','RUNNING',18),task('finished','COMPLETED',19)];
 projectRequest.mockImplementation(async(path='',init={})=>{
  if(path==='')return[{id:1,name:'驗證專案',taskCount:2,counts:{RUNNING:1,COMPLETED:1}}];
  if(init.method==='POST'){rows=rows.map(row=>row.id==='running'?{...row,status:'STOPPED'}:row);}
  if(init.method==='DELETE')rows=rows.filter(row=>row.id!=='finished');
  return{id:1,name:'驗證專案',tasks:rows,sharedGnbIds:[]};
 });
 const open=jest.fn();render(<PageProjects onOpenScene={open}/>);
 await screen.findByRole('button',{name:/驗證專案/});expect(screen.queryByRole('img')).toBeNull();
 fireEvent.click(screen.getByRole('button',{name:/驗證專案/}));
 await screen.findByRole('img',{name:/場景18 任務 running 3D 拓樸/});expect(screen.getAllByRole('img')).toHaveLength(2);
 expect(screen.getAllByLabelText('UE SINR 熱點圖例')).toHaveLength(2);
 expect(screen.getByRole('button',{name:'移除任務 running'})).toBeDisabled();
 fireEvent.click(screen.getAllByRole('button',{name:'放大查看'})[0]);expect(screen.getByRole('dialog')).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'關閉放大視窗'}));
 fireEvent.click(screen.getAllByRole('button',{name:'編輯目前場景'})[1]);expect(open).toHaveBeenCalledWith({sceneId:19,projectId:1});
 fireEvent.click(screen.getByRole('button',{name:'停止模擬'}));
 await waitFor(()=>expect(screen.getByRole('button',{name:'移除任務 running'})).toBeEnabled());
 expect(projectRequest).toHaveBeenCalledWith('/1/tasks/running/stop',{method:'POST'});
 fireEvent.click(screen.getByRole('button',{name:'移除任務 finished'}));
 await waitFor(()=>expect(screen.queryByRole('button',{name:'移除任務 finished'})).toBeNull());
 expect(projectRequest).toHaveBeenCalledWith('/1/tasks/finished',{method:'DELETE'});
});
test('one batch monitor request per second updates all tasks and stops polling on exit',async()=>{
 jest.useFakeTimers();let x=10;
 projectRequest.mockImplementation(async(path='')=>path===''?[{id:1,name:'即時專案'}]:{id:1,name:'即時專案',tasks:[{...task('live','RUNNING',18),data:{...task('live','RUNNING',18).data,ues:[{id:'UE1',x:x++,y:10,active:true}]}}],sharedGnbIds:[]});
 const view=render(<PageProjects onOpenScene={jest.fn()}/>);
 await act(async()=>{});fireEvent.click(screen.getByRole('button',{name:/即時專案/}));await act(async()=>{});
 const getProjectedX = () => Number(screen.getByRole('button',{name:'查看 UE1'}).querySelector('circle').getAttribute('cx'));
 const firstPosition = getProjectedX();
 expect(screen.getByText('尚無 UE SINR 量測')).toBeVisible();
 await act(async()=>jest.advanceTimersByTime(1000));
 expect(getProjectedX()).toBeGreaterThan(firstPosition);
 expect(projectRequest.mock.calls.filter(([path])=>path==='/1/monitor')).toHaveLength(2);
 view.unmount();await act(async()=>jest.advanceTimersByTime(3000));expect(projectRequest.mock.calls.filter(([path])=>path==='/1/monitor')).toHaveLength(2);
 jest.useRealTimers();
});

test('a project can open a saved scene and start a new scene before it has any tasks', async () => {
  projectRequest.mockResolvedValue({
    id: 1, name: '新專案', tasks: [], scenes: [{ id: 7, name: '未執行場景' }]
  });
  const open = jest.fn();
  render(<PageProjects selectedProjectId={1} onOpenScene={open} />);
  expect(await screen.findByText('未執行場景')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: '編輯拓樸' }));
  expect(open).toHaveBeenLastCalledWith({ projectId: 1, sceneId: 7 });
  fireEvent.click(screen.getByRole('button', { name: /新增場景/ }));
  expect(open).toHaveBeenLastCalledWith({ projectId: 1 });
});
