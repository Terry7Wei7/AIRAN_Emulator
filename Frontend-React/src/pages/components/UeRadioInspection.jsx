import { cellDisplay } from '../../utils/cellDisplay';
import React from 'react';
import { PATH_STYLES, filterPaths, interferenceRows } from '../utils/ueRadioInspection';
const fmt = value => typeof value === 'number' && Number.isFinite(value) ? value.toFixed(2) : '—';
const time = value => new Date(value).toLocaleTimeString('zh-TW', { hour12: false });
const cell = { padding: '5px 8px', textAlign: 'left', whiteSpace: 'nowrap' };
export default function UeRadioInspection({ ue, inspection, ruFilter, onRuFilter, showPaths, onShowPaths }) {
  const { data, loading, error, before, after } = inspection;
  const paths = filterPaths(data, ruFilter);
  const beforeAnalysis = before?.result.analysis, afterAnalysis = after?.result?.analysis;
  return <section style={{ background: 'transparent', border: '1px solid var(--line)', padding: 12, borderRadius: 8, margin: '12px 0', fontSize: 'var(--type-detail)' }}>
    <strong>{ue.id} · Sionna 多徑與干擾分析</strong>
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, marginTop: 8 }}>
      <label><input type="checkbox" checked={showPaths} onChange={event => onShowPaths(event.target.checked)} />顯示多徑</label>
      <label>路徑 Cell <select aria-label="多徑 Cell" value={ruFilter} onChange={event => onRuFilter(event.target.value)}>
        <option value="serving">Serving Cell</option><option value="all">全部 Cell</option>
        {(data?.links || []).map(link => <option key={link.ru_id} value={link.ru_id}>{cellDisplay(link.ru_id)}</option>)}
      </select></label>
      <button type="button" disabled={loading || ue.active === false} onClick={inspection.refresh}>更新 UE 分析</button>
      <button type="button" disabled={!data || loading} onClick={inspection.capture}>記錄 Before</button>
      <button type="button" disabled={!before || after?.loading} onClick={inspection.compare}>計算 After（同位置）</button>
    </div>
    <p style={{ color: 'var(--text-secondary)' }}>3D：直達藍色、反射紫色、穿透橘色、混合粉色。每 Cell 顯示最強 8 條路徑；分析採 Sionna、每 PRB 功率及同頻鄰站 50% 活動率。</p>
    {ue.active === false && <div>UE 尚未啟用或已離場。</div>}
    {loading && <div role="status">Sionna 多徑計算中…</div>}
    {error && <div role="alert" style={{ color: 'var(--danger)' }}>{error}</div>}
    {data && <>
      <div>Serving {cellDisplay(data.analysis.serving_ru_id || '未連線')} · RSRP {fmt(data.analysis.signal_dbm)} dBm · SINR {fmt(data.analysis.sinr_db)} dB · 總干擾 {fmt(data.analysis.interference_dbm)} dBm · {data.elapsed_ms} ms</div>
      <details open><summary>干擾 Cell 排名</summary>
        <div style={{ overflowX: 'auto' }}><table><thead><tr>{['排名', "Cell", 'RSRP (dBm)', '干擾 (dBm)', '占同頻干擾', '狀態'].map(title => <th style={cell} key={title}>{title}</th>)}</tr></thead>
          <tbody>{data.analysis.ranking.map(row => <tr key={row.ru_id}><td style={cell}>{row.rank ?? '—'}</td><td style={cell}>{cellDisplay(row.ru_id)}</td><td style={cell}>{fmt(row.rsrp_dbm)}</td><td style={cell}>{fmt(row.interference_dbm)}</td><td style={cell}>{fmt(row.share_pct)}%</td><td style={cell}>{row.cochannel ? '同頻' : '異頻 · 不列入干擾'}</td></tr>)}</tbody></table></div>
        {!data.analysis.ranking.length && <div>目前沒有其他可達 Cell。</div>}
      </details>
      <details><summary>路徑明細（目前篩選 {paths.length} 條）</summary>
        <div style={{ overflowX: 'auto' }}><table><thead><tr>{["Cell", '類型', '接收功率 (dBm/PRB)', '延遲 (ns)', '互動次數'].map(title => <th style={cell} key={title}>{title}</th>)}</tr></thead>
          <tbody>{paths.map(path => <tr key={`${path.ru_id}:${path.path_index}`}><td style={cell}>{cellDisplay(path.ru_id)}</td><td style={cell}>{PATH_STYLES[path.kind]?.label || path.kind}</td><td style={cell}>{fmt(path.power_dbm)}</td><td style={cell}>{fmt(path.delay_ns)}</td><td style={cell}>{path.interactions.length}</td></tr>)}</tbody></table></div>
      </details>
    </>}
    {before && <div style={{ borderTop: '1px solid #e2e8f0', marginTop: 10, paddingTop: 8 }}>
      <strong>Before／After · 固定 UE 位置</strong>
      <p>Before {time(before.time)} · 位置 ({fmt(before.request.topology.ue_list[0].position.x_m)}, {fmt(before.request.topology.ue_list[0].position.y_m)}) m。調整 Cell 方向、功率或開關後，按「計算 After」。</p>
      {after?.loading && <div role="status">計算同位置 After…</div>}
      {after?.error && <div role="alert">{after.error}</div>}
      {afterAnalysis && <>
        <div>After {time(after.time)} · Serving {cellDisplay(beforeAnalysis.serving_ru_id || '無')} → {cellDisplay(afterAnalysis.serving_ru_id || '無')}</div>
        <div>SINR {fmt(beforeAnalysis.sinr_db)} → {fmt(afterAnalysis.sinr_db)} dB（Δ {fmt(typeof beforeAnalysis.sinr_db === 'number' && typeof afterAnalysis.sinr_db === 'number' ? afterAnalysis.sinr_db-beforeAnalysis.sinr_db : null)} dB）</div>
        <div>總干擾 {fmt(beforeAnalysis.interference_dbm)} → {fmt(afterAnalysis.interference_dbm)} dBm（— 表示無同頻干擾）</div>
        <div style={{ overflowX: 'auto' }}><table><thead><tr>{["Cell", 'Before 干擾 (dBm)', 'After 干擾 (dBm)', 'Before 占比', 'After 占比'].map(title => <th style={cell} key={title}>{title}</th>)}</tr></thead>
          <tbody>{interferenceRows(beforeAnalysis, afterAnalysis).map(row => <tr key={row.id}><td style={cell}>{row.id}</td><td style={cell}>{fmt(row.before?.interference_dbm)}</td><td style={cell}>{fmt(row.after?.interference_dbm)}</td><td style={cell}>{fmt(row.before?.share_pct)}%</td><td style={cell}>{fmt(row.after?.share_pct)}%</td></tr>)}</tbody></table></div>
        <p style={{ color: 'var(--text-secondary)' }}>After 為按鈕觸發當時設定的快照；再次調整後請重新計算。Serving Cell 仍可達時維持同一 Cell，關閉／不可達時改選最強 Cell。</p>
      </>}
    </div>}
  </section>;
}
