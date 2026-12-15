import { useState } from 'react';
import { render,screen,fireEvent } from '@testing-library/react';
import EditableWallLayer from './EditableWallLayer';
function Harness(){const[w,setW]=useState([{x1:1,y1:2,x2:5,y2:2,height:3,source:'lidar'}]);return <><svg><EditableWallLayer walls={w} setWalls={setW} areaW={10} areaH={10}/></svg><output>{w[0].x1}</output></>;}
test('select a wall and move one endpoint without changing the opposite endpoint',()=>{
 render(<Harness/>);fireEvent.click(screen.getByLabelText('選取牆 1'));
 fireEvent.keyDown(screen.getByLabelText('牆 1 端點 1'),{key:'ArrowRight'});
 expect(screen.getByRole('status').textContent).toBe('1.1');
});

test('pointer dragging uses the SVG bounds and clips to scene dimensions',()=>{
 const original=window.PointerEvent;window.PointerEvent=MouseEvent;
 const {container}=render(<Harness/>);
 container.querySelector('svg').getBoundingClientRect=()=>({left:0,top:0,width:100,height:100});
 fireEvent.click(screen.getByLabelText('選取牆 1'));
 const handle=screen.getByLabelText('牆 1 端點 1');
 fireEvent.pointerDown(handle,{buttons:1,clientX:10,clientY:20});
 fireEvent.pointerMove(handle,{buttons:1,clientX:25,clientY:30});
 expect(screen.getByRole('status').textContent).toBe('2.5');
 fireEvent.pointerMove(handle,{buttons:1,clientX:-30,clientY:30});
 expect(screen.getByRole('status').textContent).toBe('0');
 window.PointerEvent=original;
});
