import { render, screen, fireEvent } from '@testing-library/react';
import { PmPhaseOne, DEFAULT_PM_CONFIG } from './PmPhaseOne';
import { PmPhaseTwoStats } from './PmPhaseTwo';
test('queue and recovery settings are configurable and carried alongside phase one', () => {
  const onChange = jest.fn();
  const { rerender } = render(<PmPhaseOne config={{}} onChange={onChange} />);
  fireEvent.change(screen.getByLabelText('UL 傳輸丟包機率'), { target: { value:'25' } });
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ulPacketLossPct:25,rrcFailurePct:0}));
  fireEvent.change(screen.getByLabelText('RRC 重建失敗率'), { target: { value:'50' } });
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({reestabFailurePct:50,packetBytes:1500}));
  rerender(<PmPhaseOne config={DEFAULT_PM_CONFIG} onChange={onChange} running />);
  expect(screen.getByLabelText('每 UE 每方向佇列容量').disabled).toBe(true);
});
test('no delivered packets are not displayed as a zero-millisecond measurement', () => {
  render(<PmPhaseTwoStats metrics={{'AIRAN.DeliveredPacketsUl':0,'AIRAN.DroppedPacketsUl':100,'AIRAN.PacketLossUlPct':100}} />);
  expect(screen.getByText(/無送達封包/)).toBeTruthy();
  expect(screen.getAllByText(/100.00%/).length).toBeGreaterThan(0);
});
