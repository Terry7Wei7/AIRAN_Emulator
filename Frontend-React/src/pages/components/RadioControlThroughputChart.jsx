import { cellDisplay } from '../../utils/cellDisplay';
import { useState } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ReferenceLine, ResponsiveContainer } from 'recharts';
import { APP_THEME as C } from '../../theme';
import { trendPoints, throughputSummary, trendTargets } from '../utils/radioControlTrend';

const tickLabel = tick => `Tick ${tick}`;
export default function RadioControlThroughputChart({ model, error }) {
  const [selected, setSelected] = useState('');
  const [direction, setDirection] = useState('dl');
  const targets = trendTargets(model);
  const targetKey = target => `${target.ruId}:${target.ueId}`;
  const target = targets.find(t => targetKey(t) === selected) || targets[0];
  const points = trendPoints(model, target, direction);
  const summary = throughputSummary(points);
  const hasBefore = points.some(p => p.before !== null);
  const hasAfter = points.some(p => p.after !== null);
  const selectStyle = { padding: 7, background: C.bg, color: C.text, border: `1px solid ${C.border}` };
  return <div>
    <p style={{ fontSize: 'var(--type-detail)', color: C.t2, marginTop: 0 }}>
      下發前可選擇 UE 查看吞吐量；成功下發後僅顯示本次 Radio Control 指定的 Cell／UE。X 軸為模擬 tick，每 tick 一筆。
      開始新一輪情境模擬時重設，切換頁面保留本輪紀錄。
    </p>
    {error && <div role="status" style={{ color: C.red, fontSize: 'var(--type-detail)', marginBottom: 10 }}>{error}</div>}
    <div role="status" style={{ color: C.t2, fontSize: 'var(--type-detail)', marginBottom: 10 }}>
      {model.pending ? 'Radio Control 下發中，保留目前曲線，完成後接續顯示。'
        : model.deployment ? 'Radio Control 已下發，持續收集 After 資料。'
        : `已收集 ${model.samples.length} 個 tick，藍線為下發前吞吐量。`}
    </div>
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <label>{model.deployment ? '受控 UE' : 'UE'} <select aria-label="受控 UE" value={target ? targetKey(target) : ''} onChange={e => setSelected(e.target.value)} style={selectStyle}>
          {!targets.length && <option value="">等待 UE 模擬資料</option>}
          {targets.map(t => <option key={targetKey(t)} value={targetKey(t)}>{cellDisplay(t.ruId)} · {t.ueId}</option>)}
        </select></label>
        <label>吞吐量 <select aria-label="吞吐量方向" value={direction} onChange={e => setDirection(e.target.value)} style={selectStyle}>
          <option value="dl">DL Throughput (Mbps)</option><option value="ul">UL Throughput (Mbps)</option>
        </select></label>
      </div>
      <SummaryCards summary={summary} />
      <div style={{ height: 320, width: '100%', minWidth: 0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 25, right: 30, bottom: 15, left: 10 }}>
            <CartesianGrid stroke={C.border} strokeDasharray="3 3" />
            <XAxis dataKey="tick" type="number" domain={[0, 'dataMax']} allowDecimals={false} tickFormatter={tickLabel} minTickGap={35} />
            <YAxis domain={[0, 'auto']} width={65} label={{ value: 'Mbps', position: 'insideTopLeft', offset: -20 }} />
            <Tooltip labelFormatter={tickLabel} formatter={value => [`${Number(value).toFixed(2)} Mbps`]} />
            <Legend />
            {model.deployment && <ReferenceLine x={Math.max(0, model.deployment.beforeTick + 0.5)} stroke={C.t2} strokeDasharray="5 5" ifOverflow="extendDomain" label="Radio Control 下發" />}
            <Line name="Before · 下發前" dataKey="before" stroke="#91bbff" strokeWidth={2} dot={{ r: 2 }} connectNulls={false} isAnimationActive={false} />
            <Line name="After · 下發後" dataKey="after" stroke="#80e1b7" strokeWidth={2} dot={{ r: 2 }} connectNulls={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {(!hasBefore || !hasAfter) && <div role="status" style={{ fontSize: 'var(--type-detail)', color: C.t2 }}>
        {!hasBefore && "尚無此 UE 在目標 Cell 的下發前資料。 "}
        {!hasAfter && (model.deployment ? "等待此 UE 在目標 Cell 的下發後模擬資料。" : '尚未下發 Radio Control。')}
      </div>}
    </>
  </div>;
}

function SummaryCards({ summary: s }) {
  const fmt = value => value === null ? '—' : value.toFixed(2);
  const sign = value => value > 0 ? '+' : '';
  const color = s.delta > 0 ? '#80e1b7' : s.delta < 0 ? C.red : C.text;
  const cards = [
    { label: 'Before · 平均吞吐量', value: `${fmt(s.beforeAvg)} Mbps`, detail: `${s.beforeCount} 個有效 tick`, color: '#91bbff' },
    { label: 'After · 平均吞吐量', value: `${fmt(s.afterAvg)} Mbps`, detail: `${s.afterCount} 個有效 tick`, color: '#80e1b7' },
    { label: 'Delta · 吞吐量變化', value: s.delta === null ? '—' : `${sign(s.delta)}${fmt(s.delta)} Mbps`, detail: 'After − Before', color },
    { label: 'Delta · 效益提升', value: s.deltaPct === null ? '—' : `${sign(s.deltaPct)}${fmt(s.deltaPct)}%`,
      detail: s.beforeAvg === 0 && s.afterAvg > 0 ? 'Before 為 0，無法計算百分比' : '(After − Before) / Before × 100%', color },
  ];
  return <div style={{ marginBottom: 16 }}>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 10 }}>
      {cards.map(card => <div key={card.label} style={{ padding: 12, border: `1px solid ${C.border}`, borderRadius: 6 }}>
        <div style={{ fontSize: 'var(--type-detail)', color: C.t2 }}>{card.label}</div>
        <div style={{ fontSize: 'var(--type-page)', fontWeight: 600, color: card.color, margin: '8px 0' }}>{card.value}</div>
        <div style={{ fontSize: 'var(--type-detail)', color: C.t2 }}>{card.detail}</div>
      </div>)}
    </div>
    <div style={{ fontSize: 'var(--type-detail)', color: C.t2, marginTop: 8 }}>依目前選取的 UE 與 DL／UL，比較本輪下發前後有效 tick 的平均值；缺少資料不計入，下降顯示負值。</div>
  </div>;
}
