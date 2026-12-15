import { fireEvent, render, screen } from '@testing-library/react';
import UeRouteLibrary from './UeRouteLibrary';
const routes = ['a', 'b', 'c'].map(id => ({ id, name: `路線 ${id}`, points: [{ x: 0, y: 0 }, { x: 10, y: 0 }] }));
test('lists saved routes, starts a fresh draft, saves names and guards routes currently in use', () => {
  const props = { routes, defaultId: 'a', globalMode: 'route',
    ues: [{ id: 'UE1', behavior: { mode: 'inherit' } }, { id: 'UE2', behavior: { mode: 'route', routeId: 'b' } }],
    draft: routes[0].points, onNew: jest.fn(), onSave: jest.fn(), onPreview: jest.fn(), onRename: jest.fn(), onDelete: jest.fn(), onDefault: jest.fn(), onDrawing: jest.fn(), onClear: jest.fn() };
  render(<UeRouteLibrary {...props} />);
  expect(screen.getByText(/已儲存 3 條/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '＋新增路線' }));
  expect(props.onNew).toHaveBeenCalledTimes(1);
  fireEvent.change(screen.getByLabelText('路線名稱'), { target: { value: 'D' } });
  fireEvent.click(screen.getByRole('button', { name: /儲存為共用路線/ }));
  expect(props.onSave).toHaveBeenCalledWith('D');
  expect(screen.getByLabelText('路線名稱').value).toBe('');
  expect(screen.getAllByRole('button', { name: '刪除' }).map(button => button.disabled)).toEqual([true, true, false]);
  fireEvent.click(screen.getAllByRole('button', { name: '預覽' })[1]);
  expect(props.onPreview).toHaveBeenCalledWith('b');
  fireEvent.click(screen.getAllByRole('button', { name: '改名' })[1]);
  fireEvent.change(screen.getByLabelText('重新命名 路線 b'), { target: { value: 'B2' } });
  fireEvent.click(screen.getByRole('button', { name: '儲存名稱' }));
  expect(props.onRename).toHaveBeenCalledWith('b', 'B2');
});
