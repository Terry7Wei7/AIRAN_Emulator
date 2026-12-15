import { fireEvent, render } from '@testing-library/react';
import { TopoCanvas } from './TopoCanvas';

const props = {
  rus: [], ues: [], areaW: 100, areaH: 60,
  onSelect: jest.fn(), setTooltip: jest.fn(), walls: []
};

test('UE placement mode forwards clicked grid coordinates', () => {
  const onClickCanvas = jest.fn();
  const { container } = render(<TopoCanvas {...props} addMode="ue" onClickCanvas={onClickCanvas} />);
  const canvas = container.firstChild;
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 200 });
  fireEvent.mouseUp(canvas, { clientX: 60, clientY: 40 });
  expect(onClickCanvas).toHaveBeenCalledWith(20, 12);
});

test.each([1200, 600, 300])('adding a node retains scene coordinates at %spx canvas width', (width) => {
  const onClickCanvas = jest.fn();
  const { container } = render(<TopoCanvas {...props} addMode="ru" onClickCanvas={onClickCanvas} />);
  const canvas = container.firstChild;
  canvas.getBoundingClientRect = () => ({ left: 10, top: 20, width, height: width * 2 / 3 });
  fireEvent.mouseUp(canvas, { clientX: 10 + width / 2, clientY: 20 + width / 3 });
  expect(onClickCanvas).toHaveBeenCalledWith(50, 30);
});

test('drawing walls retains grid snapping on a scaled canvas', () => {
  const setWalls = jest.fn();
  const { container } = render(<TopoCanvas {...props} addMode="wall" setWalls={setWalls} />);
  const canvas = container.firstChild;
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 300, height: 200 });
  fireEvent.mouseDown(canvas, { clientX: 60, clientY: 40 });
  fireEvent.mouseUp(canvas, { clientX: 150, clientY: 100 });
  expect(setWalls).toHaveBeenCalledWith([expect.objectContaining({ x1: 20, y1: 12, x2: 50, y2: 30 })]);
});

test('RF coverage follows Tx power and disappears when RU is off', () => {
  const ru = { id: 'RU1', x: 20, y: 20, tx_power: 23 };
  const { container, rerender } = render(<TopoCanvas {...props} rus={[ru]} />);
  const initial = Number(container.querySelector('ellipse').getAttribute('rx'));
  rerender(<TopoCanvas {...props} rus={[{ ...ru, tx_power: 43 }]} />);
  expect(Number(container.querySelector('ellipse').getAttribute('rx'))).toBeCloseTo(initial * 10);
  rerender(<TopoCanvas {...props} rus={[{ ...ru, enabled: false }]} />);
  expect(container.querySelector('ellipse')).toBeNull();
});

test('RU hover opens details without selecting it, and click still selects', () => {
  const setTooltip = jest.fn(), onSelect = jest.fn();
  const ru = { id: 'RU1', x: 20, y: 20, pci: 511, tx_power: 0, enabled: false };
  const { container, getByRole, rerender } = render(<TopoCanvas {...props} rus={[ru]} setTooltip={setTooltip} onSelect={onSelect} />);
  const node = container.querySelector('polygon').parentElement;
  fireEvent.mouseEnter(node);
  expect(setTooltip).toHaveBeenCalledWith({ ru });
  expect(onSelect).not.toHaveBeenCalled();
  rerender(<TopoCanvas {...props} rus={[ru]} tooltip={{ ru }} setTooltip={setTooltip} onSelect={onSelect} />);
  expect(getByRole('tooltip')).toHaveTextContent('發射功率：0 dBm');
  expect(getByRole('tooltip')).toHaveTextContent('關閉');
  fireEvent.click(container.querySelector('polygon'));
  expect(onSelect).toHaveBeenCalledWith('RU1');
  fireEvent.mouseLeave(container.firstChild);
  expect(setTooltip).toHaveBeenLastCalledWith(null);
});


test('UE hover shows a tooltip and only a click selects it', () => {
  const onSelect = jest.fn(), setTooltip = jest.fn();
  const { container } = render(<TopoCanvas {...props} ues={[{ id: 'UE1', x: 10, y: 10 }]} onSelect={onSelect} setTooltip={setTooltip} />);
  const circle = container.querySelector('circle');
  fireEvent.mouseEnter(circle.parentElement);
  expect(onSelect).not.toHaveBeenCalled();
  expect(setTooltip).toHaveBeenCalled();
  fireEvent.click(circle);
  expect(onSelect).toHaveBeenCalledWith('UE1');
});

test('box selection stays correct after zoom and pan and does not select a clicked node', () => {
  const onBatchSelect = jest.fn(), onSelect = jest.fn();
  const users = [{id:'UE1',x:20,y:12},{id:'UE2',x:70,y:50}];
  const {container,rerender} = render(<TopoCanvas {...props} ues={users} zoom={2} addMode="pan" onBatchSelect={onBatchSelect} onSelect={onSelect}/>);
  const canvas=container.firstChild;
  canvas.getBoundingClientRect=()=>({left:0,top:0,width:300,height:200});
  fireEvent.mouseDown(canvas,{clientX:100,clientY:100});
  fireEvent.mouseMove(canvas,{clientX:40,clientY:100});
  fireEvent.mouseUp(canvas,{clientX:40,clientY:100});
  expect(container.querySelector('svg').getAttribute('viewBox')).toBe('120 0 600 400');
  rerender(<TopoCanvas {...props} ues={users} zoom={2} addMode="box" onBatchSelect={onBatchSelect} onSelect={onSelect}/>);
  fireEvent.mouseDown(canvas,{clientX:0,clientY:0,shiftKey:true});
  fireEvent.mouseMove(canvas,{clientX:150,clientY:150});
  fireEvent.mouseUp(canvas,{clientX:150,clientY:150});
  expect(onBatchSelect).toHaveBeenCalledWith(['UE1'],true);
  fireEvent.click(container.querySelector('circle'));
  expect(onSelect).not.toHaveBeenCalled();
});

test('turning off visual layers hides coverage and walls without changing input data', () => {
  const walls=[{x1:1,y1:1,x2:10,y2:10,material:'concrete'}];
  const setWalls=jest.fn();
  const {container,queryByLabelText,rerender}=render(<TopoCanvas {...props} walls={walls} setWalls={setWalls} rus={[{id:'RU1',x:20,y:20}]} />);
  expect(container.querySelector('ellipse')).toBeTruthy();
  expect(queryByLabelText('選取牆 1')).toBeTruthy();
  rerender(<TopoCanvas {...props} walls={walls} setWalls={setWalls} rus={[{id:'RU1',x:20,y:20}]} layers={{walls:false,coverage:false,links:false}} />);
  expect(container.querySelector('ellipse')).toBeNull();
  expect(queryByLabelText('選取牆 1')).toBeNull();
  expect(setWalls).not.toHaveBeenCalled();
  expect(walls).toHaveLength(1);
});
