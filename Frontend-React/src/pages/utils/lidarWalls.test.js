import { TextDecoder } from 'util';
global.TextDecoder = TextDecoder;
import fs from 'fs';
import path from 'path';
import { parseStcm } from './stcm';
import { detectLidarWalls, projectLidarWalls } from './lidarWalls';
const fixture = () => ({width:100,height:80,resolutionX:.1,resolutionY:.1,widthM:10,heightM:8,cells:new Uint8Array(8000)});
const black=(map,x,y)=>{map.cells[(map.height-1-y)*map.width+x]=129;};
const settings={sizeMode:'actual',scale:1,offsetX:0,offsetY:0};
test('unknown grid cells are not walls and isolated noise is discarded',()=>{
 const m=fixture();black(m,5,5);expect(detectLidarWalls(m).segments).toHaveLength(0);
});
test('horizontal and diagonal dark lines produce finite, normalized editable segments',()=>{
 const m=fixture();for(let x=10;x<=65;x++)black(m,x,20);for(let i=0;i<=35;i++)black(m,10+i,35+i);
 const {segments}=detectLidarWalls(m);
 expect(segments.some(s=>Math.abs(s.y1-s.y2)<.02 && Math.abs(s.x2-s.x1)>.4)).toBe(true);
 expect(segments.some(s=>Math.abs(s.y1-s.y2)>.2 && Math.abs(s.x1-s.x2)>.2)).toBe(true);
 expect(segments.every(s=>Object.values(s).every(v=>Number.isFinite(v)&&v>=0&&v<=1))).toBe(true);
});
test('door-size gaps remain separate rather than bridging the opening',()=>{
 const m=fixture();for(let x=5;x<30;x++)black(m,x,20);for(let x=45;x<80;x++)black(m,x,20);
 const {segments}=detectLidarWalls(m,{maxGap:.15});
 expect(segments.length).toBeGreaterThanOrEqual(2);
 expect(segments.some(s=>Math.min(s.x1,s.x2)<.3&&Math.max(s.x1,s.x2)>.45)).toBe(false);
});
test('map projection matches display placement and clips crossing lines',()=>{
 const m=fixture(),line={x1:0,y1:0,x2:1,y2:1};
 expect(projectLidarWalls([line],m,settings,20,10)).toEqual([{x1:5,y1:1,x2:15,y2:9}]);
 expect(projectLidarWalls([{x1:0,y1:.5,x2:1,y2:.5}],m,{...settings,offsetX:-8},10,8)).toEqual([{x1:0,y1:4,x2:2,y2:4}]);
});
test('real supplied STCM produces bounded geometry without interpreting unknown background as walls',()=>{
 const m=parseStcm(fs.readFileSync(path.resolve(__dirname,'../good-20261006.stcm')));
 const result=detectLidarWalls(m);
 expect(result.segments.length).toBeGreaterThan(20);expect(result.segments.length).toBeLessThanOrEqual(250);
 const walls=projectLidarWalls(result.segments,m,settings,m.widthM,m.heightM);
 expect(walls.length).toBe(result.segments.length);
 expect(walls.every(w=>[w.x1,w.x2].every(x=>x>=0&&x<=m.widthM+.001)&&[w.y1,w.y2].every(y=>y>=0&&y<=m.heightM+.001))).toBe(true);
});
