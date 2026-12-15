import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import RadioControlEditor from './RadioControlEditor';
import { getRadioControlTargets, previewRadioControl } from '../../api/api';
jest.mock('../../api/api', () => ({ getRadioControlTargets: jest.fn(), previewRadioControl: jest.fn() }));
test('builds RB blocks and previews without deployment, then blocks stale serving selections', async () => {
  const data = { hasRuntime: true, tick: 5, rus: [{ id: 'RU1', gnb_id: 510, pci: 511, plmn: '99966' }],
    ues: [{ id: 'UE1', servingRuId: 'RU1' }, { id: 'UE2', servingRuId: 'RU1' }] };
  getRadioControlTargets.mockResolvedValue(data); previewRadioControl.mockResolvedValue({ ran_name: 'gnb_999_066_0001fe' });
  const onChange = jest.fn(); render(<RadioControlEditor sceneId="18" onChange={onChange} />);
  await screen.findByRole('option', { name: '510' });
  fireEvent.change(screen.getByLabelText('Radio Control gNB'), { target: { value: '510' } });
  fireEvent.change(screen.getByLabelText('Radio Control Cell'), { target: { value: 'RU1' } });
  fireEvent.click(screen.getByRole('button', { name: /新增 RB 區塊/ }));
  fireEvent.click(screen.getByLabelText('區塊 1 UE1'));
  fireEvent.change(screen.getByLabelText('區塊 1 RB Width'), { target: { value: '110' } });
  fireEvent.click(screen.getByRole('button', { name: /新增 RB 區塊/ }));
  expect(screen.getByLabelText('區塊 2 RB Start').value).toBe('110');
  fireEvent.click(screen.getByLabelText('區塊 2 UE2'));
  fireEvent.click(screen.getByText('驗證並預覽 JSON（不下發）'));
  await screen.findByText(/實際控制 JSON/);
  expect(previewRadioControl.mock.calls[0][1].blocks).toHaveLength(2);
  getRadioControlTargets.mockResolvedValue({ ...data, tick: 6, ues: [{ id: 'UE2', servingRuId: 'RU1' }] });
  fireEvent.click(screen.getByText('重新整理目標／UE'));
  await waitFor(() => expect(onChange.mock.calls.at(-1)[0].valid).toBe(false));
  expect(await screen.findByText(/UE1 已不在目前 Cell/)).toBeTruthy();
});
