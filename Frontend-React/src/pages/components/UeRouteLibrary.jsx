import { useTopologyColors } from '../digitalTwin/Theme';
import { useState } from 'react';
import { routeColor, routeUsers } from '../utils/ueRoutes';
export default function UeRouteLibrary({ routes, ues = [], globalMode, defaultId, onDefault, draft, drawing,
  onDrawing, onNew, onClear, onSave, onPreview, onRename, onDelete, disabled }) {
  const COLORS = useTopologyColors();
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(null);
  const [renamed, setRenamed] = useState('');
  return <div style={{ display: 'grid', gap: 8, marginTop: 12, fontSize: 'var(--type-detail)' }}>
    <div style={{ color: COLORS.accent, fontWeight: 700 }}>共用路線庫 · 已儲存 {routes.length} 條</div>
    <label>全域預設路線<select aria-label="全域預設路線" value={defaultId || ''} disabled={disabled} onChange={event => onDefault(event.target.value)} style={{ width: '100%' }}>
      <option value="">使用目前繪製路線</option>{routes.map(route => <option key={route.id} value={route.id}>{route.name}（{route.points.length} 點）</option>)}
    </select></label>
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
      <button type="button" disabled={disabled} onClick={() => { onNew(); setName(''); }}>＋新增路線</button>
      <button type="button" disabled={disabled} onClick={onDrawing}>{drawing ? '結束繪製' : '繼續繪製草稿'}</button>
      <button type="button" disabled={disabled} onClick={onClear}>清除草稿</button>
    </div>
    <input aria-label="路線名稱" placeholder="例如：走廊路線 A" value={name} disabled={disabled} onChange={event => setName(event.target.value)} />
    <button type="button" disabled={disabled || draft.length < 2 || !name.trim()}
      onClick={() => { if (onSave(name.trim()) !== false) setName(''); }}>儲存為共用路線（{draft.length} 點）</button>
    <div style={{ color: COLORS.muted, fontSize: 'var(--type-detail)' }}>不同 UE 可同時指定不同路線；也可共用同一路線。儲存後按「新增路線」繪製下一條，最後請儲存場景。</div>
    {routes.map(route => {
      const users = routeUsers(route.id, ues, defaultId, globalMode);
      return <div key={route.id} style={{ padding: 8, border: `1px solid ${COLORS.border}`, borderLeft: `3px solid ${routeColor(route)}`, borderRadius: 5 }}>
        {editing === route.id ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          <input aria-label={`重新命名 ${route.name}`} value={renamed} style={{ minWidth: 0, width: '100%' }} onChange={event => setRenamed(event.target.value)} />
          <button type="button" disabled={disabled || !renamed.trim()} onClick={() => {
            if (onRename(route.id, renamed.trim()) !== false) setEditing(null);
          }}>儲存名稱</button>
          <button type="button" onClick={() => setEditing(null)}>取消</button>
        </div> : <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{route.name} · {route.points.length} 點</div>}
        <div style={{ color: COLORS.muted, fontSize: 'var(--type-detail)', margin: '5px 0', overflowWrap: 'anywhere' }}>
          {users.length} 個 UE 使用{users.length ? `：${users.map(ue => ue.id).join('、')}` : ''}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
          <button type="button" onClick={() => onPreview(route.id)}>預覽</button>
          <button type="button" disabled={disabled} onClick={() => { setEditing(route.id); setRenamed(route.name); }}>改名</button>
          <button type="button" disabled={disabled || users.length > 0} title={users.length ? '請先將使用此路線的 UE 改用其他路線' : '刪除此路線'} onClick={() => onDelete(route.id)}>刪除</button>
        </div>
      </div>;
    })}
  </div>;
}
