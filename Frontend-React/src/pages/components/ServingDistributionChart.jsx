import { cellDisplay } from '../../utils/cellDisplay';
import { APP_THEME as C } from '../../theme';
import { buildServingDistribution } from '../utils/servingDistribution';

const COLORS = ['#75dded', '#80e1b7', '#d5c5ff', '#ffd28d', '#ff9c9c', '#f8a9d2', '#a5b4fc'];
export default function ServingDistributionChart({ ues }) {
  const groups = buildServingDistribution(ues);
  const total = ues.length;
  if (!total) return <div role="status" style={{ padding: 40, textAlign: 'center', color: C.t2 }}>目前沒有 UE 分布資料</div>;
  let offset = 0;
  const parents = [], children = [];
  groups.forEach((group, index) => {
    const color = COLORS[index % COLORS.length];
    parents.push({ ...group, color, offset });
    let childOffset = offset;
    group.rus.forEach((ru, ruIndex) => {
      children.push({ ...ru, parent: group.label, color, offset: childOffset,
        opacity: 1 - (ruIndex / Math.max(1, group.rus.length - 1)) * 0.5 });
      childOffset += ru.value;
    });
    offset += group.value;
  });
  const ring = (slices, radius, width) => slices.map(slice => {
    const length = 2 * Math.PI * radius;
    const label = `${slice.parent ? `${slice.parent} / ` : ''}${slice.label}：${slice.value} UE (${(slice.value / total * 100).toFixed(1)}%)`;
    return <circle key={slice.key} cx="135" cy="135" r={radius} fill="none"
      stroke={slice.color} strokeOpacity={slice.opacity ?? 1} strokeWidth={width}
      strokeDasharray={`${slice.value / total * length} ${length - slice.value / total * length}`}
      strokeDashoffset={-slice.offset / total * length} transform="rotate(-90 135 135)"
      tabIndex={0} aria-label={cellDisplay(label)}>
      <title>{cellDisplay(label)}</title>
    </circle>;
  });
  return <div>
    <div style={{ fontSize: 'var(--type-detail)', color: C.t2, marginBottom: 8 }}>內圈：Serving gNB · 外圈：Serving Cell</div>
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16 }}>
      <svg viewBox="0 0 270 270" role="img" aria-label="UE Serving gNB 與 Cell 雙圈甜甜圈分布圖"
        style={{ width: '100%', maxWidth: 280, flex: '1 1 200px', minWidth: 0 }}>
        {ring(parents, 65, 28)}
        {ring(children, 103, 30)}
        <text x="135" y="137" textAnchor="middle" fill={C.text} fontSize="21" fontWeight="600">{total} UE</text>
        <text x="135" y="158" textAnchor="middle" fill={C.t2} fontSize="11">Serving 分布</text>
      </svg>
      <div style={{ flex: '1 1 180px', maxHeight: 280, overflowY: 'auto', fontSize: 'var(--type-detail)' }}>
        {parents.map(group => <div key={group.key} style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
            <span style={{ width: 10, height: 10, background: group.color, flexShrink: 0 }} />
            {cellDisplay(group.label)} · {group.value} UE ({(group.value / total * 100).toFixed(1)}%)
          </div>
          {children.filter(ru => ru.parent === group.label).map(ru => <div key={ru.key}
            style={{ marginTop: 6, marginLeft: 16, display: 'flex', alignItems: 'center', gap: 6, color: C.t2 }}>
            <span style={{ width: 8, height: 8, background: ru.color, opacity: ru.opacity, flexShrink: 0 }} />
            {cellDisplay(ru.label)} · {ru.value} UE ({(ru.value / total * 100).toFixed(1)}%)
          </div>)}
        </div>)}
      </div>
    </div>
  </div>;
}
