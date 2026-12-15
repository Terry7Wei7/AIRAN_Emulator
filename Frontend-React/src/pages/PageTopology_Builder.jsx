//import { useState, useCallback, useRef, useEffect, useMemo } from "react";
import React, { useState, useEffect } from 'react';
import useOranStore from '../hooks/useOranStore';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from "recharts";

const COLORS = {
  bg: "#0a0e1a",
  surface: "#111827",
  card: "#1a2235",
  border: "#2a3a55",
  accent: "#00d4ff",
  accent2: "#7c3aed",
  accent3: "#10b981",
  warn: "#f59e0b",
  text: "#e2e8f0",
  muted: "#64748b",
  ru: "#00d4ff",
  ue: "#10b981",
  link: "#7c3aed",
};
// 1. 頻率與 SCS 混合下拉選項
const freqScsOptions = [
  { value: "FR1_15", label: "FR1 (Sub-6) | μ: 0 (15 kHz)" },
  { value: "FR1_30", label: "FR1 (Sub-6) | μ: 1 (30 kHz)" },
  { value: "FR1_60", label: "FR1 (Sub-6) | μ: 2 (60 kHz)" },
  { value: "FR2_60", label: "FR2 (mmWave) | μ: 2 (60 kHz)" },
  { value: "FR2_120", label: "FR2 (mmWave) | μ: 3 (120 kHz)" },
];

// 2. 依據 FR 與 μ 映射合法的 3GPP 38.104 通道頻寬與其對應的最理想最大 PRB 數量
const THREEGPP_BW_MAP = {
  FR1_15: [
    { value: "5 MHz", label: "5 MHz (PRB: 25)", prb: 25 },
    { value: "10 MHz", label: "10 MHz (PRB: 52)", prb: 52 },
    { value: "15 MHz", label: "15 MHz (PRB: 79)", prb: 79 },
    { value: "20 MHz", label: "20 MHz (PRB: 106)", prb: 106 },
    { value: "25 MHz", label: "25 MHz (PRB: 133)", prb: 133 },
    { value: "30 MHz", label: "30 MHz (PRB: 160)", prb: 160 },
    { value: "35 MHz", label: "35 MHz (PRB: 188)", prb: 188 },
    { value: "40 MHz", label: "40 MHz (PRB: 216)", prb: 216 },
    { value: "45 MHz", label: "45 MHz (PRB: 242)", prb: 242 },
    { value: "50 MHz", label: "50 MHz (PRB: 270)", prb: 270 },
  ],
  FR1_30: [
    { value: "5 MHz", label: "5 MHz (PRB: 11)", prb: 11 },
    { value: "10 MHz", label: "10 MHz (PRB: 24)", prb: 24 },
    { value: "15 MHz", label: "15 MHz (PRB: 38)", prb: 38 },
    { value: "20 MHz", label: "20 MHz (PRB: 51)", prb: 51 },
    { value: "25 MHz", label: "25 MHz (PRB: 65)", prb: 65 },
    { value: "30 MHz", label: "30 MHz (PRB: 78)", prb: 78 },
    { value: "35 MHz", label: "35 MHz (PRB: 92)", prb: 92 },
    { value: "40 MHz", label: "40 MHz (PRB: 106)", prb: 106 },
    { value: "45 MHz", label: "45 MHz (PRB: 119)", prb: 119 },
    { value: "50 MHz", label: "50 MHz (PRB: 133)", prb: 133 },
    { value: "60 MHz", label: "60 MHz (PRB: 162)", prb: 162 },
    { value: "70 MHz", label: "70 MHz (PRB: 189)", prb: 189 },
    { value: "80 MHz", label: "80 MHz (PRB: 217)", prb: 217 },
    { value: "90 MHz", label: "90 MHz (PRB: 245)", prb: 245 },
    { value: "100 MHz", label: "100 MHz (PRB: 273)", prb: 273 },
  ],
  FR1_60: [
    { value: "10 MHz", label: "10 MHz (PRB: 11)", prb: 11 },
    { value: "15 MHz", label: "15 MHz (PRB: 18)", prb: 18 },
    { value: "20 MHz", label: "20 MHz (PRB: 24)", prb: 24 },
    { value: "25 MHz", label: "25 MHz (PRB: 31)", prb: 31 },
    { value: "30 MHz", label: "30 MHz (PRB: 38)", prb: 38 },
    { value: "40 MHz", label: "40 MHz (PRB: 51)", prb: 51 },
    { value: "45 MHz", label: "45 MHz (PRB: 58)", prb: 58 },
    { value: "50 MHz", label: "50 MHz (PRB: 65)", prb: 65 },
    { value: "60 MHz", label: "60 MHz (PRB: 79)", prb: 79 },
    { value: "70 MHz", label: "70 MHz (PRB: 93)", prb: 93 },
    { value: "80 MHz", label: "80 MHz (PRB: 107)", prb: 107 },
    { value: "90 MHz", label: "90 MHz (PRB: 121)", prb: 121 },
    { value: "100 MHz", label: "100 MHz (PRB: 135)", prb: 135 },
  ],
  FR2_60: [
    { value: "50 MHz", label: "50 MHz (PRB: 66)", prb: 66 },
    { value: "100 MHz", label: "100 MHz (PRB: 132)", prb: 132 },
    { value: "200 MHz", label: "200 MHz (PRB: 264)", prb: 264 },
  ],
  FR2_120: [
    { value: "50 MHz", label: "50 MHz (PRB: 32)", prb: 32 },
    { value: "100 MHz", label: "100 MHz (PRB: 66)", prb: 66 },
    { value: "200 MHz", label: "200 MHz (PRB: 132)", prb: 132 },
    { value: "400 MHz", label: "400 MHz (PRB: 264)", prb: 264 },
  ],
};

function Tag({ children, color = COLORS.accent }) {
  return (
    <span style={{
      background: color + "22", color, border: `1px solid ${color}44`,
      borderRadius: 4, padding: "1px 8px", fontSize: 11, fontFamily: "monospace",
      letterSpacing: "0.04em",
    }}>{children}</span>
  );
}

function Section({ title, badge, children }) {
  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <div style={{ width: 3, height: 16, background: COLORS.accent, borderRadius: 2 }} />
        <span style={{ color: COLORS.text, fontWeight: 600, fontSize: 13, letterSpacing: "0.06em", textTransform: "uppercase" }}>{title}</span>
        {badge && <Tag>{badge}</Tag>}
      </div>
      {children}
    </div>
  );
}

function Field({ label, value, onChange, type = "text", min, max, step, unit, options, readOnly }) {
  const inputStyle = {
    background: COLORS.bg, border: `1px solid ${COLORS.border}`,
    borderRadius: 6, color: COLORS.text, padding: "5px 10px",
    fontSize: 12, outline: "none", width: "100%", fontFamily: "monospace",
    opacity: readOnly ? 0.5 : 1,
  };
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ color: COLORS.muted, fontSize: 11, marginBottom: 3, letterSpacing: "0.04em" }}>{label}</div>
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        {options ? (
          <select value={value} onChange={e => onChange(e.target.value)} style={inputStyle} disabled={readOnly}>
            {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        ) : (
          <input type={type} value={value} onChange={e => onChange(type === "number" ? parseFloat(e.target.value) : e.target.value)}
            min={min} max={max} step={step} style={inputStyle} readOnly={readOnly} />
        )}
        {unit && <span style={{ color: COLORS.muted, fontSize: 11, whiteSpace: "nowrap" }}>{unit}</span>}
      </div>
    </div>
  );
}


function TopoCanvas({ rus, ues, areaW, areaH,area_w = areaW,area_h = areaH, onClickCanvas, selectedId, onSelect, tooltip, setTooltip, walls = [], setWalls, addMode }) {
  const CANVAS_W = 1680, CANVAS_H = 1040;
  const px = x => (x / areaW) * CANVAS_W;
  const py = y => (y / areaH) * CANVAS_H;

  const [isDrawingWall, setIsDrawingWall] = useState(false);
  const [wallStart, setWallStart] = useState(null);
  const [mousePos, setMousePos] = useState(null);

  // 線段交集演算法 (用於判斷是否穿牆)
  const lineIntersects = (a, b, c, d, p, q, r, s) => {
    let det, gamma, lambda;
    det = (c - a) * (s - q) - (r - p) * (d - b);
    if (det === 0) return false;
    lambda = ((s - q) * (r - a) + (p - r) * (s - b)) / det;
    gamma = ((b - d) * (r - a) + (c - a) * (s - b)) / det;
    return (0 < lambda && lambda < 1) && (0 < gamma && gamma < 1);
  };
  const countWallIntersections = (ue, ru) => {
    let count = 0;
    if (walls) {
      for (let wall of walls) {
        if (lineIntersects(ue.x, ue.y, ru.x, ru.y, wall.x1, wall.y1, wall.x2, wall.y2)) count++;
      }
    }
    return count;
  };

  const closestRU = (ue) => {
    let best = null, bestDist = Infinity;
    rus.forEach(ru => {
      const d = Math.hypot(ru.x - ue.x, ru.y - ue.y);
      if (d < bestDist) { bestDist = d; best = ru; }
    });
    return best;
  };
  // 計算 1 公尺對應多少像素 (假設畫布寬度為 1680px)
  const pxPerMeter = 1680 / area_w; 

  // 讓網格一格剛好代表 1 公尺 (或乘 2/5 代表 2公尺/5公尺)
  const gridSizePx = pxPerMeter * 1; // 1公尺一格

  const WALL_TYPES = {
    GLASS: { name: "玻璃/窗戶", loss: 3, color: "#38bdf8" },
    WOOD: { name: "木門/輕隔間", loss: 5, color: "#fbbf24" },
    BRICK: { name: "磚牆", loss: 8, color: "#f97316" },
    CONCRETE: { name: "鋼筋水泥牆", loss: 12, color: "#ef4444" },
  };
  // 牆壁資料範例 (座標轉換為相對公尺 m)
  // walls: [{ id: 'w1', x1: 5, y1: 5, x2: 20, y2: 5, type: 'CONCRETE', loss: 12 }]
  return (
    <div style={{ 
      position: "relative", 
      width: CANVAS_W, 
      height: CANVAS_H,
      background: COLORS.bg, 
      border: `1px solid ${COLORS.border}`,
      borderRadius: 10, 
      overflow: "visible", 
      cursor: addMode === "wall" ? "crosshair" : "default", 
      //cursor: "crosshair", 
      //cursor: "default", 
      flexShrink: 0 
    }}
      onMouseDown={e => {
        if (addMode !== "wall") return;
        const rect = e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / CANVAS_W) * areaW;
        const y = ((e.clientY - rect.top) / CANVAS_H) * areaH;
        setIsDrawingWall(true);
        setWallStart({ x, y });
      }}
      onMouseMove={e => {
        if (!isDrawingWall) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / CANVAS_W) * areaW;
        const y = ((e.clientY - rect.top) / CANVAS_H) * areaH;
        setMousePos({ x, y });
      }}
      onMouseUp={e => {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / CANVAS_W) * areaW;
        const y = ((e.clientY - rect.top) / CANVAS_H) * areaH;
        
        if (addMode === "wall" && isDrawingWall && wallStart) {
          setWalls([...walls, { x1: wallStart.x, y1: wallStart.y, x2: x, y2: y }]);
          setIsDrawingWall(false);
          setWallStart(null);
          setMousePos(null);
        } else if (addMode === "ru" || addMode === "ue") {
          onClickCanvas(x, y);
        }
      }}>
      {/* onClick={e => {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = ((e.clientX - rect.left) / CANVAS_W) * areaW;
        const y = ((e.clientY - rect.top) / CANVAS_H) * areaH;
        onClickCanvas(x, y);
      }}
      */}

      {/* ==================== SVG 畫布 ==================== */}
      <svg style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "auto" }}>
        <defs>
          <pattern id="grid" width={gridSizePx} height={gridSizePx} patternUnits="userSpaceOnUse">
            <path d={`M ${gridSizePx} 0 L 0 0 0 ${gridSizePx}`} fill="none" stroke={COLORS.border} strokeWidth="0.5" opacity="0.4" />
          </pattern>
          {/*<pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke={COLORS.border} strokeWidth="0.5" opacity="0.4" />
          </pattern>*/}
        </defs>
        <rect width="100%" height="100%" fill="url(#grid)" />

        {/* 畫牆壁 */}
        {walls && walls.map((w, i) => (
          <line key={`wall-${i}`} x1={px(w.x1)} y1={py(w.y1)} x2={px(w.x2)} y2={py(w.y2)}
            stroke="#334155" strokeWidth="4" strokeLinecap="round" />
        ))}

        {/* 畫預覽牆壁 */}
        {isDrawingWall && wallStart && mousePos && (
          <line x1={px(wallStart.x)} y1={py(wallStart.y)} x2={px(mousePos.x)} y2={py(mousePos.y)}
            stroke="#94a3b8" strokeWidth="4" strokeLinecap="round" strokeDasharray="5 5" />
        )}

        {/* Links - 彩色連線 */}
        {ues.map(ue => {
          const isSelected = selectedId === ue.id;
          
          if (!ue.cell_measurements || !isSelected) {
            const ru = closestRU(ue);
            if (!ru) return null;
            // 💡 判斷 LOS/NLOS 並改變預設連線顏色
            const wallCount = countWallIntersections(ue, ru);
            const isLOS = wallCount === 0;
            const strokeColor = isLOS ? '#10b981' : '#ef4444'; // 綠色LOS, 紅色NLOS
            const dasharray = isLOS ? "none" : "5 5";
            return (
              <line 
                key={`link-default-${ue.id}`}
                x1={px(ue.x)} y1={py(ue.y)} x2={px(ru.x)} y2={py(ru.y)}
                stroke={strokeColor} strokeWidth={isLOS ? "1.5" : "1"} opacity={isLOS ? "0.6" : "0.8"} strokeDasharray={dasharray} 
              />
            );
          }

          const serving = ue.cell_measurements.find(c => c.serving);
          const neighbors = ue.cell_measurements
            .filter(c => c.neighbor)
            .sort((a, b) => b.rsrp_dbm - a.rsrp_dbm);
          
          const bestNeighbor1 = neighbors[0];
          const bestNeighbor2 = neighbors[1];

          return ue.cell_measurements.map(cell => {
            const targetRu = rus.find(r => r.id === cell.ru_id);
            if (!targetRu) return null;

            let strokeColor = COLORS.border;
            let strokeWidth = 0.7;
            let opacity = 0.3;
            let dasharray = "5 3";

            if (cell.serving) {
              strokeColor = "#10b981";
              strokeWidth = 2.5;
              opacity = 0.9;
              dasharray = "none";
            } else if (bestNeighbor1 && cell.ru_id === bestNeighbor1.ru_id) {
              strokeColor = "#f59e0b";
              strokeWidth = 1.8;
              opacity = 0.8;
              dasharray = "2 2";
            } else if (bestNeighbor2 && cell.ru_id === bestNeighbor2.ru_id) {
              strokeColor = "#7c3aed";
              strokeWidth = 1.5;
              opacity = 0.75;
              dasharray = "3 2";
            } else {
              strokeColor = COLORS.muted;
              strokeWidth = 0.8;
              opacity = 0.4;
            }

            return (
              <line 
                key={`link-${ue.id}-${cell.ru_id}`}
                x1={px(ue.x)} y1={py(ue.y)} x2={px(targetRu.x)} y2={py(targetRu.y)}
                stroke={strokeColor} strokeWidth={strokeWidth} opacity={opacity} strokeDasharray={dasharray}
              />
            );
          });
        })}

        {/* Coverage circles, RUs, UEs ... 保持不變   pointerEvents="none" */}
        {rus.map(ru => (
          <circle key={`cov-${ru.id}`}  pointerEvents="none" cx={px(ru.x)} cy={py(ru.y)} r={Math.min(CANVAS_W, CANVAS_H) * 0.18}
            fill={COLORS.ru + "08"} stroke={COLORS.ru + "22"} strokeWidth="1" />
        ))} 

        {rus.map(ru => (
          <g key={ru.id} onClick={e => { e.stopPropagation(); onSelect(ru.id); }}>
            <polygon points={`${px(ru.x)},${py(ru.y) - 12} ${px(ru.x) - 8},${py(ru.y) + 6} ${px(ru.x) + 8},${py(ru.y) + 6}`}
              fill={selectedId === ru.id ? COLORS.ru : COLORS.ru + "cc"} stroke={COLORS.ru} strokeWidth={selectedId === ru.id ? 2 : 1}
              style={{ cursor: "pointer", filter: selectedId === ru.id ? `drop-shadow(0 0 6px ${COLORS.ru})` : "none" }} />
            <text x={px(ru.x)} y={py(ru.y) + 20} textAnchor="middle" fill={COLORS.ru} fontSize="9" fontFamily="monospace" fontWeight="600">{ru.id}</text>
          </g>
        ))}

        {ues.map(ue => (
          <g key={ue.id} 
            //onClick={e => { 
            onMouseEnter={e => { 
              e.stopPropagation(); 
              onSelect(ue.id);
              console.log("✅ Tooltip 觸發！UE =", ue.id);   // ← 除錯用
              setTooltip({
                ue: ue,
                x: px(ue.x) + 30,
                y: py(ue.y) - 80
              });
            }}
            onMouseLeave={() => setTooltip(null)}
          >
            <circle cx={px(ue.x)} cy={py(ue.y)} r={selectedId === ue.id ? 7 : 5}
              fill={selectedId === ue.id ? COLORS.ue : COLORS.ue + "cc"}
              stroke={COLORS.ue} strokeWidth={selectedId === ue.id ? 2 : 1}
              style={{ cursor: "pointer" }} />
            <text x={px(ue.x)} y={py(ue.y) + 16} textAnchor="middle"
              fill={COLORS.ue} fontSize="8" fontFamily="monospace">{ue.id}</text>
          </g>
        ))}

        <text x="6" y={CANVAS_H - 6} fill={COLORS.muted} fontSize="9" fontFamily="monospace">
          {areaW}m × {areaH}m
        </text>
      </svg>

      {/* ==================== Tooltip (移到這裡！) ==================== */}
    {/*   {tooltip && tooltip.ue && (*/}
      {tooltip?.ue && (
        <div style={{
          position: "absolute",
          left: tooltip.x,
          top: tooltip.y,
          background: "#ffffff",
          color: "#111827",
          border: "1px solid #ddd",
          borderRadius: 8,
          padding: "12px 14px",
          fontSize: 12.5,
          boxShadow: "0 10px 25px rgba(0,0,0,0.4)",
          pointerEvents: "none",
          zIndex: 100,
          minWidth: "260px",
          lineHeight: 1.65
        }}>
          {/* ... Tooltip 內容保持不變 ... */}
          <div style={{ fontWeight: 700, marginBottom: 10, color: COLORS.ue, fontSize: 14 }}>
            {tooltip.ue?.id}
          </div>

          {tooltip.ue?.dlThroughput !== undefined ? (
            <>
              <div><b>Serving:</b> {tooltip.ue.servingRuId || '-'}</div>
              <div><b>DL Throughput:</b> <span style={{color: "#10b981"}}>{tooltip.ue?.dlThroughput?.toFixed(1)} Mbps</span></div>
              <div><b>UL Throughput:</b> <span style={{color: "#10b981"}}>{tooltip.ue?.ulThroughput?.toFixed(1)} Mbps</span></div>
              <div><b>DL RB 利用率:</b> <span style={{color: "#f59e0b"}}>{tooltip.ue?.rbUtilDl?.toFixed(1)}%</span> ({tooltip.ue?.rbWidth} RB)</div>
              <div><b>UL RB 利用率:</b> <span style={{color: "#f59e0b"}}>{tooltip.ue?.rbUtilUl?.toFixed(1)}%</span></div>
            </>
          ) : (
            <div style={{color: "#666"}}>尚未取得性能指標</div>
          )}
        </div>
      )}
    </div>
  );
}

export default function TopologyBuilder({ wsRuUpdate }) {
  // 💡 取得 Zustand 全域狀態 (用來把算好的干擾資料傳給其他分頁組件)
  const setSimulatedData = useOranStore((state) => state.setSimulatedData);

  const [scene, setScene] = useState({
    label: "自訂",
    icon: "⚙️",
    area_w: 100, 
    area_h: 60,
    freq_scs_config: "FR1_30", // 👈 將頻率範圍(FR)與SCS混合管理
    bandwidth: "100 MHz",     // 👈 對應 3GPP_BW_MAP 內的 value
    freq: "3.5 GHz", 
    tdd_pattern: "DDDSU",
    tx_power: 23,
    scs_khz: 30,
    mimo_dl: 4,
    mimo_ul: 2,
    modulation: "256QAM",     // 👈 新增：預設最佳調變
    ca_count: 1,              // 👈 新增：預設單載波
    scaling_factor: 1.0       // 👈 新增：預設不縮放
  });
  const [rus, setRus] = useState([]);
  const [ues, setUes] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [selectedSceneName, setSelectedSceneName] = useState("");
  const [selectedSceneId, setSelectedSceneId] = useState(null);
  const [sceneName, setSceneName] = useState("");
  const [addMode, setAddMode] = useState(null); // "ru" | "ue" | "wall" | null
  const [walls, setWalls] = useState([]); // 💡 新增：儲存牆壁資料

  const [activeTab, setActiveTab] = useState("list"); // "list" | "detail" | "output"
  const [exported, setExported] = useState(null);

  // ============================
  // Scenario Management
  // ============================

  const [simulationTime, setSimulationTime] = useState(300); // 秒
  const [currentTime, setCurrentTime] = useState(0);
  const [isRunning, setIsRunning] = useState(false);

  // UE數量曲線
  const [ueTimeline, setUeTimeline] = useState([
    { t: 0, count: 20 },
    { t: 60, count: 50 },
    { t: 120, count: 80 },
    { t: 180, count: 40 },
    { t: 240, count: 60 },
    { t: 300, count: 30 },
  ]);

  // Mobility
  const [mobilitySpeed, setMobilitySpeed] = useState(3);

  // A3 Handover
  const [a3Offset, setA3Offset] = useState(3);
  const [timeToTrigger, setTimeToTrigger] = useState(160);

  // Handover History
  const [handoverEvents, setHandoverEvents] = useState([]);
  // ==================== ======================== ====================
  const [isLoading, setIsLoading] = useState(false); // 💡 新增 API 請求的 Loading 狀態
  // ==================== 新增 Tooltip State ====================
  const [tooltip, setTooltip] = useState(null);
  // =========================================================
  const selectedRU = rus?.find(r => r.id === selectedId);
  const selectedUE = ues?.find(u => u.id === selectedId);
  // ==================== 新增 儲存場景 ====================
  const [savedScenes, setSavedScenes] = useState([]); // 已儲存的場景列表     // 新增場景名稱輸入
  // =========================================================
  // ② 新增：監聽 wsRuUpdate prop 變化，自動更新 RU
  useEffect(() => {
    if (!wsRuUpdate?.ruId) return;

    // camelCase → RU state 欄位名稱對應表
    const fieldMap = {
      tddPattern  : "tdd_pattern",
      txPowerDbm  : "tx_power",
      bandwidthMhz: "bandwidth_mhz",
      scsKhz      : "scs_khz",
      arfcn       : "arfcn",
      pci         : "pci",
      plmn        : "plmn",
    };

    const updates = {};
    Object.entries(wsRuUpdate).forEach(([key, val]) => {
      const mapped = fieldMap[key];
      if (mapped && val !== undefined && val !== null) {
        updates[mapped] = val;
      }
    });

    if (Object.keys(updates).length === 0) return;

    setRus(prev => prev.map(ru =>
      ru.id === wsRuUpdate.ruId ? { ...ru, ...updates } : ru
    ));

    console.log(`✅ RU ${wsRuUpdate.ruId} 已套用 WS 更新:`, updates);
  }, [wsRuUpdate]);  // wsRuUpdate 變化時觸發

  const handleCanvasClick = (x, y) => {
    if (!addMode) return;
    const fx = Math.round(x * 10) / 10;
    const fy = Math.round(y * 10) / 10;
    if (addMode === "ru") {
      const id = `RU${rus.length + 1}`;
      setRus(prev => [...prev, { id, x: fx, y: fy, height: 5, azimuth: 0, tilt: 6, ant_gain: 10, arfcn: 620000, pci: rus.length + 1,plmn: "46692",tx_power: scene.tx_power,bandwidth_mhz: 100,scs_khz: 30,tdd_pattern: scene.tdd_pattern }]);
      setSelectedId(id);
    } else {
      const id = `UE${ues.length + 1}`;
      setUes(prev => [...prev, { id, x: fx, y: fy, speed: 0, dl_demand: 100, ul_demand: 10 }]);
      setSelectedId(id);
    }
    setAddMode(null);
  };

  const deleteSelected = () => {
    if (selectedRU) setRus(p => p.filter(r => r.id !== selectedId));
    if (selectedUE) setUes(p => p.filter(u => u.id !== selectedId));
    setSelectedId(null);
  };

  const updateRU = (field, val) => setRus(p => p.map(r => r.id === selectedId ? { ...r, [field]: val } : r));
  const updateUE = (field, val) => setUes(p => p.map(u => u.id === selectedId ? { ...u, [field]: val } : u));
  // ==================== 3GPP 理論峰值計算 ====================
  const calculatePeakThroughput = () => {
    const configKey = scene.freq_scs_config || "FR1_30";
    const currentBw = scene.bandwidth || "100 MHz";

    let scs = 30;
    if (configKey === "FR1_15") scs = 15;
    if (configKey === "FR1_60" || configKey === "FR2_60") scs = 60;
    if (configKey === "FR2_120") scs = 120;

    const availableBws = THREEGPP_BW_MAP[configKey] || [];
    const matchedBw = availableBws.find(b => b.value === currentBw) || availableBws[availableBws.length - 1];
    const prbCount = matchedBw ? matchedBw.prb : 273;

    const mu = scs === 15 ? 0 : scs === 30 ? 1 : scs === 60 ? 2 : 3;
    const tsMu = 1e-3 / (14 * Math.pow(2, mu));

    const f = parseFloat(scene.scaling_factor) || 1.0;
    const J = parseInt(scene.ca_count) || 1;

    // 💡 根據選擇的調變，動態對應 3GPP 標準的典型 MCS 與精確 Code Rate
    let qm = 8;
    let codeRate = 948 / 1024;
    let displayMcs = "28 (預設最佳)";

    if (scene.modulation === "QPSK") {
      qm = 2;
      codeRate = 679 / 1024;  // 3GPP MCS 9 對應之 Code Rate
      displayMcs = "9 (QPSK 最高效率)";
    } else if (scene.modulation === "16QAM") {
      qm = 4;
      codeRate = 616 / 1024;  // 3GPP MCS 16 對應之 Code Rate
      displayMcs = "16 (16QAM 最高效率)";
    } else if (scene.modulation === "64QAM") {
      qm = 6;
      codeRate = 926 / 1024;  // 3GPP MCS 22 對應之 Code Rate
      displayMcs = "22 (64QAM 最高效率)";
    } else {
      qm = 8;
      codeRate = 948 / 1024;  // 3GPP MCS 28 對應之 Code Rate
      displayMcs = "28 (256QAM 最高效率)";
    }

    const dlOverhead = configKey.startsWith("FR1") ? 0.14 : 0.18;
    const ulOverhead = configKey.startsWith("FR1") ? 0.08 : 0.10;

    const tdd = scene.tdd_pattern || "DDDSU";
    const dCount = (tdd.match(/D/g) || []).length;
    const sCount = (tdd.match(/S/g) || []).length;
    const uCount = (tdd.match(/U/g) || []).length;
    const totalSym = tdd.length || 1;
    
    const tddDlRatio = (dCount + sCount * 0.7) / totalSym;
    const tddUlRatio = (uCount + sCount * 0.3) / totalSym;

    const calcRate = (mimo, overhead, ratio) => {
      const rateBps = J * f * mimo * qm * codeRate * ((prbCount * 12) / tsMu) * (1 - overhead);
      return (rateBps * 1e-6 * ratio).toFixed(1);
    };

    return {
      dl: calcRate(scene.mimo_dl || 4, dlOverhead, tddDlRatio),
      ul: calcRate(scene.mimo_ul || 2, ulOverhead, tddUlRatio),
      currentPrb: prbCount,
      mcs: displayMcs,                    // 👈 回傳 MCS 資訊供 UI 渲染
      efficiency: ((qm * codeRate)).toFixed(2) // 光譜效率 Bits/Symbol
    };
  };

  const peakRates = calculatePeakThroughput();

  // [修正6] buildTopologyJson：補上後端需要的所有 meta 欄位
  const buildTopologyJson = () => {
    // 從 freq_scs_config 解析 scs_khz
    const scsMap = { FR1_15: 15, FR1_30: 30, FR1_60: 60, FR2_60: 60, FR2_120: 120 };
    const scsKhz = scsMap[scene.freq_scs_config] || 30;
    // 從 modulation 轉 mcs_index（與後端 getMcsIndex 對齊）
    const mcsMap = { QPSK: 9, "16QAM": 16, "64QAM": 22, "256QAM": 28 };
    const mcsIndex = mcsMap[scene.modulation] ?? 28;
    // 💡 取得真正的場景名稱 (優先順序: sceneName 狀態 > scene.name > scene.label)
    const currentSceneName = sceneName || scene.name || scene.label || "default";
    return {
      // 💡 1. 於最外層帶入場景名稱，方便後端 DTO / Map 直接抓取
      scene_name: currentSceneName,
      meta: {
        generated_at: new Date().toISOString(),
        scene_name: currentSceneName, // 💡 2. meta 內也補上 scene_name
        scenario: scene.label,
        environment: scene.env,
        area: { width_m: scene.area_w, height_m: scene.area_h },
        carrier: {
          frequency: scene.freq,
          bandwidth: scene.bandwidth,
          tdd_pattern: scene.tdd_pattern,
          scs_khz: scsKhz,
        },
        // 後端計算 Throughput 需要的參數（[修正6]）
        freq_scs_config: scene.freq_scs_config,
        mimo_layers_dl: scene.mimo_dl || 4,
        mimo_layers_ul: scene.mimo_ul || 2,
        modulation: scene.modulation || "256QAM",
        mcs_index: mcsIndex,
        ca_count: parseInt(scene.ca_count) || 1,
        scaling_factor: parseFloat(scene.scaling_factor) || 1.0,
        tx_power_dbm: scene.tx_power,
      },
      ru_list: rus.map(ru => ({
        ru_id: ru.id,
        position: { x_m: ru.x, y_m: ru.y, height_m: ru.height },
        antenna: { azimuth_deg: ru.azimuth, tilt_deg: ru.tilt, gain_dbi: ru.ant_gain },
        arfcn: ru.arfcn,
        pci: ru.pci,
        plmn: ru.plmn,
        tx_power_dbm: ru.tx_power,
        bandwidth_mhz: ru.bandwidth_mhz,
        scs_khz: ru.scs_khz,
        tdd_pattern: ru.tdd_pattern,
      })),
      ue_list: ues.map(ue => ({
        ue_id: ue.id,
        position: { x_m: ue.x, y_m: ue.y },
        mobility: { speed_kmh: ue.speed },
        traffic: { dl_demand_mbps: ue.dl_demand, ul_demand_mbps: ue.ul_demand },
      })),
      topology: {
        n_ru: rus.length,
        n_ue: ues.length,
        walls: walls.map(w => ({ x1_m: w.x1, y1_m: w.y1, x2_m: w.x2, y2_m: w.y2 })), // 💡 將牆壁資料輸出至後端
        edge_list: ues.map(ue => {
          const ru = rus.reduce((best, r) =>
            Math.hypot(r.x - ue.x, r.y - ue.y) < Math.hypot(best.x - ue.x, best.y - ue.y) ? r : best, rus[0]);
          return { ue: ue.id, serving_ru: ru?.id };
        }),
      },
    };
  };
  const startSimulation = () => {

    // 重置模擬時間
    setCurrentTime(0);

    // 清空歷史換手紀錄
    setHandoverEvents([]);
    //----------------------------------
    // t=0 的 UE 數量
    //----------------------------------

    const initialUECount =
      ueTimeline[0]?.count || 0;

    const newUEs =
      generateRandomUEs(initialUECount);

    setUes(newUEs);
    // 初始化所有 UE 的 Serving Cell
    //setUes(prev =>
      //prev.map(ue => {

        //const serving = findServingCell(ue);

        //return {
          //...ue,
          //servingCell: serving.serving?.id || null,
          //servingRsrp: serving.rsrp
        //};

      //})
    //);

    // 啟動模擬
    setIsRunning(true);

  };
  const stopSimulation = () => {

    setIsRunning(false);

  };
  const generateRandomUEs = (count) => {

    return Array.from({ length: count }, (_, idx) => ({

      id: `UE${idx + 1}`,

      x: Math.random() * scene.area_w,

      y: Math.random() * scene.area_h,

      speed: mobilitySpeed,

      dl_demand: 100,

      ul_demand: 20,

      service_type: "eMBB"

    }));

  };



  const moveUEs = () => {

    setUes(prev =>

      prev.map(ue => {

        const angle =
          Math.random() * Math.PI * 2;

        return {

          ...ue,

          x: Math.max(
            0,
            Math.min(
              scene.area_w,
              ue.x +
              Math.cos(angle)
              * mobilitySpeed
            )
          ),

          y: Math.max(
            0,
            Math.min(
              scene.area_h,
              ue.y +
              Math.sin(angle)
              * mobilitySpeed
            )
          )

        };

      })

    );

  };
  useEffect(() => {

    if (!isRunning) return;

    const timer = setInterval(() => {

      setCurrentTime(prev => {

        const nextTime = prev + 1;

        updateUEPopulation(nextTime);

        return nextTime;

      });

      moveUEs();

    }, 1000);

    return () => clearInterval(timer);

  }, [isRunning,mobilitySpeed]);
  
  const updateUEPopulation = (timeSec) => {

    let targetCount = ueTimeline[0].count;

    for (let i = 0; i < ueTimeline.length; i++) {

      if (timeSec >= ueTimeline[i].t) {

        targetCount = ueTimeline[i].count;

      }

    }

    setUes(prev => {

      //---------------------------------
      // 增加 UE
      //---------------------------------

      if (prev.length < targetCount) {

        const addCount =
          targetCount - prev.length;

        const newUEs =
          generateRandomUEs(addCount);

        return [
          ...prev,
          ...newUEs.map((u, idx) => ({
            ...u,
            id: `UE${prev.length + idx + 1}`
          }))
        ];

      }

      //---------------------------------
      // 減少 UE
      //---------------------------------

      if (prev.length > targetCount) {

        return prev.slice(0, targetCount);

      }

      return prev;

    });

  };


  function findServingCell(ue){

    let best=null;

    let bestRsrp=-999;

    rus.forEach(ru=>{

      const d=
        Math.hypot(
          ru.x-ue.x,
          ru.y-ue.y
        );

      const rsrp=
        scene.tx_power
        - 30
        - 20*Math.log10(d+1);

      if(rsrp>bestRsrp){

        bestRsrp=rsrp;

        best=ru;

      }

    });

    return {
      serving:best,
      rsrp:bestRsrp
    };
  }
  
  const exportTopology = () => {
    const output = buildTopologyJson();
    // 轉成美觀的 JSON 字串
    const jsonString = JSON.stringify(output, null, 2);
    // 產生當前時間作為檔名
    const now = new Date();
    const timestamp = now.getFullYear() + '-' +
                      String(now.getMonth() + 1).padStart(2, '0') + '-' +
                      String(now.getDate()).padStart(2, '0') + '_' +
                      String(now.getHours()).padStart(2, '0') + '-' +
                      String(now.getMinutes()).padStart(2, '0') + '-' +
                      String(now.getSeconds()).padStart(2, '0');
    const fileName = `topology_${timestamp}.json`;
    // 建立 Blob 並觸發下載
    const blob = new Blob([JSON.stringify(output, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
      // 同時更新畫面上的預覽
    setExported(jsonString);
    setActiveTab("output");
    console.log(`✅ 已下載: ${fileName}`);
  };




  // 接收 xApp 透過後端推送的 RU 更新
  const updateRuFromExternal = (ruId, updates) => {
    setRus(prev => prev.map(ru => {
      if (ru.id === ruId) {
        const newRu = { ...ru, ...updates };
        // 如果目前正在編輯這個 RU，也同步更新 selectedRU
        if (selectedId === ruId) {
          // 可觸發重新渲染
        }
        return newRu;
      }
      return ru;
    }));
  };



  //=================================================== 場景儲存與載入功能 ===================================================
  // 載入已儲存的場景
  useEffect(() => {
    //const saved = localStorage.getItem('saved_scenes');
    //if (saved) {
      //setSavedScenes(JSON.parse(saved));
    //}
    loadSavedScenes();
  }, []);
  // 儲存當前場景到後端
  const saveCurrentScene = async () => {
    if (!sceneName.trim()) {
      alert("請輸入場景名稱");
      return;
    }

    const sceneData = {
      id: Date.now(),
      name: sceneName.trim(),
      scene: scene,
      rus: rus,
      ues: ues,
      savedAt: new Date().toISOString()
    };
    //const updatedScenes = [sceneData, ...savedScenes];
    //setSavedScenes(updatedScenes);
    //localStorage.setItem('saved_scenes', JSON.stringify(updatedScenes));

    //alert(`✅ 場景「${sceneName}」已儲存！`);
    //setSceneName("");
    const scenessave_apiUrl = '/api/scenes/save';
    try {
      const response = await fetch(scenessave_apiUrl, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'ngrok-skip-browser-warning': 'true', // 👈 2. 加上這行！防止 ngrok 免費版傳回 HTML 警告頁面導致 JSON 解析失敗
         },
        body: JSON.stringify(sceneData)
      });

      if (response.ok) {
        alert(`✅ 場景「${sceneName}」已儲存！`);
        setSceneName("");
        loadSavedScenes(); // 重新載入列表
      } else {
        alert("儲存失敗");
      }
    } catch (err) {
      console.error(err);
      alert("無法連線到後端");
    }
  };

  // 載入所有已儲存場景
  const loadSavedScenes = async () => {
    const sceneload_apiUrl = '/api/scenes';
    try {
      const res = await fetch(sceneload_apiUrl, {
        headers: {
          'ngrok-skip-browser-warning': 'true'
        }
      });
      if (!res.ok) {
        throw new Error(`HTTP 錯誤: ${res.status}`);
      }
      const data = await res.json();

      // 💡 2. 檢查回傳資料是否為陣列，若不是則設為 [] 或從屬性中提取
      if (Array.isArray(data)) {
        setSavedScenes(data);
      } else if (data && Array.isArray(data.scenes)) {
        // 如果後端回傳的是 { scenes: [...] } 格式
        setSavedScenes(data.scenes);
      } else {
        console.warn("後端回傳的場景資料格式不是陣列:", data);
        setSavedScenes([]);
      }
    } catch (err) {
      console.error("載入場景列表失敗:", err);
      setSavedScenes([]); // 出錯時保持為空陣列，防止 React 崩潰
    }
  };

  // 載入指定場景
  const loadScene = (savedScene) => {
    if (!savedScene) return;
    setSelectedSceneName(savedScene.name);
    console.log("載入場景", savedScene);


    const loadedScene = savedScene.sceneJson
      ? JSON.parse(savedScene.sceneJson)
      : {};


    const loadedRus = savedScene.rusJson
      ? JSON.parse(savedScene.rusJson)
      : [];


    const loadedUes = savedScene.uesJson
      ? JSON.parse(savedScene.uesJson)
      : [];


    console.log("解析後 scene", loadedScene);
    console.log("解析後 rus", loadedRus);
    console.log("解析後 ues", loadedUes);


    setScene(loadedScene);

    setRus([...loadedRus]);

    setUes([...loadedUes]);

    setSceneName(savedScene.name);
    setSelectedSceneId(savedScene.id);
    setSelectedId(null);
    setExported(null);


    alert(`已載入場景：${savedScene.name}`);
    //if (!savedScene) return;
    
    // 加上 || 預設值，如果資料庫的欄位是空的，就給空陣列或預設物件
    //setScene(savedScene.scene || { freq_scs_config: "FR1_30", bandwidth: "100 MHz" });
    //setRus(savedScene.rus ? [...savedScene.rus] : []);
    //setUes(savedScene.ues ? [...savedScene.ues] : []);
    
    //setSelectedId(null);
    //setExported(null);
    //alert(`已載入場景：${savedScene.name}`);
  };
  const handleCreateScene = ()=>{

      setSelectedSceneId(null);

      setSceneName("");

      setScene({
          label:"自訂",
          icon:"⚙️",
          area_w:100,
          area_h:60,
      });

      setRus([]);
      setUes([]);
      setWalls([]); // 建立新場景時清除牆壁
  };


  const saveScene = async ()=>{

      const payload = {

          id:selectedSceneId,

          name:sceneName,

          sceneJson:JSON.stringify(scene),

          rusJson:JSON.stringify(rus),

          uesJson:JSON.stringify(ues)
      };

      if(selectedSceneId){

          await fetch(
              `/api/scenes/${selectedSceneId}`,
              {
                  method:"PUT",
                  headers:{
                      "Content-Type":"application/json"
                  },
                  body:JSON.stringify(payload)
              }
          );

      }else{

          await fetch(
              `/api/scenes/save`,
              {
                  method:"POST",
                  headers:{
                      "Content-Type":"application/json"
                  },
                  body:JSON.stringify(payload)
              }
          );
      }

      loadSavedScenes();
  };
  const deleteScene = async ()=>{

      if(!selectedSceneId){

          alert("請先選擇場景");
          return;
      }

      if(
        !window.confirm(
            `確定刪除 ${sceneName} ?`
        )
      ){
        return;
      }

      await fetch(
          `/api/scenes/${selectedSceneId}`,
          {
              method:"DELETE"
          }
      );

      await loadSavedScenes();

      handleCreateScene();
  };


  // 💡 新增：向後端 API 請求干擾模擬計算的非同步函式
  const handleSimulateInterference = async () => {
    setIsLoading(true);
    const payload = buildTopologyJson();

    const apiUrl = '/api/topology/simulate';

    try {
      const response = await fetch(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'ngrok-skip-browser-warning': 'true', // 👈 2. 加上這行！防止 ngrok 免費版傳回 HTML 警告頁面導致 JSON 解析失敗
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error(`HTTP 錯誤！狀態碼: ${response.status}`);
      }

      const dataWithInterference = await response.json();
      console.log("🔥 成功拿到後端干擾計算資料 (RSRP/SINR):", dataWithInterference);

      // [修正7] 後端回傳 camelCase，前端 cell_measurements 需 snake_case
      // Spring Boot Jackson 預設輸出 camelCase（calculatedRsrp, dlThroughput...）
      // 這裡做一次 mapping 讓兩邊一致
      if (dataWithInterference.ueList || dataWithInterference.ue_list) {
        const ueListRaw = dataWithInterference?.ueList || dataWithInterference.ue_list;
        setUes(prevUes =>
          prevUes.map(ue => {
            // 同時支援 ue_id（snake）和 ueId（camel）
            const updatedUe = ueListRaw.find(
              u => (u.ueId || u.ue_id) === ue.id
            );
            if (!updatedUe) return ue;

            // cell_measurements：欄位名稱統一轉成前端使用的 snake_case
            const rawMeasurements =
              updatedUe.cellMeasurements || updatedUe.cell_measurements || [];
            const normalizedMeasurements = rawMeasurements.map(m => ({
              ru_id    : m.ruId    || m.ru_id,
              pci      : m.pci,
              arfcn    : m.arfcn,
              plmn     : m.plmn,
              rsrp_dbm : m.rsrpDbm ?? m.rsrp_dbm,
              sinr_db  : m.sinrDb  ?? m.sinr_db,
              path_loss_db: m.pathLossDb ?? m.path_loss_db,
              serving  : m.serving,
              neighbor : m.neighbor,
            }));

            return {
              ...ue,
              cell_measurements: normalizedMeasurements,
              // 支援 camelCase 和 snake_case 兩種回傳格式
              dlThroughput    : updatedUe.dlThroughput    ?? updatedUe.dl_throughput,
              ulThroughput    : updatedUe.ulThroughput    ?? updatedUe.ul_throughput,
              rbUtilDl        : updatedUe.rbUtilDl        ?? updatedUe.rb_util_dl,
              rbUtilUl        : updatedUe.rbUtilUl        ?? updatedUe.rb_util_ul,
              rbStart         : updatedUe.rbStart         ?? updatedUe.rb_start,
              rbWidth         : updatedUe.rbWidth         ?? updatedUe.rb_width,
              servingRuId     : updatedUe.servingRuId     ?? updatedUe.serving_ru_id,
              calculatedRsrp  : updatedUe.calculatedRsrp  ?? updatedUe.calculated_rsrp,
              calculatedSinr  : updatedUe.calculatedSinr  ?? updatedUe.calculated_sinr,
              handoverTriggered: updatedUe.handoverTriggered ?? updatedUe.handover_triggered,
              handoverTargetRuId: updatedUe.handoverTargetRuId ?? updatedUe.handover_target_ru_id,
            };
          })
        );
      }
      // 1. 將包含 RSRP/SINR 的完整 JSON 更新到輸出預覽區
      setExported(JSON.stringify(dataWithInterference, null, 2));
      setActiveTab("output");

      // 2. 如果你在 useOranStore 裡有設定 setSimulatedData 方法，這裏可以直接全域共享
      if (setSimulatedData) {
        setSimulatedData(dataWithInterference);
      }
      
      alert("干擾模擬計算完成！已成功產生 RSRP 與 SINR 數據。");
    } catch (error) {
      console.error("API 請求失敗:", error);
      alert("後端連線失敗，請檢查 Spring Boot 是否啟動，且已設定 @CrossOrigin。");
    } finally {
      setIsLoading(false);
    }
  };


  const modulationOptions = [
    { value: "QPSK", label: "QPSK (Qm=2)" },
    { value: "16QAM", label: "16QAM (Qm=4)" },
    { value: "64QAM", label: "64QAM (Qm=6)" },
    { value: "256QAM", label: "256QAM (Qm=8)" },
  ];

  const caOptions = [
    { value: "1", label: "1 載波 (單載波)" },
    { value: "2", label: "2 CC 聚合" },
    { value: "3", label: "3 CC 聚合" },
    { value: "4", label: "4 CC 聚合" },
  ];

  const scalingFactorOptions = [
    { value: "1", label: "1.0 (無縮放)" },
    { value: "0.85", label: "0.85" },
    { value: "0.75", label: "0.75" },
    { value: "0.4", label: "0.4" },
  ];

  const freqOptions = [
    { value: "FR1_3.5GHz", label: "FR1: 3.5 GHz (n78)" },
    { value: "FR1_4.9GHz", label: "FR1: 4.9 GHz (n79)" },
    { value: "FR2_28GHz", label: "FR2: 28 GHz (n257)" },
  ];
    const btnBase = {
      padding: "6px 14px", borderRadius: 6, fontSize: 12, fontFamily: "monospace",
      cursor: "pointer", border: "none", fontWeight: 600, letterSpacing: "0.04em",
    };

  return (
    <div style={{ background: COLORS.bg, minHeight: "100vh", color: COLORS.text,
      fontFamily: "'DM Mono', 'Fira Code', monospace", padding: 16 }}>

      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ width: 32, height: 32, background: COLORS.accent + "22",
            border: `1px solid ${COLORS.accent}44`, borderRadius: 8,
            display: "flex", alignItems: "center", justifyContent: "center", fontSize: 16 }}>①</div>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: COLORS.accent, letterSpacing: "0.06em" }}>
              TOPOLOGY BUILDER
            </div>
            <div style={{ fontSize: 10, color: COLORS.muted, letterSpacing: "0.08em" }}>
              拓樸建構模組 — RU / UE 節點與屬性
            </div>
          </div>
        </div>
        
        {/* 💡 右上角按鈕區整合 */}
        <div style={{ display: "flex", gap: 8 }}>
          <button 
            onClick={handleSimulateInterference} 
            disabled={isLoading}
            style={{ ...btnBase, background: COLORS.warn, color: COLORS.bg, opacity: isLoading ? 0.6 : 1 }}
          >
            {isLoading ? "⚡ 計算中..." : "⚡ 執行干擾計算"}
          </button>
          <button
            onClick={startSimulation}
            style={{
              ...btnBase,
              background:"#10b981",
              color:"white"
            }}
          >
            ▶ Start
          </button>

          <button
            onClick={()=>setIsRunning(false)}
            style={{
              ...btnBase,
              background:"#ef4444",
              color:"white"
            }}
          >
            ■ Stop
          </button>
          <button onClick={exportTopology} style={{ ...btnBase, background: COLORS.accent, color: COLORS.bg }}>
            ⬇ 匯出 JSON
          </button>
        </div>
      </div>
    
      {/* Main Layout */}
      <div style={{ display: "flex", gap: 14 }}>

        {/* Left: Scene Config */}
        <div style={{ width: 300, flexShrink: 0 }}>
          <div style={{ background: COLORS.card, borderRadius: 10, border: `1px solid ${COLORS.border}`, padding: 14 }}>
            <Section title="場景管理">
                <input 
                  type="text" 
                  placeholder="新增場景" 
                  //value={sceneName}
                  value={sceneName || ''} 
                  onChange={(e) => setSceneName(e.target.value)}
                  style={{
                    flex: 1,
                    background: COLORS.bg,
                    border: `1px solid ${COLORS.border}`,
                    borderRadius: 6,
                    color: COLORS.text,
                    padding: "8px 12px",
                    fontSize: 13
                  }}
                />
                <button 
                  onClick={saveCurrentScene}
                  disabled={!sceneName.trim()}
                  style={{
                    ...btnBase,
                    background: COLORS.accent3,
                    color: COLORS.bg,
                    padding: "8px 16px",
                    whiteSpace: "nowrap"
                  }}
                >
                  💾 儲存
                </button>
                <button onClick={handleCreateScene}>

                    ➕ 新增

                </button>
                <button
                  disabled={!selectedSceneId}
                  onClick={deleteScene}
                >
                  🗑 刪除
                </button>
              {/* value={scene.env}   value={selectedSceneName}*/}
              <Field label="已儲存場景" value={selectedSceneId || ""}
              
                //onChange={v => {
                  //setSelectedSceneName(v);
                  // 檢查是不是使用者自己從後端/本地儲存的場景
                  //console.log("savedScene =", savedScenes);
                  //console.log("scene =", savedScenes.scene);
                  //console.log("rus =", savedScenes.rus);
                  //console.log("ues =", savedScenes.ues);
                  //const found = savedScenes.find(s => s.name === v);
                  //if (found) {
                    //loadScene(found);
                  //} else {
                    //setScene(p => ({ ...p, env: v }));
                  //}
                //}}
                //options={[
                  //...savedScenes.map(s => ({ value: s.id   , label: `📁 ${s.name}` }))
                //]} 
                onChange={(id)=>{
                  const target =
                      savedScenes.find(
                          s => String(s.id) === String(id)
                      );

                  if(target){
                      loadScene(target);
                  }
                }}
                options={[
                    {
                        value:"",
                        label:"請選擇場景"
                    },

                    ...savedScenes.map(scene=>({
                        value:scene.id,
                        label:scene.name
                    }))
                ]}
              />

              <Field label="場域寬度(m)" type="number" value={scene.area_w}
                onChange={v => setScene(p => ({ ...p, area_w: v }))}   />
              <Field label="場域長度(m)" type="number" value={scene.area_h}
                onChange={v => setScene(p => ({ ...p, area_h: v }))}   />

              <hr style={{margin: "12px 0", borderColor: COLORS.border}} />
              <div style={{color: COLORS.muted, fontSize:12, marginBottom:8}}>載波預設值</div>
              {/* 1. 頻率與 SCS 下拉選單 */}
              <Field 
                label="頻率範圍 與 子載波間距 (SCS)" 
                value={scene.freq_scs_config}
                onChange={v => {
                  // 當切換 FR / SCS 時，自動將頻寬重置為該配置下的第一個合法頻寬，避免破壞結構
                  const firstLegalBw = THREEGPP_BW_MAP[v][0].value;
                  setScene(p => ({ ...p, freq_scs_config: v, bandwidth: firstLegalBw }));
                }}
                options={freqScsOptions} 
              />
              {/* 2. 動態聯動的 3GPP 38.104 頻寬選單 (BW) */}
              <Field 
                label="通道頻寬 BW(j) - Bandwidth (3GPP 38.104)" 
                value={scene.bandwidth}
                onChange={v => setScene(p => ({ ...p, bandwidth: v }))}
                options={THREEGPP_BW_MAP[scene.freq_scs_config] || []} 
              />  
              {/* 
              <Field label="SCS 子載波間距" value={scene.scs_khz || 30}
                onChange={v => setScene(p => ({ ...p, scs_khz: parseInt(v) }))}
                options={[
                  { value: 15, label: "15 kHz" },
                  { value: 30, label: "30 kHz" },
                  { value: 60, label: "60 kHz" },
                ]} />
              */}
              <Field label="TDD Pattern" value={scene.tdd_pattern}
                onChange={v => setScene(p => ({ ...p, tdd_pattern: v }))}
                options={[
                  { value: "DDDSU", label: "DDDSU" },
                  { value: "DSUUU", label: "DSUUU" },
                  { value: "DDDSUDDSUU", label: "DDDSUDDSUU" },
                ]} />

              <div style={{ display: "flex", gap: 8 }}>
                <div style={{ flex: 1 }}>
                  <Field label="DL MIMO 層數" value={scene.mimo_dl || 4}
                    onChange={v => setScene(p => ({ ...p, mimo_dl: parseInt(v) }))}
                    options={[
                      { value: 2, label: "2x2" },
                      { value: 4, label: "4x4" },
                      { value: 8, label: "8x8" },
                    ]} />
                </div>
                <div style={{ flex: 1 }}>
                  <Field label="UL MIMO 層數" value={scene.mimo_ul || 2}
                    onChange={v => setScene(p => ({ ...p, mimo_ul: parseInt(v) }))}
                    options={[
                      { value: 1, label: "1x1" },
                      { value: 2, label: "2x2" },
                      { value: 4, label: "4x4" },
                    ]} />
                </div>
              </div>

              <Field label="發射功率" type="number" value={scene.tx_power}
                onChange={v => setScene(p => ({ ...p, tx_power: v }))} unit="dBm" min={0} max={50} />
              {/* 🚀 新增：調變技術 下拉選單 */}
              <Field label="調變技術 (Modulation)" value={scene.modulation}
                onChange={v => setScene(p => ({ ...p, modulation: v }))}
                options={modulationOptions} />
              {/* 🚀 新增：動態連動顯示的 MCS Index 唯讀欄位 */}
              <Field 
                label="連動 MCS Index (3GPP TS 38.214)" 
                value={peakRates.mcs} 
                readOnly={true} 
              />
              {/* 🚀 新增：載波聚合數量 (J) 下拉選單 */}
              <Field label="載波聚合數量 (Carrier Aggregation)" value={scene.ca_count}
                onChange={v => setScene(p => ({ ...p, ca_count: parseInt(v) }))}
                options={caOptions} />

              {/* 🚀 新增：縮放因子 Scaling Factor (f) 下拉選單 */}
              <Field label="縮放因子 (Scaling Factor f)" value={scene.scaling_factor}
                onChange={v => setScene(p => ({ ...p, scaling_factor: parseFloat(v) }))}
                options={scalingFactorOptions} />

              {/* 🚀 新增：工作頻率 下拉選單 */}
              <Field label="工作頻率 (Frequency)" value={scene.freq}
                onChange={v => setScene(p => ({ ...p, freq: v }))}
                options={freqOptions} />

              {/* ⚡ 即時理論峰值速率看板（同步顯示 MCS 的實時影響） */}
              <div style={{ marginTop: 14, padding: 12, background: COLORS.bg, border: `1px solid ${COLORS.accent}44`, borderRadius: 8 }}>
                <div style={{ color: COLORS.accent, fontSize: 11, fontWeight: 600, marginBottom: 8, letterSpacing: "0.04em" }}>
                  ⚡ 3GPP 理論峰值速率 (物理層極限)
                </div>
                <div style={{ fontSize: 10, color: COLORS.muted, marginBottom: 8, display: "flex", flexDirection: "column", gap: 3 }}>
                  <div>當前資源分配: <span style={{ color: COLORS.text }}>{peakRates.currentPrb} PRB</span></div>
                  {/* 🚀 看板新增 MCS 與光譜效率顯示 */}
                  <div>當前鏈路策略: <span style={{ color: COLORS.warn }}>MCS Index {peakRates.mcs.split(" ")[0]}</span></div>
                  <div>光譜傳輸效率: <span style={{ color: "#10b981" }}>{peakRates.efficiency} bits/symbol</span></div>
                </div>
                <hr style={{ borderColor: COLORS.border, margin: "6px 0" }} /> 
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                  <div style={{ fontSize: 12, color: COLORS.muted }}>Downlink (DL)</div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: COLORS.text }}>{peakRates.dl} <span style={{ fontSize: 10, color: COLORS.muted }}>Mbps</span></div>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ fontSize: 12, color: COLORS.muted }}>Uplink (UL)</div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: COLORS.text }}>{peakRates.ul} <span style={{ fontSize: 10, color: COLORS.muted }}>Mbps</span></div>
                </div>
              </div>
            </Section>
            <hr style={{ border: `1px solid ${COLORS.border}`, margin: "16px 0" }} />
            <Section title="Scenario Management">
              {/* 加入這個 Grid 容器來實現並排 */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px 8px" }}>
                <Field
                  label="模擬時間"
                  type="number"
                  value={simulationTime}
                  onChange={setSimulationTime}
                  unit="sec"
                />

                <Field
                  label="UE移動速度"
                  type="number"
                  value={mobilitySpeed}
                  onChange={setMobilitySpeed}
                  unit="m/s"
                />

                <Field
                  label="A3 Offset"
                  type="number"
                  value={a3Offset}
                  onChange={setA3Offset}
                  unit="dB"
                />

                <Field
                  label="TTT"
                  type="number"
                  value={timeToTrigger}
                  onChange={setTimeToTrigger}
                  unit="ms"
                />
              </div>
            </Section>        
            <Section title="UE Population Curve">

              {ueTimeline.map((p, idx) => (

                <div key={idx} style={{marginBottom:10}}>

                  <div style={{
                    color:COLORS.muted,
                    fontSize:11
                  }}>
                    t={p.t}s
                  </div>

                  <input
                    type="range"
                    min="0"
                    max="200"
                    value={p.count}
                    onChange={(e) => {

                      const value = parseInt(e.target.value);

                      setUeTimeline(prev =>
                        prev.map((item, i) =>
                          i === idx
                            ? { ...item, count: value }
                            : item
                        )
                      );

                    }}
                  />

                  <span>
                    {p.count} UE
                  </span>

                </div>

              ))}

            </Section>
            <LineChart
              width={260}
              height={180}
              data={ueTimeline}
            >
              <CartesianGrid strokeDasharray="3 3" />

              <XAxis dataKey="t"/>

              <YAxis/>

              <Tooltip/>

              <Line
                type="monotone"
                dataKey="count"
              />
            </LineChart>
            {/* Add Buttons */}
            <div style={{ display: "flex", gap: 6 }}>
              <button onClick={() => setAddMode(addMode === "ru" ? null : "ru")} style={{
                ...btnBase, flex: 1,
                background: addMode === "ru" ? COLORS.ru : COLORS.card,
                color: addMode === "ru" ? COLORS.bg : COLORS.ru,
                border: `1px solid ${COLORS.ru}`,
              }}>+ RU</button>
              <button onClick={() => setAddMode(addMode === "ue" ? null : "ue")} style={{
                ...btnBase, flex: 1,
                background: addMode === "ue" ? COLORS.ue : COLORS.card,
                color: addMode === "ue" ? COLORS.bg : COLORS.ue,
                border: `1px solid ${COLORS.ue}`,
              }}>+ UE</button>
              <button onClick={() => setAddMode(addMode === "wall" ? null : "wall")} style={{
                ...btnBase,
                background: addMode === "wall" ? "#94a3b8" : COLORS.card,
                color: addMode === "wall" ? COLORS.bg : "#94a3b8",
                border: `1px solid #94a3b8`,
              }}>✏️ 畫牆壁</button>
              <button onClick={() => setWalls([])} style={{
                ...btnBase,
                background: COLORS.card,
                color: "#ef4444",
                border: `1px solid #ef4444`,
              }}>🗑 清除牆壁</button>
            </div>
            {addMode && (
              <div style={{ marginTop: 8, padding: 8, background: (addMode === "ru" ? COLORS.ru : addMode === "ue" ? COLORS.ue : "#94a3b8") + "15",
                borderRadius: 6, fontSize: 11, color: addMode === "ru" ? COLORS.ru : addMode === "ue" ? COLORS.ue : "#94a3b8", textAlign: "center" }}>
                {addMode === "wall" ? "拖曳滑鼠來繪製牆壁" : `點擊地圖放置 ${addMode === "ru" ? "RU" : "UE"}`}
              </div>
            )}
          </div>
        </div>

        {/* Center: Canvas + Tabs */}
        <div style={{ flex: 1, minWidth: 0 }}>
          {/* Canvas */}
          <div style={{ background: COLORS.card, borderRadius: 10, border: `1px solid ${COLORS.border}`,
            padding: 14, marginBottom: 14 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                <Tag color={COLORS.ru}>▲ RU ×{rus.length}</Tag>
                <Tag color={COLORS.ue}>● UE ×{ues.length}</Tag>
                <Tag color={COLORS.link}>∿ 連線 ×{ues.length}</Tag>
              </div>
              {selectedId && (
                <button onClick={deleteSelected} style={{
                  ...btnBase, background: "#c0000022", color: "#ff6b6b",
                  border: "1px solid #ff6b6b44", fontSize: 11,
                }}>✕ 刪除 {selectedId}</button>
              )}
            </div>
            <TopoCanvas rus={rus} ues={ues} areaW={scene.area_w} areaH={scene.area_h}
              onClickCanvas={handleCanvasClick} selectedId={selectedId} onSelect={setSelectedId} tooltip={tooltip} setTooltip={setTooltip}
              walls={walls} setWalls={setWalls} addMode={addMode} />
          </div>

          {/* Detail / List Tabs */}
          <div style={{ background: COLORS.card, borderRadius: 10, border: `1px solid ${COLORS.border}`, overflow: "hidden" }}>
            {/* Tab Bar */}
            <div style={{ display: "flex", borderBottom: `1px solid ${COLORS.border}` }}>
              {["list", "detail", "output"].map(tab => (
                <button key={tab} onClick={() => setActiveTab(tab)} style={{
                  ...btnBase, borderRadius: 0, flex: 1,
                  background: activeTab === tab ? COLORS.accent + "22" : "transparent",
                  color: activeTab === tab ? COLORS.accent : COLORS.muted,
                  borderBottom: activeTab === tab ? `2px solid ${COLORS.accent}` : "2px solid transparent",
                  letterSpacing: "0.08em", textTransform: "uppercase", fontSize: 11,
                }}>
                  {tab === "list" ? "清單" : tab === "detail" ? "詳細設定" : "輸出預覽"}
                </button>
              ))}
            </div>

            <div style={{ padding: 14, maxHeight: 240, overflowY: "auto" }}>
              {/* LIST TAB */}
              {activeTab === "list" && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <div>
                    <div style={{ color: COLORS.ru, fontSize: 11, fontWeight: 700,
                      letterSpacing: "0.08em", marginBottom: 6 }}>RU 清單</div>
                    {rus.map(ru => (
                      <div key={ru.id} onClick={() => {setSelectedId(ru.id);setActiveTab("detail");}} style={{
                        padding: "6px 10px", borderRadius: 6, marginBottom: 4, cursor: "pointer",
                        background: selectedId === ru.id ? COLORS.ru + "22" : COLORS.bg,
                        border: `1px solid ${selectedId === ru.id ? COLORS.ru + "66" : COLORS.border}`,
                        display: "flex", justifyContent: "space-between", alignItems: "center",
                      }}>
                        <span style={{ color: COLORS.ru, fontWeight: 700, fontSize: 12 }}>{ru.id}</span>
                        <span style={{ color: COLORS.muted, fontSize: 10 }}>
                          ({ru.x},{ru.y}) h={ru.height}m
                        </span>
                      </div>
                    ))}
                  </div>
                  <div>
                    <div style={{ color: COLORS.ue, fontSize: 11, fontWeight: 700,
                      letterSpacing: "0.08em", marginBottom: 6 }}>UE 清單</div>
                    {ues.map(ue => (
                      <div key={ue.id} onClick={() => {setSelectedId(ue.id);setActiveTab("detail");}} style={{
                        padding: "6px 10px", borderRadius: 6, marginBottom: 4, cursor: "pointer",
                        background: selectedId === ue.id ? COLORS.ue + "22" : COLORS.bg,
                        border: `1px solid ${selectedId === ue.id ? COLORS.ue + "66" : COLORS.border}`,
                        display: "flex", justifyContent: "space-between", alignItems: "center",
                      }}>
                        <span style={{ color: COLORS.ue, fontWeight: 700, fontSize: 12 }}>{ue.id}</span>
                        <span style={{ color: COLORS.muted, fontSize: 10 }}>
                          DL:{ue.dl_demand}M v:{ue.speed}km/h
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* DETAIL TAB */}
              {activeTab === "detail" && (
                <div>
                  {!selectedId && (
                    <div style={{ color: COLORS.muted, fontSize: 12, textAlign: "center", padding: 20 }}>
                      點擊地圖或清單中的 RU / UE 以編輯參數
                    </div>
                  )}
                  {selectedRU && (
                    <div>
                      <div style={{ 
                        color: COLORS.ru, 
                        fontWeight: 700, 
                        fontSize: 15,
                        marginBottom: 16,
                        display: "flex",
                        alignItems: "center",
                        gap: 8
                      }}>
                        ▲ {selectedRU.id} 參數設定
                      </div>

                      {/* ===== 位置與天線參數 ===== */}
                      <div style={{ marginBottom: 20 }}>
                        <div style={{ 
                          color: COLORS.text, 
                          fontWeight: 600, 
                          fontSize: 13, 
                          marginBottom: 10,
                          letterSpacing: "0.5px"
                        }}>
                          位置與天線參數
                        </div>
                        
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px 16px" }}>
                          <Field label="X 座標" type="number" value={selectedRU.x}
                            onChange={v => updateRU("x", v)} unit="m" />
                          <Field label="Y 座標" type="number" value={selectedRU.y}
                            onChange={v => updateRU("y", v)} unit="m" />
                          <Field label="天線高度" type="number" value={selectedRU.height}
                            onChange={v => updateRU("height", v)} unit="m" min={1} max={100} />
                          <Field label="方位角" type="number" value={selectedRU.azimuth}
                            onChange={v => updateRU("azimuth", v)} unit="°" min={0} max={360} />
                          <Field label="下傾角" type="number" value={selectedRU.tilt}
                            onChange={v => updateRU("tilt", v)} unit="°" min={0} max={30} />
                          <Field label="天線增益" type="number" value={selectedRU.ant_gain}
                            onChange={v => updateRU("ant_gain", v)} unit="dBi" min={0} max={30} />
                        </div>
                      </div>

                      <hr style={{ border: `1px solid ${COLORS.border}`, margin: "20px 0" }} />

                      {/* ===== Cell RF Configuration ===== */}
                      <div>
                        <div style={{ 
                          color: COLORS.accent, 
                          fontWeight: 700, 
                          fontSize: 13, 
                          marginBottom: 12,
                          letterSpacing: "0.5px"
                        }}>
                          Cell RF Configuration
                        </div>
                        
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px 16px" }}>
                          <Field label="ARFCN" type="number" value={selectedRU.arfcn || 620000} 
                            onChange={v => updateRU("arfcn", v)} />
                          <Field label="PCI" type="number" value={selectedRU.pci || 1} 
                            onChange={v => updateRU("pci", v)} min={0} max={1007} />
                          <Field label="PLMN" value={selectedRU.plmn || "46692"} 
                            onChange={v => updateRU("plmn", v)} />
                          <Field label="TX Power" type="number" value={selectedRU.tx_power || 23} 
                            onChange={v => updateRU("tx_power", v)} unit="dBm" />
                          <Field label="Bandwidth" type="number" value={selectedRU.bandwidth_mhz || 100} 
                            onChange={v => updateRU("bandwidth_mhz", v)} unit="MHz" />
                          <Field label="SCS" value={selectedRU.scs_khz || 30} 
                            onChange={v => updateRU("scs_khz", Number(v))} 
                            options={[
                              { value: 15, label: "15 kHz" },
                              { value: 30, label: "30 kHz" },
                              { value: 60, label: "60 kHz" }
                            ]} />
                          <Field label="TDD Pattern" value={selectedRU.tdd_pattern || "DDDSU"} 
                            onChange={v => updateRU("tdd_pattern", v)}
                            options={[
                              { value: "DDDSU", label: "DDDSU" },
                              { value: "DSUUU", label: "DSUUU" },
                              { value: "DDDSUDDSUU", label: "DDDSUDDSUU" },
                            ]} />
                          <Field label="頻率" value={scene.freq}
                            onChange={v => setScene(p => ({ ...p, freq: v }))}
                            options={[
                              { value: "3.5 GHz", label: "3.5 GHz (n78)" },
                              { value: "4.9 GHz", label: "4.9 GHz (n79)" },
                              { value: "2.6 GHz", label: "2.6 GHz (n41)" },
                              { value: "28 GHz", label: "28 GHz (n261)" },
                            ]} />
                        </div>
                      </div>
                    </div>
                  )}
                  {selectedUE && (
                    <div>
                      <div style={{ color: COLORS.ue, fontWeight: 700, marginBottom: 10 }}>
                        ● {selectedUE.id} 參數設定
                      </div>
                      {/* 除錯資訊 */}
                      <div style={{ fontSize: 11, color: COLORS.muted, marginBottom: 8 }}>
                        {selectedUE.cell_measurements ? 
                          `已載入 ${selectedUE.cell_measurements.length} 筆 cell 量測資料` : 
                          "尚未執行干擾計算"}
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 16px" }}>
                        <Field label="X 座標" type="number" value={selectedUE.x}
                          onChange={v => updateUE("x", v)} unit="m" />
                        <Field label="Y 座標" type="number" value={selectedUE.y}
                          onChange={v => updateUE("y", v)} unit="m" />
                        <Field label="移動速度" type="number" value={selectedUE.speed}
                          onChange={v => updateUE("speed", v)} unit="km/h" min={0} max={120} />
                        <Field label="業務類型"
                          value={selectedUE.service_type || "eMBB"}
                          onChange={v => updateUE("service_type", v)}
                          options={[
                            { value: "eMBB", label: "eMBB（大頻寬）" },
                            { value: "URLLC", label: "URLLC（低延遲）" },
                            { value: "mMTC", label: "mMTC（大連線）" },
                          ]} />
                        <Field label="DL 需求" type="number" value={selectedUE.dl_demand}
                          onChange={v => updateUE("dl_demand", v)} unit="Mbps" min={0} />
                        <Field label="UL 需求" type="number" value={selectedUE.ul_demand}
                          onChange={v => updateUE("ul_demand", v)} unit="Mbps" min={0} />
                      </div>
                      {/* ==================== Performance Metrics ==================== */}
                      {selectedUE.cell_measurements && (
                        <div style={{ marginTop: 24 }}>
                          <hr style={{ border: `1px solid ${COLORS.border}`, margin: "16px 0" }} />
                          
                          <div style={{
                            color: COLORS.accent3,
                            fontWeight: 700,
                            marginBottom: 12,
                            fontSize: 13
                          }}>
                            Performance Metrics
                          </div>

                          <div style={{ 
                            background: COLORS.card, 
                            border: `1px solid ${COLORS.accent3}44`, 
                            borderRadius: 8, 
                            padding: 14,
                            fontSize: 13,
                            lineHeight: 1.7
                          }}>
                            {(() => {
                              const serving = selectedUE.cell_measurements.find(c => c.serving);
                              return (
                                <>
                                  {serving && (
                                    <div style={{marginBottom: 12}}>
                                      <b>Serving Cell:</b> {selectedUE.servingCell} {serving.ru_id} 
                                      <span style={{color: COLORS.muted}}> (SINR: {serving.sinr_db?.toFixed(1)} dB)</span>
                                    </div>
                                  )}

                                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px 16px" }}>
                                    <div>
                                      <b>DL Throughput</b><br />
                                      <span style={{ color: "#10b981", fontSize: 15, fontWeight: 700 }}>
                                        {selectedUE.dlThroughput?.toFixed(1) || "-"} Mbps
                                      </span>
                                    </div>
                                    <div>
                                      <b>UL Throughput</b><br />
                                      <span style={{ color: "#10b981", fontSize: 15, fontWeight: 700 }}>
                                        {selectedUE.ulThroughput?.toFixed(1) || "-"} Mbps
                                      </span>
                                    </div>

                                    <div>
                                      <b>DL RB 利用率</b><br />
                                      <span style={{ color: COLORS.warn, fontWeight: 600 }}>
                                        {selectedUE.rbUtilDl?.toFixed(1) || "-"}%
                                      </span>
                                      <span style={{color: COLORS.muted, fontSize:12}}> ({selectedUE.rbWidth} RB)</span>
                                    </div>
                                    <div>
                                      <b>UL RB 利用率</b><br />
                                      <span style={{ color: COLORS.warn, fontWeight: 600 }}>
                                        {selectedUE.rbUtilUl?.toFixed(1) || "-"}%
                                      </span>
                                    </div>
                                  </div>

                                  <div style={{ marginTop: 12, fontSize: 12, color: COLORS.muted }}>
                                    RB Allocation: start = {selectedUE.rbStart}　|　width = {selectedUE.rbWidth}
                                  </div>
                                </>
                              );
                            })()}
                          </div>
                        </div>
                      )}
                      
                      {/* ==================== 新增：Network Measurements ==================== */}
                      {selectedUE.cell_measurements && (
                        <div style={{ marginTop: 20 }}>
                          <div style={{
                            color: COLORS.accent,
                            fontWeight: 700,
                            marginBottom: 8
                          }}>
                            Network Measurements
                          </div>
                          {/* Serving Cell */}
                          <div style={{
                            background: COLORS.card,
                            border: `1px solid ${COLORS.accent}44`,
                            borderRadius: 8,
                            padding: 10,
                            marginBottom: 10
                          }}>
                            <div style={{ color: COLORS.accent }}>
                              Serving Cell
                            </div>

                            {selectedUE.cell_measurements
                              .filter(c => c.serving)
                              .map(cell => (
                                <div key={cell.ru_id}>
                                  {cell.ru_id}
                                  <br />
                                  PCI: {cell.pci}
                                  <br />
                                  RSRP: {cell.rsrp_dbm?.toFixed(2)} dBm
                                  <br />
                                  SINR: {cell.sinr_db?.toFixed(2)} dB
                                </div>
                              ))}
                          </div>

                          {/* Neighbor Cells */}
                          <div>
                            <div style={{
                              color: COLORS.warn,
                              marginBottom: 8
                            }}>
                              N Best Neighbor Cells
                            </div>
                           {/*  {tooltip.ue.neighbors?.map(n=>(
                              <div key={n.ru}>
                                {n.ru}
                                ({n.rsrp.toFixed(1)} dBm)
                              </div>
                            ))}*/}
                            {selectedUE.cell_measurements
                              .filter(c => c.neighbor)
                              .sort((a, b) => b.rsrp_dbm - a.rsrp_dbm)
                              .slice(0, 3)
                              .map(cell => (
                                <div key={cell.ru_id}
                                  style={{
                                    border: `1px solid ${COLORS.border}`,
                                    borderRadius: 8,
                                    padding: 8,
                                    marginBottom: 6
                                  }}>
                                  <b>{cell.ru_id}</b>
                                  <br />
                                  PCI: {cell.pci}
                                  <br />
                                  RSRP: {cell.rsrp_dbm?.toFixed(2)} dBm
                                  <br />
                                  SINR: {cell.sinr_db?.toFixed(2)} dB
                                </div>
                              ))}
                          </div>
                          {/* A3 Handover Status */}
                          <div>
                            <div style={{
                              color: COLORS.accent2,
                              fontWeight: 700,
                              marginBottom: 10,
                              fontSize: 13
                            }}>
                              A3 Handover Event Status
                            </div>

                            {(() => {
                              const serving = selectedUE.cell_measurements.find(c => c.serving);
                              const neighbors = selectedUE.cell_measurements
                                .filter(c => c.neighbor)
                                .sort((a, b) => b.rsrp_dbm - a.rsrp_dbm);

                              const bestNeighbor = neighbors[0];
                              const a3Offset = 3;        // 可調整為可設定值
                              const hysteresis = 1;

                              const wouldTriggerA3 = serving && bestNeighbor && 
                                (bestNeighbor.rsrp_dbm > serving.rsrp_dbm + a3Offset + hysteresis);

                              return (
                                <div style={{
                                  background: COLORS.card,
                                  border: `1px solid ${COLORS.accent2}44`,
                                  borderRadius: 8,
                                  padding: 12,
                                  fontSize: 13,
                                  lineHeight: 1.6
                                }}>
                                  {serving && bestNeighbor ? (
                                    <>
                                      <div><b>Serving:</b> {serving.ru_id} ({serving.rsrp_dbm?.toFixed(1)} dBm)</div>
                                      <div><b>Best Neighbor:</b> {bestNeighbor.ru_id} ({bestNeighbor.rsrp_dbm?.toFixed(1)} dBm)</div>
                                      <div style={{ marginTop: 8, color: wouldTriggerA3 ? "#10b981" : "#f59e0b" }}>
                                        <b>A3 Event:</b> {wouldTriggerA3 ? "✅ 可能觸發 Handover" : "⏳ 未達觸發門檻"}
                                      </div>
                                      <div style={{ fontSize: 12, color: COLORS.muted, marginTop: 6 }}>
                                        Offset: {a3Offset} dB | Hysteresis: {hysteresis} dB
                                      </div>
                                    </>
                                  ) : (
                                    <div style={{ color: COLORS.muted }}>資料不足，無法判斷 A3 事件</div>
                                  )}
                                </div>
                              );
                            })()}
                          </div>
                      </div>
                      )}         
                  </div>
                  )}
              </div>
              )}


              {/* OUTPUT TAB */}
              {activeTab === "output" && (
                <div>
                  {!exported ? (
                    <div style={{ color: COLORS.muted, fontSize: 12, textAlign: "center", padding: 20 }}>
                      點擊右上角「執行干擾計算」或「匯出 JSON」產生輸出
                    </div>
                  ) : (
                    <pre style={{
                      color: COLORS.accent, fontSize: 10, lineHeight: 1.6,
                      margin: 0, whiteSpace: "pre-wrap", wordBreak: "break-all",
                    }}>{exported}</pre>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Stats Bar */}
      <div style={{ marginTop: 14, display: "flex", gap: 8 }}>
        {[
          { label: "RU 數量", val: rus.length, color: COLORS.ru },
          { label: "UE 數量", val: ues.length, color: COLORS.ue },
          { label: "連線數", val: ues.length, color: COLORS.link },
          { label: "場域面積", val: `${scene.area_w * scene.area_h} m²`, color: COLORS.accent },
          { label: "頻段", val: scene.freq, color: COLORS.warn },
          { label: "環境", val: scene.env, color: COLORS.accent2 },
          { label: "TDD", val: scene.tdd_pattern, color: COLORS.accent3 },
        ].map(s => (
          <div key={s.label} style={{
            flex: 1, background: COLORS.card, borderRadius: 8,
            border: `1px solid ${COLORS.border}`, padding: "8px 12px",
          }}>
            <div style={{ fontSize: 10, color: COLORS.muted, letterSpacing: "0.04em" }}>{s.label}</div>
            <div style={{ fontSize: 14, fontWeight: 700, color: s.color, marginTop: 2 }}>{s.val}</div>
          </div>
        ))}
      </div>
    </div>
  );
}