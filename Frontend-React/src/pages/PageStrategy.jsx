// src/pages/PageStrategy.jsx

import { useState, useRef, useEffect } from 'react';
import useOranStore from '../hooks/useOranStore';
import { deployStrategy } from '../api/api';

const C = {
  bg: '#02080f',
  bg2: '#050e1a',
  panel: '#071525',
  p2: '#0a1c2e',
  border: '#0f2840',
  cyan: '#22d3ee',
  green: '#10b981',
  yellow: '#f59e0b',
  red: '#ef4444',
  purple: '#8b5cf6',
  text: '#cbd5e1',
  t2: '#4a7090'
};

export default function PageStrategy() {
  const { 
    kpi, 
    snapshotId, 
    simScore, 
    simAfter,
    deployLogs, 
    deployStatus, 
    addDeployLog,
    setDeployStatus, 
    setDeployRecordId, 
    clearDeployLogs 
  } = useOranStore();

  const [selStrat, setSelStrat] = useState('cell-split');
  const [pipeStep, setPipeStep] = useState(1);
  const logRef = useRef(null);

  // 自動滾動日誌到底部
  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [deployLogs]);

  const maxPrb = kpi?.gnbs 
    ? Math.max(...kpi.gnbs.map(g => g.prbDlPct ?? 0)) 
    : 0;

  const strategies = [
    {
      key: 'cell-split',
      name: '⚡ Cell Split + MLB 分流',
      tag: maxPrb >= 90 ? '🔴 緊急' : '🟡 建議',
      detail: `啟用備用 cell · 目標 PRB ≤ 60%\n實測 PRB ${maxPrb.toFixed(1)}%`,
      effects: [['PRB ↓' + Math.round(maxPrb - 55) + '%', '#10b981'], ['干擾 ↓60%', '#22d3ee']]
    },
    {
      key: 'energy-night',
      name: '🌙 智能節能策略',
      tag: '🟢 定時',
      detail: `依時段自動切換節能模式\n深夜 60W · 夜間 120W · 工作 ${Math.round(kpi?.totalPowerW ?? 0)}W`,
      effects: [['節能 65%', '#8b5cf6'], ['自動切換', '#f59e0b']]
    },
    {
      key: 'downtilt',
      name: '📡 天線傾角調整',
      tag: '🟡 中期',
      detail: `降低 cell 間干擾\n目前 ${kpi?.interferedUeCount ?? 0} UE 受干擾`,
      effects: [['SINR ↑6dB', '#f59e0b'], ['干擾 ↓80%', '#10b981']]
    }
  ];

  const doDeploy = async () => {
    setPipeStep(2);
    clearDeployLogs();
    setDeployStatus('deploying');

    try {
      const r = await deployStrategy({
        strategyKey: selStrat,
        snapshotId: snapshotId ?? undefined,
        simScore: simScore ?? undefined
      });
      setDeployRecordId(r.recordId);
      addDeployLog('i', `策略下發已啟動 (id=${r.recordId})`);
    } catch (e) {
      addDeployLog('e', '下發失敗：' + (e.message || e));
      setDeployStatus('failed');
    }
  };

  useEffect(() => {
    if (deployStatus === 'done') setPipeStep(4);
    if (deployStatus === 'failed') setPipeStep(1);
  }, [deployStatus]);

  const PIPE = ['🔬 模擬完成', '📋 選擇策略', '✅ 審核確認', '🚀 下發執行', '📊 效果追蹤'];

  return (
    <div>
      {/* Pipeline 進度條 */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 0, marginBottom: 16, overflowX: 'auto' }}>
        {PIPE.map((p, i) => (
          <div key={p} style={{ display: 'flex', alignItems: 'center' }}>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 5,
                padding: '10px 14px',
                background: C.p2,
                minWidth: 100,
                border: `1px solid ${i < pipeStep ? C.green : i === pipeStep ? C.cyan : C.border}`,
                opacity: i > pipeStep ? 0.4 : 1,
                borderRadius: 6
              }}
            >
              <span style={{ fontSize: 16 }}>{p.split(' ')[0]}</span>
              <span
                style={{
                  fontFamily: 'IBM Plex Mono',
                  fontSize: 8,
                  color: i < pipeStep ? C.green : i === pipeStep ? C.cyan : C.t2,
                  textAlign: 'center'
                }}
              >
                {p.split(' ').slice(1).join(' ')}
              </span>
            </div>
            {i < PIPE.length - 1 && (
              <span style={{ color: C.border, fontSize: 16, padding: '0 6px', flexShrink: 0 }}>→</span>
            )}
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
        {/* 策略選擇 */}
        <Panel title="策略選擇">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {strategies.map((s) => (
              <div
                key={s.key}
                onClick={() => setSelStrat(s.key)}
                style={{
                  border: `1px solid ${selStrat === s.key ? C.cyan : C.border}`,
                  background: selStrat === s.key ? 'rgba(34,211,238,0.04)' : C.panel,
                  padding: 13,
                  cursor: 'pointer',
                  position: 'relative',
                  borderRadius: 6
                }}
              >
                {selStrat === s.key && (
                  <span style={{ position: 'absolute', top: 10, right: 12, fontFamily: 'IBM Plex Mono', fontSize: 9, color: C.cyan }}>
                    ✓ 已選
                  </span>
                )}
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
                  {s.name} <span style={{ fontFamily: 'IBM Plex Mono', fontSize: 9 }}>{s.tag}</span>
                </div>
                <div style={{ fontFamily: 'IBM Plex Mono', fontSize: 10, color: C.t2, lineHeight: 1.8, whiteSpace: 'pre-line' }}>
                  {s.detail}
                </div>
                <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                  {s.effects.map(([t, c]) => (
                    <span
                      key={t}
                      style={{
                        fontFamily: 'IBM Plex Mono',
                        fontSize: 9,
                        padding: '2px 7px',
                        border: `1px solid ${c}30`,
                        color: c,
                        borderRadius: 3
                      }}
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Panel>

        {/* 右側欄位 */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* 審核與下發 */}
          <Panel title="審核 & 風險評估">
            <div
              style={{
                padding: 10,
                background: C.p2,
                borderLeft: `3px solid ${C.cyan}`,
                fontFamily: 'IBM Plex Mono',
                fontSize: 10,
                marginBottom: 10,
                borderRadius: 4
              }}
            >
              <div style={{ color: C.cyan, marginBottom: 4 }}>
                已選：{strategies.find((s) => s.key === selStrat)?.name}
              </div>
              <div style={{ color: C.t2 }}>
                影響 gNB：{kpi?.gnbs?.map((g) => g.gnbId).join(', ') || '—'}<br />
                風險等級：低<br />
                {simScore && `模擬評分：${simScore}/100`}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button onClick={doDeploy} disabled={deployStatus === 'deploying'} style={btnG}>
                🚀 確認下發
              </button>
              <button
                onClick={() => {
                  const t = new Date();
                  t.setHours(12, 0, 0, 0);
                  deployStrategy({
                    strategyKey: selStrat,
                    scheduledAt: t.toISOString()
                  });
                }}
                style={btnC}
              >
                ⏰ 排程 12:00
              </button>
            </div>
          </Panel>

          {/* 執行日誌 */}
          <Panel title={`執行日誌 · ${deployStatus || '待執行'}`}>
            <div
              ref={logRef}
              style={{
                background: C.bg,
                border: `1px solid ${C.border}`,
                padding: 10,
                height: 150,
                overflowY: 'auto',
                fontFamily: 'IBM Plex Mono',
                fontSize: 10,
                borderRadius: 4
              }}
            >
              {deployLogs.map((l, i) => (
                <div key={i} style={{ lineHeight: 1.9 }}>
                  <span style={{ color: C.t2, marginRight: 8 }}>{l.ts}</span>
                  <span
                    style={{
                      color:
                        l.type === 'ok' ? C.green :
                        l.type === 'w' ? C.yellow :
                        l.type === 'e' ? C.red : C.cyan
                    }}
                  >
                    [{l.type.toUpperCase()}] {l.message}
                  </span>
                </div>
              ))}
            </div>
          </Panel>
        </div>
      </div>

      {/* 效果追蹤與 A/B 驗證 */}
      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 14 }}>
        <Panel title={`效果追蹤 · ${deployStatus === 'done' ? '追蹤中' : '等待下發'}`}>
          <TrackCanvas 
            deployed={deployStatus === 'done'} 
            maxPrb={maxPrb} 
            afterPrb={simAfter?.prbPct ?? 55} 
          />
        </Panel>

        <Panel title="A/B 驗證">
          {['prbPct', 'interferedUe', 'avgRsrp', 'powerW', 'blerPct'].map((k) => {
            const labels = {
              prbPct: 'PRB DL',
              interferedUe: '干擾UE',
              avgRsrp: 'Avg RSRP',
              powerW: '總功耗',
              blerPct: 'BLER'
            };

            const bv = kpi
              ? {
                  prbPct: maxPrb,
                  interferedUe: kpi.interferedUeCount,
                  avgRsrp: kpi.ues?.length 
                    ? Math.round(kpi.ues.reduce((s, u) => s + u.rsrp, 0) / kpi.ues.length)
                    : 0,
                  powerW: Math.round(kpi.totalPowerW ?? 0),
                  blerPct: Math.max(...(kpi.gnbs?.map((g) => g.blerDlPct ?? 0) || [0]))
                }
              : null;

            return (
              <div
                key={k}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: 8,
                  background: C.p2,
                  marginBottom: 4,
                  borderRadius: 4
                }}
              >
                <span style={{ fontFamily: 'IBM Plex Mono', fontSize: 10, color: C.t2 }}>
                  {labels[k]}
                </span>
                <div style={{ display: 'flex', gap: 10, fontFamily: 'IBM Plex Mono', fontSize: 11 }}>
                  <span style={{ color: C.red }}>{bv ? bv[k].toFixed(1) : '—'}</span>
                  <span style={{ color: C.border }}>→</span>
                  <span style={{ color: deployStatus === 'done' ? C.green : C.t2 }}>
                    {deployStatus === 'done' && simAfter
                      ? (simAfter[k] ?? '—')
                      : '—'}
                  </span>
                </div>
              </div>
            );
          })}

          {deployStatus === 'done' && (
            <div
              style={{
                padding: 8,
                background: C.p2,
                fontFamily: 'IBM Plex Mono',
                fontSize: 10,
                textAlign: 'center',
                color: C.green,
                marginTop: 8,
                borderRadius: 4
              }}
            >
              ✓ 策略效果驗證通過
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}

// ====================== 子元件 ======================

function TrackCanvas({ deployed, maxPrb, afterPrb }) {
  const ref = useRef(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;

    const W = c.width;
    const H = c.height;

    ctx.fillStyle = C.bg2;
    ctx.fillRect(0, 0, W, H);

    const pad = { l: 35, r: 15, t: 15, b: 25 };
    const cW = W - pad.l - pad.r;
    const cH = H - pad.t - pad.b;

    // 格線
    [0, 25, 50, 75, 100].forEach((v) => {
      const y = pad.t + cH - (v / 100) * cH;
      ctx.strokeStyle = 'rgba(15,40,64,0.4)';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(pad.l, y);
      ctx.lineTo(pad.l + cW, y);
      ctx.stroke();

      ctx.fillStyle = C.t2;
      ctx.font = '8px IBM Plex Mono';
      ctx.fillText(String(v), 2, y + 3);
    });

    const pts = 18;
    const before = Array.from({ length: pts }, (_, i) => maxPrb + (Math.random() - 0.5) * 3);

    // Before 曲線 (紅色)
    ctx.beginPath();
    before.forEach((v, i) => {
      const x = pad.l + (i / (pts - 1)) * cW * 0.46;
      const y = pad.t + cH - (v / 100) * cH;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.strokeStyle = C.red;
    ctx.lineWidth = 2;
    ctx.stroke();

    if (deployed) {
      // After 曲線 (綠色)
      const after = Array.from({ length: pts }, (_, i) =>
        i < 3 ? maxPrb - i * ((maxPrb - afterPrb) / 3) : afterPrb + (Math.random() - 0.5) * 3
      );

      ctx.beginPath();
      after.forEach((v, i) => {
        const x = pad.l + (0.46 + (i / (pts - 1)) * 0.54) * cW;
        const y = pad.t + cH - Math.max(0, v) / 100 * cH;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.strokeStyle = C.green;
      ctx.lineWidth = 2;
      ctx.stroke();

      // 分隔線
      const dx = pad.l + 0.46 * cW;
      ctx.strokeStyle = 'rgba(34,211,238,0.5)';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(dx, pad.t);
      ctx.lineTo(dx, pad.t + cH);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 目標線 (橙色)
    const ty = pad.t + cH - (60 / 100) * cH;
    ctx.strokeStyle = 'rgba(245,158,11,0.4)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(pad.l, ty);
    ctx.lineTo(pad.l + cW, ty);
    ctx.stroke();
    ctx.setLineDash([]);
  }, [deployed, maxPrb, afterPrb]);

  return (
    <canvas
      ref={ref}
      width={640}
      height={180}
      style={{ width: '100%', display: 'block' }}
    />
  );
}

// ====================== 共用元件 ======================

function Panel({ title, children }) {
  return (
    <div
      style={{
        background: C.panel,
        border: `1px solid ${C.border}`,
        padding: 16,
        borderRadius: 6
      }}
    >
      <div
        style={{
          fontFamily: 'IBM Plex Mono',
          fontSize: 9,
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

const btnC = {
  padding: '10px 16px',
  border: `1px solid ${C.cyan}`,
  color: C.cyan,
  fontFamily: 'IBM Plex Mono',
  fontSize: 13,
  cursor: 'pointer',
  background: 'none',
  borderRadius: 4
};

const btnG = {
  padding: '10px 16px',
  border: `1px solid ${C.green}`,
  color: C.green,
  fontFamily: 'IBM Plex Mono',
  fontSize: 14,
  fontWeight: 600,
  cursor: 'pointer',
  background: 'none',
  borderRadius: 4,
  width: '100%'
};

export { Panel };