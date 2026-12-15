import { APP_THEME as C } from '../theme';
// src/pages/PagePrediction.jsx

import { useState, useRef, useEffect, useCallback } from 'react';
import { runPrediction } from '../api/api';
import useOranStore from '../hooks/useOranStore';



export default function PagePrediction() {
  const { kpi, snapshotId } = useOranStore();

  const [staff, setStaff] = useState(80);
  const [startH, setStartH] = useState(8);
  const [endH, setEndH] = useState(18);
  const [ratio, setRatio] = useState(1.2);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);

  const canvasRef = useRef(null);

  // ✅ 使用 useCallback 包裹，防止每次 render 產生新的函式 reference
  const doPredict = useCallback(async () => {
    setLoading(true);
    try {
      const r = await runPrediction({
        staffCount: staff,
        startHour: startH,
        endHour: endH,
        ueRatio: ratio,
        snapshotId: snapshotId ?? undefined
      });
      setResult(r);
    } finally {
      setLoading(false);
    }
  }, [staff, startH, endH, ratio, snapshotId]);

  // 第一次進入頁面時自動預測
  useEffect(() => {
    doPredict();
  }, [doPredict]);

  // 繪製預測曲線 Canvas
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const W = c.width;
    const H = c.height;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = C.bg2;
    ctx.fillRect(0, 0, W, H);

    const pad = { l: 40, r: 15, t: 20, b: 28 };
    const cW = W - pad.l - pad.r;
    const cH = H - pad.t - pad.b;
    const maxUE = Math.max(20, staff * ratio * 1.1);

    function predUE(h) {
      if (h < startH - 1) return 2;
      if (h < startH) return 2 + staff * ratio * 0.2 * (h - (startH - 1));
      if (h < startH + 1) return staff * ratio * 0.2 + staff * ratio * 0.8 * (h - startH);
      if (h < 12) return staff * ratio;
      if (h < 13) return staff * ratio * (1 - 0.65 * (h - 12));
      if (h < 14) return staff * ratio * 0.35 + staff * ratio * 0.65 * (h - 13);
      if (h < endH) return staff * ratio;
      if (h < endH + 1) return staff * ratio * (1 - 0.85 * (h - endH));
      return 2;
    }

    // Confidence band（信心區間）
    ctx.beginPath();
    for (let h = 0; h <= 24; h++) {
      ctx.lineTo(pad.l + (h / 24) * cW, pad.t + cH - (predUE(h) / maxUE) * cH - 7);
    }
    for (let h = 24; h >= 0; h--) {
      ctx.lineTo(pad.l + (h / 24) * cW, pad.t + cH - (predUE(h) / maxUE) * cH + 7);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(34,211,238,0.07)';
    ctx.fill();

    // Main prediction line
    ctx.beginPath();
    for (let h = 0; h <= 24; h++) {
      const x = pad.l + (h / 24) * cW;
      const y = pad.t + cH - (predUE(h) / maxUE) * cH;
      h === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.strokeStyle = C.cyan;
    ctx.lineWidth = 2;
    ctx.stroke();

    // 實測數據點（紅點）
    if (kpi) {
      const dtH = new Date(kpi.snapshotTime).getHours();
      const rx = pad.l + (dtH / 24) * cW;
      const ry = pad.t + cH - (kpi.totalUeCount / maxUE) * cH;

      ctx.beginPath();
      ctx.arc(rx, ry, 6, 0, Math.PI * 2);
      ctx.fillStyle = C.red;
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = C.red;
      ctx.font = 'bold 9px IBM Plex Mono';
      ctx.fillText(`實測 ${kpi.totalUeCount}UE`, rx + 8, ry - 4);
    }

    // 預測事件標記
    result?.events?.forEach((ev) => {
      const h = parseInt(ev.time.split(':')[0]);
      const x = pad.l + (h / 24) * cW;

      // 虛線
      ctx.strokeStyle = ev.color + '55';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(x, pad.t);
      ctx.lineTo(x, pad.t + cH);
      ctx.stroke();
      ctx.setLineDash([]);

      // 事件圓點
      ctx.beginPath();
      ctx.arc(x, pad.t + cH - (predUE(h) / maxUE) * cH, 5, 0, Math.PI * 2);
      ctx.fillStyle = ev.color;
      ctx.fill();
    });

    // 格線與標籤
    [0, 25, 50, 75, 100].forEach((v) => {
      const y = pad.t + cH - (v / 100) * cH;
      ctx.strokeStyle = C.border;
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(pad.l, y);
      ctx.lineTo(pad.l + cW, y);
      ctx.stroke();

      ctx.fillStyle = C.t2;
      ctx.font = '8px IBM Plex Mono';
      ctx.fillText(String(Math.round((maxUE * v) / 100)), 2, y + 3);
    });

    [0, 6, 12, 18, 24].forEach((h) => {
      ctx.fillStyle = C.t2;
      ctx.font = '8px IBM Plex Mono';
      ctx.fillText(String(h).padStart(2, '0') + 'h', pad.l + (h / 24) * cW - 8, H - 4);
    });
  }, [staff, startH, endH, ratio, result, kpi]);

  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 300px', gap: 14, marginBottom: 14 }}>
        <Panel title="24 小時預測 · UE 密度">
          <canvas
            ref={canvasRef}
            width={680}
            height={220}
            style={{ width: '100%', display: 'block', marginBottom: 14 }}
          />

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <SlRow label="員工人數" min={10} max={300} val={staff} onChange={setStaff} fmt={(v) => String(v)} />
            <SlRow label="上班時間" min={6} max={10} val={startH} step={0.5} onChange={setStartH} fmt={fmtH} />
            <SlRow label="下班時間" min={16} max={22} val={endH} step={0.5} onChange={setEndH} fmt={fmtH} />
            <SlRow label="UE/人比" min={0.5} max={3} val={ratio} step={0.1} onChange={setRatio} fmt={(v) => v.toFixed(1)} />

            <button onClick={doPredict} disabled={loading} style={btnC}>
              {loading ? '計算中...' : '▶ 重新預測'}
            </button>
          </div>
        </Panel>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <Panel title="預測信心度">
            <div style={{ textAlign: 'center', padding: '10px 0' }}>
              <div
                style={{
                  fontSize: 48,
                  fontWeight: 700,
                  fontFamily: 'var(--font-ui)',
                  color: C.green
                }}
              >
                {result?.confidencePct ?? '--'}
              </div>
              <div style={{ fontFamily: 'var(--font-ui)', fontSize: 'var(--type-detail)', color: C.t2 }}>
                % 模型信心度
              </div>
              <div
                style={{
                  height: 6,
                  background: C.border,
                  borderRadius: 3,
                  margin: '12px 0',
                  overflow: 'hidden'
                }}
              >
                <div
                  style={{
                    height: '100%',
                    background: `linear-gradient(90deg,${C.green},${C.cyan})`,
                    width: `${result?.confidencePct ?? 0}%`,
                    transition: 'width 1s'
                  }}
                />
              </div>
            </div>
          </Panel>

          <Panel title="今日實測快照">
            {kpi && (
              <div style={{ fontFamily: 'var(--font-ui)', fontSize: 'var(--type-detail)', color: C.t2, lineHeight: 2 }}>
                {kpi.gnbs?.map((g) => (
                  <div key={g.gnbId}>
                    <span style={{ color: C.cyan }}>{g.gnbId}</span>: 
                    PRB {g.prbDlPct}% · {g.thpDlMbps}M · {g.sinrAvg}dB
                  </div>
                ))}
                <div>
                  UE: <span style={{ color: C.text }}>{kpi.totalUeCount}</span> · 
                  干擾: <span style={{ color: C.red }}>{kpi.interferedUeCount}</span>
                </div>
              </div>
            )}
          </Panel>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <Panel title="預測事件時間軸">
          {result?.events?.map((ev, i) => (
            <div
              key={i}
              style={{
                display: 'flex',
                gap: 10,
                padding: '10px 0',
                borderBottom: `1px solid ${C.border}`
              }}
            >
              <span style={{ fontFamily: 'var(--font-ui)', fontSize: 'var(--type-detail)', color: C.t2, minWidth: 42 }}>
                {ev.time}
              </span>
              <div
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: '50%',
                  background: ev.color,
                  flexShrink: 0,
                  marginTop: 5
                }}
              />
              <div>
                <div style={{ fontSize: 'var(--type-detail)', fontWeight: 600, marginBottom: 3 }}>{ev.title}</div>
                <div style={{ fontFamily: 'var(--font-ui)', fontSize: 'var(--type-detail)', color: C.t2 }}>
                  {ev.detail}
                </div>
                <span
                  style={{
                    fontFamily: 'var(--font-ui)',
                    fontSize: 'var(--type-detail)',
                    padding: '2px 6px',
                    border: `1px solid ${ev.color}`,
                    color: ev.color,
                    display: 'inline-block',
                    marginTop: 5
                  }}
                >
                  → {ev.actionTag}
                </span>
              </div>
            </div>
          ))}
        </Panel>

        <Panel title="預測觸發策略表">
          <table
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontFamily: 'var(--font-ui)',
              fontSize: 'var(--type-detail)'
            }}
          >
            <thead>
              <tr>
                {['時間', '事件', '策略', '信心'].map((h) => (
                  <th
                    key={h}
                    style={{
                      color: C.t2,
                      fontSize: 'var(--type-detail)',
                      padding: '5px 8px',
                      borderBottom: `1px solid ${C.border}`,
                      textAlign: 'left'
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result?.triggers?.map((t, i) => (
                <tr key={i}>
                  <td style={{ padding: 8, color: C.cyan }}>{t.time}</td>
                  <td style={{ padding: 8, color: C.t2 }}>{t.eventName}</td>
                  <td style={{ padding: 8 }}>
                    <span
                      style={{
                        background: 'rgba(34,211,238,0.1)',
                        color: C.cyan,
                        padding: '2px 6px'
                      }}
                    >
                      {t.strategy}
                    </span>
                  </td>
                  <td style={{ padding: 8, color: C.green }}>{t.confidencePct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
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
        {/* ✅ 將雙斜線改為明確的 JSX 字串輸出 */}
        {"// "}{title}
      </div>
      {children}
    </div>
  );
}

function SlRow({ label, min, max, val, onChange, step = 1, fmt }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ width: 90, fontFamily: 'var(--font-ui)', fontSize: 'var(--type-detail)', color: C.t2 }}>
        {label}
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={val}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ flex: 1 }}
      />
      <div style={{ width: 60, textAlign: 'right', fontFamily: 'var(--font-ui)', fontSize: 'var(--type-label)', color: C.cyan }}>
        {fmt ? fmt(val) : val}
      </div>
    </div>
  );
}

function fmtH(hour) {
  return hour.toFixed(1) + ' 時';
}

const btnC = {
  marginTop: 8,
  padding: '10px 16px',
  background: C.cyan,
  color: C.bg,
  border: 'none',
  borderRadius: 4,
  fontFamily: 'var(--font-ui)',
  fontSize: 'var(--type-label)',
  fontWeight: 600,
  cursor: 'pointer'
};
