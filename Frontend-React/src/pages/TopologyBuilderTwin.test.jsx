import { fireEvent, render, screen } from '@testing-library/react';
import TopologyBuilder from './TopologyBuilder';
jest.mock('./hooks/useLidarLayer',()=>({useLidarLayer:()=>({map:null,settings:{},url:null})}));
jest.mock('./components/TopoCanvas',()=>({TopoCanvas:()=> <div>Canvas</div>}));
jest.mock('./digitalTwin/useTwinFeed',()=>({useTwinFeed:()=>({feed:{gnbs:[]},error:'',now:Date.now()})}));
jest.mock('./digitalTwin/useTwinPrediction',()=>({useTwinPrediction:()=>({prediction:null,busy:false,error:''})}));
jest.mock('./hooks/useSceneManager',()=>({useSceneManager:(setScene,setRus)=>{
 const React=require('react');const {DEFAULT_SCENE}=require('./constants');
 React.useEffect(()=>{setRus([{...DEFAULT_SCENE,id:'RU1',x:10,y:10,height:3,gnb_id:610,pci:611}]);},[setRus]);
 return {savedScenes:[],sceneName:'Twin',selectedSceneId:null,setSceneName:jest.fn(),loadScene:jest.fn()};
}}));
test('Digital Twin toggles the scoped dark theme and leaves position inputs editable',()=>{
 const previous=global.fetch;global.fetch=jest.fn().mockResolvedValue({ok:true,json:async()=>[]});
 try{
  const {container,rerender}=render(<TopologyBuilder/>);
  rerender(<TopologyBuilder twinModeRequest={{id:1,enabled:true}}/>);
  expect(container.querySelector('.ran-digital-twin')).toBeInTheDocument();
  expect(screen.getByRole('region',{name:'MQTT 手動配對'})).toBeInTheDocument();
  expect(screen.getByRole('button',{name:'▶ 開始情境模擬'})).toBeDisabled();
  fireEvent.click(screen.getByText('Cell1'));
  const input=screen.getByText('X 座標').parentElement.querySelector('input');
  expect(input).not.toHaveAttribute('readonly');fireEvent.change(input,{target:{value:'15'}});expect(input).toHaveValue(15);
  rerender(<TopologyBuilder twinModeRequest={{id:2,enabled:false}}/>);
  expect(container.querySelector('.ran-digital-twin')).toBeNull();
 }finally{global.fetch=previous;}
});
