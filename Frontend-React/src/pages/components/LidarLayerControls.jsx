import NumberField from './NumberField';
import { useTopologyColors } from '../digitalTwin/Theme';
export default function LidarLayerControls({ layer, detection, disabled = false, locked = false, onUseMapSize }) {
  const COLORS = useTopologyColors();
  const { map, settings, setSettings, error, loading } = layer;
  const change = (key, value) => setSettings(current => ({ ...current, [key]: value }));
  const number = (label, key, step, min) => <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>{label}
    <input aria-label={label} type="number" disabled={disabled || locked} step={step} min={min} value={settings[key]}
      style={{ width: 75 }} onChange={event => {
        const value = event.target.valueAsNumber;
        if (Number.isFinite(value) && (min === undefined || value >= min)) change(key, value);
      }} />
  </label>;
  return <div style={{ marginTop: 12, fontSize: 'var(--type-detail)', color: COLORS.muted }}>
    <div style={{ marginBottom: 6 }}>光達圖</div>
    <input aria-label="上傳光達 STCM" type="file" accept=".stcm" style={{ maxWidth: '100%' }}
      onChange={event => { layer.upload(event.target.files?.[0]); event.target.value = ''; }} />
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
      <button type="button" onClick={layer.loadDefault} disabled={loading}>載入提供的光達圖</button>
      {map && <button type="button" onClick={layer.clear}>移除光達圖</button>}
    </div>
    {loading && <div role="status">正在解析光達圖…</div>}
    {error && <div role="alert" style={{ color: '#dc2626', marginTop: 6 }}>{error}</div>}
    {map && <div style={{ marginTop: 8, display: 'grid', gap: 8 }}>
      <div style={{ overflowWrap: 'anywhere' }}>{map.name}</div>
      <div>{map.width} × {map.height} px · {map.widthM.toFixed(2)} × {map.heightM.toFixed(2)} m<br />
        解析度 {map.resolutionX.toFixed(3)} m/px · 原點 ({map.originX.toFixed(2)}, {map.originY.toFixed(2)})
      </div>
      <label><input aria-label="顯示光達圖" type="checkbox" checked={settings.visible} onChange={event => change('visible', event.target.checked)} /> 顯示光達圖</label>
      <label>透明度 {Math.round(settings.opacity * 100)}%
        <input aria-label="光達圖透明度" type="range" min="0.1" max="1" step="0.05" value={settings.opacity} style={{ width: '100%' }} onChange={event => change('opacity', Number(event.target.value))} />
      </label>
      <label>呈現方式 <select aria-label="光達圖呈現方式" value={settings.mode} onChange={event => change('mode', event.target.value)}>
        <option value="obstacles">障礙輪廓（底色透明）</option><option value="grayscale">完整灰階掃描圖</option>
      </select></label>
      <label>尺寸 <select disabled={disabled || locked} aria-label="光達圖尺寸" value={settings.sizeMode} onChange={event => change('sizeMode', event.target.value)}>
        <option value="fit">依公尺比例置中適合場景</option><option value="actual">實際公尺尺寸</option>
      </select></label>
      {number('縮放倍率', 'scale', 0.1, 0.05)}
      {number('水平位移 (m)', 'offsetX', 0.5)}
      {number('垂直位移 (m)', 'offsetY', 0.5)}
      {onUseMapSize && <button type="button" disabled={disabled || locked} onClick={onUseMapSize}>使用光達實際尺寸設定場景</button>}
      {detection && <details open><summary>黑線自動建牆</summary>
        <div style={{ display:'grid', gap:8, marginTop:8 }}>
          <label>黑色門檻（1–127）<NumberField aria-label="牆線黑色門檻" value={detection.options.threshold} min={1} max={127} integer disabled={disabled || detection.busy}
            onChange={v => detection.setOptions(p => ({...p,threshold:v}))} style={{width:'100%'}} /></label>
          <label>最短牆長 (m)<NumberField aria-label="最短牆長" value={detection.options.minLength} min={0.2} max={20} step={0.1} disabled={disabled || detection.busy}
            onChange={v => detection.setOptions(p => ({...p,minLength:v}))} style={{width:'100%'}} /></label>
          <label>斷線合併距離 (m)<NumberField aria-label="斷線合併距離" value={detection.options.maxGap} min={0} max={1} step={0.05} disabled={disabled || detection.busy}
            onChange={v => detection.setOptions(p => ({...p,maxGap:v}))} style={{width:'100%'}} /></label>
          <button type="button" disabled={disabled || loading || detection.busy} onClick={detection.analyze}>{detection.busy ? '辨識中…' : '辨識黑線並預覽牆壁'}</button>
          {detection.hasResult && <div role="status">辨識 {detection.detectedCount} 段，場景內可套用 {detection.preview.length} 段（洋紅色虛線）。{detection.truncated && '已達 250 段上限，請提高最短牆長後重試。'}</div>}
          {detection.hasResult && !detection.preview.length && <div>沒有場景內可用牆線，請調整門檻、尺寸或位移。</div>}
          <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
            <button type="button" disabled={disabled || !detection.preview.length} onClick={detection.apply}>套用牆壁</button>
            <button type="button" disabled={!detection.hasResult && !detection.busy} onClick={detection.cancel}>取消預覽</button>
            <button type="button" disabled={!detection.canUndo} onClick={detection.undo}>撤銷本次套用</button>
          </div>
          {detection.error && <div role="alert" style={{color:'#dc2626'}}>{detection.error}</div>}
          {detection.message && <div role="status">{detection.message}</div>}
          <div>先完成底圖比例與對位再辨識；最短牆長、合併距離依 STCM 原始公尺計算。未知區域不視為牆。套用會取代先前光達牆線，保留手繪牆；預設高度 3 m、厚度 0.2 m、統一混凝土，不辨識材質。家具可能誤判，請修正後儲存場景。套用後再移動底圖不會移動既有牆。</div>
        </div>
      </details>}
      <div>預覽尚不參與模擬；套用後的牆線可編輯、儲存並在 3D 顯示。</div>
    </div>}
  </div>;
}
