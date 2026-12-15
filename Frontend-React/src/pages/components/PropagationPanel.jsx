import { cellDisplay } from '../../utils/cellDisplay';
import { useTopologyColors } from '../digitalTwin/Theme';
import React from 'react';
import { COLORS } from '../constants';

const format = value => typeof value === 'number' && Number.isFinite(value) ? value.toFixed(2) : '—';
const read = (ue, snake, camel) => ue?.[snake] ?? ue?.[camel];
function serving(ue) {
  return (ue?.cell_measurements || ue?.cellMeasurements || []).find(m => m.serving === true);
}
export function ComparisonTable({ comparison }) {
  if (!comparison?.ues?.length) return <div style={{ fontSize: 'var(--type-detail)' }}>執行模擬後顯示同一 tick 的比較結果。</div>;
  return <div style={{ overflowX: 'auto' }}>
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--type-detail)', whiteSpace: 'nowrap' }}>
      <thead><tr>{['UE', '模型', "Serving Cell", 'Channel Gain (dB)', 'Path Loss (dB)', 'RSRP (dBm)', 'SINR (dB)', 'CQI', 'MCS', 'SE', 'DL (Mbps)', 'UL (Mbps)', 'Paths'].map(title => <th key={title} style={{ padding: 8, textAlign: 'left', borderBottom: `1px solid ${COLORS.border}` }}>{title}</th>)}</tr></thead>
      <tbody>{comparison.ues.map(row => {
        const baseline = row['3gpp'], traced = row.sionna;
        const delta = (snake, camel) => {
          const a = read(baseline, snake, camel), b = read(traced, snake, camel);
          return typeof a === 'number' && typeof b === 'number' ? b-a : null;
        };
        return <React.Fragment key={row.ue_id}>
          {['3gpp', 'sionna'].map(model => {
            const ue = row[model], cell = serving(ue);
            const values = [row.ue_id, model === '3gpp' ? '3GPP' : 'Sionna RT', read(ue, 'serving_ru_id', 'servingRuId') || '未連線',
              format(read(cell, 'channel_gain_db', 'channelGainDb')), format(read(cell, 'path_loss_db', 'pathLossDb')),
              format(read(ue, 'calculated_rsrp', 'calculatedRsrp')), format(read(ue, 'calculated_sinr', 'calculatedSinr')),
              ue.cqi ?? '—', read(ue, 'mcs_index', 'mcsIndex') ?? '—', format(read(ue, 'spectral_efficiency', 'spectralEfficiency')),
              format(read(ue, 'dl_throughput', 'dlThroughput')), format(read(ue, 'ul_throughput', 'ulThroughput')), read(cell, 'path_count', 'pathCount') ?? '—'];
            return <tr key={model} style={{ background: model === 'sionna' ? '#80e1b715' : 'transparent' }}>{values.map((value, index) => <td key={index} style={{ padding: 8 }}>{cellDisplay(value)}</td>)}</tr>;
          })}
          <tr><td colSpan={13} style={{ padding: '6px 8px 14px', color: COLORS.muted }}>Δ（Sionna − 3GPP）：RSRP {format(delta('calculated_rsrp', 'calculatedRsrp'))} dB · SINR {format(delta('calculated_sinr', 'calculatedSinr'))} dB · DL {format(delta('dl_throughput', 'dlThroughput'))} Mbps · UL {format(delta('ul_throughput', 'ulThroughput'))} Mbps</td></tr>
        </React.Fragment>;
      })}</tbody>
    </table>
  </div>;
}
export default function PropagationPanel({ mode, onMode, running, error, details, comparison, onCheck, health, tick }) {
  const COLORS = useTopologyColors();
  return <section style={{ background: 'transparent', border: `1px solid ${COLORS.border}`, borderRadius: 8, padding: 12, marginBottom: 12 }}>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
      <label>無線傳播模型 <select aria-label="無線傳播模型" value={mode} disabled={running} onChange={event => onMode(event.target.value)}>
        <option value="3gpp">3GPP · Java</option><option value="sionna">Sionna RT</option><option value="compare">3GPP／Sionna 比較</option>
      </select></label>
      <button type="button" onClick={onCheck}>檢查 Sionna 服務</button><span style={{ fontSize: 'var(--type-detail)' }}>{health}</span>
    </div>
    <p style={{ fontSize: 'var(--type-detail)', color: COLORS.muted }}>模型於開始模擬時套用；比較模式以 3GPP 作為畫布及 Runtime KPI 的主結果。Sionna 使用 3D 牆高、厚度與材質計算，輕隔間採 ITU plasterboard 近似。</p>
    {error && <div role="alert" style={{ color: 'var(--danger)', marginBottom: 8 }}>{error}</div>}
    {details && <div style={{ fontSize: 'var(--type-detail)', marginBottom: 8 }}>Sionna RT {details.version} · 最近計算 {details.elapsed_ms} ms · Tick {tick}</div>}
    {mode === 'compare' && <ComparisonTable comparison={comparison} />}
  </section>;
}
