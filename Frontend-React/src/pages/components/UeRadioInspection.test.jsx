import { render, screen, fireEvent } from '@testing-library/react';
import UeRadioInspection from './UeRadioInspection';
test('shows path and interference details and exposes snapshot controls', () => {
  const capture = jest.fn(), compare = jest.fn();
  const data = { links: [{ ru_id: 'RU1' }], paths: [{ ru_id: 'RU1', path_index: 0, kind: 'reflection', power_dbm: -70, delay_ns: 80, interactions: ['reflection'] }],
    analysis: { serving_ru_id: 'RU1', signal_dbm: -60, sinr_db: 10, interference_dbm: -75,
      ranking: [{ ru_id: 'RU2', rank: 1, rsrp_dbm: -72, interference_dbm: -75, share_pct: 100, cochannel: true }] } };
  render(<UeRadioInspection ue={{ id: 'UE1' }} inspection={{ data, capture, compare, before: { time: 0, request: { topology: { ue_list: [{ position: { x_m: 10, y_m: 20 } }] } }, result: data } }}
    ruFilter="serving" onRuFilter={jest.fn()} showPaths onShowPaths={jest.fn()} />);
  expect(screen.getByText('RU2')).toBeTruthy(); expect(screen.getByText('反射')).toBeTruthy();
  fireEvent.click(screen.getByText('記錄 Before')); expect(capture).toHaveBeenCalled();
  fireEvent.click(screen.getByText('計算 After（同位置）')); expect(compare).toHaveBeenCalled();
});
