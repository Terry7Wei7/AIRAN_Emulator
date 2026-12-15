import { fireEvent, render, screen } from '@testing-library/react';
import WallMaterialControls from './WallMaterialControls';
test('selects material for new walls and changes an existing legacy wall', () => {
  const onMaterial = jest.fn(), setWalls = jest.fn();
  const walls = [{ x1: 0, y1: 0, x2: 10, y2: 0 }];
  render(<WallMaterialControls material="concrete" onMaterial={onMaterial} walls={walls} setWalls={setWalls} />);
  fireEvent.change(screen.getByLabelText('新增牆面材質'), { target: { value: 'calcium_silicate' } });
  expect(onMaterial).toHaveBeenCalledWith('calcium_silicate');
  fireEvent.change(screen.getByLabelText('牆 1 材質'), { target: { value: 'concrete' } });
  expect(setWalls.mock.calls[0][0](walls)).toEqual([{ ...walls[0], material: 'concrete' }]);
});
test('edits dimensions for new walls and individual saved walls', () => {
  const onHeight = jest.fn(), onThickness = jest.fn(), setWalls = jest.fn();
  const walls = [{ x1: 0, y1: 0, x2: 10, y2: 0 }];
  render(<WallMaterialControls material="concrete" onMaterial={jest.fn()} walls={walls} setWalls={setWalls} onHeight={onHeight} onThickness={onThickness} />);
  fireEvent.change(screen.getByLabelText('新牆高度'), { target: { value: '4' } });
  fireEvent.change(screen.getByLabelText('新牆厚度'), { target: { value: '0.3' } });
  expect(onHeight).toHaveBeenCalledWith(4);
  expect(onThickness).toHaveBeenCalledWith(0.3);
  fireEvent.change(screen.getByLabelText('牆 1 height'), { target: { value: '5' } });
  expect(setWalls.mock.calls[0][0](walls)).toEqual([{ ...walls[0], height: 5 }]);
});
