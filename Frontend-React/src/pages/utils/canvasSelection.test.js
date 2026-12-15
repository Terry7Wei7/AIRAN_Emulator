import { uesInBox, batchDemandTargets, trafficLabel } from './canvasSelection';
test('box selection accepts reverse drags, boundaries and ignores invalid positions', () => {
  const users = [{id:'UE1',x:1,y:1},{id:'UE2',x:5,y:5},{id:'UE3',x:6,y:2},{id:'UE4',x:null,y:2}];
  expect(uesInBox(users,{x:5,y:5},{x:1,y:1})).toEqual(['UE1','UE2']);
});
test('batch traffic expands selected groups without touching other groups', () => {
  const users = [{id:'UE1',groupId:'g'},{id:'UE2',groupId:'g'},{id:'UE3',groupId:'h'},{id:'UE4'}];
  expect(batchDemandTargets(users,['UE1','UE4'])).toEqual(['UE1','UE2','UE4']);
  expect(batchDemandTargets(users,[])).toEqual([]);
});
test('traffic summaries distinguish presets and custom demands', () => {
  expect(trafficLabel(25,5)).toBe('視訊通話');
  expect(trafficLabel(100,20)).toBe('串流影片');
  expect(trafficLabel(10,3)).toBe('自訂流量');
});
