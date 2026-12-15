import { cellDisplay } from '../../utils/cellDisplay';
import { useEffect, useRef, useState } from 'react';

const metrics = {
  dlThroughput: { label: 'DL 吞吐量', unit: 'Mbps', color: '#75dded' },
  ulThroughput: { label: 'UL 吞吐量', unit: 'Mbps', color: '#80e1b7' },
  ueCount: { label: '連線 UE', unit: 'UE', color: '#ffd28d' },
  avgSinr: { label: '平均 SINR', unit: 'dB', color: '#d5c5ff' },
};

const throughputTracks = [
  { keys: ['dlThroughput', 'ulThroughput'], unit: 'Mbps', top: 13, height: 142, steps: 3 },
];
const connectionTracks = [
  { keys: ['avgSinr'], unit: 'dB', top: 13, height: 62, steps: 1 },
  { keys: ['ueCount'], unit: 'UE', top: 93, height: 62, steps: 1 },
];

const timeLabel = timestamp => new Date(timestamp).toLocaleTimeString('zh-TW', { hour12: false });
const reading = value => typeof value === 'number' && Number.isFinite(value);
const valueLabel = (value, unit) => reading(value) ? `${Number(value.toFixed(2))} ${unit}` : '—';

function trackScale(track, points) {
  const values = points.flatMap(point => track.keys.map(key => point.value?.[key])).filter(reading);
  const min = Math.floor(Math.min(0, ...values));
  const max = Math.ceil(Math.max(1, ...values));
  return {
    min, max,
    y: value => track.top + (max - value) / (max - min) * track.height,
  };
}

function linePath(points, key, x, y) {
  let previous = null;
  return points.map(point => {
    const value = point.value?.[key];
    if (!reading(value)) {
      previous = null;
      return '';
    }
    const px = x(point.timestamp);
    const py = y(value);
    const first = previous === null;
    previous = value;
    if (first) return `M${px},${py}h0`;
    if (key === 'ueCount') return `H${px}V${py}`;
    return `L${px},${py}`;
  }).join(' ');
}

function TrendPanel({ title, points, current, selected, setSelectedTime, tracks }) {
  const chart = useRef(null);
  const [width, setWidth] = useState(700);
  const left = 58;
  const right = width - 25;
  const start = points[0].timestamp;
  const end = Math.max(start + 1000, points[points.length - 1].timestamp);
  const x = timestamp => left + (timestamp - start) / (end - start) * (right - left);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const node = chart.current;
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.max(240, Math.round(entry.contentRect.width)));
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const selectNearest = event => {
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width) return;
    const chartX = (event.clientX - bounds.left) / bounds.width * width;
    const time = start + (chartX - left) / (right - left) * (end - start);
    const nearest = points.reduce((best, point) =>
      Math.abs(point.timestamp - time) < Math.abs(best.timestamp - time) ? point : best
    );
    setSelectedTime(nearest.timestamp);
  };

  const handleKey = event => {
    if (event.key === 'Escape') {
      setSelectedTime(null);
      return;
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const index = selected ? points.indexOf(selected) : points.length - 1;
    const next = index + (event.key === 'ArrowLeft' ? -1 : 1);
    setSelectedTime(points[Math.max(0, Math.min(next, points.length - 1))].timestamp);
  };

  const tickCount = Math.min(width < 410 ? 3 : 5, Math.floor((end - start) / 1000) + 1);
  const axisTimes = points.length === 1
    ? [start]
    : Array.from({ length: tickCount }, (_, index) =>
      start + (end - start) * index / (tickCount - 1));

  return <section className="overview-ru-card" aria-label={title}>
    <h4>{title}</h4>
    <dl className="overview-ru-readout">
      {tracks.flatMap(track => track.keys).map(key => {
        const { label, unit, color } = metrics[key];
        return (
          <div key={key} style={{ borderColor: color }}>
            <dt>{label}</dt>
            <dd>{valueLabel(current?.value?.[key], unit)}</dd>
          </div>
        );
      })}
    </dl>
    <div ref={chart} className="overview-ru-plot">
      <svg viewBox={`0 0 ${width} 185`} role="img" aria-label={`${title}趨勢圖，使用左右方向鍵切換取樣時間`}
        tabIndex={0} onKeyDown={handleKey} onPointerMove={selectNearest} onPointerDown={selectNearest}
        onPointerLeave={event => { if (event.pointerType !== 'touch') setSelectedTime(null); }}
        onBlur={() => setSelectedTime(null)}>
        {tracks.map(track => {
          const { min, max, y } = trackScale(track, points);
          return <g key={track.unit}>
            <text x={2} y={track.top + 4} className="overview-ru-unit">{track.unit}</text>
            {Array.from({ length: track.steps + 1 }, (_, index) => {
              const value = min + (max - min) * index / track.steps;
              return <g key={index} className="overview-ru-axis">
                <line x1={left} y1={y(value)} x2={right} y2={y(value)} />
                <text x={left - 7} y={y(value) + 4} textAnchor="end">{Number(value.toFixed(1))}</text>
              </g>;
            })}
            {track.keys.map(key => (
              <path key={key} d={linePath(points, key, x, y)} fill="none" stroke={metrics[key].color}
                strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            ))}
          </g>;
        })}
        {axisTimes.map(timestamp => (
          <text key={timestamp} x={x(timestamp)} y="177" textAnchor="middle" className="overview-ru-axis">
            {timeLabel(timestamp)}
          </text>
        ))}
        {selected && <g pointerEvents="none">
          <line x1={x(selected.timestamp)} x2={x(selected.timestamp)} y1="9" y2="155"
            stroke="#bacfd6" strokeDasharray="4 3" />
          {tracks.flatMap(track => {
            const { y } = trackScale(track, points);
            return track.keys.filter(key => reading(selected.value?.[key])).map(key => (
              <circle key={key} cx={x(selected.timestamp)} cy={y(selected.value[key])} r="4"
                fill={metrics[key].color} stroke="white" />
            ));
          })}
        </g>}
      </svg>
    </div>
  </section>;
}


export default function RuTrendCard({ series }) {
  const [selectedTime, setSelectedTime] = useState(null);
  const points = series.points;
  const selected = points.find(point => point.timestamp === selectedTime);
  const latest = [...points].reverse().find(point => point.value);
  const current = selected ?? latest;

  return <section className="overview-ru-group" aria-label={cellDisplay(`${series.label} 時間趨勢`)}>
    <header className="overview-ru-header">
      <h3>{cellDisplay(series.label)}</h3>
      {current && <span>{selected ? '選取時間' : '最新資料'} · {timeLabel(current.timestamp)}</span>}
    </header>
    <div className="overview-ru-panels">
      <TrendPanel title="吞吐量" tracks={throughputTracks} points={points} current={current}
        selected={selected} setSelectedTime={setSelectedTime} />
      <TrendPanel title="平均 SINR ＋ 連線 UE" tracks={connectionTracks} points={points} current={current}
        selected={selected} setSelectedTime={setSelectedTime} />
    </div>
  </section>;
}
