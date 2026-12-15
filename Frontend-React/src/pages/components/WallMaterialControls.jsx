import { cellDisplay } from '../../utils/cellDisplay';
import NumberField from './NumberField';
import { useTopologyColors } from '../digitalTwin/Theme';
import { WALL_MATERIALS, wallMaterial } from '../utils/wallMaterials';
export default function WallMaterialControls({ material, onMaterial, walls, setWalls, height = 3, onHeight, thickness = 0.2, onThickness }) {
  const COLORS = useTopologyColors();
  const options = WALL_MATERIALS.map(item => <option key={item.id} value={item.id}>{cellDisplay(item.label)} · {item.lossDb} dB</option>);
  return <div style={{ marginTop: 12, display: 'grid', gap: 8, fontSize: 'var(--type-detail)' }}>
    <label>新增牆面材質<select aria-label="新增牆面材質" value={material} onChange={event => onMaterial(event.target.value)} style={{ width: '100%', marginTop: 5 }}>{options}</select></label>
    <label>新牆高度 (m)<input aria-label="新牆高度" type="number" min="0.1" step="0.1" value={height} onChange={e => { const v = Number(e.target.value); if (v > 0) onHeight?.(v); }} style={{ width: '100%' }} /></label>
    <label>新牆厚度 (m)<input aria-label="新牆厚度" type="number" min="0.01" step="0.01" value={thickness} onChange={e => { const v = Number(e.target.value); if (v > 0) onThickness?.(v); }} style={{ width: '100%' }} /></label>
    {walls.length > 0 && <details><summary>已繪牆面（{walls.length}）</summary>
      <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
        {walls.map((wall, index) => <div key={index} style={{ borderLeft: `3px solid ${wallMaterial(wall).color}`, paddingLeft: 6 }}>
          <div style={{ color: COLORS.muted }}>牆 {index + 1} · ({wall.x1}, {wall.y1}) → ({wall.x2}, {wall.y2})</div>
          <button type="button" aria-label={`刪除牆 ${index+1}`} onClick={() => setWalls(previous => previous.filter((_,i)=>i!==index))}>刪除此牆</button>
          <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:4}}>
            {['x1','y1','x2','y2'].map(field=><label key={field}>{field} (m)<NumberField aria-label={`牆 ${index+1} ${field}`}
              value={wall[field]} min={0} step={0.1} style={{width:'100%',boxSizing:'border-box'}}
              onChange={value=>setWalls(previous=>previous.map((w,i)=>i===index?{...w,[field]:value}:w))} /></label>)}
          </div>
          <select aria-label={`牆 ${index + 1} 材質`} value={wall.material || ''} style={{ width: '100%' }}
            onChange={event => { const value = event.target.value; setWalls(previous => previous.map((item, i) => i === index ? { ...item, material: value } : item)); }}>
            {!wall.material && <option value="">舊版未指定材質 · 10 dB</option>}{options}
          </select>
          {['height', 'thickness'].map(field => <label key={field}>{field === 'height' ? '高度 (m)' : '厚度 (m)'}
            <input aria-label={`牆 ${index + 1} ${field}`} type="number" min="0.01" step="0.1" value={wall[field] ?? (field === 'height' ? 3 : 0.2)} style={{ width: '100%' }} onChange={event => {
              const value = Number(event.target.value); if (!(value > 0)) return;
              setWalls(previous => previous.map((item, i) => i === index ? { ...item, [field]: value } : item));
            }} />
          </label>)}
        </div>)}
      </div>
    </details>}
  </div>;
}
