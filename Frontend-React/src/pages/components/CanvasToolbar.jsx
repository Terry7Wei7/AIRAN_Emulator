const TOOLS = [[null, '↖ 選取'], ['pan', '✋ 平移'], ['box', '▧ 框選 UE'], ['ru', '＋ Cell'], ['ue', '＋ UE'], ['wall', '╱ 畫牆']];
export default function CanvasToolbar({ tool, onTool, disabled, viewMode, zoom, onZoom, onReset, layers, onLayer, floorPlan, lidar, backgroundLocked, onLock }) {
  const editing = viewMode === '2d';
  return <div className="canvas-toolbox">
    <div role="toolbar" aria-label="畫布工具" className="canvas-tools">
      {TOOLS.map(([id, label]) => <button key={id || 'select'} type="button" aria-pressed={editing && tool === id}
        disabled={!editing || (disabled && ['ru','ue','wall','box'].includes(id))} onClick={() => onTool(id)}>{label}</button>)}
      <button type="button" disabled={!editing || zoom <= 1} aria-label="縮小畫布" onClick={() => onZoom(Math.max(1, zoom - .5))}>−</button>
      <span>{Math.round(zoom * 100)}%</span>
      <button type="button" disabled={!editing || zoom >= 4} aria-label="放大畫布" onClick={() => onZoom(Math.min(4, zoom + .5))}>＋</button>
      <button type="button" disabled={!editing} onClick={onReset}>重設視角</button>
    </div>
    <small>{editing ? `目前工具：${TOOLS.find(([id]) => id === tool)?.[1] || '繪製路線'} · Esc 退出工具／取消框選 · Delete 刪除選取節點 · Shift 框選追加` : '3D：左鍵旋轉、右鍵平移；編輯與框選請切回 2D。'}</small>
    <details className="canvas-layers"><summary>圖層與背景鎖定</summary>
      <div className="canvas-layer-options">
        <label><input type="checkbox" checked={!!floorPlan.visible} disabled={!editing || !floorPlan.available} onChange={e => floorPlan.onVisible(e.target.checked)} />平面圖</label>
        <label><input type="checkbox" checked={!!lidar.visible} disabled={!editing || !lidar.available} onChange={e => lidar.onVisible(e.target.checked)} />光達圖</label>
        {[['walls','牆壁'],['coverage','覆蓋範圍'],['heatmap','熱力圖'],['links','連線'],['routes','路線']].map(([id,label]) => <label key={id}><input type="checkbox" checked={layers[id]} onChange={e => onLayer(id,e.target.checked)} />{label}</label>)}
        <label><input type="checkbox" checked={backgroundLocked} onChange={e => onLock(e.target.checked)} />鎖定背景圖位置與尺寸</label>
      </div>
      <small>圖層只控制顯示，不影響牆壁衰減或無線計算。平面圖／光達底圖目前顯示於 2D；解鎖後可在左側調整尺寸與位移。</small>
    </details>
  </div>;
}
