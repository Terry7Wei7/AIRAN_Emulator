import { APP_THEME as C } from '../theme';
// src/pages/PageSimulation.jsx

import { useState, useRef, useEffect } from 'react';
import useOranStore from '../hooks/useOranStore';
import { runSimulation } from '../api/api';



export default function PageSimulation({ onGoStrategy }) {
  const { kpi, snapshotId, setSimResult } = useOranStore();

  const [ruA, setRuA] = useState(false);
  const [simHour, setSimHour] = useState(9);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);

  const canvasRef = useRef(null);

  const doSim = async () => {
    setLoading(true);
    try {
      const r = await runSimulation({
        ruAEnabled: ruA,
        simHour: simHour,
        snapshotId: snapshotId ?? undefined
      });
      setResult(r);
      setSimResult(r.after, r.score);
    } finally {
      setLoading(false);
    }
  };

  // 繪製簡易數位雙生地圖
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const W = c.width;
    const H = c.height;

    ctx.fillStyle = C.bg2;
    ctx.fillRect(0, 0, W, H);

    // 網格
    ctx.strokeStyle = C.border;
    ctx.lineWidth = 0.5;
    for (let x = 0; x < W; x += 35) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 0; y < H; y += 35) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    ctx.strokeStyle = 'rgba(34,211,238,0.15)';
    ctx.lineWidth = 1;
    ctx.strokeRect(12, 12, W - 24, H - 24);

    // gNB 覆蓋範圍
    const gnbs = [
      { x: 200, y: 140, color: C.cyan, label: 'gNB-133' },
      { x: 480, y: 240, color: C.red, label: 'gNB-135' }
    ];

    gnbs.forEach((g) => {
      const pmG = kpi?.gnbs?.find((x) => x.gnbId.includes(g.label.split('-')[1]));
      const r = 130 * (pmG && pmG.prbDlPct > 0 ? 1 : 0.3);

      const grad = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, r);
      grad.addColorStop(0, g.color + '22');
      grad.addColorStop(1, 'transparent');

      ctx.beginPath();
      ctx.arc(g.x, g.y, r, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(g.x, g.y, 9, 0, Math.PI * 2);
      ctx.fillStyle = g.color;
      ctx.fill();

      ctx.fillStyle = g.color;
      ctx.font = 'bold 10px IBM Plex Mono';
      ctx.fillText(g.label, g.x - 28, g.y - 14);

      if (pmG) {
        ctx.fillStyle = C.t2;
        ctx.font = '9px IBM Plex Mono';
        ctx.fillText(pmG.prbDlPct + '%', g.x - 10, g.y + 22);
      }
    });

    // RU-A 額外覆蓋
    if (ruA) {
      const grad = ctx.createRadialGradient(360, 300, 0, 360, 300, 120);
      grad.addColorStop(0, 'rgba(16,185,129,0.2)');
      grad.addColorStop(1, 'transparent');

      ctx.beginPath();
      ctx.arc(360, 300, 120, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(360, 300, 9, 0, Math.PI * 2);
      ctx.fillStyle = C.green;
      ctx.fill();

      ctx.fillStyle = C.green;
      ctx.font = '9px IBM Plex Mono';
      ctx.fillText("+ Cell-A", 342, 285);
    }

    // UE 位置點
    kpi?.ues?.slice(0, 10).forEach((u, i) => {
      const positions = [
        { x: 170, y: 110 }, { x: 260, y: 95 }, { x: 200, y: 170 },
        { x: 145, y: 175 }, { x: 285, y: 160 }, { x: 430, y: 170 },
        { x: 500, y: 190 }, { x: 460, y: 290 }, { x: 535, y: 310 },
        { x: 570, y: 260 }
      ];

      const pos = positions[i];
      if (!pos) return;

      const col = u.rsrp > -85 ? C.green : u.rsrp > -95 ? C.cyan : u.rsrp > -105 ? C.yellow : C.red;

      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = u.interfered ? C.yellow : col;
      ctx.fill();
    });
  }, [ruA, kpi, result]);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '250px 1fr', gap: 14, marginBottom: 14 }}>
      {/* 左側控制面板 */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Panel title="模擬參數">
          <SlRow
            label="Cell-A"
            min={0}
            max={1}
            val={ruA ? 1 : 0}
            onChange={(v) => setRuA(v === 1)}
            fmt={(v) => (v ? '已啟用' : 'OFF')}
          />
          <SlRow
            label="時刻"
            min={0}
            max={23}
            val={simHour}
            onChange={setSimHour}
            fmt={(v) => `${String(v).padStart(2, '0')}:00`}
          />

          <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button onClick={doSim} disabled={loading} style={btnC}>
              {loading ? '執行中...' : '▶ 執行模擬'}
            </button>
            <button onClick={() => setResult(null)} style={btnR}>
              ↺ 重置
            </button>
          </div>
        </Panel>

        {result && (
          <Panel title="模擬評分">
            <div style={{ textAlign: 'center', padding: '10px 0' }}>
              <div
                style={{
                  fontSize: 52,
                  fontWeight: 700,
                  fontFamily: 'var(--font-ui)',
                  color: C.green
                }}
              >
                {result.score}
              </div>
              <div style={{ fontFamily: 'var(--font-ui)', fontSize: 'var(--type-detail)', color: C.t2 }}>/100</div>
              <div style={{ fontFamily: 'var(--font-ui)', fontSize: 'var(--type-detail)', color: C.t2, marginTop: 6 }}>
                {result.recommendation}
              </div>
            </div>
            <button onClick={onGoStrategy} style={btnG}>
              → 套用至策略下發
            </button>
          </Panel>
        )}
      </div>

      {/* 右側地圖與結果 */}
      <div>
        <Panel title="數位雙生地圖">
          <canvas
            ref={canvasRef}
            width={720}
            height={360}
            style={{ width: '100%', height: 360, display: 'block' }}
          />
        </Panel>

        {result && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginTop: 14 }}>
            <Panel title="KPI 對比 · 前 vs 後">
              {['prbPct', 'interferedUe', 'avgRsrp', 'powerW', 'blerPct'].map((k) => {
                const labels = {
                  prbPct: 'PRB %',
                  interferedUe: '干擾UE',
                  avgRsrp: 'RSRP dBm',
                  powerW: '功耗W',
                  blerPct: 'BLER %'
                };

                const b = result.before[k];
                const a = result.after[k];
                const improved = k === 'powerW' ? a < b : a < b;

                return (
                  <div
                    key={k}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '7px 10px',
                      background: C.p2,
                      marginBottom: 3
                    }}
                  >
                    <span style={{ fontFamily: 'var(--font-ui)', fontSize: 'var(--type-detail)', color: C.t2 }}>
                      {labels[k]}
                    </span>
                    <div style={{ display: 'flex', gap: 10, fontFamily: 'var(--font-ui)', fontSize: 'var(--type-detail)' }}>
                      <span style={{ color: C.red }}>
                        {typeof b === 'number' ? b.toFixed(1) : b}
                      </span>
                      <span style={{ color: C.border }}>→</span>
                      <span style={{ color: C.green }}>
                        {typeof a === 'number' ? a.toFixed(1) : a}
                      </span>
                      <span style={{ color: improved ? C.green : C.red, fontSize: 'var(--type-detail)' }}>
                        {improved ? '↓' : '↑'}
                        {Math.abs(a - b).toFixed(1)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </Panel>

            <Panel title="模擬結論">
              <div style={{ fontFamily: 'var(--font-ui)', fontSize: 'var(--type-detail)', color: C.t2, lineHeight: 2, whiteSpace: 'pre-line' }}>
                {result.after.prbPct < result.before.prbPct && 
                  `✓ PRB 從 ${result.before.prbPct}% 降至 ${result.after.prbPct}%\n`}
                {result.after.interferedUe < result.before.interferedUe && 
                  `✓ 干擾 UE 減少 ${result.before.interferedUe - result.after.interferedUe} 台\n`}
                {ruA && `✓ 新增 Cell-A 提升覆蓋\n`}
                <br />
                <span style={{ color: C.cyan }}>{result.recommendation}</span>
              </div>
            </Panel>
          </div>
        )}
      </div>
    </div>
  );
}

// ====================== 子元件 ======================

function Panel({ title, children }) {
  return (
    <div
      style={{
        background: C.panel,
        border: `1px solid ${C.border}`,
        padding: 16
      }}
    >
      <div
        style={{
          fontFamily: 'var(--font-ui)',
          fontSize: 'var(--type-detail)',
          letterSpacing: '1.5px',
          color: C.t2,
          textTransform: 'uppercase',
          marginBottom: 12
        }}
      >
        // {title}
      </div>
      {children}
    </div>
  );
}

function SlRow({ label, min, max, val, onChange, fmt }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
      <div style={{ width: 80, fontFamily: 'var(--font-ui)', fontSize: 'var(--type-detail)', color: C.t2 }}>
        {label}
      </div>
      <input
        type="range"
        min={min}
        max={max}
        value={val}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ flex: 1 }}
      />
      <div style={{ width: 80, textAlign: 'right', fontFamily: 'var(--font-ui)', fontSize: 'var(--type-label)', color: C.cyan }}>
        {fmt ? fmt(val) : val}
      </div>
    </div>
  );
}

const btnC = {
  padding: '10px 16px',
  background: C.cyan,
  color: C.bg,
  border: 'none',
  borderRadius: 4,
  fontFamily: 'var(--font-ui)',
  fontSize: 'var(--type-label)',
  fontWeight: 600,
  cursor: 'pointer',
  flex: 1
};

const btnR = {
  padding: '10px 16px',
  background: C.red,
  color: C.bg,
  border: 'none',
  borderRadius: 4,
  fontFamily: 'var(--font-ui)',
  fontSize: 'var(--type-label)',
  fontWeight: 600,
  cursor: 'pointer'
};

const btnG = {
  marginTop: 12,
  padding: '12px 16px',
  background: C.green,
  color: C.bg,
  border: 'none',
  borderRadius: 4,
  fontFamily: 'var(--font-ui)',
  fontSize: 'var(--type-label)',
  fontWeight: 600,
  cursor: 'pointer',
  width: '100%'
};