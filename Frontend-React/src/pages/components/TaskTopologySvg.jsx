import { cellDisplay } from '../../utils/cellDisplay';
import { useId, useState } from 'react';
import { QUALITY_COLORS } from '../utils/qualityDistribution';
import { wallMaterial } from '../utils/wallMaterials';

const viewWidth = 520;
const viewHeight = 280;
const sinrBands = ['≥ 20 dB', '13 至 < 20 dB', '0 至 < 13 dB', '< 0 dB'];
const sinrBand = value => value >= 20 ? 0 : value >= 13 ? 1 : value >= 0 ? 2 : 3;
const number = value => Number.isFinite(value) ? value.toFixed(2) : '—';
const point = value => value.join(',');
const hasPosition = node => Number.isFinite(node.x) && Number.isFinite(node.y);
const hasSinr = ue => ue.active !== false && ue.pmConnected !== false &&
  !!ue.servingRuId && Number.isFinite(ue.calculatedSinr);

function projection(width, height, highest) {
  const scale = Math.min(452 / (.866 * width + .5 * height), 208 / (.31 * width + .54 * height + .85 * highest));
  const offsetX = (viewWidth - (.866 * width + .5 * height) * scale) / 2 + .5 * height * scale;
  const offsetY = (viewHeight - (.31 * width + .54 * height + .85 * highest) * scale) / 2 + .85 * highest * scale;
  return {
    project: (x, y, z = 0) => [offsetX + (.866 * x - .5 * y) * scale, offsetY + (.31 * x + .54 * y - .85 * z) * scale],
    floorTransform: `matrix(${.866 * scale} ${.31 * scale} ${-.5 * scale} ${.54 * scale} ${offsetX} ${offsetY})`,
  };
}

export default function TaskTopologySvg({ data = {}, label }) {
  const id = useId().replace(/:/g, '');
  const [selectedId, setSelectedId] = useState(null);
  const width = Math.max(1, Number(data.scene?.area_w) || 100);
  const height = Math.max(1, Number(data.scene?.area_h) || 60);
  const users = (data.ues || []).filter(hasPosition);
  const radios = (data.rus || []).filter(hasPosition);
  const walls = (data.walls || []).filter(wall => [wall.x1, wall.y1, wall.x2, wall.y2].every(Number.isFinite));
  const highest = Math.max(3, ...walls.map(wall => Number(wall.height) || 3), ...radios.map(ru => Number(ru.height) || 3));
  const { project, floorTransform } = projection(width, height, highest);
  const floor = [project(0, 0), project(width, 0), project(width, height), project(0, height)];
  const [east, south, west] = floor.slice(1);
  const below = ([x, y]) => [x, y + 9];
  const sampleRadius = Math.min(width, height) * .13;
  const samples = users.filter(hasSinr);
  const selected = users.find(ue => ue.id === selectedId);
  const servingRadios = new Map(radios.filter(ru => ru.enabled !== false).map(ru => [ru.id, ru]));
  const objects = [
    ...walls.map((wall, index) => ({ kind: 'wall', wall, key: `wall-${index}`, depth: (.31 * (wall.x1 + wall.x2) + .54 * (wall.y1 + wall.y2)) / 2 })),
    ...radios.map(ru => ({ kind: 'ru', node: ru, key: `ru-${ru.id}`, depth: .31 * ru.x + .54 * ru.y })),
    ...users.map(ue => ({ kind: 'ue', node: ue, key: `ue-${ue.id}`, depth: .31 * ue.x + .54 * ue.y })),
  ].sort((a, b) => a.depth - b.depth);

  return <div className="task-topology">
    <svg viewBox={`0 0 ${viewWidth} ${viewHeight}`} role="img" aria-label={label} style={{ aspectRatio: `${viewWidth} / ${viewHeight}` }}>
      <defs>
        <clipPath id={`task-floor-${id}`}><rect width={width} height={height} /></clipPath>
        {QUALITY_COLORS.map((color, index) => (
          <radialGradient key={color} id={`task-sinr-${id}-${index}`}>
            <stop offset="0%" stopColor={color} stopOpacity=".82" />
            <stop offset="48%" stopColor={color} stopOpacity=".45" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </radialGradient>
        ))}
      </defs>
      <g stroke="#94a3b8" strokeLinejoin="round">
        <polygon points={[east, south, below(south), below(east)].map(point).join(' ')} fill="#102c3b" />
        <polygon points={[south, west, below(west), below(south)].map(point).join(' ')} fill="#183f4a" />
        <polygon points={floor.map(point).join(' ')} fill="#143640" fillOpacity=".55" />
      </g>
      <g transform={floorTransform} clipPath={`url(#task-floor-${id})`}>
        <path d={Array.from({ length: 9 }, (_, index) => {
          const f = (index + 1) / 10;
          return `M${width * f} 0v${height} M0 ${height * f}h${width}`;
        }).join(' ')} fill="none" stroke="#416477" vectorEffect="non-scaling-stroke" />
        {samples.map(ue => (
          <circle key={ue.id} cx={ue.x} cy={ue.y} r={sampleRadius} aria-hidden="true"
            fill={`url(#task-sinr-${id}-${sinrBand(ue.calculatedSinr)})`} />
        ))}
      </g>
      {users.filter(ue => ue.active !== false).map(ue => {
        const ru = servingRadios.get(ue.servingRuId);
        if (!ru) return null;
        const [x1,y1] = project(ue.x, ue.y);
        const [x2,y2] = project(ru.x, ru.y, Number(ru.height) || 3);
        return <line key={ue.id} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#75dded" opacity=".45" strokeDasharray="3 4" />;
      })}
      {objects.map(({ kind, wall, node, key }) => {
        if (kind === 'wall') {
          const wallHeight = Number(wall.height) || 3;
          return <polygon key={key} points={[
            project(wall.x1, wall.y1), project(wall.x2, wall.y2),
            project(wall.x2, wall.y2, wallHeight), project(wall.x1, wall.y1, wallHeight),
          ].map(point).join(' ')} fill={wallMaterial(wall).color} fillOpacity=".72" stroke="#64748b" strokeWidth=".8" />;
        }
        if (kind === 'ru') {
          const [x, base] = project(node.x, node.y);
          const [, top] = project(node.x, node.y, Number(node.height) || 3);
          const color = node.enabled === false ? '#64748b' : '#75dded';
          return <g key={key}>
            <ellipse cx={x} cy={base} rx="9" ry="4" fill="#94a3b8" opacity=".55" />
            <line x1={x} y1={base} x2={x} y2={top} stroke={color} strokeWidth="3" />
            <path d={`M${x} ${top - 12}l7 10h-14z`} fill={color} stroke="#fff" strokeWidth="1" />
            <text x={x} y={top - 16} textAnchor="middle" fill="#edf9f8" fontSize="11" fontWeight="700"
              paintOrder="stroke" stroke="#0b1e2e" strokeWidth="3">{cellDisplay(node.id)}{node.enabled === false ? ' OFF' : ''}</text>
            <title>{cellDisplay(node.id)} · gNB {node.gnb_id}</title>
          </g>;
        }
        const [x, y] = project(node.x, node.y);
        const choose = () => setSelectedId(node.id);
        const color = hasSinr(node) ? QUALITY_COLORS[sinrBand(node.calculatedSinr)] : '#94a3b8';
        return <g key={key} role="button" tabIndex="0" aria-label={cellDisplay(`查看 ${node.id}`)} onClick={choose}
          onKeyDown={event => {
            if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose(); }
          }}>
          <circle cx={x} cy={y} r="12" fill="transparent" />
          <circle cx={x} cy={y} r={selectedId === node.id ? 6 : 4.5} fill={color}
            stroke={selectedId === node.id ? '#edf9f8' : '#0b1e2e'} strokeWidth="1.5" />
          <title>{cellDisplay(node.id)} · {cellDisplay(node.servingRuId || '未連線')} · SINR {hasSinr(node) ? `${number(node.calculatedSinr)} dB` : '無量測'}</title>
        </g>;
      })}
    </svg>
    {samples.length ? <div className="task-sinr-legend" aria-label="UE SINR 熱點圖例">
      <strong>UE SINR 熱點</strong>
      {sinrBands.map((band, index) => <span key={band}><i style={{ background: QUALITY_COLORS[index] }} />{band}</span>)}
    </div> : <p className="project-muted task-sinr-legend">尚無 UE SINR 量測</p>}
    {!users.length && <p className="project-muted">目前沒有 UE</p>}
    {selected && <div className="task-ue-detail">{selected.id} → {cellDisplay(selected.servingRuId || '未連線')} · DL {number(selected.dlThroughput)} Mbps · UL {number(selected.ulThroughput)} Mbps · SINR {hasSinr(selected) ? `${number(selected.calculatedSinr)} dB` : '—'}</div>}
  </div>;
}
