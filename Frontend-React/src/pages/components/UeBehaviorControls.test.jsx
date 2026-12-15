import { fireEvent, render, screen } from '@testing-library/react';
import UeBehaviorControls from './UeBehaviorControls';
test('keeps advanced options hidden while inherited and provides route and traffic overrides', () => {
  const onBehavior = jest.fn(), onDemand = jest.fn();
  const props = { ue: { id: 'UE1', behavior: { mode: 'inherit' } }, routes: [{ id: 'a', name: 'A' }], globalMode: 'random', globalSpeed: 3, onBehavior, onDemand };
  const view = render(<UeBehaviorControls {...props} />);
  expect(screen.queryByLabelText('UE1 個別移動模式')).toBeNull();
  fireEvent.click(screen.getByRole('checkbox'));
  expect(onBehavior).toHaveBeenCalledWith({ mode: 'random', speed: 3 });
  view.rerender(<UeBehaviorControls {...props} ue={{ ...props.ue, behavior: { mode: 'route' } }} />);
  fireEvent.change(screen.getByLabelText('UE1 指定路線'), { target: { value: 'a' } });
  expect(onBehavior).toHaveBeenCalledWith({ routeId: 'a' });
  fireEvent.click(screen.getByRole('button', { name: /視訊通話/ }));
  expect(onDemand).toHaveBeenCalledWith({ dl_demand: 25, ul_demand: 5 });
});
test('individual zone assignment is available alongside inherited movement', () => {
  const onBehavior = jest.fn();
  render(<UeBehaviorControls ue={{ id: 'UE1', behavior: { mode: 'inherit' }, zoneRuId: 'RU1' }}
    routes={[]} zones={[{ ruId: 'RU1' }, { ruId: 'RU2' }]} globalMode="random" globalSpeed={3}
    onBehavior={onBehavior} onDemand={jest.fn()} />);
  fireEvent.change(screen.getByLabelText('UE1 活動區域 RU'), { target: { value: 'RU2' } });
  expect(onBehavior).toHaveBeenCalledWith({ zoneRuId: 'RU2' });
});
