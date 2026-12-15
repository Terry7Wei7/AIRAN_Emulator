import { fireEvent, render, screen } from '@testing-library/react';
import UeZoneControls from './UeZoneControls';
import { resolveZones } from '../utils/ueZones';
test('edits count, density, demand, radius and preview through explicit zone actions', () => {
  const zones = resolveZones([{ id: 'RU1', x: 20, y: 20 }], [], 100, 60);
  const onZone = jest.fn(), onCurve = jest.fn(), onPreview = jest.fn();
  const props = { zones, ues: [], onZone, onCurve, onPreview };
  const view = render(<UeZoneControls {...props} />);
  fireEvent.change(screen.getByLabelText('RU1 UE 數量'), { target: { value: '8' } });
  expect(onZone).toHaveBeenCalledWith('RU1', { count: 8 });
  fireEvent.change(screen.getByLabelText('RU1 活動半徑'), { target: { value: '10' } });
  expect(onZone).toHaveBeenCalledWith('RU1', { radius: 10 });
  fireEvent.change(screen.getByLabelText('RU1 dlDemand'), { target: { value: '25' } });
  expect(onZone).toHaveBeenCalledWith('RU1', { dlDemand: 25 });
  fireEvent.click(screen.getByText('套用／預覽區域 UE')); expect(onPreview).toHaveBeenCalled();
  view.rerender(<UeZoneControls {...props} zones={zones.map(zone => ({ ...zone, generation: 'density' }))} />);
  fireEvent.change(screen.getByLabelText('RU1 UE 密度'), { target: { value: '2.5' } });
  expect(onZone).toHaveBeenCalledWith('RU1', { density: 2.5 });
});
