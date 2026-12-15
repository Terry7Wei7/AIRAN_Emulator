import { fireEvent, render, screen } from '@testing-library/react';
import UeBatchPanel from './UeBatchPanel';
test('batch presets require apply and selected groups retain internal IDs', () => {
  const onDemand=jest.fn(),onAssign=jest.fn();
  const props={ids:['UE1','UE2'],groups:[{id:'g1',name:'影片組'}],affectedCount:3,onDemand,onAssign,onClear:jest.fn()};
  const {rerender}=render(<UeBatchPanel {...props}/>);
  fireEvent.click(screen.getByRole('button',{name:'串流影片'}));
  expect(onDemand).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button',{name:'套用流量'}));
  expect(onDemand).toHaveBeenCalledWith({dl_demand:100,ul_demand:20});
  fireEvent.change(screen.getByLabelText('批次加入群組'),{target:{value:'g1'}});
  fireEvent.click(screen.getByRole('button',{name:'套用群組'}));
  expect(onAssign).toHaveBeenCalledWith('g1');
  expect(screen.getByText(/流量將更新 3 個 UE/)).toBeTruthy();
  rerender(<UeBatchPanel {...props} disabled/>);
  expect(screen.getByRole('button',{name:'套用流量'})).toBeDisabled();
});
