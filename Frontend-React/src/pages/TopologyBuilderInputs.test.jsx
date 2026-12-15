import { act, fireEvent, render, screen } from '@testing-library/react';
import TopologyBuilder from './TopologyBuilder';
import { watchServerSimulation } from './hooks/serverSimulation';
jest.mock('./hooks/serverSimulation',()=>({watchServerSimulation:jest.fn(()=>()=>{})}));
jest.mock('./hooks/useLidarLayer',()=>({useLidarLayer:()=>({map:null,settings:{},url:null})}));
jest.mock('./components/TopoCanvas',()=>({TopoCanvas:()=> <div>Canvas</div>}));
jest.mock('./hooks/useSceneManager',()=>({useSceneManager:(setScene)=>{
 const React=require('react');const {DEFAULT_SCENE}=require('./constants');
 React.useEffect(()=>{setScene({...DEFAULT_SCENE,ue_defaults:{mode:'static',duration:300,speed:3,timeline:[]}});},[setScene]);
 return {savedScenes:[],sceneName:'test',selectedSceneId:18,setSceneName:jest.fn(),loadScene:jest.fn()};
}}));
test('historical stopped snapshots never overwrite the next scenario settings while typing',async()=>{
 const previous=global.fetch;global.fetch=jest.fn().mockResolvedValue({ok:true,json:async()=>[]});
 try{
  render(<TopologyBuilder/>);await act(async()=>{});fireEvent.click(screen.getByRole('button',{name:'情境模擬'}));
  const deliver=watchServerSimulation.mock.calls[0][1];
  const stopped={sceneId:18,status:'STOPPED',tick:10,runId:'old-run',data:{scene:{ue_defaults:{duration:1,speed:3},pm_config:{rrcFailurePct:0,packetBytes:1500}},rus:[],ues:[],walls:[]}};
  const duration=screen.getByRole('spinbutton',{name:'模擬時間'});
  fireEvent.focus(duration);fireEvent.change(duration,{target:{value:''}});expect(duration).toHaveValue(null);
  act(()=>deliver(stopped));expect(duration).toHaveValue(null);
  fireEvent.change(duration,{target:{value:'45'}});fireEvent.blur(duration);
  const speed=screen.getByRole('spinbutton',{name:'UE 移動速度'});fireEvent.focus(speed);fireEvent.change(speed,{target:{value:''}});fireEvent.change(speed,{target:{value:'8.5'}});fireEvent.blur(speed);
  const rate=screen.getByLabelText('RRC 建立失敗率');fireEvent.focus(rate);fireEvent.change(rate,{target:{value:''}});fireEvent.change(rate,{target:{value:'12.5'}});fireEvent.blur(rate);
  const packet=screen.getByLabelText('封包大小');fireEvent.focus(packet);fireEvent.change(packet,{target:{value:'1'}});expect(packet).toHaveValue(1);
  fireEvent.change(packet,{target:{value:'1000'}});fireEvent.blur(packet);
  act(()=>deliver(stopped));act(()=>deliver(stopped));
  expect(duration).toHaveValue(45);expect(speed).toHaveValue(8.5);expect(rate).toHaveValue(12.5);expect(packet).toHaveValue(1000);
 }finally{global.fetch=previous;}
});
