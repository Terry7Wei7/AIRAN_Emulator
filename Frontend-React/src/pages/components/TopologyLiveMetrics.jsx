import { useMemo } from 'react';
import { TASK_STATUS_LABELS } from '../../api/projects';
import GnbTimeChart from './GnbTimeChart';
import { buildRuSeries } from '../utils/ruHistory';
import { useTopologyColors } from '../digitalTwin/Theme';

const charts = [
  { metric: 'dlThroughput', label: 'DL 吞吐量', unit: 'Mbps' },
  { metric: 'ulThroughput', label: 'UL 吞吐量', unit: 'Mbps' },
];

const format = (value, unit) => value == null ? '—' : `${value.toFixed(2)} ${unit}`;

export default function TopologyLiveMetrics({ sceneId, runtime, status, error, active }) {
  const colors = useTopologyColors();
  const history = runtime?.history;
  const series = useMemo(() => history ? buildRuSeries(history, String(sceneId)) : [], [history, sceneId]);
  const last = runtime?.last;

  return <section className="topology-live" aria-label="場景即時監看">
    <header className="topology-live-heading">
      <h2>場景即時監看</h2>
      <span>{TASK_STATUS_LABELS[status] || '未執行'}{last && ` · ${last.tick} 秒`}</span>
    </header>
    {active && !last && <p role="status">等待本輪第一筆 KPI。</p>}
    {error && <p role="alert">{error}</p>}
    <dl className="topology-live-kpis">
      {[
        ["Cell 數量", last?.ruCount ?? '—'],
        ['啟用 UE', last?.ueCount ?? '—'],
        ['DL 吞吐量', format(last?.dl, 'Mbps')],
        ['UL 吞吐量', format(last?.ul, 'Mbps')],
        ['平均 SINR', format(last?.sinr, 'dB')],
        ['平均 RSRP', format(last?.rsrp, 'dBm')],
      ].map(([label, value]) => (
        <div key={label} style={{ background: colors.card, borderColor: colors.border }}>
          <dt style={{ color: colors.muted }}>{label}</dt>
          <dd style={{ color: colors.accent }}>{value}</dd>
        </div>
      ))}
    </dl>
    {!!series.length && <div className="topology-live-charts">
      {charts.map(({ metric, label, unit }) => (
        <div key={metric} style={{ background: colors.card, borderColor: colors.border }}>
          <h3>{label} · 各 Cell</h3>
          <GnbTimeChart series={series} history={history} metric={metric} unit={unit} />
        </div>
      ))}
    </div>}
  </section>;
}
