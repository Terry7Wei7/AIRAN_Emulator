import { fireEvent, render, screen, within } from '@testing-library/react';
import RuTrendCard from './RuTrendCard';

test('shows the same sample across all four metrics and keeps missing readings as gaps', () => {
  render(<RuTrendCard series={{
    label: 'S18 / gNB-510 / RU1',
    points: [
      { timestamp: 1000, value: { ueCount: 3, dlThroughput: 300, ulThroughput: 42, avgSinr: 28 } },
      { timestamp: 2000, value: null },
      { timestamp: 3000, value: { ueCount: 4, dlThroughput: 400, ulThroughput: 73, avgSinr: 31.5 } },
    ],
  }} />);
  const chart = screen.getByRole('img', { name: /吞吐量趨勢圖/ });
  const qualityChart = screen.getByRole('img', { name: /平均 SINR ＋ 連線 UE趨勢圖/ });
  expect(screen.getByRole('region', { name: '吞吐量' })).toBeVisible();
  expect(screen.getByRole('region', { name: '平均 SINR ＋ 連線 UE' })).toBeVisible();
  const card = within(screen.getByRole('region', { name: 'S18 / gNB-510 / RU1 時間趨勢' }));
  expect(card.getByText('400 Mbps')).toBeVisible();
  expect(card.getByText('73 Mbps')).toBeVisible();
  expect(card.getByText('4 UE')).toBeVisible();
  expect(card.getByText('31.5 dB')).toBeVisible();
  expect(chart.querySelectorAll('circle')).toHaveLength(0);

  fireEvent.keyDown(chart, { key: 'ArrowLeft' });
  expect(card.getAllByText('—')).toHaveLength(4);
  fireEvent.keyDown(chart, { key: 'ArrowLeft' });
  expect(card.getByText('300 Mbps')).toBeVisible();
  expect(card.getByText('42 Mbps')).toBeVisible();
  expect(card.getByText('3 UE')).toBeVisible();
  expect(card.getByText('28 dB')).toBeVisible();
  expect(chart.querySelectorAll('circle')).toHaveLength(2);
  expect(qualityChart.querySelectorAll('circle')).toHaveLength(2);

  fireEvent.keyDown(chart, { key: 'Escape' });
  expect(card.getByText('400 Mbps')).toBeVisible();
  expect(chart.querySelectorAll('circle')).toHaveLength(0);
});
