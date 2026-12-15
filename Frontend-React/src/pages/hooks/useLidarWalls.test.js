import { act,renderHook } from '@testing-library/react';
import { useState } from 'react';
import { useLidarWalls } from './useLidarWalls';
import { detectLidarWalls } from '../utils/lidarWalls';
jest.mock('../utils/lidarWalls',()=>({WALL_DETECTION_DEFAULTS:{threshold:70,minLength:.8,maxGap:.15},
 detectLidarWalls:jest.fn(),projectLidarWalls:s=>s}));
const layer={map:{name:'scan.stcm'},settings:{scale:1}};
const manual={x1:0,y1:0,x2:1,y2:0},old={...manual,source:'lidar'};
function Harness(props){const[walls,setWalls]=useState([manual,old]);const d=useLidarWalls({layer,areaW:10,areaH:10,sceneId:props.sceneId,walls,setWalls,setScene:jest.fn(),disabled:false});return {...d,walls};}
beforeEach(()=>{jest.useFakeTimers();detectLidarWalls.mockReturnValue({segments:[{x1:1,y1:2,x2:3,y2:4}],truncated:false});});
afterEach(()=>jest.useRealTimers());
test('preview does not mutate walls; apply replaces only imported walls, supports undo',()=>{
 const h=renderHook(Harness,{initialProps:{sceneId:1}});
 act(()=>h.result.current.analyze());act(()=>jest.runOnlyPendingTimers());
 expect(h.result.current.preview).toHaveLength(1);expect(h.result.current.walls).toEqual([manual,old]);
 act(()=>h.result.current.apply());expect(h.result.current.walls).toHaveLength(2);
 expect(h.result.current.walls[0]).toEqual(manual);
 expect(h.result.current.walls[1]).toMatchObject({source:'lidar',material:'concrete',height:3,thickness:.2});
 act(()=>h.result.current.undo());expect(h.result.current.walls).toEqual([manual,old]);
});
test('changing scenes cancels pending detection and removes stale preview',()=>{
 const h=renderHook(Harness,{initialProps:{sceneId:1}});
 act(()=>h.result.current.analyze());h.rerender({sceneId:2});act(()=>jest.runOnlyPendingTimers());
 expect(h.result.current.preview).toHaveLength(0);expect(h.result.current.busy).toBe(false);
 expect(detectLidarWalls).not.toHaveBeenCalled();
});
