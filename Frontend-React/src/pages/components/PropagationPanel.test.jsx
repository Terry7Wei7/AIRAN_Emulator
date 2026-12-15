import { render, screen, fireEvent } from '@testing-library/react';
import PropagationPanel, { ComparisonTable } from './PropagationPanel';
test('model switch is explicit and locked while running', () => {
  const onMode = jest.fn();
  const { rerender } = render(<PropagationPanel mode="3gpp" onMode={onMode} onCheck={jest.fn()} />);
  fireEvent.change(screen.getByLabelText('無線傳播模型'), { target: { value: 'compare' } });
  expect(onMode).toHaveBeenCalledWith('compare');
  rerender(<PropagationPanel mode="compare" running onMode={onMode} onCheck={jest.fn()} error="計算失敗" />);
  expect(screen.getByLabelText('無線傳播模型').disabled).toBe(true);
  expect(screen.getByRole('alert').textContent).toBe('計算失敗');
});
test('comparison preserves zeros and shows differences between the same UE', () => {
  const baseline = { serving_ru_id: 'RU1', calculated_rsrp: -90, calculated_sinr: 0, dl_throughput: 10, ul_throughput: 0, cqi: 0, mcs_index: 0 };
  const traced = { ...baseline, calculated_rsrp: -80, calculated_sinr: 5, dl_throughput: 15 };
  render(<ComparisonTable comparison={{ ues: [{ ue_id: 'UE1', '3gpp': baseline, sionna: traced }] }} />);
  expect(screen.getByText(/RSRP 10.00 dB · SINR 5.00 dB · DL 5.00 Mbps · UL 0.00 Mbps/)).toBeTruthy();
  expect(screen.getAllByText('0.00').length).toBeGreaterThan(0);
});
