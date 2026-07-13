// src/pages/PageOverview.jsx

import useOranStore from '../hooks/useOranStore';
import { useEffect, useRef } from 'react';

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

export default function PageOverview() {
  const { kpi } = useOranStore();

  if (!kpi) {
    return (
      <div style={{ padding: 40, fontFamily: 'IBM Plex Mono', color: C.t2 }}>
        載入中...
      </div>
    );
  }

  const totalPow = Math.round(kpi.totalPowerW ?? 0);

  return (
    <div>
      {/* Alerts */}
      {kpi.alerts?.map((a, i) => (
        <AlertBar key={i} alert={a} />
      ))}

      {/* KPI Cards */}
      <div style={g4}>
        <KpiCard
          label="當前節能模式"
          value={kpi.energyMode}
          sub={kpi.energyModeDesc}
          color={C.cyan}
        />
        <KpiCard
          label="系統總功耗"
          value={totalPow + 'W'}
          sub={`${kpi.gnbs?.length || 0} gNB`}
          color={C.yellow}
        />
        <KpiCard
          label="在線 UE 總數"
          value={String(kpi.totalUeCount ?? 0)}
          sub="E2 即時"
          color={C.cyan}
        />
        <KpiCard
          label="干擾 UE 數"
          value={String(kpi.interferedUeCount ?? 0)}
          sub={`共 ${kpi.totalUeCount ?? 0} UE 中`}
          color={kpi.interferedUeCount > 0 ? C.red : C.green}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 320px', gap: 14, marginBottom: 14 }}>
        {/* gNB Cards */}
        <Panel title="gNB 分層狀態 · 即時">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {kpi.gnbs?.map((g) => <GnbCard key={g.gnbId} g={g} />)}
          </div>
        </Panel>

        {/* UE List */}
        <Panel title="UE 連線列表">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {kpi.ues?.slice(0, 12).map((u) => <UeRow key={u.ueId} u={u} />)}
          </div>
        </Panel>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14, marginBottom: 14 }}>
        <Panel title="PRB 使用率 · 各 Cell">
          <PrbChart gnbs={kpi.gnbs} />
        </Panel>
        <Panel title="Throughput DL / UL">
          <ThpChart gnbs={kpi.gnbs} />
        </Panel>
        <Panel title="BBU 系統資源">
          {kpi.bbus?.map((b) => <BbuCard key={b.gnbId} b={b} />)}
        </Panel>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <Panel title="RSRP 分布 · 所有 UE">
          <RsrpChart ues={kpi.ues} />
        </Panel>
        <Panel title="CQI 分布 (WB-CQI 1~15)">
          <CqiChart gnbs={kpi.gnbs} />
        </Panel>
      </div>
    </div>
  );
}

// ====================== 子元件 ======================

function AlertBar({ alert: a }) {
  const bg = a.type === 'r' ? C.red : a.type === 'y' ? C.yellow : C.green;

  return (
    <div
      style={{
        padding: '9px 14px',
        marginBottom: 8,
        fontFamily: 'IBM Plex Mono',
        fontSize: 10,
        background: bg + '10',
        borderLeft: `3px solid ${bg}`,
        color: bg
      }}
    >
      {a.message}
    </div>
  );
}

function KpiCard({ label, value, sub, color }) {
  return (
    <div
      style={{
        background: C.panel,
        border: `1px solid ${C.border}`,
        padding: 14,
        borderBottom: `2px solid ${color}`
      }}
    >
      <div style={{ fontFamily: 'IBM Plex Mono', fontSize: 9, color: C.t2, marginBottom: 6 }}>
        {label}
      </div>
      <div
        style={{
          fontSize: 28,
          fontWeight: 700,
          fontFamily: 'IBM Plex Mono',
          color: color,
          lineHeight: 1
        }}
      >
        {value}
      </div>
      <div style={{ fontFamily: 'IBM Plex Mono', fontSize: 9, color: C.t2, marginTop: 4 }}>
        {sub}
      </div>
    </div>
  );
}

function GnbCard({ g }) {
  const status = g.prbDlPct >= 90 ? 'overload' : g.prbDlPct > 0 ? 'active' : 'idle';
  const lineColor = status === 'overload' ? C.red : status === 'active' ? C.green : C.t2;
  const fillColor = g.prbDlPct >= 90 ? C.red : g.prbDlPct >= 60 ? C.yellow : C.green;

  return (
    <div
      style={{
        background: C.p2,
        border: `1px solid ${C.border}`,
        borderLeft: `3px solid ${lineColor}`,
        padding: 12
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{ fontFamily: 'IBM Plex Mono', fontSize: 12, fontWeight: 600, color: C.cyan }}>
          {g.gnbId}
        </span>
        <span style={{ fontFamily: 'IBM Plex Mono', fontSize: 9, color: lineColor }}>
          {status === 'overload' ? '過載' : status === 'active' ? '運行中' : '待機'}
        </span>
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontFamily: 'IBM Plex Mono',
          fontSize: 10,
          color: C.t2,
          marginBottom: 4
        }}
      >
        <span>PRB DL {g.prbUsedDl}/{g.prbAvail}</span>
        <span style={{ color: fillColor }}>{g.prbDlPct}%</span>
      </div>

      <div
        style={{
          height: 3,
          background: C.border,
          borderRadius: 2,
          overflow: 'hidden',
          marginBottom: 8
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${g.prbDlPct}%`,
            background: fillColor,
            transition: 'width .8s'
          }}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
        {[
          ['Thp DL', g.thpDlMbps + 'M'],
          ['Thp UL', g.thpUlMbps + 'M'],
          ['SINR', g.sinrAvg + 'dB'],
          ['CQI', String(g.cqiAvg)],
          ['Power', g.powerW.toFixed(0) + 'W'],
          ['BLER', g.blerDlPct + '%', g.blerDlPct > 8 ? C.red : undefined],
          ['UE max', String(g.ueMax)],
          ['Temp', g.tempC.toFixed(1) + '°C', g.tempC > 72 ? C.yellow : undefined]
        ].map(([k, v, col]) => (
          <div key={k} style={{ fontFamily: 'IBM Plex Mono', fontSize: 9, color: C.t2 }}>
            {k} <span style={{ color: col || C.text }}>{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function UeRow({ u }) {
  const rsrpColor = u.rsrp > -85 ? C.green : u.rsrp > -95 ? C.cyan : u.rsrp > -105 ? C.yellow : C.red;
  const rsrpPct = Math.max(0, Math.min(100, ((u.rsrp + 120) / 50) * 100));
  const border = u.interfered ? C.red : u.rsrp < -95 ? C.yellow : C.green;

  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '40px 1fr 55px 50px',
        alignItems: 'center',
        gap: 8,
        padding: '6px 8px',
        background: C.p2,
        borderLeft: `2px solid ${border}`,
        fontFamily: 'IBM Plex Mono',
        fontSize: 10
      }}
    >
      <span style={{ color: C.cyan, fontSize: 9 }}>UE·{u.ueId}</span>
      <div>
        <div style={{ color: rsrpColor }}>{u.rsrp} dBm</div>
        <div style={{ height: 3, background: C.border, marginTop: 2 }}>
          <div style={{ height: '100%', width: `${rsrpPct}%`, background: rsrpColor }} />
        </div>
      </div>
      <span style={{ color: C.t2 }}>SINR {u.sinr}dB</span>
      <span>
        {u.interfered ? (
          <span style={{ color: C.red, fontSize: 9 }}>干擾</span>
        ) : (
          <span style={{ color: C.green, fontSize: 9 }}>正常</span>
        )}
      </span>
    </div>
  );
}

function BbuCard({ b }) {
  const tempColor = b.cpuTemp > 75 ? C.red : b.cpuTemp > 70 ? C.yellow : C.green;

  return (
    <div
      style={{
        background: C.p2,
        border: `1px solid ${C.border}`,
        borderLeft: `3px solid ${tempColor}`,
        padding: 12,
        marginBottom: 8
      }}
    >
      <div
        style={{
          fontFamily: 'IBM Plex Mono',
          fontSize: 11,
          fontWeight: 600,
          color: C.cyan,
          marginBottom: 8
        }}
      >
        {b.gnbId}
      </div>

      <div style={{ height: 4, background: C.border, marginBottom: 6 }}>
        <div style={{ height: '100%', width: `${b.cpu}%`, background: C.red }} />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4 }}>
        {[
          ['CPU', b.cpu + '%', C.red],
          ['MEM', (b.mem ?? 0).toFixed(1) + '%'],
          ['Temp', b.cpuTemp + '°C', tempColor],
          ['Power', b.totalPowerW + 'W', C.yellow]
        ].map(([k, v, col]) => (
          <div key={k} style={{ fontFamily: 'IBM Plex Mono', fontSize: 9, color: C.t2 }}>
            {k} <span style={{ color: col || C.text }}>{v}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ====================== Canvas Charts ======================

function useCanvas(draw, deps) {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = C.bg2;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    draw(ctx, canvas.width, canvas.height);
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps

  return ref;
}

function PrbChart({ gnbs }) {
  const ref = useCanvas((ctx, W, H) => {
    const pad = { l: 40, r: 10, t: 20, b: 30 };
    const cW = W - pad.l - pad.r;
    const cH = H - pad.t - pad.b;

    const bars = gnbs?.flatMap((g) => [
      {
        label: g.gnbId.replace('gnb-', 'g') + '-DL',
        val: g.prbDlPct ?? 0,
        color: g.prbDlPct >= 90 ? C.red : g.prbDlPct >= 60 ? C.yellow : C.green
      },
      {
        label: g.gnbId.replace('gnb-', 'g') + '-UL',
        val: g.prbAvail ? Math.round((g.prbUsedUl / g.prbAvail) * 100) : 0,
        color: C.cyan
      }
    ]) || [];

    // 背景格線
    [0, 25, 50, 75, 100].forEach((v) => {
      const y = pad.t + cH - (v / 100) * cH;
      ctx.strokeStyle = 'rgba(15,40,64,0.5)';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(pad.l, y);
      ctx.lineTo(pad.l + cW, y);
      ctx.stroke();

      ctx.fillStyle = C.t2;
      ctx.font = '8px IBM Plex Mono';
      ctx.fillText(String(v), 2, y + 3);
    });

    const bw = (cW / bars.length) * 0.65;

    bars.forEach((b, i) => {
      const x = pad.l + ((i + 0.5) / bars.length) * cW - bw / 2;
      const bh = (b.val / 100) * cH;

      ctx.fillStyle = b.color + '33';
      ctx.fillRect(x, pad.t + cH - bh, bw, bh);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 1;
      ctx.strokeRect(x, pad.t + cH - bh, bw, bh);

      ctx.fillStyle = C.t2;
      ctx.font = '7px IBM Plex Mono';
      ctx.fillText(b.label, x - 2, H - 4);

      ctx.fillStyle = b.color;
      ctx.font = 'bold 9px IBM Plex Mono';
      ctx.fillText(b.val + '%', x + bw / 2 - 10, pad.t + cH - bh - 4);
    });

    ctx.fillStyle = C.t2;
    ctx.font = '9px IBM Plex Mono';
    ctx.fillText('PRB %', pad.l, 12);
  }, [gnbs]);

  return <canvas ref={ref} width={340} height={180} style={{ width: '100%', display: 'block' }} />;
}

function ThpChart({ gnbs }) {
  const ref = useCanvas((ctx, W, H) => {
    const pad = { l: 50, r: 10, t: 20, b: 30 };
    const cW = W - pad.l - pad.r;
    const cH = H - pad.t - pad.b;

    const maxV = Math.max(...(gnbs?.flatMap((g) => [g.thpDlMbps, g.thpUlMbps]) || [1]), 1);

    [0, 0.25, 0.5, 0.75, 1].forEach((f) => {
      const y = pad.t + cH - f * cH;
      ctx.strokeStyle = 'rgba(15,40,64,0.5)';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(pad.l, y);
      ctx.lineTo(pad.l + cW, y);
      ctx.stroke();

      ctx.fillStyle = C.t2;
      ctx.font = '8px IBM Plex Mono';
      ctx.fillText(String(Math.round(maxV * f)), 2, y + 3);
    });

    gnbs?.forEach((g, i) => {
      const bw = (cW / gnbs.length) * 0.3;
      const cx = pad.l + ((i + 0.5) / gnbs.length) * cW;

      const dlH = (g.thpDlMbps / maxV) * cH;
      const ulH = (g.thpUlMbps / maxV) * cH;

      // DL
      ctx.fillStyle = C.cyan + '25';
      ctx.fillRect(cx - bw - 2, pad.t + cH - dlH, bw, dlH);
      ctx.strokeStyle = C.cyan;
      ctx.lineWidth = 1;
      ctx.strokeRect(cx - bw - 2, pad.t + cH - dlH, bw, dlH);

      // UL
      ctx.fillStyle = C.green + '25';
      ctx.fillRect(cx + 2, pad.t + cH - ulH, bw, ulH);
      ctx.strokeStyle = C.green;
      ctx.lineWidth = 1;
      ctx.strokeRect(cx + 2, pad.t + cH - ulH, bw, ulH);

      ctx.fillStyle = C.t2;
      ctx.font = '8px IBM Plex Mono';
      ctx.fillText(g.gnbId.replace('gnb-', 'gNB'), cx - 18, H - 4);
    });

    ctx.fillStyle = C.t2;
    ctx.font = '9px IBM Plex Mono';
    ctx.fillText('Thp Mbps', 2, 12);
  }, [gnbs]);

  return <canvas ref={ref} width={340} height={180} style={{ width: '100%', display: 'block' }} />;
}

function RsrpChart({ ues }) {
  const ref = useCanvas((ctx, W, H) => {
    const pad = { l: 50, r: 10, t: 20, b: 30 };
    const cW = W - pad.l - pad.r;
    const cH = H - pad.t - pad.b;
    const [minR, maxR] = [-120, -60];

    [-120, -105, -95, -85, -60].forEach((v) => {
      const x = pad.l + ((v - minR) / (maxR - minR)) * cW;
      ctx.strokeStyle = 'rgba(15,40,64,0.5)';
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(x, pad.t);
      ctx.lineTo(x, pad.t + cH);
      ctx.stroke();

      ctx.fillStyle = C.t2;
      ctx.font = '8px IBM Plex Mono';
      ctx.fillText(String(v), x - 12, H - 4);
    });

    const rowH = cH / ((ues?.length || 1) + 1);

    ues?.forEach((u, i) => {
      const x = pad.l + ((u.rsrp - minR) / (maxR - minR)) * cW;
      const y = pad.t + (i + 1) * rowH;
      const col = u.rsrp > -85 ? C.green : u.rsrp > -95 ? C.cyan : u.rsrp > -105 ? C.yellow : C.red;

      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fillStyle = u.interfered ? C.yellow : col;
      ctx.fill();

      ctx.fillStyle = C.t2;
      ctx.font = '7px IBM Plex Mono';
      ctx.fillText(`UE${u.ueId}`, x + 6, y + 3);
    });

    ctx.fillStyle = C.t2;
    ctx.font = '9px IBM Plex Mono';
    ctx.fillText('RSRP (dBm)', pad.l, 12);
  }, [ues]);

  return <canvas ref={ref} width={440} height={160} style={{ width: '100%', display: 'block' }} />;
}

function CqiChart({ gnbs }) {
  const colors = [C.cyan, C.red, C.green, C.yellow];

  const ref = useCanvas((ctx, W, H) => {
    const pad = { l: 40, r: 10, t: 20, b: 30 };
    const cW = W - pad.l - pad.r;
    const cH = H - pad.t - pad.b;

    const maxV = Math.max(1, ...gnbs?.flatMap((g) => g.cqiDist || []) || [1]);

    gnbs?.forEach((g, gi) => {
      if (!g.cqiDist?.some((v) => v > 0)) return;

      ctx.beginPath();
      g.cqiDist.forEach((v, i) => {
        const x = pad.l + (i / 14) * cW;
        const y = pad.t + cH - (v / maxV) * cH;
        i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      });
      ctx.strokeStyle = colors[gi % colors.length];
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.lineTo(pad.l + cW, pad.t + cH);
      ctx.lineTo(pad.l, pad.t + cH);
      ctx.closePath();
      ctx.fillStyle = colors[gi % colors.length] + '15';
      ctx.fill();
    });

    [1, 5, 9, 13, 15].forEach((i) => {
      const x = pad.l + ((i - 1) / 14) * cW;
      ctx.fillStyle = C.t2;
      ctx.font = '8px IBM Plex Mono';
      ctx.fillText(String(i), x - 3, H - 4);
    });

    ctx.fillStyle = C.t2;
    ctx.font = '9px IBM Plex Mono';
    ctx.fillText('CQI (1–15)', pad.l, 12);
  }, [gnbs]);

  return <canvas ref={ref} width={440} height={160} style={{ width: '100%', display: 'block' }} />;
}

// ====================== Panel ======================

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
          fontFamily: 'IBM Plex Mono',
          fontSize: 9,
          letterSpacing: '1.5px',
          color: C.t2,
          textTransform: 'uppercase',
          marginBottom: 12
        }}
      >
        {title}
      </div>
      {children}
    </div>
  );
}

const g4 = {
  display: 'grid',
  gridTemplateColumns: 'repeat(4, 1fr)',
  gap: 12,
  marginBottom: 14
};