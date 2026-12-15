import NumberField from './NumberField';

export default function FloorPlanControls({ layer, detection, disabled, locked = false }) {
  const { map, settings, setSettings, upload, clear, loading, error } = layer;
  const update = (key, value) => setSettings(previous => ({ ...previous, [key]: value }));
  const updateDetection = (key, value) => detection.setOptions(previous => ({ ...previous, [key]: value }));
  const busy = loading || detection.busy;

  return <div className="floor-plan-controls">
    <label htmlFor="floor-plan-upload">平面圖</label>
    <input id="floor-plan-upload" type="file" accept="image/png,image/jpeg" disabled={disabled}
      onChange={event => { upload(event.target.files?.[0]); event.target.value = ''; }} />
    {loading && <p role="status">正在讀取平面圖…</p>}
    {error && <p role="alert">{error}</p>}
    {map && <>
      <div className="floor-plan-file">
        <span>{map.name} · {map.widthM} × {map.heightM} px</span>
        <button type="button" onClick={clear} disabled={disabled}>移除平面圖</button>
      </div>
      <label><input type="checkbox" checked={settings.visible} onChange={e => update('visible', e.target.checked)} /> 顯示平面圖</label>
      <label>底圖透明度 {Math.round(settings.opacity * 100)}%
        <input aria-label="平面圖透明度" type="range" min="0.1" max="1" step="0.05"
          value={settings.opacity} onChange={e => update('opacity', e.target.valueAsNumber)} />
      </label>
      <details open>
        <summary>平面圖自動建牆</summary>
        <div className="floor-plan-fields">
          <label>縮放倍率
            <NumberField aria-label="平面圖縮放倍率" value={settings.scale} min={0.05} max={10} step={0.05}
              disabled={disabled || busy || locked} onChange={v => update('scale', v)} />
          </label>
          <label>水平位移 (m)
            <NumberField aria-label="平面圖水平位移" value={settings.offsetX} step={0.5}
              disabled={disabled || busy || locked} onChange={v => update('offsetX', v)} />
          </label>
          <label>垂直位移 (m)
            <NumberField aria-label="平面圖垂直位移" value={settings.offsetY} step={0.5}
              disabled={disabled || busy || locked} onChange={v => update('offsetY', v)} />
          </label>
          <label>黑色門檻（1–127）
            <NumberField aria-label="平面圖黑色門檻" value={detection.options.threshold} min={1} max={127}
              integer disabled={disabled || busy} onChange={v => updateDetection('threshold', v)} />
          </label>
          <label>最短牆長 (m)
            <NumberField aria-label="平面圖最短牆長" value={detection.options.minLength} min={0.2} max={100}
              step={0.1} disabled={disabled || busy} onChange={v => updateDetection('minLength', v)} />
          </label>
          <label>斷線合併距離 (m)
            <NumberField aria-label="平面圖斷線合併距離" value={detection.options.maxGap} min={0} max={2}
              step={0.05} disabled={disabled || busy} onChange={v => updateDetection('maxGap', v)} />
          </label>
        </div>
        <button type="button" disabled={disabled || busy} onClick={detection.analyze}>
          {detection.busy ? '辨識中…' : '辨識平面圖牆線'}
        </button>
        {detection.hasResult && <p role="status">
          {detection.preview.length
            ? `找到 ${detection.preview.length} 段可套用的牆線（青色虛線）。`
            : '沒有可套用的牆線。可調整黑色門檻、最短牆長或底圖位置再試。'}
          {detection.truncated && ' 已達 250 段上限。'}
        </p>}
        <div className="floor-plan-actions">
          <button type="button" disabled={disabled || busy || !detection.preview.length} onClick={detection.apply}>套用平面圖牆壁</button>
          <button type="button" disabled={!detection.hasResult && !detection.busy} onClick={detection.cancel}>取消平面圖預覽</button>
          <button type="button" disabled={!detection.canUndo || busy} onClick={detection.undo}>撤銷平面圖套用</button>
        </div>
        {detection.error && <p role="alert">{detection.error}</p>}
        {detection.message && <p role="status">{detection.message}</p>}
        <p>先設定場域尺寸與底圖位置。套用會更新先前由平面圖產生的牆線，保留手繪與光達牆。請確認門洞、標註與家具線條後再儲存場景。</p>
      </details>
    </>}
  </div>;
}
