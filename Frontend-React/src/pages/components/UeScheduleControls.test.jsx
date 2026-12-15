import { fireEvent, render, screen } from '@testing-library/react';
import UeScheduleControls from './UeScheduleControls';
test('sets start and end, rejects invalid intervals and supports simulation-end default', () => {
  const change = jest.fn();
  const view = render(<UeScheduleControls ue={{ id: 'UE1' }} onBehavior={change} />);
  fireEvent.change(screen.getByLabelText('UE1 啟用時間'), { target: { value: '30' } });
  expect(change).toHaveBeenLastCalledWith({ startTime: 30 });
  view.rerender(<UeScheduleControls ue={{ id: 'UE1', behavior: { startTime: 30, endTime: 100 } }} onBehavior={change} />);
  fireEvent.change(screen.getByLabelText('UE1 結束時間'), { target: { value: '20' } });
  expect(screen.getByRole('alert')).toBeTruthy();
  expect(change).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByLabelText('UE1 結束時間'), { target: { value: '' } });
  expect(change).toHaveBeenLastCalledWith({ endTime: null });
});
