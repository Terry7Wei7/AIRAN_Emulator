import { cellDisplay } from '../../utils/cellDisplay';
import { COLORS } from '../constants';
export default function UeZoneControls({ zones, ues, disabled, onZone, populationCurve, onCurve, onPreview }) {
  const total = zones.reduce((sum, zone) => sum+zone.target, 0);
  return <div style={{ fontSize: 'var(--type-detail)', margin: '10px 0', display: 'grid', gap: 8 }}>
    <strong>Zone-based · Cell 區域生成</strong>
    <div style={{ color: COLORS.muted }}>以 Cell 為中心的活動圓與場域交集為範圍。半徑預設沿用覆蓋圓；實際 Serving 仍依訊號判定。手動／個別 UE 另計。</div>
    {!zones.length && <div>請先新增 Cell。</div>}
    {zones.map(zone => <details key={zone.ruId} style={{ border: `1px solid ${COLORS.border}`, borderRadius: 6, padding: 8 }}>
      <summary style={{ cursor: 'pointer' }}>{cellDisplay(zone.ruId)} · {zone.target} 自動 UE · {zone.area > 0 ? (zone.target*100/zone.area).toFixed(2) : '0.00'} UE/100m²</summary>
      <fieldset disabled={disabled} style={{ border: 0, padding: 0, marginTop: 8, display: 'grid', gap: 7, minWidth: 0 }}>
        <label><input type="checkbox" checked={zone.enabled} onChange={event => onZone(zone.ruId, { enabled: event.target.checked })} />生成此區 UE</label>
        <label>活動半徑 (m)<input aria-label={cellDisplay(`${zone.ruId} 活動半徑`)} type="number" min="0.1" max="100000" step="0.5" value={zone.radius}
          onChange={event => { const value = event.target.valueAsNumber; if (value >= .1 && value <= 100000) onZone(zone.ruId, { radius: value }); }} style={{ width: '100%', boxSizing: 'border-box' }} /></label>
        <label>生成方式<select aria-label={cellDisplay(`${zone.ruId} 生成方式`)} value={zone.generation} onChange={event => onZone(zone.ruId, { generation: event.target.value })} style={{ width: '100%', boxSizing: 'border-box' }}>
          <option value="count">指定人數</option><option value="density">依密度</option>
        </select></label>
        {zone.generation === 'count' ? <label>自動 UE 數量<input aria-label={cellDisplay(`${zone.ruId} UE 數量`)} type="number" min="0" max="512" value={zone.count}
          onChange={event => { const value = event.target.valueAsNumber; if (Number.isInteger(value) && value >= 0 && value <= 512) onZone(zone.ruId, { count: value }); }} style={{ width: '100%', boxSizing: 'border-box' }} /></label>
          : <label>密度 (UE / 100m²)<input aria-label={cellDisplay(`${zone.ruId} UE 密度`)} type="number" min="0" step="0.1" value={zone.density}
          onChange={event => { const value = event.target.valueAsNumber; if (Number.isFinite(value) && value >= 0) onZone(zone.ruId, { density: value }); }} style={{ width: '100%', boxSizing: 'border-box' }} /></label>}
        <div style={{ color: COLORS.muted }}>可用面積 {zone.area.toFixed(1)} m² · 目前本區自動 {cellDisplay(ues.filter(ue => ue.zoneRuId === zone.ruId && ue.populationSource === 'auto').length)} UE</div>
        {zone.area <= 1e-6 && <div style={{ color: COLORS.warn }}>活動區域未與場域重疊，無法生成 UE。</div>}
        <details><summary>流量／移動設定</summary>
          {[['dlDemand', 'DL 需求 (Mbps)', 100], ['ulDemand', 'UL 需求 (Mbps)', 20]].map(([field, title, fallback]) => <label key={field} style={{ display: 'block', marginTop: 6 }}>{title}
            <input aria-label={cellDisplay(`${zone.ruId} ${field}`)} type="number" min="0" value={zone[field] ?? fallback} style={{ width: '100%', boxSizing: 'border-box' }}
              onChange={event => { const value = event.target.valueAsNumber; if (Number.isFinite(value) && value >= 0) onZone(zone.ruId, { [field]: value }); }} /></label>)}
          <label style={{ display: 'block', marginTop: 6 }}><input type="checkbox" checked={zone.speed == null} onChange={event => onZone(zone.ruId, { speed: event.target.checked ? null : 3 })} />沿用全域速度</label>
          {zone.speed != null && <label>本區速度 (km/h)<input aria-label={cellDisplay(`${zone.ruId} 移動速度`)} type="number" min="0" step="0.1" value={zone.speed} style={{ width: '100%', boxSizing: 'border-box' }}
            onChange={event => { const value = event.target.valueAsNumber; if (Number.isFinite(value) && value >= 0) onZone(zone.ruId, { speed: value }); }} /></label>}
        </details>
      </fieldset>
    </details>)}
    <label><input type="checkbox" disabled={disabled} checked={populationCurve} onChange={event => onCurve(event.target.checked)} />隨時間調整總量（人口曲線）</label>
    {populationCurve ? <div style={{ color: COLORS.muted }}>曲線指定總自動 UE 數；各 Cell 人數／密度作為比例權重分配。</div> : <div style={{ color: COLORS.muted }}>各區合計 {total} 自動 UE；總 UE 上限 512，包含手動 UE，超出時按比例縮減。</div>}
    <button type="button" disabled={disabled || !zones.length} onClick={onPreview}>套用／預覽區域 UE</button>
    <div style={{ color: COLORS.muted }}>區域設定於停止模擬時調整，儲存場景後保留。Cell 關閉時 UE 仍留在區域內，方便觀察斷線或換手。</div>
  </div>;
}
