import { render, screen, fireEvent } from '@testing-library/react';
import { PmPhaseOne } from './PmPhaseOne';
test('failure percentages are configurable but disabled during a run', () => {
  const onChange = jest.fn();
  const { rerender } = render(<PmPhaseOne onChange={onChange} config={{}} running={false} />);
  fireEvent.change(screen.getByLabelText('RRC 建立失敗率'), { target: { value: '25' } });
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ rrcFailurePct: 25 }));
  rerender(<PmPhaseOne onChange={onChange} config={{rrcFailurePct:25}} running />);
  expect(screen.getByLabelText('RRC 建立失敗率').disabled).toBe(true);
});
test('zero attempts remain visibly distinct from successful measured attempts', () => {
  render(<PmPhaseOne onChange={() => {}} result={{ runId:'a',tick:0,summary:{ RU1:{Accessibility:100,DrbSetupSuccessRate:100,Mobility:100,CellAvailability:100} } }} />);
  expect(screen.getAllByText(/無嘗試/).length).toBeGreaterThan(1);
  expect(screen.getByText(/Cell Availability：100.0%/)).toBeTruthy();
});
