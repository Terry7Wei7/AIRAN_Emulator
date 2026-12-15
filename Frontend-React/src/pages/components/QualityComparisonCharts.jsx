import { cellDisplay } from '../../utils/cellDisplay';
import { BarChart, Bar, ScatterChart, Scatter, Cell, CartesianGrid, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { APP_THEME as C } from '../../theme';
import { QUALITY_COLORS, QUALITY_LEVELS } from '../utils/qualityDistribution';

export function QualityGroupedBarChart({ data }) {
  if (!data.some(row => row.rsrp || row.sinr)) return <Empty />;
  return <div>
    <div style={note}>比較各品質等級的 UE 數量；RSRP 與 SINR 使用各自的品質門檻。</div>
    <div style={chartStyle}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 25, right: 15, bottom: 10, left: 0 }}>
          <CartesianGrid stroke={C.border} strokeDasharray="3 3" />
          <XAxis dataKey="level" tick={{ fontSize: 'var(--type-detail)' }} interval={0} />
          <YAxis allowDecimals={false} label={{ value: 'UE 數量', position: 'insideTopLeft', offset: -20 }} />
          <Tooltip formatter={(value, name) => [`${value} UE`, name]} />
          <Legend />
          <Bar dataKey="rsrp" name="RSRP" fill="#75dded" maxBarSize={42} isAnimationActive={false} />
          <Bar dataKey="sinr" name="SINR" fill="#d5c5ff" maxBarSize={42} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
    <div style={note}>RSRP：≥ −80／≥ −90／≥ −100／&lt; −100 dBm<br />SINR：≥ 20／≥ 13／≥ 0／&lt; 0 dB（依 Excellent → Poor 順序）</div>
  </div>;
}

export function QualityScatterChart({ data }) {
  if (!data.length) return <Empty />;
  return <div>
    <div style={note}>每點代表一個 UE，顏色表示 SINR 品質；滑鼠移入查看數值。相同座標的 UE 會重疊。</div>
    <div style={chartStyle}>
      <ResponsiveContainer width="100%" height="100%">
        <ScatterChart margin={{ top: 20, right: 25, bottom: 30, left: 15 }}>
          <CartesianGrid stroke={C.border} strokeDasharray="3 3" />
          <XAxis type="number" dataKey="rsrp" name="RSRP" domain={['auto', 'auto']}
            label={{ value: 'RSRP (dBm)', position: 'bottom', offset: 10 }} />
          <YAxis type="number" dataKey="sinr" name="SINR" domain={['auto', 'auto']}
            label={{ value: 'SINR (dB)', angle: -90, position: 'insideLeft' }} />
          <Tooltip content={<UeTooltip />} />
          <Scatter name="UE" data={data} isAnimationActive={false}>
            {data.map(point => <Cell key={point.key} fill={QUALITY_COLORS[point.quality]} fillOpacity={0.75} />)}
          </Scatter>
        </ScatterChart>
      </ResponsiveContainer>
    </div>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, fontSize: 'var(--type-detail)' }}>
      {QUALITY_LEVELS.map((level, index) => <span key={level} style={{ color: QUALITY_COLORS[index] }}>● {level}</span>)}
    </div>
  </div>;
}

function UeTooltip({ active, payload }) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;
  return <div style={{ padding: 10, background: 'var(--overlay-gradient)', border: `1px solid ${C.border}`, fontSize: 'var(--type-detail)', color: C.text }}>
    <div>Scene {point.sceneId} · {point.ueId} · {cellDisplay(point.ruId || '未連線')}</div>
    <div>RSRP：{point.rsrp.toFixed(2)} dBm</div>
    <div>SINR：{point.sinr.toFixed(2)} dB</div>
  </div>;
}
function Empty() { return <div role="status" style={{ padding: 50, textAlign: 'center', color: C.t2 }}>目前沒有有效的 UE 測量資料</div>; }
const note = { fontSize: 'var(--type-detail)', color: C.t2, lineHeight: 1.7, marginBottom: 10 };
const chartStyle = { width: '100%', height: 310, minWidth: 0 };
