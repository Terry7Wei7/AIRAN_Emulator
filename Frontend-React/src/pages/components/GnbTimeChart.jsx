import { cellDisplay } from '../../utils/cellDisplay';
import { APP_THEME as C } from '../../theme';

const COLORS = [C.cyan, C.green, C.purple, C.yellow, C.red, '#1d4ed8', '#be185d'];
const timeLabel = (timestamp) => new Date(timestamp).toLocaleTimeString('zh-TW', { hour12: false });
const colorFor = (key) => COLORS[Array.from(key).reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 0) % COLORS.length];

export default function GnbTimeChart({ series, history, metric, unit }) {
  if (!series.length) return <div role="status" style={{ padding: 40, color: C.t2 }}>目前沒有 Cell 趨勢資料</div>;
  const values = series.flatMap((item) => item.points.map((point) => point.value?.[metric]))
    .filter((value) => typeof value === 'number' && Number.isFinite(value));
  const min = Math.min(0, ...values);
  const max = Math.max(1, ...values);
  const W = 640, H = 280;
  const pad = { l: 65, r: 20, t: 25, b: 45 };
  const width = W - pad.l - pad.r, height = H - pad.t - pad.b;
  const start = history[0].timestamp;
  const end = Math.max(start + 1000, history[history.length - 1].timestamp);
  const x = (time) => pad.l + (time - start) / (end - start) * width;
  const y = (value) => pad.t + (max - value) / (max - min) * height;

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Cell ${metric} 時間折線圖，單位 ${unit}`} style={{ width: '100%', display: 'block', background: C.bg }}>
        <text x={8} y={14} fill={C.t2} fontSize={11}>{unit}</text>
        {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
          const value = min + (max - min) * fraction;
          return <g key={fraction}>
            <line x1={pad.l} x2={W - pad.r} y1={y(value)} y2={y(value)} stroke={C.border} />
            <text x={pad.l - 8} y={y(value) + 4} textAnchor="end" fill={C.t2} fontSize={10}>{value.toFixed(metric === 'ueCount' ? 0 : 1)}</text>
          </g>;
        })}
        {[0, 0.25, 0.5, 0.75, 1].map((fraction) => {
          const time = start + (end - start) * fraction;
          return <text key={fraction} x={x(time)} y={H - 18} textAnchor="middle" fill={C.t2} fontSize={10}>{timeLabel(time)}</text>;
        })}
        {series.map((item) => {
          let drawing = false;
          const path = item.points.map((point) => {
            const value = point.value?.[metric];
            if (typeof value !== 'number' || !Number.isFinite(value)) { drawing = false; return ''; }
            const command = `${drawing ? 'L' : 'M'} ${x(point.timestamp)} ${y(value)}`;
            drawing = true;
            return command;
          }).join(' ');
          const color = colorFor(item.key);
          return <g key={item.key}>
            <path d={path} fill="none" stroke={color} strokeWidth={2} />
            {item.points.map((point) => {
              const value = point.value?.[metric];
              if (typeof value !== 'number' || !Number.isFinite(value)) return null;
              return <circle key={point.timestamp} cx={x(point.timestamp)} cy={y(value)} r={2.5} fill={color}>
                <title>{cellDisplay(`${item.label} · ${timeLabel(point.timestamp)} · ${value.toFixed(metric === 'ueCount' ? 0 : 2)} ${unit}`)}</title>
              </circle>;
            })}
          </g>;
        })}
      </svg>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 16px', fontSize: 'var(--type-detail)', color: C.text }}>
        {series.map((item) => <span key={item.key} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 18, height: 3, background: colorFor(item.key) }} />{cellDisplay(item.label)}
        </span>)}
      </div>
    </div>
  );
}
