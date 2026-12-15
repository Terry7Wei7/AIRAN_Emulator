import { fireEvent, render, screen } from '@testing-library/react';
import UeGroupControls from './UeGroupControls';
test('UE can join a group by drag/drop or dropdown, and simulation disables membership edits', () => {
  const onAssign = jest.fn();
  const props = { groups: [{ id: 'g', name: 'A', behavior: { mode: 'static' }, dl_demand: 25, ul_demand: 5 }],
    ues: [{ id: 'UE1' }], routes: [], globalMode: 'random', globalSpeed: 3,
    onAssign, onSelect: jest.fn(), onCreate: jest.fn(), onUpdate: jest.fn(), onDelete: jest.fn() };
  const { rerender } = render(<UeGroupControls {...props} />);
  fireEvent.drop(screen.getByText('將 UE 拖曳至此').closest('section'), { dataTransfer: { getData: () => 'UE1' } });
  expect(onAssign).toHaveBeenCalledWith('UE1', 'g');
  fireEvent.change(screen.getByLabelText('UE1 所屬群組'), { target: { value: 'g' } });
  expect(onAssign).toHaveBeenCalledTimes(2);
  rerender(<UeGroupControls {...props} disabled />);
  expect(screen.getByLabelText('UE1 所屬群組').disabled).toBe(true);
});

test('group members collapse while route and traffic summaries remain visible', () => {
  const props={groups:[{id:'g',name:'影片組',behavior:{mode:'route',routeId:'r'},dl_demand:100,ul_demand:20}],
    ues:[{id:'UE1',groupId:'g',dl_demand:100,ul_demand:20}],routes:[{id:'r',name:'走廊'}],globalMode:'random',globalSpeed:3,
    onAssign:jest.fn(),onSelect:jest.fn(),onCreate:jest.fn(),onUpdate:jest.fn(),onDelete:jest.fn(),onDemand:jest.fn()};
  render(<UeGroupControls {...props}/>);
  expect(screen.queryByRole('button',{name:'UE1'})).toBeNull();
  expect(screen.getByText(/走廊 · 串流影片/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'影片組 · 1 UE'}));
  expect(screen.getByRole('button',{name:'UE1'})).toBeTruthy();
  fireEvent.click(screen.getByRole('button',{name:'影片組 · 1 UE'}));
  expect(screen.queryByRole('button',{name:'UE1'})).toBeNull();
});
