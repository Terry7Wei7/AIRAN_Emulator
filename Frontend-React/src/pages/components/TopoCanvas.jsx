import { cellDisplay } from '../../utils/cellDisplay';
import TopologyNodeTooltip from './TopologyNodeTooltip';
// src/pages/TopologyBuilder/components/TopoCanvas.jsx
// SVG 畫布元件：RU/UE 繪製、牆壁、Tooltip、連線顏色邏輯
import React, { useState, useEffect, useRef } from 'react';
import { uesInBox } from '../utils/canvasSelection';
import { ruCoverageRadius } from '../utils/ueZones';
import { useTopologyColors } from '../digitalTwin/Theme';
import { TwinBadge, TwinDifferences } from '../digitalTwin/TwinDetails';
import { wallMaterial } from '../utils/wallMaterials';
import CoverageHeatmap from './CoverageHeatmap';
import EditableWallLayer from './EditableWallLayer';
import LidarMapLayer from './LidarMapLayer';
import { routeColor } from '../utils/ueRoutes';
import { MODE_ICONS, ueTrafficIcon } from '../utils/ueBehavior';

const CANVAS_W = 1200;
const CANVAS_H = 800;
const GRID_SIZE_M = 2;


export function TopoCanvas({
  rus, ues, zones = [],
  layers = {}, selectedUeIds = [], onBatchSelect, zoom = 1, resetView = 0,
  hideInactiveUes = false,
  areaW, areaH,
  onClickCanvas,
  selectedId,
  onSelect,
  tooltip,
  setTooltip,
  walls = [],
  setWalls,
  wallMaterialId = 'concrete',
  wallHeight = 3, wallThickness = 0.2,
  addMode,
  routeLines = [],
  floorPlan,
  floorPlanWallPreview = [],
  lidarLayer,
  lidarWallPreview = [],
  wallEditingDisabled = false,
  scene = {},
  showHeatmap = false,
  heatmapMetric = 'rsrp',
  heatmapOpacity = 0.35,
}) {
  const COLORS = useTopologyColors();
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const gesture = useRef(null);
  const [box, setBox] = useState(null);
  useEffect(() => { setPan({ x: 0, y: 0 }); gesture.current = null; setBox(null); }, [areaW, areaH, resetView]);
  useEffect(() => { gesture.current = null; setBox(null); setIsDrawingWall(false); setWallStart(null); }, [addMode]);
  const cancelGesture = () => { gesture.current = null; setBox(null); setIsDrawingWall(false); setWallStart(null); };
  const selected = new Set(selectedUeIds);
  const canSelect = !addMode;
  const selectNode = (e, id) => { if (!canSelect) return; e.stopPropagation(); onSelect?.(id); };

  const px = x => (x / areaW) * CANVAS_W;
  const py = y => (y / areaH) * CANVAS_H;
  const gridPxX = (GRID_SIZE_M / areaW) * CANVAS_W;
  const gridPxY = (GRID_SIZE_M / areaH) * CANVAS_H;

  // ── 座標轉換：滑鼠 Pixel → 場景 Meter ─────────────────────────
  const getCanvasPosition = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rawX =(pan.x / CANVAS_W + (e.clientX - rect.left) / rect.width / zoom) * areaW;
    const rawY =(pan.y / CANVAS_H + (e.clientY - rect.top) / rect.height / zoom) * areaH;
    return {
        x: rawX,
        y: rawY,
    };
  };

  // 實際公尺座標 → 2m 格線吸附
  const snapToGrid = value =>
  Math.round(value / GRID_SIZE_M) * GRID_SIZE_M;
  // ── 取得吸附後座標 ─────────────────────────────────────────────
  const getSnappedPosition = (e) => {
    const { x, y } = getCanvasPosition(e);
    return {
      x: snapToGrid(x),
      y: snapToGrid(y),
    };
  };
  const [isDrawingWall, setIsDrawingWall] = useState(false);
  const [wallStart,     setWallStart]     = useState(null);
  const [mousePos,      setMousePos]      = useState(null);

  // ── 線段交集（判斷是否穿牆 → LOS/NLOS）─────────────────────────
  const lineIntersects = (ax, ay, bx, by, cx, cy, dx, dy) => {
    const det = (bx - ax) * (dy - cy) - (dx - cx) * (by - ay);
    if (det === 0) return false;
    const lambda = ((dy - cy) * (dx - ax) + (cx - dx) * (dy - ay)) / det;
    const gamma  = ((ay - by) * (dx - ax) + (bx - ax) * (dy - ay)) / det;
    return (0 < lambda && lambda < 1) && (0 < gamma && gamma < 1);
  };

  const countWallIntersections = (ue, ru) =>
    (walls || []).filter(w =>
      lineIntersects(ue.x, ue.y, ru.x, ru.y, w.x1, w.y1, w.x2, w.y2)
    ).length;
  // ── 依據 TX Power (dBm) 計算涵蓋半徑 (公尺) ─────────────────────
  // 基準設定：23 dBm 對應 20 公尺半徑 (10 個 2m 格線)
  // 依自由空間/室內衰減模型：距離 d ∝ 10^((P - P0) / 20)
  const closestRU = (ue) =>
    rus.filter(ru => ru.enabled !== false).reduce((best, ru) =>
      !best || Math.hypot(ru.x - ue.x, ru.y - ue.y) <
      Math.hypot(best.x - ue.x, best.y - ue.y) ? ru : best, null);

  // ── 事件處理 ────────────────────────────────────────────────────
  const handleMouseDown = (e) => {
    if (e.button !== 0) return;
    if (addMode === 'pan') {
      gesture.current = { clientX: e.clientX, clientY: e.clientY, pan };
      e.preventDefault(); return;
    }
    if (addMode === 'box') {
      const start = getCanvasPosition(e);
      gesture.current = { start, additive: e.shiftKey };
      setBox({ start, end: start }); e.preventDefault(); return;
    }
    if (addMode !== "wall") return;
    //const { x, y } = getMousePosition(e);
    const position = getSnappedPosition(e);
    setIsDrawingWall(true);
    // 牆壁起點直接吸附到 2m 格線
    setWallStart(position);
    // 預覽線也從吸附後的位置開始
    setMousePos(position);
  };

  const handleMouseMove = (e) => {
    if (gesture.current && addMode === 'pan') {
      const rect = e.currentTarget.getBoundingClientRect(), drag = gesture.current;
      if (rect.width && rect.height) setPan({ x: drag.pan.x - (e.clientX - drag.clientX) / rect.width * CANVAS_W / zoom,
        y: drag.pan.y - (e.clientY - drag.clientY) / rect.height * CANVAS_H / zoom });
      return;
    }
    if (gesture.current && addMode === 'box') {
      setBox({ start: gesture.current.start, end: getCanvasPosition(e) }); return;
    }
    //if (!isDrawingWall) return;
    if (!isDrawingWall || !wallStart) return;
    const position  = getSnappedPosition(e);
    // 預覽終點也吸附到 2m 格線
    setMousePos(position);
  };

  const handleMouseUp = (e) => {
    if (addMode === 'pan') { gesture.current = null; return; }
    if (addMode === 'box') {
      const drag = gesture.current;
      if (drag) onBatchSelect?.(uesInBox(ues.filter(ue => !hideInactiveUes || ue.active !== false), drag.start, getCanvasPosition(e)), drag.additive);
      gesture.current = null; setBox(null); return;
    }
    // ── Wall 模式 ─────────────────────────────────────────────
    if (addMode === "wall") {

        // 沒有正在畫牆，直接結束
        if (!isDrawingWall || !wallStart) {
        return;
        }

        const position = getSnappedPosition(e);

        const newWall = {
        material: wallMaterialId,
          height: wallHeight, thickness: wallThickness,
        x1: wallStart.x,
        y1: wallStart.y,
        x2: position.x,
        y2: position.y,
        };

        setWalls([
        ...(walls || []),
        newWall,
        ]);

        setIsDrawingWall(false);
        setWallStart(null);
        setMousePos(null);

        return;
    }

    // ── RU / UE 模式 ──────────────────────────────────────────
    if (addMode === "ru" || addMode === "route" || addMode === "ue") {

        const position = getSnappedPosition(e);

        onClickCanvas?.(position.x, position.y);

        return;
    }
  };

  // ── 連線顏色邏輯 ─────────────────────────────────────────────────
  // 連線樣式定義（集中管理，避免散落在 if/else）
  const LINK_STYLES = {
    serving:   { stroke: COLORS.accent3, width: 2.5, opacity: 0.9, dash: "none"  },
    neighbor1: { stroke: COLORS.warn, width: 1.8, opacity: 0.8, dash: "2 2"   },
    neighbor2: { stroke: "#7c3aed", width: 1.5, opacity: 0.75, dash: "3 2"  },
    other:     { stroke: COLORS.muted, width: 0.8, opacity: 0.3, dash: "5 3"},
    los:       { stroke: COLORS.accent3, width: 1.5, opacity: 0.6, dash: "none"  },
    nlos:      { stroke: "#ef4444", width: 1.0, opacity: 0.8, dash: "5 5"   },
  };

  const renderLinks = () => ues.map(ue => {
    if (ue.active === false) return null;
    const hasMeasurements = ue.cell_measurements && ue.cell_measurements.length > 0;

    // ── Case A：尚未執行模擬，畫最近 RU 的 LOS/NLOS 連線 ──────────
    if (!hasMeasurements) {
      const ru = closestRU(ue);
      if (!ru) return null;
      const isLOS = countWallIntersections(ue, ru) === 0;
      const s     = isLOS ? LINK_STYLES.los : LINK_STYLES.nlos;
      return (
        <line
          key={`link-default-${ue.id}`}
          x1={px(ue.x)} y1={py(ue.y)}
          x2={px(ru.x)} y2={py(ru.y)}
          stroke={s.stroke} strokeWidth={s.width + (selectedId === ue.id || selectedId === ru.id ? 1.5 : 0)}
          opacity={selectedId === ue.id || selectedId === ru.id ? 1 : selectedId ? s.opacity * .4 : s.opacity} strokeDasharray={s.dash}
        />
      );
    }

    // ── Case B：有 cell_measurements，依 serving / neighbor 著色 ───
    // 找出 serving cell 和排序後的 neighbor cells
    const serving   = ue.cell_measurements.find(c => c.serving);
    const neighbors = ue.cell_measurements
      .filter(c => c.neighbor)
      .sort((a, b) => (b.rsrp_dbm ?? -999) - (a.rsrp_dbm ?? -999));

    const bestNeighbor1 = neighbors[0];
    const bestNeighbor2 = neighbors[1];

    return ue.cell_measurements.map(cell => {
      const targetRu = rus.find(r => r.id === cell.ru_id);
      if (!targetRu || targetRu.enabled === false) return null;

      // 判斷此條連線的角色
      let style;
      if (cell.serving || cell.ru_id === serving?.ru_id) {
        style = LINK_STYLES.serving;
      } else if (bestNeighbor1 && cell.ru_id === bestNeighbor1.ru_id) {
        style = LINK_STYLES.neighbor1;
      } else if (bestNeighbor2 && cell.ru_id === bestNeighbor2.ru_id) {
        style = LINK_STYLES.neighbor2;
      } else {
        style = LINK_STYLES.other;
      }

      // 穿牆的連線額外加虛線標示
      const wallCount = countWallIntersections(ue, targetRu);
      const finalDash = wallCount > 0 && style.dash === "none"
        ? "6 2"     // serving 穿牆：實線改為長虛線
        : style.dash;

      return (
        <line
          key={`link-${ue.id}-${cell.ru_id}`}
          x1={px(ue.x)} y1={py(ue.y)}
          x2={px(targetRu.x)} y2={py(targetRu.y)}
          stroke={style.stroke}
          strokeWidth={style.width + (selectedId === ue.id || selectedId === targetRu.id ? 1.5 : 0)}
          opacity={selectedId === ue.id || selectedId === targetRu.id ? 1 : selectedId ? style.opacity * .4 : style.opacity}
          strokeDasharray={finalDash}
        />
      );
    });
  });

  return (
    <div
      style={{
        position:    "relative",
        width:        "100%",
        minWidth:     0,
        boxSizing:    "border-box",
        aspectRatio:  `${CANVAS_W} / ${CANVAS_H}`,
        background:   "transparent",
        border:      `1px solid ${COLORS.border}`,
        borderRadius: 10,
        overflow:    "hidden",
        userSelect: "none",
        cursor:       addMode === "pan" ? "grab" : addMode ? "crosshair" : "default",
        flexShrink:   0,
      }}
      onMouseLeave={() => { setTooltip(null); cancelGesture(); }}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      <svg viewBox={`${pan.x} ${pan.y} ${CANVAS_W / zoom} ${CANVAS_H / zoom}`} preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "auto" }}>

        {showHeatmap && <CoverageHeatmap rus={rus} walls={walls} scene={scene}
          areaW={areaW} areaH={areaH} metric={heatmapMetric} opacity={heatmapOpacity} />}
        {/* Floor Plan Background */}
        {floorPlan && (
          <image
            href={floorPlan.url}
            x={px(floorPlan.bounds.x)}
            y={py(floorPlan.bounds.y)}
            width={px(floorPlan.bounds.width)}
            height={py(floorPlan.bounds.height)}
            preserveAspectRatio="none"
            opacity={floorPlan.opacity}
            pointerEvents="none"
          />
        )}
        {/* 格線 */}
        <defs>
          <pattern id="grid" width={gridPxX} height={gridPxY} patternUnits="userSpaceOnUse">
            <path d={`M ${gridPxX} 0 L 0 0 0 ${gridPxY}`} fill="none" stroke={COLORS.border} strokeWidth="0.5" opacity="0.4" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#grid)" />

        {/* 牆壁 */}
        <LidarMapLayer layer={lidarLayer} areaW={areaW} areaH={areaH} />

        <EditableWallLayer walls={layers.walls === false ? [] : walls} setWalls={setWalls} areaW={areaW} areaH={areaH}
          disabled={wallEditingDisabled || !!addMode} />
        <g aria-label="光達牆線預覽" pointerEvents="none">
          {lidarWallPreview.map((w,i) => <line key={i} x1={px(w.x1)} y1={py(w.y1)} x2={px(w.x2)} y2={py(w.y2)}
            stroke="#db2777" strokeWidth="3" strokeDasharray="7 4" />)}
        </g>

        {floorPlanWallPreview.length > 0 && <g aria-label="平面圖牆線預覽" pointerEvents="none">
          {floorPlanWallPreview.map((wall, index) => <line key={index}
            x1={px(wall.x1)} y1={py(wall.y1)} x2={px(wall.x2)} y2={py(wall.y2)}
            stroke="#75dded" strokeWidth="3" strokeDasharray="7 4" />)}
        </g>}

        {/* 預覽牆壁 */}
        {isDrawingWall && wallStart && mousePos && (
          <line
            x1={px(wallStart.x)} y1={py(wallStart.y)}
            x2={px(mousePos.x)}  y2={py(mousePos.y)}
            stroke={wallMaterial({ material: wallMaterialId }).color} strokeWidth={wallMaterial({ material: wallMaterialId }).width} strokeLinecap="round" strokeDasharray="5 5"
          />
        )}
        {routeLines.map((route) => <g key={route.id} pointerEvents="none">
          <polyline points={route.points.map(point => `${px(point.x)},${py(point.y)}`).join(' ')}
            fill="none" stroke={routeColor(route)} strokeWidth="2.5" strokeDasharray="8 5" opacity="0.8" />
          {route.points.map((point, pointIndex) => <g key={pointIndex}>
            <circle cx={px(point.x)} cy={py(point.y)} r="5" fill={COLORS.bg} stroke={routeColor(route)} />
            {routeLines.length === 1 && <text x={px(point.x)} y={py(point.y) - 9} fill={routeColor(route)} fontSize="10">P{pointIndex + 1}</text>}
          </g>)}
          {route.points[0] && <text x={px(route.points[0].x)} y={py(route.points[0].y) + 20} fill={routeColor(route)} fontSize="10">{route.name}</text>}
        </g>)}

        {/* 連線 */}
        {layers.links !== false && renderLinks()}

        {/* 覆蓋圓 (隨 TX Power 動態變動並精確對齊 2m 格線) */}
        {(layers.coverage === false ? [] : zones).map(zone => <g key={`zone-${zone.ruId}`} pointerEvents="none">
          <ellipse cx={px(zone.x)} cy={py(zone.y)} rx={px(zone.radius)} ry={py(zone.radius)}
            fill={zone.enabled ? '#0891b20a' : 'none'} stroke={zone.enabled ? '#0891b2' : '#94a3b8'} strokeWidth="1.5" strokeDasharray="6 4" />
          <text x={px(Math.max(0, zone.x-zone.radius)) + 4} y={py(Math.max(0, zone.y)) + 22} fill="#0e7490" fontSize="11">{cellDisplay(zone.ruId)} 活動區域 · {zone.target} UE</text>
        </g>)}
        {(layers.coverage === false || zones.length ? [] : rus.filter(ru => ru.enabled !== false)).map(ru => {
          // 判斷 RU 物件中的功率欄位名稱（預設 23 dBm）
          // 算出行實體公尺半徑
          const radiusMeters = ruCoverageRadius(ru);
          // 轉換為與 2m 格線完全等比例的 SVG 像素半徑
          const radiusPx = (radiusMeters / areaW) * CANVAS_W;

          return (
            <g key={`cov-group-${ru.id}`}>
              <ellipse
                cx={px(ru.x)}
                cy={py(ru.y)}
                rx={radiusPx} ry={py(radiusMeters)}
                fill={COLORS.ru + "0a"}
                stroke={COLORS.ru + "33"}
                strokeWidth="1.5"
                strokeDasharray="4 4"
                pointerEvents="none"
              />
            </g>
          );
        })}

        {/* RU 節點 */}
        {rus.map(ru => (
          <g key={ru.id} onMouseEnter={() => setTooltip({ ru })} onMouseLeave={() => setTooltip(null)} onClick={e => selectNode(e, ru.id)}>
            <polygon
              points={`${px(ru.x)},${py(ru.y)-12} ${px(ru.x)-8},${py(ru.y)+6} ${px(ru.x)+8},${py(ru.y)+6}`}
              fill={ru.enabled === false ? "#94a3b8" : selectedId === ru.id ? COLORS.ru : COLORS.ru + "cc"}
              stroke={COLORS.ru}
              strokeWidth={selectedId === ru.id ? 2 : 1}
              style={{
                cursor: "pointer",
                filter: selectedId === ru.id ? `drop-shadow(0 0 6px ${COLORS.ru})` : "none",
              }}
            />
            <text x={px(ru.x)} y={py(ru.y)+20} textAnchor="middle"
              fill={COLORS.ru} fontSize="9" fontWeight="600">
              {cellDisplay(ru.id)}{ru.enabled === false ? " · OFF" : ""}
            </text>
          </g>
        ))}

        {/* UE 節點 */}
        {ues.filter(ue => !hideInactiveUes || ue.active !== false).map(ue => (
          <g key={ue.id} opacity={ue.active === false ? 0.3 : 1}
            onMouseEnter={e => {
              e.stopPropagation();
              setTooltip({ ue, x: px(ue.x) + 30, y: py(ue.y) - 80 });
            }}
            onMouseLeave={() => setTooltip(null)}
            onClick={e => selectNode(e, ue.id)}
          >
            <circle
              cx={px(ue.x)} cy={py(ue.y)}
              r={selectedId === ue.id || selected.has(ue.id) ? 7 : 5}
              fill={selectedId === ue.id || selected.has(ue.id) ? COLORS.ue : COLORS.ue + "cc"}
              stroke={COLORS.ue}
              strokeWidth={selectedId === ue.id || selected.has(ue.id) ? 3 : 1}
              style={{ cursor: "pointer" }}
            />
            <text x={px(ue.x)} y={py(ue.y)+16} textAnchor="middle"
              fill={COLORS.ue} fontSize="8">
              {MODE_ICONS[ue.behavior?.mode && ue.behavior.mode !== 'inherit' ? ue.behavior.mode : scene.ue_defaults?.mode || 'random']} {ue.id} {ueTrafficIcon(ue)} · {ue.speed ?? 0} km/h
            </text>
          </g>
        ))}

        {box && <rect aria-label="UE 框選範圍" x={px(Math.min(box.start.x,box.end.x))} y={py(Math.min(box.start.y,box.end.y))}
          width={px(Math.abs(box.end.x-box.start.x))} height={py(Math.abs(box.end.y-box.start.y))}
          fill="#0891b222" stroke="#0891b2" strokeDasharray="7 4" pointerEvents="none" />}
        {/* 尺規標示 
        <text x="6" y={CANVAS_H - 6} fill={COLORS.muted} fontSize="9">
          {areaW}m × {areaH}m
        </text>
        */}
        <text x={8} y={18} fill={COLORS.muted} fontSize="9">
            GRID = 2m
        </text>
      </svg>

      {tooltip?.ru && <TopologyNodeTooltip kind="ru" node={rus.find(ru => ru.id === tooltip.ru.id)} ues={ues} />}
      {/* Tooltip */}
      {tooltip?.ue && (() => {
        const ue = ues.find(item => item.id === tooltip.ue.id) || tooltip.ue;
        const hasMeas = ue.cell_measurements && ue.cell_measurements.length > 0;
        const serving   = hasMeas ? ue.cell_measurements.find(c => c.serving) : null;
        const neighbors = hasMeas
          ? ue.cell_measurements
              .filter(c => c.neighbor)
              .sort((a, b) => (b.rsrp_dbm ?? -999) - (a.rsrp_dbm ?? -999))
          : [];

        return (
          <div role="tooltip" style={{
            position:     "absolute",
            right:         8,
            top:           8,
            background:   "var(--overlay-gradient)",
            color:        COLORS.text,
            border:       `1px solid ${COLORS.border}`,
            borderRadius:  10,
            padding:      "14px 16px",
            fontSize:      'var(--type-detail)',
            boxShadow:    "0 12px 32px rgba(15,23,42,0.15)",
            pointerEvents: "none",
            zIndex:        100,
            width:        "min(280px, calc(100% - 16px))",
            boxSizing:    "border-box",
            maxHeight:    "calc(100% - 16px)",
            overflowY:    "auto",
            overflowWrap: "anywhere",
            lineHeight:    1.7,
          }}>
            {/* UE 標題 */}
            <div style={{
              fontWeight: 700, fontSize: 'var(--type-label)',
              color: COLORS.ue, marginBottom: 10,
              display: "flex", justifyContent: "space-between",
            }}>
              <span>● {ue.id}</span>
              {ue.handoverTriggered && (
                <span style={{
                  color: COLORS.warn, fontSize: 'var(--type-detail)', fontWeight: 600,
                  background: "#f59e0b22", padding: "1px 8px", borderRadius: 4,
                }}>
                  ⚡ HO → {cellDisplay(ue.handoverTargetRuId)}
                </span>
              )}
            </div>

            <TwinBadge twin={ue.twin} />
            {/* Throughput（模擬後才顯示） */}
            {ue.dlThroughput !== undefined && (
              <div style={{
                display: "grid", gridTemplateColumns: "1fr 1fr",
                gap: "2px 16px", marginBottom: 10,
                padding: "8px 10px", borderRadius: 6,
                background: COLORS.surface, fontSize: 'var(--type-detail)',
              }}>
                <div>DL <span style={{ color: COLORS.accent3, fontWeight: 700 }}>
                  {ue.dlThroughput?.toFixed(1)} Mbps
                </span></div>
                <div>UL <span style={{ color: COLORS.accent3, fontWeight: 700 }}>
                  {ue.ulThroughput?.toFixed(1)} Mbps
                </span></div>
                <div>RB DL <span style={{ color: COLORS.warn }}>
                  {ue.rbUtilDl?.toFixed(1)}% ({ue.rbWidth} PRB)
                </span></div>
                <div>RB UL <span style={{ color: COLORS.warn }}>
                  {ue.rbUtilUl?.toFixed(1)}%
                </span></div>
              </div>
            )}

            {/* Serving Cell */}
            {serving && (
              <div style={{ marginBottom: 8 }}>
                <div style={{
                  color: COLORS.accent3, fontSize: 'var(--type-detail)', fontWeight: 700,
                  letterSpacing: "0.08em", marginBottom: 4,
                }}>
                  ▶ SERVING CELL
                </div>
                <div style={{
                  padding: "6px 10px", borderRadius: 6,
                  background: "#10b98120",
                  border: "1px solid #10b98144",
                  display: "grid", gridTemplateColumns: "auto 1fr 1fr",
                  gap: "0 12px", fontSize: 'var(--type-detail)',
                }}>
                  <span style={{ color: COLORS.ru, fontWeight: 700 }}>{cellDisplay(serving.ru_id)}</span>
                  <span>RSRP <b style={{ color: COLORS.accent3 }}>
                    {serving.rsrp_dbm?.toFixed(1)} dBm
                  </b></span>
                  <span>SINR <b style={{ color: COLORS.accent3 }}>
                    {serving.sinr_db?.toFixed(1)} dB
                  </b></span>
                  <span style={{ gridColumn: '1 / -1', marginTop: 4 }}>
                    Path Loss {serving.path_loss_db?.toFixed(2) ?? '-'} dB · 穿牆 {serving.wall_count ?? '-'} 道 · 額外衰減 {serving.wall_loss_db?.toFixed(1) ?? '-'} dB
                  </span>
                </div>
              </div>
            )}

            {/* Neighbor Cells */}
            {neighbors.length > 0 && (
              <div>
                <div style={{
                  color: COLORS.muted, fontSize: 'var(--type-detail)', fontWeight: 700,
                  letterSpacing: "0.08em", marginBottom: 4,
                }}>
                  NEIGHBOR CELLS
                </div>
                {neighbors.map((nb, i) => {
                  const nbColor = i === 0 ? COLORS.warn : i === 1 ? "#7c3aed" : COLORS.muted;
                  const rsrpDiff = serving
                    ? ((nb.rsrp_dbm ?? -999) - (serving.rsrp_dbm ?? -999)).toFixed(1)
                    : null;
                  return (
                    <div key={nb.ru_id} style={{
                      padding: "5px 10px", borderRadius: 6, marginBottom: 3,
                      background: nbColor + "15",
                      border: `1px solid ${nbColor}44`,
                      display: "grid", gridTemplateColumns: "auto 1fr 1fr auto",
                      gap: "0 10px", fontSize: 'var(--type-detail)', alignItems: "center",
                    }}>
                      <span style={{ color: nbColor, fontWeight: 700 }}>
                        {i === 0 ? "N1" : i === 1 ? "N2" : `N${i+1}`}
                      </span>
                      <span style={{ color: COLORS.muted }}>{cellDisplay(nb.ru_id)}</span>
                      <span>RSRP <b style={{ color: nbColor }}>
                        {nb.rsrp_dbm?.toFixed(1)} dBm
                      </b></span>
                      {rsrpDiff && (
                        <span style={{
                          fontSize: 'var(--type-detail)',
                          color: parseFloat(rsrpDiff) > -3 ? COLORS.warn : COLORS.muted,
                        }}>
                          Δ{rsrpDiff}dB
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <TwinDifferences node={ue} />
            {/* 尚未模擬的提示 */}
            {!hasMeas && (
              <div style={{ color: COLORS.muted, fontSize: 'var(--type-detail)', textAlign: "center", padding: 4 }}>
                {ue.twin ? '尚未收到配對來源的量測資料' : '尚未取得性能指標，請先執行模擬'}
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}
