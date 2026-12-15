import { render, screen } from '@testing-library/react';
import RadioControlThroughputChart from './RadioControlThroughputChart';
jest.mock('recharts', () => {
  const React = require('react');
  const Wrapper = ({ children }) => <div>{children}</div>;
  return {
    ResponsiveContainer: Wrapper,
    LineChart: ({ data, children }) => <div data-testid="throughput-chart" data-points={JSON.stringify(data)}>{children}</div>,
    Line: () => null, XAxis: () => null, YAxis: () => null,
    CartesianGrid: () => null, Tooltip: () => null, Legend: () => null, ReferenceLine: () => null,
  };
});

test('chart exists from tick zero and stays mounted while deploying and after success', () => {
  const model = { samples: [{ tick: 0, users: [{ ueId: 'UE1', ruId: 'RU1', dl: 10, ul: 2 }] }], deployment: null };
  const view = render(<RadioControlThroughputChart model={model} />);
  const chart = screen.getByTestId('throughput-chart');
  expect(JSON.parse(chart.dataset.points)).toEqual([{ tick: 0, before: 10, after: null }]);
  view.rerender(<RadioControlThroughputChart model={{ ...model, pending: true }} />);
  expect(screen.getByTestId('throughput-chart')).toBe(chart);
  expect(JSON.parse(chart.dataset.points)[0].before).toBe(10);
  view.rerender(<RadioControlThroughputChart model={{ ...model,
    deployment: { beforeTick: 0, targets: [{ ruId: 'RU1', ueId: 'UE1' }] },
    samples: [...model.samples, { tick: 1, users: [{ ueId: 'UE1', ruId: 'RU1', dl: 15, ul: 3 }] }],
  }} />);
  expect(screen.getByTestId('throughput-chart')).toBe(chart);
  expect(JSON.parse(chart.dataset.points)[1]).toEqual({ tick: 1, before: null, after: 15 });
  expect(screen.getByText('+50.00%')).toBeTruthy();
});

test('empty simulation still renders chart frame and controls', () => {
  render(<RadioControlThroughputChart model={{ samples: [], deployment: null }} />);
  expect(screen.getByTestId('throughput-chart')).toBeTruthy();
  expect(screen.getByLabelText('吞吐量方向')).toBeTruthy();
});
