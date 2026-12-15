import CanvasToolbar from './components/CanvasToolbar';
import UeBatchPanel from './components/UeBatchPanel';
import { batchDemandTargets } from './utils/canvasSelection';
import { useTopologyHistory } from './hooks/useTopologyHistory';
import { cellDisplay } from '../utils/cellDisplay';
import './digitalTwin/digitalTwin.css';
import { DARK_COLORS, projectTwin } from './digitalTwin/model';
import { TwinTheme } from './digitalTwin/Theme';
import { TwinBadge, TwinDifferences } from './digitalTwin/TwinDetails';
import TwinPairingPanel from './digitalTwin/TwinPairingPanel';
import { useTwinFeed } from './digitalTwin/useTwinFeed';
import { useTwinPrediction } from './digitalTwin/useTwinPrediction';
import ProjectPicker from './components/ProjectPicker';
import { watchServerSimulation } from './hooks/serverSimulation';
import { PmPhaseOne, DEFAULT_PM_CONFIG } from './components/PmPhaseOne';
import './TopologyBuilder.css';
import ScenarioLibrary from './components/ScenarioLibrary';
import { captureScenario, applyScenario } from './utils/scenarioTemplates';
import UeGroupControls from './components/UeGroupControls';
import { assignUeGroup, groupMemberPatch } from './utils/ueGroups';
import { initializeUe, resizeUePopulation } from './utils/ueBehavior';
import { useUeRadioInspection } from './hooks/useUeRadioInspection';
import UeRadioInspection from './components/UeRadioInspection';
import { filterPaths } from './utils/ueRadioInspection';
import { useSionnaCoverage } from './hooks/useSionnaCoverage';
import PropagationPanel from './components/PropagationPanel';
import { useLidarWalls, useMapWalls } from './hooks/useLidarWalls';
import { useFloorPlanLayer } from './hooks/useFloorPlanLayer';
import FloorPlanControls from './components/FloorPlanControls';
import { FLOOR_PLAN_WALL_SOURCE } from './utils/floorPlanWalls';
import { lidarBounds } from './utils/stcm';
import { useLidarLayer } from './hooks/useLidarLayer';
import LidarLayerControls from './components/LidarLayerControls';
import { getMaxRuIndex } from './utils/ruIds';
import { withRuIdentity } from './utils/ruIdentity';
import { applySpeedOverrides } from './utils/ueSpeed';
import WallMaterialControls from './components/WallMaterialControls';
import UeBehaviorControls from './components/UeBehaviorControls';
import { ACTIVITY_LABELS, inactiveUe, ueActivityAt, validUeSchedule } from './utils/ueSchedule';
import UeRouteLibrary from './components/UeRouteLibrary';
import { routeUsers, nextRouteColor } from './utils/ueRoutes';
import { isManualUe, resolveUeBehavior } from './utils/ueBehavior';
import { getServingMeasurement } from './utils/servingMeasurement';
import { HEATMAP_GRADIENT, HEATMAP_SCALES } from './utils/coverageHeatmap';
import TopologyLiveMetrics from './components/TopologyLiveMetrics';
import { aggregateRuMetrics, appendRuHistory } from './utils/ruHistory';
import { resetSimulationTrend, recordSimulationTrend } from './utils/radioControlTrend';
// src/pages/TopologyBuilder/TopologyBuilder.jsx
// 主頁面：只負責 state 宣告 + 佈局 JSX
// 所有業務邏輯已拆到 hooks/utils/components
import React, { useState, useEffect, useCallback } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip } from 'recharts';
import { TopoCanvas }      from './components/TopoCanvas';
import { Tag, Section, Field } from './components/TopoUI';
import { useSimulation }   from './hooks/useSimulation';
import { useSceneManager } from './hooks/useSceneManager';
import {
  calculatePeakThroughput,
  buildTopologyJson,
} from './utils/nrCalculator';
import {
  COLORS as LIGHT_COLORS,
  DEFAULT_SCENE,
  freqScsOptions,
  THREEGPP_BW_MAP,
  modulationOptions,
  caOptions,
  scalingFactorOptions,
  API_HEADERS,
} from './constants';
const Topology3D = React.lazy(() => import('./components/Topology3D'));
export default function TopologyBuilder({ wsRuUpdate, isActive = true, openSceneRequest = null, onContextChange, canOpenScene, onMonitor, onFocusModeChange, twinModeRequest = null, onTwinModeChange }) {
  const lidarLayer = useLidarLayer();
  const [navigationHeight, setNavigationHeight] = useState(0);
  useEffect(() => {
    const nav = document.querySelector('.app-navigation');
    if (!nav) return;
    const update = () => setNavigationHeight(nav.getBoundingClientRect().height);
    update();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const observer = new ResizeObserver(update); observer.observe(nav);
    return () => observer.disconnect();
  }, []);
  const [focused, setFocused] = useState(false);
  const [pmResult, setPmResult] = useState(null);
  const simulationUesRef = React.useRef([]);
  const ueSpeedOverridesRef = React.useRef(new Map());
  const ueDemandOverridesRef = React.useRef(new Map());
  const ueSettingsOverridesRef = React.useRef(new Map());
  const applyUeOverrides = useCallback((items, speeds) => items.map(ue => {
    const merged = { ...ue, ...ueDemandOverridesRef.current.get(ue.id), ...ueSettingsOverridesRef.current.get(ue.id) };
    return merged.behavior ? merged : applySpeedOverrides([merged], speeds)[0];
  }), []);

  const [jobBusy, setJobBusy] = useState(false);
  const [leftTab, setLeftTab] = useState("scene");
  // "field" | "scene" | "simulation"
  // ── 核心 State ────────────────────────────────────────────────
  const [scene,      setScene]      = useState({ ...DEFAULT_SCENE });
  const twinEnabled = !!scene.digital_twin?.enabled;
  const COLORS = twinEnabled ? DARK_COLORS : LIGHT_COLORS;
  const twinFeed = useTwinFeed(twinEnabled, isActive);
  const [rus,        setRus]        = useState([]);
  const latestRusRef = React.useRef(rus);
  latestRusRef.current = rus;
  const [ues,        setUes]        = useState([]);
  const [walls,      setWalls]      = useState([]);
  const latestWallsRef = React.useRef(walls);
  latestWallsRef.current = walls;
  const [propagationResult, setPropagationResult] = useState(null);
  const propagationResultRef = React.useRef(null);
  const [propagationError, setPropagationError] = useState('');
  const [sionnaHealth, setSionnaHealth] = useState('');
  const [viewMode, setViewMode] = useState('2d');
  const [canvasZoom, setCanvasZoom] = useState(1);
  const [resetView, setResetView] = useState(0);
  const [canvasLayers, setCanvasLayers] = useState({walls:true,coverage:true,links:true,routes:true});
  const [backgroundLocked, setBackgroundLocked] = useState(true);
  const [selectedUeIds, setSelectedUeIds] = useState([]);

  const [wallHeight, setWallHeight] = useState(3);
  const [wallThickness, setWallThickness] = useState(0.2);
  const [wallMaterialId, setWallMaterialId] = useState('concrete');
  const [showMultipath, setShowMultipath] = useState(true);
  const [pathRuFilter, setPathRuFilter] = useState('serving');
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [heatmapMetric, setHeatmapMetric] = useState('rsrp');
  const [heatmapOpacity, setHeatmapOpacity] = useState(0.35);
  const [heatmapHeight, setHeatmapHeight] = useState(1.5);
  const [heatmapCellSize, setHeatmapCellSize] = useState(2);
  const sionnaCoverage = useSionnaCoverage({ scene, rus, walls, cellSize: heatmapCellSize, height: heatmapHeight,
    enabled: isActive && viewMode === '3d' && showHeatmap });

  const floorPlan = useFloorPlanLayer();

  const [selectedId, setSelectedId] = useState(null);
  const [addMode,    setAddMode]    = useState(null);  // "ru" | "wall" | null
  const [rightTab,  setrightTab]  = useState("list"); // "list" | "detail" | "output"
  const detailsRef = React.useRef(null);
  const nodeListRef = React.useRef(null);
  const selectNode = useCallback(id => {
    setPreviewRouteId(null);
    setSelectedId(id);
    setSelectedUeIds([]);
    setAddMode(null);
    setrightTab('detail');
    setFocused(false);
  }, []);
  useEffect(() => {
    if (!selectedId) return;
    if (rightTab === 'detail') detailsRef.current?.scrollTo?.({ top: 0 });
    if (rightTab === 'list') {
      const items = nodeListRef.current?.querySelectorAll('[data-topology-node]') || [];
      [...items].find(item => item.dataset.topologyNode === selectedId)?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [selectedId, rightTab]);
  const [exported,   setExported]   = useState(null);
  const [tooltip,    setTooltip]    = useState(null);
  //const [isLoading,  setIsLoading]  = useState(false);
  // ── UE SIMMLATOR ───────────────────────────────────────────────────

  const [ueRoute, setUeRoute] = useState([]);
  const [showAllRoutes, setShowAllRoutes] = useState(false);
  const [hideInactiveUes, setHideInactiveUes] = useState(false);
  const [previewRouteId, setPreviewRouteId] = useState(null);
  const routeLibrary = React.useMemo(() => scene.ue_routes || [], [scene.ue_routes]);
  const globalRoute = routeLibrary.find(route => route.id === scene.default_ue_route_id)?.points || ueRoute;

  // ── Derived ───────────────────────────────────────────────────
  useEffect(() => {
    setSelectedUeIds(previous => {
      const next = previous.filter(id => ues.some(ue => ue.id === id));
      return next.length === previous.length ? previous : next;
    });
  }, [ues]);
  const selectedRU = rus.find(r => r.id === selectedId);
  const selectedUE = ues.find(u => u.id === selectedId);

  const peakThroughput = selectedRU? calculatePeakThroughput(selectedRU): {
      dl: 0,
      ul: 0,
      currentPrb: 0,
      mcs: "-"
    };

  // ── Custom Hooks ──────────────────────────────────────────────
  const sim = useSimulation(scene, rus, setUes, globalRoute);
  const resolvedZones = React.useMemo(() => [], []);
  const ueGroups = scene.ue_groups || [];
  const behaviorConfig = React.useMemo(() => ({ zones: resolvedZones, mode: sim.movementMode, speed: sim.mobilitySpeed,
    routes: routeLibrary, route: globalRoute, defaultRouteId: scene.default_ue_route_id }), [resolvedZones, sim.movementMode, sim.mobilitySpeed, routeLibrary, globalRoute, scene.default_ue_route_id]);
  const simulationCanvasUes = ues.map(ue => {
    const status = ueActivityAt(ue, sim.currentTime, sim.simulationTime);
    return status === 'active' ? { ...ue, active: true, activityStatus: status } : inactiveUe(ue, status);
  });
  const sceneMgr = useSceneManager(
    setScene, setRus, setUes, setWalls, setSelectedId, setExported
  );
  useEffect(() => {
    setSelectedUeIds([]); setCanvasZoom(1); setResetView(value => value + 1); setAddMode(null);
  }, [sceneMgr.selectedSceneId]);
  useEffect(() => {
    if (addMode === 'wall') setCanvasLayers(previous => previous.walls ? previous : {...previous,walls:true});
    if (addMode === 'route') setCanvasLayers(previous => previous.routes ? previous : {...previous,routes:true});
  }, [addMode]);
  const liveProjection = projectTwin(scene, rus, ues, twinFeed.feed, null, twinFeed.now);
  const predictionScene = { ...scene, _twinWalls: walls };
  const twinEstimate = useTwinPrediction(twinEnabled, isActive, predictionScene, liveProjection.rus, liveProjection.ues, sceneMgr.selectedSceneId);
  const twinProjection = {rus:liveProjection.rus,ues:liveProjection.ues.map(u=>({...u,twin:{...u.twin,prediction:twinEstimate.prediction?.[u.id]}}))};
  const canvasUes = twinEnabled ? twinProjection.ues : simulationCanvasUes;
  const canvasRus = twinEnabled ? twinProjection.rus : rus;
  const selectedRadioUE = canvasUes.find(u=>u.id===selectedId);
  const selectedMeasurement = selectedRadioUE ? getServingMeasurement(selectedRadioUE) : null;
  const activeUeCount = canvasUes.filter(ue => ue.active).length;
  const selectedBehavior = selectedUE ? resolveUeBehavior(selectedUE, behaviorConfig) : null;
  const visibleRoutes = addMode === 'route'
    ? [...(showAllRoutes ? routeLibrary : []), { id: 'draft', name: '繪製中', points: ueRoute }]
    : showAllRoutes ? [...routeLibrary, ...(globalRoute.length && !scene.default_ue_route_id ? [{ id: 'global', name: '全域路線', points: globalRoute }] : [])]
    : previewRouteId ? routeLibrary.filter(route => route.id === previewRouteId)
    : selectedBehavior?.mode === 'route' ? [{ id: selectedBehavior.routeId || 'selected', name: selectedBehavior.routeName, color: selectedBehavior.routeColor, points: selectedBehavior.points }] : [];




  const inspectionUE = canvasUes.find(ue => ue.id === selectedId);
  const inspection = useUeRadioInspection({ scene, sceneId: sceneMgr.selectedSceneId, rus, walls, ue: inspectionUE,
    enabled: isActive && viewMode === '3d' && !!inspectionUE });
  useEffect(() => { setPathRuFilter('serving'); }, [selectedId]);

  useEffect(() => {
    propagationResultRef.current = null;
    setPropagationResult(null);
    setPropagationError('');
  }, [sceneMgr.selectedSceneId]);

  // ── wsRuUpdate：xApp 遠端更新 RU 參數 ─────────────────────────
  useEffect(() => {
    if (twinEnabled || !wsRuUpdate?.ruId) return;
    const fieldMap = {
      tddPattern:   "tdd_pattern",
      txPowerDbm:   "tx_power",
      bandwidthMhz: "bandwidth_mhz",
      scsKhz:       "scs_khz",
      pci:          "pci",
      plmn:         "plmn",
    };
    const updates = {};
    Object.entries(wsRuUpdate).forEach(([k, v]) => {
      const mapped = fieldMap[k];
      if (mapped && v != null) updates[mapped] = v;
    });
    if (!Object.keys(updates).length) return;
    setRus(prev => prev.map(ru =>
      ru.id === wsRuUpdate.ruId ? { ...ru, ...updates } : ru
    ));
  }, [wsRuUpdate, twinEnabled]);

  // 載入或切換場景時，同步目前場景的最大 RU 編號。
  const ruCounter = React.useRef(0);
  const manualUeCounter = React.useRef(0);
  useEffect(() => {
    ruCounter.current = getMaxRuIndex(rus);
  }, [rus]);

  const updateGlobalUeSettings = patch => setScene(previous => ({ ...previous, ue_defaults: {
    mode: sim.movementMode, speed: sim.mobilitySpeed, duration: sim.simulationTime, timeline: sim.ueTimeline,
    ...previous.ue_defaults, ...patch,
  } }));
  const updateUeTimeline = update => {
    const timeline = typeof update === 'function' ? update(sim.ueTimeline) : update;
    sim.setUeTimeline(timeline); updateGlobalUeSettings({ timeline });
  };

  // ── 新增 RU / UE ──────────────────────────────────────────────
  const handleCanvasClick = useCallback((x, y) => {
    if (!addMode) return;
    //const GRID_SIZE_M = 2;
    const fx = x;
    const fy = y;
    if (sim.isRunning || jobBusy || fx < 0 || fy < 0 || fx > scene.area_w || fy > scene.area_h) return;
    //const fx = Math.round(x / GRID_SIZE_M) * GRID_SIZE_M;
    //const fy = Math.round(y / GRID_SIZE_M) * GRID_SIZE_M;
    //const fx = Math.round(x * 10) / 10;
    //const fy = Math.round(y * 10) / 10;
    if (addMode === "ru") {
      ruCounter.current = Math.max(ruCounter.current, getMaxRuIndex(rus)) + 1;
      const ruIndex = ruCounter.current;
      const id = `RU${ruIndex}`;

      //const id = `RU${rus.length + 1}`;
      setRus(prev => [...prev, withRuIdentity({
        id,x: fx,y: fy,height: 5,
        azimuth: 0,tilt: 6,ant_gain: 10,antenna_pattern: 'tr38901',

        // ===== gNB / Cell =====
        gnb_id: scene.gnbId,

        // 舊模擬器使用的主 PCI
        //pci: primaryPci,

        // E2 Agent 使用的 Served Cells
        //served_cells: 
        //[{ nci: 2146304 + ruIndex, pci: primaryPci}],
        //pci: ((ruIndex - 1) * 3) % 1008,
        pci :scene.pci,
        frequency: "4850 MHz",
        plmn: "99966",
        tx_power: scene.tx_power,
        freq_scs_config: scene.freq_scs_config,
        bandwidth: scene.bandwidth,
        tdd_pattern: scene.tdd_pattern,
        modulation: scene.modulation,
        ca_count: scene.ca_count,
        scaling_factor: scene.scaling_factor,
        mimo_dl: scene.mimo_dl,
        mimo_ul: scene.mimo_ul,
        // 如果其他程式目前還在使用舊欄位，可以暫時保留
        bandwidth_mhz: parseFloat(scene.bandwidth),
        scs_khz: scene.scs_khz ?? 30,
      })]);

      setSelectedId(id);
    } else if (addMode === "ue" && !sim.isRunning) {
      const maxId = ues.reduce((max, ue) => {
        const match = /^UE(\d+)$/.exec(String(ue.id));
        return match ? Math.max(max, Number(match[1])) : max;
      }, 0);
      manualUeCounter.current = Math.max(manualUeCounter.current, maxId) + 1;
      const id = `UE${manualUeCounter.current}`;
      setUes(prev => [...prev, { id, x: fx, y: fy, speed: sim.mobilitySpeed, populationSource: 'manual', behavior: { mode: 'inherit' }, dl_demand: 100, ul_demand: 20, servingRuId: null }]);
      setSelectedId(id);
    } else if (addMode === "wall") {

    } else if (addMode === "route") {
      setUeRoute(prev => [
        ...prev,
        {
          x: fx,
          y: fy
        }
      ]);

    }
  }, [addMode, scene, rus, ues, sim.mobilitySpeed, sim.isRunning, jobBusy]);
  
  // ── 刪除選中節點 ──────────────────────────────────────────────
  const deleteSelected = useCallback(() => {
    if (sim.isRunning || jobBusy) return;
    if (selectedUeIds.length) {
      const ids = new Set(selectedUeIds);
      setUes(previous => previous.filter(ue => !ids.has(ue.id)));
      setScene(previous => !previous.digital_twin ? previous : {...previous,digital_twin:{...previous.digital_twin,
        ueBindings:Object.fromEntries(Object.entries(previous.digital_twin.ueBindings || {}).filter(([id]) => !ids.has(id)))}});
      setSelectedUeIds([]); setTooltip(null); return;
    }
    if (selectedRU) setRus(p => p.filter(r => r.id !== selectedId));
    if (selectedUE) setUes(p => p.filter(u => u.id !== selectedId));
    setScene(previous=>{if(!previous.digital_twin)return previous;const config={...previous.digital_twin};
      for(const key of ['ruBindings','ueBindings']){config[key]={...config[key]};delete config[key][selectedId];}
      return {...previous,digital_twin:config};});
    setTooltip(null);setSelectedId(null);
  }, [selectedRU, selectedUE, selectedId, selectedUeIds, sim.isRunning, jobBusy]);

  // ── ESC 鍵退出放置模式 ────────────────────────────────────────
  useEffect(() => {
    if (!isActive) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') { setAddMode(null); setSelectedUeIds([]); }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        // 有選中節點且不在輸入框時才刪除
        if (!focused && !sim.isRunning && !jobBusy && (selectedId || selectedUeIds.length) && !e.target.closest?.('input, textarea, select, [contenteditable=true]')) {
          e.preventDefault();
          deleteSelected();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [selectedId, selectedUeIds, deleteSelected, isActive, focused, sim.isRunning, jobBusy]);

  

  const toggleRuEnabled = (ruId) => {
    const next = latestRusRef.current.map(ru => ru.id === ruId ? { ...ru, enabled: ru.enabled === false } : ru);
    latestRusRef.current = next;
    setRus(next);
  };

  const updateRU = (field, val) => {
    if (['azimuth', 'tilt', 'ant_gain'].includes(field) && !Number.isFinite(val)) return;
    if (field === 'tilt' && (val < -90 || val > 90)) return;
    setRus(p => p.map(r => r.id === selectedRU.id ? withRuIdentity({ ...r, [field]: val }) : r));
  };
  const updateRUMultiple = (updates) => 
    setRus(p => p.map(r => r.id === selectedRU.id ? { ...r, ...updates }: r));

  const commitGroupPatches = patches => {
    patches.forEach((patch, id) => {
      ueSettingsOverridesRef.current.set(id, { ...ueSettingsOverridesRef.current.get(id), ...patch });
      if (patch.dl_demand != null) ueDemandOverridesRef.current.set(id, { dl_demand: patch.dl_demand, ul_demand: patch.ul_demand });
    });
    simulationUesRef.current = applyUeOverrides(simulationUesRef.current, ueSpeedOverridesRef.current);
    setUes(previous => previous.map(ue => ({ ...ue, ...patches.get(ue.id) })));
  };
  const createUeGroup = name => {
    if (ueGroups.some(group => group.name === name)) { alert('群組名稱已存在。'); return false; }
    const group = { id: `group-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name,
      behavior: { mode: 'inherit' }, dl_demand: scene.ue_defaults?.dlDemand ?? 100, ul_demand: scene.ue_defaults?.ulDemand ?? 20 };
    setScene(previous => ({ ...previous, ue_groups: [...(previous.ue_groups || []), group] }));
  };
  const assignGroup = (ueId, groupId) => {
    if (sim.isRunning) return;
    const ue = ues.find(item => item.id === ueId); if (!ue) return;
    const group = ueGroups.find(item => item.id === groupId);
    const next = assignUeGroup(ue, group);
    commitGroupPatches(new Map([[ueId, group ? groupMemberPatch(group) : { groupId: next.groupId }]]));
  };
  const batchAssignGroup = groupId => {
    if (sim.isRunning || jobBusy) return;
    const group = ueGroups.find(item => item.id === groupId);
    if (groupId && !group) return;
    commitGroupPatches(new Map(selectedUeIds.map(id => [id, group ? groupMemberPatch(group) : {groupId:null}])));
  };
  const batchDemand = patch => {
    if (sim.isRunning || jobBusy || !Number.isFinite(patch.dl_demand) || !Number.isFinite(patch.ul_demand) || patch.dl_demand < 0 || patch.ul_demand < 0) return;
    const affected = new Set(batchDemandTargets(ues, selectedUeIds));
    const groups = new Set(ues.filter(ue => selectedUeIds.includes(ue.id) && ue.groupId).map(ue => ue.groupId));
    setScene(previous => ({...previous,ue_groups:(previous.ue_groups || []).map(group => groups.has(group.id) ? {...group,...patch} : group)}));
    commitGroupPatches(new Map(ues.filter(ue => affected.has(ue.id)).map(ue => [ue.id,{...patch,populationSource:'manual'}])));
  };
  const updateUeGroup = (id, changes) => {
    if (sim.isRunning) return;
    const group = { ...ueGroups.find(item => item.id === id), ...changes };
    if (!validUeSchedule(group.behavior)) return;
    setScene(previous => ({ ...previous, ue_groups: (previous.ue_groups || []).map(item => item.id === id ? group : item) }));
    commitGroupPatches(new Map(ues.filter(ue => ue.groupId === id).map(ue => [ue.id, groupMemberPatch(group)])));
  };
  const deleteUeGroup = id => {
    if (sim.isRunning) return;
    setScene(previous => ({ ...previous, ue_groups: (previous.ue_groups || []).filter(item => item.id !== id) }));
    commitGroupPatches(new Map(ues.filter(ue => ue.groupId === id).map(ue => [ue.id, { groupId: null }])));
  };

  const updateUeBehavior = (ueId, changes) => {
    const group = ueGroups.find(group => group.id === ues.find(ue => ue.id === ueId)?.groupId);
    if (group) { updateUeGroup(group.id, { behavior: { ...group.behavior, ...changes } }); return; }
    const current = ues.find(ue => ue.id === ueId);
    if (!current) return;
    const latest = ueSettingsOverridesRef.current.get(ueId)?.behavior || current.behavior || {};
    const patch = { populationSource: 'manual', behavior: { ...latest, ...changes } };
    if (!validUeSchedule(patch.behavior)) return;
    ueSettingsOverridesRef.current.set(ueId, patch);
    simulationUesRef.current = applyUeOverrides(simulationUesRef.current, ueSpeedOverridesRef.current);
    setUes(previous => previous.map(ue => ue.id === ueId ? { ...ue, ...patch } : ue));
  };
  const saveSharedRoute = name => {
    if (ueRoute.length < 2) return false;
    if (routeLibrary.some(route => route.name === name)) { alert('路線名稱已存在，請使用不同名稱。'); return false; }
    const route = { id: `route-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, name, color: nextRouteColor(routeLibrary), points: ueRoute.map(point => ({ ...point })) };
    setScene(previous => ({ ...previous, ue_routes: [...(previous.ue_routes || []), route],
      default_ue_route_id: previous.default_ue_route_id || route.id }));
    setUeRoute([]); setAddMode(null); setPreviewRouteId(route.id); setShowAllRoutes(true);
    return true;
  };
  const renameSharedRoute = (id, name) => {
    if (routeLibrary.some(route => route.id !== id && route.name === name)) { alert('路線名稱已存在。'); return false; }
    setScene(previous => ({ ...previous, ue_routes: previous.ue_routes.map(route => route.id === id ? { ...route, name } : route) }));
    return true;
  };
  const deleteSharedRoute = id => {
    if (sim.isRunning || routeUsers(id, ues, scene.default_ue_route_id, sim.movementMode).length) return;
    setScene(previous => ({ ...previous, ue_routes: previous.ue_routes.filter(route => route.id !== id),
      default_ue_route_id: previous.default_ue_route_id === id ? '' : previous.default_ue_route_id }));
    setPreviewRouteId(null);
  };

  const updateUeDemand = (ueId, patch) => {
    const group = ueGroups.find(group => group.id === ues.find(ue => ue.id === ueId)?.groupId);
    if (group) { updateUeGroup(group.id, patch); return; }
    patch = { ...patch, populationSource: 'manual' };
    const current = ueDemandOverridesRef.current.get(ueId) || {};
    ueDemandOverridesRef.current.set(ueId, { ...current, ...patch });
    simulationUesRef.current = applyUeOverrides(simulationUesRef.current, ueSpeedOverridesRef.current);
    setUes(previous => previous.map(ue => ue.id === ueId ? { ...ue, ...patch } : ue));
  };

  const updateUE = (field, val) => {
    if (field === 'height') {
      if (!Number.isFinite(val) || val <= 0) return;
      ueSettingsOverridesRef.current.set(selectedId, { ...ueSettingsOverridesRef.current.get(selectedId), height: val });
      simulationUesRef.current = applyUeOverrides(simulationUesRef.current, ueSpeedOverridesRef.current);
    }
    if (field === 'dl_demand' || field === 'ul_demand') {
      if (!Number.isFinite(val) || val < 0) return;
      updateUeDemand(selectedId, { [field]: val });
      return;
    }
    if (field === "speed") {
      if (!Number.isFinite(val) || val < 0) return;
      updateUeBehavior(selectedId, { mode: selectedUE.behavior?.mode === 'inherit' || !selectedUE.behavior?.mode ? sim.movementMode : selectedUE.behavior.mode, speed: val });
      if (!Number.isFinite(val) || val < 0) return;
      ueSpeedOverridesRef.current.set(selectedId, val);
      simulationUesRef.current = applyUeOverrides(simulationUesRef.current, ueSpeedOverridesRef.current);
    }
    setUes(p => p.map(u => u.id === selectedId ? { ...u, [field]: val } : u));
  };

  const lidarWalls = useLidarWalls({ layer:lidarLayer, areaW:scene.area_w, areaH:scene.area_h,
    sceneId:sceneMgr.selectedSceneId, walls, setWalls, setScene, sceneImport:scene.lidar_import, disabled:sim.isRunning || jobBusy });
  const floorPlanBounds = floorPlan.map
    ? lidarBounds(floorPlan.map, scene.area_w, scene.area_h, floorPlan.settings) : null;
  const floorPlanWalls = useMapWalls({
    layer: floorPlan, areaW: scene.area_w, areaH: scene.area_h, sceneId: sceneMgr.selectedSceneId,
    walls, setWalls, setScene, sceneImport: scene.floor_plan_import,
    detectionScale: floorPlanBounds && { width: floorPlanBounds.width, height: floorPlanBounds.height },
    disabled: sim.isRunning || jobBusy || floorPlan.loading,
  }, FLOOR_PLAN_WALL_SOURCE);
  useEffect(()=>{onTwinModeChange?.({enabled:twinEnabled,locked:sim.isRunning || jobBusy});},[twinEnabled,sim.isRunning,jobBusy,onTwinModeChange]);
  const appliedTwinRequest = React.useRef(null);
  useEffect(()=>{
    if(!twinModeRequest || appliedTwinRequest.current===twinModeRequest.id)return;
    appliedTwinRequest.current=twinModeRequest.id;
    if(sim.isRunning || jobBusy)return;
    setTooltip(null);
    setScene(previous=>({...previous,digital_twin:{...previous.digital_twin,enabled:twinModeRequest.enabled}}));
  },[twinModeRequest,sim.isRunning,jobBusy]);

  const [projectId, setProjectId] = useState(() => {try{return sessionStorage.getItem('simulation-project-id') || '';}catch{return '';}});
  useEffect(() => {try{sessionStorage.setItem('simulation-project-id',projectId);}catch{}}, [projectId]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [sceneLoading, setSceneLoading] = useState(false);
  const [loadedRequest, setLoadedRequest] = useState(null);
  const [sceneLoadError, setSceneLoadError] = useState('');
  const [settingsSync, setSettingsSync] = useState('');
  const [liveEdited, setLiveEdited] = useState(false);
  const [jobStatus, setJobStatus] = useState('IDLE');
  const [liveRuntime, setLiveRuntime] = useState(null);
  const history = useTopologyHistory({
    snapshot: { scene, rus, ues, walls, ueRoute },
    scope: `${sceneMgr.selectedSceneId ?? 'draft'}:${sceneLoading}:${loadedRequest?.requestId ?? ''}`,
    disabled: sim.isRunning || sceneLoading || !!sceneLoadError,
    paused: jobBusy || saving,
    onRestore: value => {
      setScene(value.scene); setRus(value.rus); setUes(value.ues); setWalls(value.walls); setUeRoute(value.ueRoute);
      latestRusRef.current = value.rus; latestWallsRef.current = value.walls;
      simulationUesRef.current = value.ues;
      ueSpeedOverridesRef.current.clear(); ueDemandOverridesRef.current.clear(); ueSettingsOverridesRef.current.clear();
      setSelectedId(null); setAddMode(null); setTooltip(null); setExported(null);
      propagationResultRef.current = null; setPropagationResult(null);
    },
  });
  useEffect(() => {
    if (!isActive) return;
    const keydown = event => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey || event.target.closest?.('input, textarea, select, [contenteditable=true]')) return;
      if (event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) history.redo(); else history.undo();
      } else if (event.key.toLowerCase() === 'y') { event.preventDefault(); history.redo(); }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, [isActive, history]);

  const watchedTask = React.useRef(null);
  const settingsButton = React.useRef(null);
  useEffect(() => {
    onFocusModeChange?.(focused && isActive);
    if (focused && isActive) settingsButton.current?.focus({ preventScroll: true });
  }, [focused, isActive, onFocusModeChange]);
  const [baselineVersion, setBaselineVersion] = useState(0);
  const [baseline, setBaseline] = useState({ version: -1, signature: null });
  const captureSavedScene = useCallback(() => setBaselineVersion(version => version + 1), []);
  const signature = React.useMemo(() => JSON.stringify([sceneMgr.sceneName, projectId, scene, rus, ues, walls]),
    [sceneMgr.sceneName, projectId, scene, rus, ues, walls]);
  useEffect(() => {
    if (baseline.version !== baselineVersion) {
      setBaseline({ version: baselineVersion, signature });
    }
  }, [baseline.version, baselineVersion, signature]);
  const dirty = liveEdited || (!sim.isRunning && baseline.version === baselineVersion && signature !== baseline.signature);
  const confirmSceneChange = () => !saving && !jobBusy &&
    (!dirty || window.confirm('這個場景有未儲存的變更。確定要切換場景？'));
  if (canOpenScene) canOpenScene.current = confirmSceneChange;

  useEffect(() => {
    if (isActive && !sceneLoading && !sceneLoadError && openSceneRequest === loadedRequest) {
      onContextChange?.({ sceneId: sceneMgr.selectedSceneId, projectId });
    }
  }, [isActive, sceneLoading, sceneLoadError, sceneMgr.selectedSceneId, projectId, onContextChange, openSceneRequest, loadedRequest]);

  useEffect(() => {
    if (!dirty) return;
    const warn = event => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const resetSceneControls = () => {
    floorPlan.clear();
    pendingSettingsRef.current = null;
    ueSpeedOverridesRef.current.clear();
    ueDemandOverridesRef.current.clear();
    ueSettingsOverridesRef.current.clear();
    setUeRoute([]);
    setPreviewRouteId(null);
    setSaveError('');
    setPropagationError('');
    setJobStatus('IDLE');
    setFocused(false);
    setLiveRuntime(null);
    watchedTask.current = null;
    setSettingsSync('');
    setLiveEdited(false);
    setPmResult(null);
    setPropagationResult(null);
    sim.restoreSimulation(false, 0);
  };

  const saveScene = async () => {
    if (saving || !sceneMgr.sceneName.trim()) return;
    setSaving(true);
    setSaveError('');
    try {
      await sceneMgr.saveCurrentScene(scene, rus, ues, walls, { projectId, inline: true });
      setLiveEdited(false);
      captureSavedScene();
    } catch (error) {
      setSaveError(`儲存失敗：${error.message}`);
    } finally {
      setSaving(false);
    }
  };

  const syncedSettingsRef = React.useRef('');
  const pendingSettingsRef = React.useRef(null);
  const readSettings = useCallback((runtimeScene, runtimeRus, runtimeUes) => ({
    scene: Object.fromEntries(['ue_defaults', 'ue_routes', 'default_ue_route_id', 'ue_groups'].filter(key => runtimeScene[key] !== undefined).map(key => [key, runtimeScene[key]])),
    rus: runtimeRus.map(ru => Object.fromEntries(['id', 'enabled', 'tx_power', 'azimuth', 'tilt', 'ant_gain', 'antenna_pattern'].filter(key => ru[key] !== undefined).map(key => [key, ru[key]]))),
    ues: runtimeUes.map(ue => Object.fromEntries(['id', 'behavior', 'speed', 'dl_demand', 'ul_demand', 'groupId', 'populationSource', 'height'].filter(key => ue[key] !== undefined).map(key => [key, ue[key]]))),
  }), []);
  const consumeJobRef = React.useRef(null);
  consumeJobRef.current = (result, { applyTerminal = false } = {}) => {
    if (twinEnabled) return;
    setJobStatus(result.status);
    let runtime = result.data;
    const running = ['RUNNING', 'STARTING'].includes(result.status);
    if (running && watchedTask.current !== result.taskId) {
      watchedTask.current = result.taskId;
      setLiveRuntime(null);
      setFocused(true);
      setAddMode(null);
      setTooltip(null);
    }
    if (result.runId && result.tick >= 0 && runtime?.rus && runtime?.ues) {
      const liveRus = runtime.rus.map(ru => ({ ...ru, sceneId: result.sceneId }));
      const liveUes = runtime.ues.filter(ue => ue.active !== false).map(ue => {
        const serving = getServingMeasurement(ue);
        return { ...ue, sceneId: result.sceneId,
          calculatedSinr: serving?.sinr ?? ue.calculatedSinr, calculatedRsrp: serving?.rsrp ?? ue.calculatedRsrp };
      });
      const finiteReadings = field => liveUes.map(ue => ue[field])
        .filter(value => value != null && value !== '' && Number.isFinite(Number(value))).map(Number);
      const sum = values => values.reduce((total, value) => total + value, 0);
      const average = field => {
        const readings = finiteReadings(field);
        return readings.length ? sum(readings) / readings.length : null;
      };
      const last = { tick: result.tick, ruCount: liveRus.length, ueCount: liveUes.length,
        dl: sum(finiteReadings('dlThroughput')), ul: sum(finiteReadings('ulThroughput')),
        sinr: average('calculatedSinr'), rsrp: average('calculatedRsrp') };
      const timestamp = Date.now();
      setLiveRuntime(previous => {
        const sameRun = previous?.runId === result.runId && previous?.sceneId === result.sceneId;
        if (sameRun && previous.last.tick >= result.tick) return previous;
        const history = appendRuHistory(sameRun ? previous.history : [], timestamp, aggregateRuMetrics(liveRus, liveUes));
        return { sceneId: result.sceneId, taskId: result.taskId, runId: result.runId, last, history };
      });
    }

    // Terminal snapshots are historical results, not the next scenario's editable configuration.
    if (!running && !applyTerminal) {
      sim.restoreSimulation(false, result.tick || 0);
      if (runtime?.pm) setPmResult(runtime.pm);
      if (result.error) setPropagationError(`後端模擬已停止：${result.error}`);
      return;
    }
    const pending = pendingSettingsRef.current;
    if (runtime && pending && result.status === 'RUNNING') {
      const overlay = (items, patches) => items.map(item => ({ ...item, ...patches.find(patch => patch.id === item.id) }));
      runtime = { ...runtime, scene: { ...runtime.scene, ...pending.scene }, rus: overlay(runtime.rus || [], pending.rus), ues: overlay(runtime.ues || [], pending.ues) };
    }
    if (['RUNNING', 'STARTING'].includes(result.status) && result.projectId) setProjectId(String(result.projectId));
    sim.restoreSimulation(['RUNNING', 'STARTING'].includes(result.status), result.tick || 0);
    if (runtime && result.status !== 'IDLE') {
      captureSavedScene();
      if (!pending) syncedSettingsRef.current = JSON.stringify(readSettings(runtime.scene || scene, runtime.rus || rus, runtime.ues || []));
      if (runtime.scene) setScene(runtime.scene);
      if (runtime.rus) setRus(runtime.rus);
      if (runtime.walls) setWalls(runtime.walls);
      if (runtime.ues) { setUes(runtime.ues); simulationUesRef.current = runtime.ues; }
      setPmResult(runtime.pm || null);
      setPropagationResult({ propagation_details: runtime.propagation_details, propagation_comparison: runtime.propagation_comparison });
      setPropagationError(result.error ? `後端模擬已停止：${result.error}` : '');
      if (result.runId && result.tick >= 0) recordSimulationTrend(result.sceneId, { tick: result.tick, data: runtime });
    }
  };
  useEffect(() => {
    const id = sceneMgr.selectedSceneId;
    if (!id || !isActive || twinEnabled) return;
    return watchServerSimulation(id, result => consumeJobRef.current(result),
      error => setPropagationError(`無法取得後端模擬狀態：${error.message}；後端任務不會因此停止。`));
  }, [sceneMgr.selectedSceneId, isActive, twinEnabled]);
  const loadActiveSceneRef = React.useRef(sceneMgr.loadScene);
  loadActiveSceneRef.current = sceneMgr.loadScene;
  useEffect(() => {
    let alive = true;
    if (openSceneRequest) return;
    fetch('/api/simulation-jobs').then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(async jobs => {
      const active = jobs.find(job => ['RUNNING', 'STARTING'].includes(job.status));
      if (!active) return;
      const response = await fetch(`/api/scenes/${active.sceneId}`);
      if (response.ok && alive) { const saved = await response.json(); if (alive) { captureSavedScene(); loadActiveSceneRef.current(saved.scene || saved, { silent: true }); } }
    }).catch(() => {});
    return () => { alive = false; };
  }, [openSceneRequest, captureSavedScene]);
  const applySceneRequest = React.useRef(null);
  applySceneRequest.current = (request, saved) => {
    resetSceneControls();
    captureSavedScene();
    setProjectId(String(request.projectId || saved?.projectId || ''));
    if (saved) sceneMgr.loadScene(saved, { silent: true });
    else {
      setLeftTab('scene');
      sceneMgr.handleCreateScene();
    }
  };
  useEffect(() => {
    if (!openSceneRequest) return;
    setSceneLoadError('');
    if (!openSceneRequest.sceneId) {
      setSceneLoading(false);
      applySceneRequest.current(openSceneRequest);
      setLoadedRequest(openSceneRequest);
      return;
    }

    let alive = true;
    setSceneLoading(true);
    fetch(`/api/scenes/${openSceneRequest.sceneId}`).then(async response => {
      if (!response.ok) throw new Error('無法載入場景。請回到專案確認場景是否仍存在，或重新開啟。');
      const saved = await response.json();
      if (alive) {
        applySceneRequest.current(openSceneRequest, saved.scene || saved);
        setLoadedRequest(openSceneRequest);
      }
    }).catch(error => { if (alive) setSceneLoadError(error.message); })
      .finally(() => { if (alive) setSceneLoading(false); });
    return () => { alive = false; };
  }, [openSceneRequest]);
  // Editing UE demand/behavior and RU switches updates the running server job.
  useEffect(() => {
    if (twinEnabled || !sim.isRunning || jobBusy || !sceneMgr.selectedSceneId) return;
    const settings = readSettings(scene, rus, ues), signature = JSON.stringify(settings);
    if (signature === syncedSettingsRef.current) return;
    pendingSettingsRef.current = settings;
    setSettingsSync('同步設定中…');
    setLiveEdited(true);
    let canceled = false;
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/simulation-jobs/${sceneMgr.selectedSceneId}/settings`, { method: 'PATCH', headers: API_HEADERS, body: JSON.stringify(settings) });
        if (!response.ok) throw new Error(await response.text());
        if (canceled) return;
        syncedSettingsRef.current = signature;
        if (pendingSettingsRef.current === settings) pendingSettingsRef.current = null;
        setSettingsSync('設定已同步');
      } catch (error) {
        if (!canceled) setSettingsSync(`同步設定失敗：${error.message}`);
      }
    }, 200);
    return () => { canceled = true; clearTimeout(timer); };
  }, [scene, rus, ues, sim.isRunning, jobBusy, sceneMgr.selectedSceneId, readSettings, twinEnabled]);

  const startRequirements = [
    twinEnabled && '切換為 Emulator 模式',
    !sceneMgr.selectedSceneId && '儲存場景',
    !rus.length && "放置至少一個 Cell",
    !projectId && '選擇所屬專案',
  ].filter(Boolean);

  const handleStartSimulation = async () => {
    if (jobBusy) return;
    if (startRequirements.length || sceneLoading || sceneLoadError) return;
    pendingSettingsRef.current = null;
    setJobBusy(true); setPropagationError('');
    let routes = scene.ue_routes || [], defaultRouteId = scene.default_ue_route_id;
    if (!defaultRouteId && globalRoute.length >= 2) { defaultRouteId = 'active-global-route'; routes = [...routes, { id: defaultRouteId, name: '全域路線', points: globalRoute }]; }
    const runtimeScene = { ...scene, ue_routes: routes, default_ue_route_id: defaultRouteId,
      ue_defaults: { ...scene.ue_defaults, mode: sim.movementMode, speed: sim.mobilitySpeed, duration: sim.simulationTime, timeline: sim.ueTimeline, a3Offset: sim.a3Offset, timeToTrigger: sim.timeToTrigger },
      pm_config: { ...DEFAULT_PM_CONFIG, ...scene.pm_config } };
    try {
      const response = await fetch(`/api/simulation-jobs/${sceneMgr.selectedSceneId}/start`, {
        method: 'POST', headers: API_HEADERS, body: JSON.stringify({ projectId: Number(projectId), scene: runtimeScene, rus, ues, walls }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || result.error || `HTTP ${response.status}`);
      resetSimulationTrend(sceneMgr.selectedSceneId);
      if (['STARTING', 'RUNNING', 'COMPLETED'].includes(result.status)) {
        setLiveRuntime(null);
        setFocused(true);
        setAddMode(null);
      }
      consumeJobRef.current(result);
    } catch (error) { setPropagationError(`無法啟動後端模擬：${error.message}`); }
    finally { setJobBusy(false); }
  };
  const handleStopSimulation = async () => {
    if (!sceneMgr.selectedSceneId || jobBusy) return;
    setJobBusy(true);
    try {
      const response = await fetch(`/api/simulation-jobs/${sceneMgr.selectedSceneId}/stop`, { method: 'POST', headers: API_HEADERS });
      if (!response.ok) throw new Error(await response.text());
      pendingSettingsRef.current = null;
      consumeJobRef.current(await response.json(), { applyTerminal: true });
      return true;
    } catch (error) { setPropagationError(`停止後端模擬失敗：${error.message}`); return false; }
    finally { setJobBusy(false); }
  };
  const handleClearUes = async () => {
    if (jobBusy) return;
    if (!window.confirm(`將清除 ${ues.length} 個 UE${sim.isRunning ? '並停止本輪模擬' : ''}。可用「復原」恢復編輯配置；不會恢復已停止的模擬。確定清除？`)) return;
    if (twinEnabled) {setUes([]);setTooltip(null);setSelectedId(null);setScene(prev=>({...prev,digital_twin:{...prev.digital_twin,ueBindings:{}}}));return;}
    setJobBusy(true);
    try {
    if (sceneMgr.selectedSceneId) {
      try {
        const response = await fetch(`/api/simulation-jobs/${sceneMgr.selectedSceneId}/ues`, { method: 'DELETE', headers: API_HEADERS });
        if (!response.ok) throw new Error(await response.text());
        consumeJobRef.current(await response.json(), { applyTerminal: true });
      } catch (error) { setPropagationError(`清除 UE 失敗：${error.message}`); return; }
    }
    pendingSettingsRef.current = null;
    simulationUesRef.current = [];
    ueSpeedOverridesRef.current.clear();
    ueDemandOverridesRef.current.clear();
    ueSettingsOverridesRef.current.clear();
    manualUeCounter.current = 0;
    sim.resetSimulation();
    setPmResult(null);
    updateUeTimeline([{ t: 0, count: 0 }]);
    if (selectedUE) setSelectedId(null);
    setAddMode(null); setTooltip(null); setrightTab('list');
    propagationResultRef.current = null;
    setPropagationResult(null); setPropagationError(''); setExported(null);
    } finally { setJobBusy(false); }
  };
  // ── 匯出 JSON ─────────────────────────────────────────────────
  const handleExport = useCallback(() => {
    const json   = JSON.stringify(buildTopologyJson(scene, rus, ues, walls, sceneMgr.sceneName), null, 2);
    const blob   = new Blob([json], { type: 'application/json' });
    const url    = URL.createObjectURL(blob);
    const link   = document.createElement('a');
    link.href     = url;
    link.download = `topology_${Date.now()}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setExported(json);
  }, [scene, rus, ues, walls, sceneMgr.sceneName]);

  // ── 可用頻寬選項（依 freq_scs_config 動態更新）────────────────
  const bwOptions = selectedRU? (THREEGPP_BW_MAP[selectedRU.freq_scs_config] || []).map(b => ({
    value: b.value, label: b.label,
  })): [];

  // ── 按鈕樣式工廠 ──────────────────────────────────────────────
  const btn = (active, color = COLORS.accent) => ({
    padding: "6px 14px", borderRadius: 6, fontSize: 'var(--type-detail)',
    fontFamily: 'var(--font-ui)', cursor: "pointer", fontWeight: 600,
    letterSpacing: "0.04em", border: "none",
    background: active ? color : COLORS.card,
    color: active ? COLORS.bg : color,
    outline: `1px solid ${color}`,
  });

  // ══════════════════════════════════════════════════════════════
  //  JSX
  // ══════════════════════════════════════════════════════════════
  return (
    <TwinTheme.Provider value={COLORS}><div className={`topology-page${twinEnabled ? " ran-digital-twin" : ""}${focused ? " topology-focused" : ""}`} style={{
      minHeight: "100vh",
      color: COLORS.text, fontFamily: 'var(--font-ui)', padding: 16,
    }}>
      {(focused || (!twinEnabled && jobStatus !== 'IDLE')) && (
        <div className="topology-monitor-toolbar">
          {focused && <span>{sceneMgr.selectedSceneName || sceneMgr.sceneName}</span>}
          <button type="button" ref={settingsButton} aria-expanded={!focused}
            onClick={() => { setFocused(current => !current); setAddMode(null); setTooltip(null); }}
            style={btn(true, COLORS.accent)}>設定</button>
        </div>
      )}
      <div hidden={focused}>
      {/* ── Header ────────────────────────────────────────────── */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div>
            <h1 style={{ margin: '0 0 4px', color: COLORS.text }}>拓樸設定</h1>
            <div style={{ fontSize: 'var(--type-detail)', color: COLORS.muted, letterSpacing: "0.08em" }}>
              {sceneMgr.sceneName || '未命名場景'} · {saving ? '儲存中…' : dirty ? '有未儲存變更' : sceneMgr.selectedSceneId ? '已儲存' : '尚未儲存'}
              {' · '}{({ STARTING: '啟動中', RUNNING: '執行中', STOPPED: '已停止', COMPLETED: '已完成', FAILED: '失敗' })[jobStatus] || '未執行'}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button onClick={saveScene} disabled={saving || sceneLoading || !!sceneLoadError || !sceneMgr.sceneName?.trim()}
            style={btn(true, COLORS.accent)}>{saving ? '儲存中…' : '儲存場景'}</button>
          {onMonitor && <button disabled={saving || !sceneMgr.selectedSceneId || sceneLoading || !!sceneLoadError}
            onClick={() => onMonitor({ sceneId: sceneMgr.selectedSceneId, sceneName: sceneMgr.selectedSceneName, projectId,
              ...(watchedTask.current ? { taskId: watchedTask.current, runId: liveRuntime?.runId, status: jobStatus } : {}),
            })}
            style={btn(false, COLORS.accent)}>查看即時狀態</button>}
          <button onClick={handleExport} style={btn(false, COLORS.accent3)}>⬇ 匯出 JSON</button>

        </div>
      </div>

      {/* ── 主體：左側設定 + 中間畫布 + 右側面板 ─────────────────── */}

      {sceneLoading && <p role="status">正在載入場景…</p>}
      {sceneLoadError && <p role="alert">{sceneLoadError}</p>}
      {saveError && <p role="alert">{saveError}</p>}
      </div>
      <section className="topology-control-bar" aria-label="模擬控制列"
        style={{ background: COLORS.bg, borderColor: COLORS.border, top: navigationHeight }}>
        <div className="topology-control-main">
          <ProjectPicker value={projectId} onChange={setProjectId}
            disabled={sim.isRunning || jobBusy || saving || sceneLoading || !!sceneLoadError} isActive={isActive} />
          <div className="topology-control-actions">
            <button type="button" disabled={jobBusy || saving || sceneLoading || !!sceneLoadError || (!sim.isRunning && startRequirements.length > 0)}
              onClick={sim.isRunning ? handleStopSimulation : handleStartSimulation}
              style={btn(sim.isRunning, sim.isRunning ? '#ef4444' : COLORS.accent3)}>
              {jobBusy ? '處理中…' : sim.isRunning ? '⏹ 停止' : '▶ 開始情境模擬'}
            </button>
            <button type="button" disabled={jobBusy || saving || sceneLoading || !!sceneLoadError}
              onClick={handleClearUes} style={btn(false, '#ef4444')}>清除全部 UE（{ues.length}）</button>
            <button type="button" disabled={!history.canUndo} onClick={history.undo} style={btn(false)} title="復原編輯（Ctrl / ⌘ + Z）">↶ 復原</button>
            <button type="button" disabled={!history.canRedo} onClick={history.redo} style={btn(false)} title="重做編輯（Ctrl / ⌘ + Shift + Z）">↷ 重做</button>
          </div>
        </div>
        <div className="topology-control-status">
          <span>{sceneMgr.sceneName || '未命名場景'} · {twinEnabled ? 'Digital Twin' : ({ STARTING:'啟動中', RUNNING:'執行中', STOPPED:'已停止', COMPLETED:'已完成', FAILED:'失敗' }[jobStatus] || '編輯中')}</span>
          {!twinEnabled && <><span>Tick {sim.currentTime} / {sim.simulationTime} 秒</span>
            <progress aria-label="模擬進度" value={Math.min(sim.currentTime, sim.simulationTime)} max={Math.max(1,sim.simulationTime)} /></>}
          <span>{dirty ? '● 尚未儲存' : sceneMgr.selectedSceneId ? '已儲存' : '尚未儲存場景'}</span>
        </div>
        {!sim.isRunning && !twinEnabled && startRequirements.length > 0 && <small>開始前請先{startRequirements.join('、')}。</small>}
        <small>{sim.isRunning ? '執行中暫停復原／重做；可即時調整的設定會同步到後端。' : '復原／重做保留最近 40 步編輯；切換場景或開始模擬後重設。'}</small>
        {sim.isRunning && settingsSync && <div role="status">{settingsSync}</div>}
        {propagationError && <div role="alert" className="topology-control-error">{propagationError}</div>}
      </section>
      <div className="topology-layout" inert={sceneLoading || !!sceneLoadError || saving}>

        {/* ── 左側：設定面板 ───────────────────────────── */}
        <div className="topology-settings" hidden={focused}>

        <div style={{
            background: COLORS.card,
            borderRadius: 10,
            border: `1px solid ${COLORS.border}`,
            overflow: "hidden",
        }}>

            {/* Tab Bar */}
            <div style={{
            display: "flex",
            borderBottom: `1px solid ${COLORS.border}`,
            }}>

            {[
                ["scene", "場景設定"],
                ["simulation", "情境模擬"],
            ].map(([tab, label]) => (
                <button
                key={tab}
                onClick={() => setLeftTab(tab)}
                style={{
                    flex: 1,
                    padding: "10px 0",
                    border: "none",
                    cursor: "pointer",

                    background:
                    leftTab === tab
                        ? COLORS.accent + "22"
                        : "transparent",

                    color:
                    leftTab === tab
                        ? COLORS.accent
                        : COLORS.muted,

                    borderBottom:
                    leftTab === tab
                        ? `2px solid ${COLORS.accent}`
                        : "2px solid transparent",

                    fontSize: 'var(--type-detail)',
                    fontFamily: 'var(--font-ui)',
                    fontWeight: 600,
                    letterSpacing: "0.04em",
                }}
                >
                {label}
                </button>
            ))}

            </div>


            {/* Content */}
            <div style={{
            padding: 14,
            maxHeight: "calc(100vh - 180px)",
            overflowY: "auto",
            }}>

            {/* ═══════════════════════════════════════
                場域參數
            ═══════════════════════════════════════ */}
            {leftTab === "scene" && (
                <div>

                {/* 場景管理 */}
                <Section title="場景管理">
                  <Field label="場域寬" type="number" value={scene.area_w} min={10} unit="m"
                    onChange={v => setScene(p => ({ ...p, area_w: v }))} />
                  <Field label="場域長" type="number" value={scene.area_h} min={10} unit="m"
                    onChange={v => setScene(p => ({ ...p, area_h: v }))} />
                  <Field label="場景名稱" value={sceneMgr.sceneName}
                    onChange={sceneMgr.setSceneName} />
                  <div style={{display: "grid",gridTemplateColumns: "1fr 1fr",gap: 6,marginBottom: 10,}}>
                    <button
                      onClick={() => { if (confirmSceneChange()) { resetSceneControls(); captureSavedScene(); sceneMgr.handleCreateScene(); } }}
                      style={btn(false, COLORS.accent3)}
                    >
                      ➕ 新增
                    </button>
                    <button
                      onClick={async () => { await sceneMgr.deleteScene(() => { captureSavedScene(); resetSceneControls(); }); }}
                      style={btn(false, "#ef4444")}
                    >
                      🗑 刪除
                    </button>
                  </div>

                  <div style={{
                    color: COLORS.muted,
                    fontSize: 'var(--type-detail)',
                    marginBottom: 6,
                  }}>
                    已儲存場景
                  </div>

                  <div style={{
                    maxHeight: 260,
                    overflowY: "auto",
                  }}>

                    {sceneMgr.savedScenes.map(s => (
                      <div
                        key={s.id}
                        onClick={() => {
                          if (!confirmSceneChange()) return;
                          resetSceneControls();
                          captureSavedScene();
                          setProjectId(String(s.projectId || ''));
                          sceneMgr.loadScene(s);
                        }}
                        style={{
                          padding: "8px 10px",
                          borderRadius: 6,
                          marginBottom: 5,
                          cursor: "pointer",

                          background:
                            sceneMgr.selectedSceneId === s.id
                              ? COLORS.accent + "22"
                              : COLORS.card,

                          border:
                            `1px solid ${
                              sceneMgr.selectedSceneId === s.id
                                ? COLORS.accent + "66"
                                : COLORS.border
                            }`,

                          fontSize: 'var(--type-detail)',
                          color: COLORS.text,
                        }}
                      >
                        {s.name}
                      </div>
                    ))}

                    {sceneMgr.savedScenes.length === 0 && (
                      <div style={{
                        color: COLORS.muted,
                        fontSize: 'var(--type-detail)',
                        textAlign: "center",
                        padding: 12,
                      }}>
                        尚無儲存的場景
                      </div>
                    )}

                  </div>

                </Section>
                <FloorPlanControls locked={backgroundLocked} layer={floorPlan} detection={{ ...floorPlanWalls,
                  analyze: () => { setViewMode('2d'); floorPlanWalls.analyze(); },
                  apply: () => { floorPlanWalls.apply(); setAddMode(null); setViewMode('2d'); },
                }} disabled={sim.isRunning || jobBusy} />

                <LidarLayerControls locked={backgroundLocked} layer={lidarLayer} detection={{ ...lidarWalls,
                    analyze:() => { setViewMode('2d'); lidarWalls.analyze(); },
                    apply:() => { lidarWalls.apply(); setAddMode(null); setViewMode('2d'); },
                  }} disabled={sim.isRunning || jobBusy}
                  onUseMapSize={() => {
                    if (!lidarLayer.map || sim.isRunning || jobBusy || backgroundLocked) return;
                    setScene(previous => ({...previous,area_w:Number(lidarLayer.map.widthM.toFixed(3)),area_h:Number(lidarLayer.map.heightM.toFixed(3))}));
                    lidarLayer.setSettings(previous => ({...previous,sizeMode:'actual',scale:1,offsetX:0,offsetY:0}));
                  }} />

                <WallMaterialControls height={wallHeight} onHeight={setWallHeight} thickness={wallThickness} onThickness={setWallThickness} material={wallMaterialId} onMaterial={setWallMaterialId} walls={walls} setWalls={setWalls} />

                {["ru","ue","wall","route"].includes(addMode) && (
                    <div style={{
                    marginTop: 8,
                    padding: 8,
                    borderRadius: 6,
                    fontSize: 'var(--type-detail)',
                    textAlign: "center",
                    background: COLORS.accent + "15",
                    color: COLORS.accent,
                    }}>
                    點擊畫布放置{" "}
                    {addMode === "ru"
                        ? "Cell"
                        : addMode === "ue"
                        ? "UE"
                        : "牆壁起點"}
                    </div>
                )}

                </div>
            )}



            {/* ═══════════════════════════════════════
                模擬設定
            ═══════════════════════════════════════ */}
            {leftTab === "simulation" && (
                <div>

                <PmPhaseOne config={scene.pm_config} running={sim.isRunning} result={pmResult}
                  onChange={pm_config => setScene(previous => ({ ...previous, pm_config }))} />
                <Section title="Scenario Management">
                    <ScenarioLibrary sceneKey={sceneMgr.selectedSceneId} running={sim.isRunning}
                      currentConfig={captureScenario(scene, sim)}
                      onApply={(config, name) => {
                        if (sim.isRunning) return;
                        const nextScene = applyScenario(scene, rus, config, name);
                        setScene(nextScene);
                        setUeRoute([]);
                        setPreviewRouteId(null); setAddMode(null);
                        sim.setA3Offset(config.a3Offset); sim.setTimeToTrigger(config.timeToTrigger);
                        ueSpeedOverridesRef.current.clear(); ueDemandOverridesRef.current.clear();
                        sim.setCurrentTime(0);
                        setUes(previous => {
                          const manual = previous.filter(isManualUe);
                          const manualIds = new Set(manual.map(ue => ue.id));
                          ueSettingsOverridesRef.current = new Map([...ueSettingsOverridesRef.current].filter(([id]) => manualIds.has(id)));
                          const behavior = { mode: config.mode, speed: config.speed,
                            dlDemand: config.dlDemand, ulDemand: config.ulDemand,
                            areaW: scene.area_w, areaH: scene.area_h, routes: nextScene.ue_routes,
                            route: nextScene.ue_routes.find(route => route.id === nextScene.default_ue_route_id)?.points || [],
                            defaultRouteId: nextScene.default_ue_route_id,
                            zones: [] };
                          const state = { nextId: Math.max(0, ...previous.map(ue => Number(/^UE(\d+)$/.exec(ue.id)?.[1]) || 0)),
                            anchor: previous[0] ? { x: previous[0].x, y: previous[0].y } : null };
                          return resizeUePopulation(manual, config.timeline[0].count, behavior, state)
                            .map(ue => initializeUe(ue, behavior));
                        });
                        setSelectedId(null); setExported(null); setPropagationResult(null);
                      }} />
                    {scene.applied_scenario_name && <p style={{ fontSize: 'var(--type-detail)' }}>目前情境：{scene.applied_scenario_name}</p>}


                    <Field
                    label="模擬時間"
                    type="number" min={1} max={86400} step={1}
                    value={sim.simulationTime}
                    onChange={duration => { sim.setSimulationTime(duration); updateGlobalUeSettings({ duration }); }}
                    unit="sec"
                     effect={twinEnabled ? '虛擬配置' : '下次模擬生效'} readOnly={sim.isRunning || jobBusy} />

                    <Field
                    label="UE 移動速度"
                    type="number" min={0} step={0.1}
                    value={sim.mobilitySpeed}
                    onChange={speed => { if (Number.isFinite(speed) && speed >= 0) { sim.setMobilitySpeed(speed); updateGlobalUeSettings({ speed }); } }}
                    unit="km/h"
                     effect={twinEnabled ? '虛擬配置' : sim.isRunning ? '即時同步' : '下次模擬生效'} />

                    <Field
                    label="A3 Offset"
                    type="number"
                    value={sim.a3Offset}
                    onChange={value => { sim.setA3Offset(value); updateGlobalUeSettings({ a3Offset: value }); }}
                    unit="dB"
                     effect={twinEnabled ? '虛擬配置' : sim.isRunning ? '即時同步' : '下次模擬生效'} />

                    <Field
                    label="TTT"
                    type="number" min={0} step={1}
                    value={sim.timeToTrigger}
                    onChange={value => { sim.setTimeToTrigger(value); updateGlobalUeSettings({ timeToTrigger: value }); }}
                    unit="ms"
                     effect={twinEnabled ? '虛擬配置' : sim.isRunning ? '即時同步' : '下次模擬生效'} />
                    <Field
                      label="UE 移動模式"
                      value={sim.movementMode}
                      options={[
                        { value: "random", label: "隨機移動" },
                        { value: "route", label: "指定路線" },
                        { value: "static", label: "固定位置" },
                      ]}
                      
                      onChange={v => {
                      if (v !== sim.movementMode) ueSpeedOverridesRef.current.clear();
                      sim.setMovementMode(v); updateGlobalUeSettings({ mode: v });
                      // 切離 route 時順便退出畫路線模式
                      if ((v !== "route" && addMode === "route")) {
                        setAddMode(null);
                      }
                      }}
                     effect={twinEnabled ? '虛擬配置' : sim.isRunning ? '即時同步' : '下次模擬生效'} />
                    <div style={{ marginBottom: 12 }}>
                        
                        <div style={{ color: COLORS.muted, fontSize: 'var(--type-detail)', marginTop: 8 }}>
                          {sim.isRunning ? "請先停止模擬，再新增 UE。" : "點擊 + UE 後點畫布放置。手動 UE 會保留；人口曲線只增減自動 UE。"}
                        </div>
                      </div>
                    <div style={{ margin: '10px 0', fontSize: 'var(--type-detail)' }}>UE 改由右側「清單 → UE 群組管理」統一設定，可拖曳加入群組，共用路線與流量。</div>
                    <UeRouteLibrary routes={routeLibrary} ues={ues} globalMode={sim.movementMode} defaultId={scene.default_ue_route_id}
                      onDefault={id => setScene(previous => ({ ...previous, default_ue_route_id: id }))}
                      draft={ueRoute} drawing={addMode === 'route'} disabled={sim.isRunning}
                      onDrawing={() => setAddMode(addMode === 'route' ? null : 'route')}
                      onNew={() => { setUeRoute([]); setPreviewRouteId(null); setAddMode('route'); }}
                      onPreview={id => { setPreviewRouteId(id); setShowAllRoutes(false); setSelectedId(null); setAddMode(null); }}
                      onRename={renameSharedRoute} onDelete={deleteSharedRoute}
                      onClear={() => setUeRoute([])} onSave={saveSharedRoute} />
                </Section>


                <Section title="UE Population Curve">
                    <div style={{ color: COLORS.muted, fontSize: 'var(--type-detail)', marginBottom: 10 }}>
                      此曲線僅增減未分組的自動 UE；群組及手動 UE 會保留。
                    </div>

                    {sim.ueTimeline.map((p, idx) => (
                    <div
                        key={idx}
                        style={{ marginBottom: 10 }}
                    >

                        <div style={{
                        display: "flex",
                        justifyContent: "space-between",
                        marginBottom: 4,
                        }}>
                        <span style={{
                            color: COLORS.muted,
                            fontSize: 'var(--type-detail)',
                        }}>
                            t = {p.t}s
                        </span>

                        <span style={{
                            color: COLORS.accent,
                            fontSize: 'var(--type-detail)',
                            fontWeight: 700,
                        }}>
                            {p.count} UE
                        </span>
                        </div>

                        <div style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        }}>

                        <input
                            type="range"
                            min="0"
                            max="50"
                            value={p.count}
                            style={{
                            flex: 1,
                            accentColor: COLORS.accent,
                            }}
                            onChange={e => {
                            const value =
                                parseInt(e.target.value);

                            updateUeTimeline(prev =>
                                prev.map((item, i) =>
                                i === idx
                                    ? {
                                        ...item,
                                        count: value
                                    }
                                    : item
                                )
                            );
                            }}
                        />

                        {sim.ueTimeline.length > 2 && (
                            <button
                            onClick={() =>
                                updateUeTimeline(prev =>
                                prev.filter(
                                    (_, i) => i !== idx
                                )
                                )
                            }
                            style={{
                                background: "transparent",
                                border: "none",
                                color: "#ef4444",
                                cursor: "pointer",
                                fontSize: 'var(--type-label)',
                                padding: 0,
                            }}
                            >
                            ✕
                            </button>
                        )}

                        </div>

                    </div>
                    ))}


                    <button
                    onClick={() => {
                        const lastT =
                        sim.ueTimeline[
                            sim.ueTimeline.length - 1
                        ]?.t || 0;

                        updateUeTimeline(prev => [
                        ...prev,
                        {
                            t: lastT + 60,
                            count:
                            prev[
                                prev.length - 1
                            ]?.count || 5,
                        },
                        ]);
                    }}
                    style={{
                        width: "100%",
                        padding: "5px 0",
                        marginBottom: 12,
                        background: COLORS.card,
                        border:
                        `1px dashed ${COLORS.border}`,
                        borderRadius: 6,
                        color: COLORS.muted,
                        fontSize: 'var(--type-detail)',
                        cursor: "pointer",
                        fontFamily: 'var(--font-ui)',
                    }}
                    >
                    ＋ 新增時間點
                    </button>


                    <div style={{
                    overflow: "hidden",
                    marginLeft: -5,
                    }}>
                    <LineChart
                        width={200}
                        height={140}
                        data={sim.ueTimeline}
                        margin={{
                        top: 4,
                        right: 8,
                        left: -20,
                        bottom: 0,
                        }}
                    >
                        <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={COLORS.border}
                        />

                        <XAxis
                        dataKey="t"
                        tick={{
                            fill: COLORS.muted,
                            fontSize: 'var(--type-detail)',
                        }}
                        tickFormatter={v => `${v}s`}
                        />

                        <YAxis
                        tick={{
                            fill: COLORS.muted,
                            fontSize: 'var(--type-detail)',
                        }}
                        />

                        <RechartsTooltip
                        contentStyle={{
                            background: COLORS.card,
                            border:
                            `1px solid ${COLORS.border}`,
                            borderRadius: 6,
                            color: COLORS.text,
                            fontSize: 'var(--type-detail)',
                        }}
                        formatter={v => [
                            `${v} UE`,
                            "數量"
                        ]}
                        labelFormatter={t =>
                            `t = ${t}s`
                        }
                        />

                        <Line
                        type="monotone"
                        dataKey="count"
                        stroke={COLORS.accent}
                        strokeWidth={2}
                        dot={{
                            fill: COLORS.accent,
                            r: 4,
                        }}
                        activeDot={{ r: 6 }}
                        />

                    </LineChart>
                    </div>

                </Section>

                </div>
            )}

            </div>

        </div>

        </div>

        {/* 中間：畫布 */}
        <div className="topology-center">
          <div style={{
            background: COLORS.card, borderRadius: 10,
            border: `1px solid ${COLORS.border}`, padding: 14, marginBottom: 14,
          }}>
            <div hidden={focused}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
              <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                <Tag color={COLORS.ru}>▲ Cell ×{rus.length}</Tag>
                <Tag color={COLORS.ue}>● 啟用 UE ×{activeUeCount} / 已設定 {ues.length}</Tag>
                {walls.length > 0 && <Tag color={COLORS.muted}>█ 牆 ×{walls.length}</Tag>}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                {(selectedId || selectedUeIds.length > 0) && (
                  <button disabled={sim.isRunning || jobBusy} onClick={deleteSelected}
                    style={{ ...btn(false, "#ef4444"), fontSize: 'var(--type-detail)' }}>
                    ✕ 刪除 {selectedUeIds.length ? `${selectedUeIds.length} 個 UE` : cellDisplay(selectedId)}
                  </button>
                )}
                {walls.length > 0 && (
                  <button disabled={sim.isRunning || jobBusy} onClick={() => setWalls([])}
                    style={{ ...btn(false, COLORS.muted), fontSize: 'var(--type-detail)' }}>
                    清除牆壁
                  </button>
                )}
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginBottom: 10, fontSize: 'var(--type-detail)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" role="switch" aria-label="Show/Hide Heatmap" checked={showHeatmap} onChange={event => setShowHeatmap(event.target.checked)} />
                {showHeatmap ? 'Hide Heatmap' : 'Show Heatmap'}
              </label>
              <label><input type="checkbox" checked={hideInactiveUes} onChange={event => setHideInactiveUes(event.target.checked)} /> 隱藏未啟用／已離場 UE</label>
              <label><input type="checkbox" checked={showAllRoutes} onChange={event => setShowAllRoutes(event.target.checked)} /> 顯示所有路線</label>
              {showHeatmap && <>
                <select aria-label="熱力圖指標" value={heatmapMetric} onChange={event => setHeatmapMetric(event.target.value)}>
                  <option value="rsrp">RSRP (dBm)</option><option value="sinr">SINR (dB)</option>
                </select>
                {viewMode === '3d' && <>
                  <label>取樣高度 (m) <input aria-label="Sionna 熱力圖取樣高度" type="number" min="0.1" max="100" step="0.1" value={heatmapHeight} style={{ width: 64 }}
                    onChange={event => { const value = Number(event.target.value); if (value >= .1 && value <= 100) setHeatmapHeight(value); }} /></label>
                  <label>格點間距 <select aria-label="Sionna 熱力圖格點間距" value={heatmapCellSize} onChange={event => setHeatmapCellSize(Number(event.target.value))}>
                    <option value={1}>1 m</option><option value={2}>2 m</option><option value={5}>5 m</option>
                  </select></label>
                  <button type="button" disabled={sionnaCoverage.loading} onClick={sionnaCoverage.refresh}>更新熱力圖</button>
                </>}
                <label style={{ display: 'flex', alignItems: 'center', gap: 5 }}>透明度
                  <input type="range" aria-label="熱力圖透明度" min="0.1" max="0.8" step="0.05" value={heatmapOpacity} onChange={event => setHeatmapOpacity(Number(event.target.value))} />
                  {Math.round(heatmapOpacity * 100)}%
                </label>
                <div style={{ minWidth: 160, maxWidth: 240, flex: '1 1 160px' }}>
                  <div style={{ height: 8, borderRadius: 4, background: HEATMAP_GRADIENT }} />
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 3, fontSize: 'var(--type-detail)' }}>
                    <span>弱 ≤ {HEATMAP_SCALES[heatmapMetric].min}</span>
                    <span>強 ≥ {HEATMAP_SCALES[heatmapMetric].max} {HEATMAP_SCALES[heatmapMetric].unit}</span>
                  </div>
                </div>
              </>}
            </div>
            {showHeatmap && <div style={{ fontSize: 'var(--type-detail)', color: COLORS.muted, marginBottom: 8 }}>
              {viewMode === '3d' ? 'Sionna RT 多徑覆蓋：在指定高度取樣後投影到地板，與目前 UE 所選模型無關。最多 1024 格，大範圍會自動調整實際間距。' : rus.length ? "3GPP 空間估算（不隨模型切換）：最強 Cell、依牆面材質衰減（混凝土 30／輕隔間 9 dB）；不含個別 UE 陰影衰落。" : "請先放置 Cell，才能顯示覆蓋熱力圖。"}
            </div>}
            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              <button type="button" aria-pressed={viewMode === '2d'} onClick={() => setViewMode('2d')}>2D 編輯</button>
              <button type="button" aria-pressed={viewMode === '3d'} onClick={() => setViewMode('3d')}>3D 預覽</button>
            </div>
            <PropagationPanel mode={scene.propagation_model || '3gpp'} running={sim.isRunning}
              onMode={mode => { setScene(previous => ({ ...previous, propagation_model: mode })); propagationResultRef.current = null; setPropagationResult(null); setPropagationError(''); }}
              error={null} details={propagationResult?.propagation_details}
              comparison={propagationResult?.propagation_comparison} tick={sim.currentTime}
              health={sionnaHealth} onCheck={async () => {
                setSionnaHealth('檢查中…');
                try { const response = await fetch('/api/topology/propagation/health'); if (!response.ok) throw new Error(); const data = await response.json(); setSionnaHealth(data.ready ? `已就緒 · ${data.version}` : '尚未就緒'); }
                catch { setSionnaHealth('無法連線，請啟動 Sionna Python 服務'); }
              }} />
            {twinEnabled && <TwinPairingPanel config={scene.digital_twin || {}} onChange={config=>setScene(prev=>({...prev,digital_twin:config}))}
              feed={twinFeed.feed} error={twinFeed.error} now={twinFeed.now} selectedRU={selectedRU} selectedUE={selectedUE} rus={rus} ues={ues}
              busy={twinEstimate.busy} predictionError={twinEstimate.error} />}
            </div>
            <CanvasToolbar tool={addMode} onTool={tool => {setViewMode('2d');setAddMode(tool);setTooltip(null);}}
              disabled={sim.isRunning || jobBusy || focused} viewMode={viewMode} zoom={canvasZoom} onZoom={setCanvasZoom}
              onReset={() => {setCanvasZoom(1);setResetView(value => value+1);}}
              layers={{...canvasLayers,heatmap:showHeatmap}} onLayer={(key,value) => {
                if (key === 'heatmap') setShowHeatmap(value);
                else {setCanvasLayers(previous => ({...previous,[key]:value}));if(key === 'routes' && value)setShowAllRoutes(true);}
              }}
              floorPlan={{available:!!floorPlan.map,visible:floorPlan.settings.visible,onVisible:visible => floorPlan.setSettings(previous => ({...previous,visible}))}}
              lidar={{available:!!lidarLayer.map,visible:lidarLayer.settings.visible,onVisible:visible => lidarLayer.setSettings(previous => ({...previous,visible}))}}
              backgroundLocked={backgroundLocked} onLock={setBackgroundLocked} />
            <UeBatchPanel ids={selectedUeIds} groups={ueGroups} disabled={sim.isRunning || jobBusy}
              affectedCount={batchDemandTargets(ues,selectedUeIds).length} onClear={() => setSelectedUeIds([])} onAssign={batchAssignGroup} onDemand={batchDemand} />
            <div className={`topology-viewport topology-viewport-${viewMode}`}>
            {viewMode === '3d' ? <React.Suspense fallback={<div>載入 3D 場景…</div>}>
              <Topology3D layers={canvasLayers} zones={resolvedZones} multipaths={showMultipath && canvasLayers.links ? filterPaths(inspection.data, pathRuFilter) : []} coverage={sionnaCoverage.data} coverageLoading={sionnaCoverage.loading} coverageError={sionnaCoverage.error}
                showHeatmap={showHeatmap} heatmapMetric={heatmapMetric} heatmapOpacity={heatmapOpacity} areaW={scene.area_w} areaH={scene.area_h} walls={walls} rus={canvasRus}
                ues={hideInactiveUes ? canvasUes.filter(ue => ue.active !== false) : canvasUes}
                routeLines={canvasLayers.routes ? visibleRoutes : []} selectedId={selectedId} isActive={isActive}
                onSelect={selectNode} />
            </React.Suspense> : <TopoCanvas
              layers={canvasLayers} zoom={canvasZoom} resetView={resetView} selectedUeIds={selectedUeIds}
              onBatchSelect={(ids,additive) => { if(sim.isRunning || jobBusy || focused)return;setSelectedUeIds(previous => additive ? [...new Set([...previous,...ids])] : ids);setSelectedId(null);setrightTab('list');}}
              scene={scene} showHeatmap={showHeatmap} heatmapMetric={heatmapMetric} heatmapOpacity={heatmapOpacity}
              zones={resolvedZones} rus={canvasRus} ues={canvasUes} hideInactiveUes={hideInactiveUes}
              areaW={scene.area_w} areaH={scene.area_h}
              onClickCanvas={focused ? undefined : handleCanvasClick}
              selectedId={selectedId}
              onSelect={selectNode}
              tooltip={tooltip}
              setTooltip={setTooltip}
              walls={walls}
              setWalls={setWalls}
              wallHeight={wallHeight} wallThickness={wallThickness} wallMaterialId={wallMaterialId}
              floorPlan={floorPlan.settings.visible && floorPlanBounds ? {
                url: floorPlan.url, bounds: floorPlanBounds, opacity: floorPlan.settings.opacity,
              } : null}
              floorPlanWallPreview={floorPlanWalls.preview}
              lidarLayer={lidarLayer}
              lidarWallPreview={lidarWalls.preview}
              wallEditingDisabled={focused || sim.isRunning || jobBusy}
              addMode={addMode}
              routeLines={canvasLayers.routes ? visibleRoutes : []}
            />}
            </div>
            {!focused && viewMode === '3d' && inspectionUE && <UeRadioInspection ue={inspectionUE} inspection={inspection}
              ruFilter={pathRuFilter} onRuFilter={setPathRuFilter} showPaths={showMultipath} onShowPaths={setShowMultipath} />}
          </div>



        </div>

        {/* 右側：清單 / 詳細設定 / 輸出預覽 */}
        <div className="topology-details" hidden={focused}>
          <div style={{
            background: COLORS.card, borderRadius: 10,
            border: `1px solid ${COLORS.border}`, overflow: "hidden", height: "100%",
          }}>
            {/* Tab Bar */}
            <div style={{ display: "flex", borderBottom: `1px solid ${COLORS.border}` }}>
              {[["list","清單"], ["detail","詳細設定"], ["output","輸出預覽"]].map(([tab, label]) => (
                <button key={tab} onClick={() => setrightTab(tab)} style={{
                  flex: 1, padding: "10px 0", border: "none", cursor: "pointer",
                  background: rightTab === tab ? COLORS.accent + "22" : "transparent",
                  color: rightTab === tab ? COLORS.accent : COLORS.muted,
                  borderBottom: rightTab === tab ? `2px solid ${COLORS.accent}` : "2px solid transparent",
                  fontSize: 'var(--type-detail)', fontFamily: 'var(--font-ui)', fontWeight: 600, letterSpacing: "0.06em",
                }}>
                  {label}
                </button>
              ))}
            </div>

            <div ref={detailsRef} style={{ padding: 14, maxHeight: "calc(100vh - 220px)", overflowY: "auto" }}>

              {/* ── 清單 Tab ─────────────────────────────────── */}
              {rightTab === "list" && (
                <div ref={nodeListRef}>
                  <div style={{ color: COLORS.ru, fontSize: 'var(--type-detail)', fontWeight: 700, marginBottom: 8 }}>
                    Cell 清單
                  </div>
                  {rus.map(ru => (
                    <div key={ru.id} data-topology-node={ru.id} onClick={() => selectNode(ru.id)} style={{
                      padding: "6px 10px", borderRadius: 6, marginBottom: 4, cursor: "pointer",
                      background: selectedId === ru.id ? COLORS.ru + "22" : COLORS.card,
                      border: `1px solid ${selectedId === ru.id ? COLORS.ru + "66" : COLORS.border}`,
                      display: "flex", justifyContent: "space-between",
                    }}>
                      <span style={{ color: COLORS.ru, fontWeight: 700, fontSize: 'var(--type-detail)' }}>{cellDisplay(ru.id)}</span>
                      <span style={{ color: COLORS.muted, fontSize: 'var(--type-detail)' }}>
                        ({Math.round(ru.x)},{Math.round(ru.y)}) h={ru.height}m
                        <br />NCI: {ru.nci ?? '-'}
                      </span>
                      <button type="button" role="switch" aria-checked={ru.enabled !== false}
                        aria-label={cellDisplay(`${ru.id} 模擬電源`)} title={ru.enabled === false ? "開啟 Cell" : "關閉 Cell"}
                        onClick={event => { event.stopPropagation(); toggleRuEnabled(ru.id); }}
                        style={{ padding: '4px 8px', marginLeft: 6, borderRadius: 5, cursor: 'pointer',
                          border: `1px solid ${ru.enabled === false ? COLORS.muted : COLORS.accent3}`,
                          color: ru.enabled === false ? COLORS.muted : COLORS.accent3 }}>
                        ⏻ {ru.enabled === false ? 'OFF' : 'ON'}
                      </button>
                    </div>
                  ))}

                  <UeGroupControls selectedUeIds={selectedUeIds} onSelectedUeIds={setSelectedUeIds} groups={ueGroups} ues={ues} routes={routeLibrary} globalMode={sim.movementMode}
                    globalSpeed={sim.mobilitySpeed} disabled={sim.isRunning} selectedId={selectedId}
                    onCreate={createUeGroup} onUpdate={updateUeGroup} onDelete={deleteUeGroup} onAssign={assignGroup} onDemand={updateUeDemand}
                    onSelect={selectNode} />

                  {/* HO 事件紀錄 */}
                  {sim.handoverEvents.length > 0 && (
                    <>
                      <div style={{ color: COLORS.warn, fontSize: 'var(--type-detail)', fontWeight: 700, margin: "12px 0 8px" }}>
                        換手事件（最近 {cellDisplay(sim.handoverEvents.length)} 筆）
                      </div>
                      {sim.handoverEvents.slice(-10).reverse().map((ev, i) => (
                        <div key={i} style={{
                          padding: "5px 8px", borderRadius: 4, marginBottom: 3,
                          background: COLORS.card, border: `1px solid ${COLORS.warn}44`,
                          fontSize: 'var(--type-detail)', color: COLORS.muted,
                        }}>
                          <span style={{ color: COLORS.warn }}>t={ev.time}s</span>{" "}
                          {ev.ueId}: {cellDisplay(ev.from)} → {cellDisplay(ev.to)}
                          {" "}(Δ{ev.rsrpDiff?.toFixed(1)}dB)
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}

              {/* ── 詳細設定 Tab ──────────────────────────────── */}
              {rightTab === "detail" && (
                <div>
                  <p className="topology-edit-hint">{twinEnabled ? '調整的是虛擬配置，不會下發到實體設備。' : sim.isRunning ? '即時生效：Cell 電源、功率與天線設定，以及 UE 行為與流量；位置與無線識別等欄位須停止後調整。' : '編輯後可復原／重做；配置會在下一次開始模擬時套用。'}</p>
                  {!selectedId && (
                    <div style={{ color: COLORS.muted, fontSize: 'var(--type-detail)', textAlign: "center", padding: 20 }}>
                      點擊畫布或清單中的 Cell / UE 以編輯參數
                    </div>
                  )}
                  {selectedRU && (
                    <div>
                      <div style={{ color: COLORS.ru, fontWeight: 700, marginBottom: 12 }}>
                        ▲ {cellDisplay(selectedRU.id)} 參數設定
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 12px" }}>
                        <Field label="X 座標" type="number" value={selectedRU.x} unit="m"
                          onChange={v => updateRU("x", v)}  effect={twinEnabled ? '虛擬配置' : '下次模擬生效'} readOnly={sim.isRunning || jobBusy} />

                        <Field label="Y 座標" type="number" value={selectedRU.y} unit="m"
                          onChange={v => updateRU("y", v)}  effect={twinEnabled ? '虛擬配置' : '下次模擬生效'} readOnly={sim.isRunning || jobBusy} />

                        <Field label="天線高度" type="number" value={selectedRU.height} unit="m"
                          onChange={v => updateRU("height", v)}  effect={twinEnabled ? '虛擬配置' : '下次模擬生效'} readOnly={sim.isRunning || jobBusy} />

                        <Field label="天線方向圖（Sionna）" value={selectedRU.antenna_pattern || 'tr38901'}
                          options={[{ value: 'tr38901', label: '3GPP 方向性' }, { value: 'iso', label: '全向' }]}
                          onChange={value => updateRU('antenna_pattern', value)}  effect={twinEnabled ? '虛擬配置' : sim.isRunning ? '即時同步' : '下次模擬生效'} />
                        <div style={{ gridColumn: '1 / -1', fontSize: 'var(--type-detail)', color: COLORS.muted }}>0° 朝 +X，90° 朝 +Y；正下傾角朝地面。方向性影響 Sionna KPI 與 3D 熱力圖。</div>
                        <Field label="方位角" type="number" value={selectedRU.azimuth} unit="°"
                          onChange={v => updateRU("azimuth", v)}  effect={twinEnabled ? '虛擬配置' : sim.isRunning ? '即時同步' : '下次模擬生效'} />

                        <Field label="下傾角" min={-90} max={90} type="number" value={selectedRU.tilt} unit="°"
                          onChange={v => updateRU("tilt", v)}  effect={twinEnabled ? '虛擬配置' : sim.isRunning ? '即時同步' : '下次模擬生效'} />

                        <Field label="天線增益" type="number" value={selectedRU.ant_gain} unit="dBi"
                          onChange={v => updateRU("ant_gain", v)}  effect={twinEnabled ? '虛擬配置' : sim.isRunning ? '即時同步' : '下次模擬生效'} />

                        <Field label="gNB ID" type="number" value={selectedRU.gnb_id}
                          onChange={v => updateRU("gnb_id", v)} effect={twinEnabled ? '虛擬配置' : '下次模擬生效'} readOnly={sim.isRunning || jobBusy} />

                        <Field label="Cell ID" value={selectedRU.cell_id ?? ''} readOnly />
                        <Field label="NCI" value={selectedRU.nci ?? ''} readOnly />

                        <Field label="PCI" type="number" value={selectedRU.pci}
                          onChange={v => updateRU("pci", v)}  effect={twinEnabled ? '虛擬配置' : '下次模擬生效'} readOnly={sim.isRunning || jobBusy} />

                        <Field label="Tx Power" type="number" value={selectedRU.tx_power} unit="dBm"
                          onChange={v => updateRU("tx_power", v)}  effect={twinEnabled ? '虛擬配置' : sim.isRunning ? '即時同步' : '下次模擬生效'} />

                        <Field label="Frequency" value={selectedRU.frequency ?? selectedRU.Frequency ?? scene.freq}
                          onChange={v => updateRU("frequency", v)}  effect={twinEnabled ? '虛擬配置' : '下次模擬生效'} readOnly={sim.isRunning || jobBusy} />
                        <Field label="PLMN" value={selectedRU.plmn ?? "99966"}
                          onChange={v => updateRU("plmn", v)}  effect={twinEnabled ? '虛擬配置' : '下次模擬生效'} readOnly={sim.isRunning || jobBusy} />

                        <Field label="頻率 / SCS" value={selectedRU.freq_scs_config} options={freqScsOptions}       
                          onChange={v => updateRUMultiple({freq_scs_config: v,bandwidth: (THREEGPP_BW_MAP[v] || [])[0]?.value || selectedRU.bandwidth})}  effect={twinEnabled ? '虛擬配置' : '下次模擬生效'} readOnly={sim.isRunning || jobBusy} />

                        <Field label="頻寬" value={selectedRU.bandwidth} options={bwOptions}
                          onChange={v => updateRU("bandwidth", v)}  effect={twinEnabled ? '虛擬配置' : '下次模擬生效'} readOnly={sim.isRunning || jobBusy} />

                        <Field label="TDD Pattern" value={selectedRU.tdd_pattern}
                          onChange={v => updateRU("tdd_pattern", v.toUpperCase())}  effect={twinEnabled ? '虛擬配置' : '下次模擬生效'} readOnly={sim.isRunning || jobBusy} />

                        <Field label="調變方式" value={selectedRU.modulation} options={modulationOptions}
                          onChange={v => updateRU("modulation", v)}  effect={twinEnabled ? '虛擬配置' : '下次模擬生效'} readOnly={sim.isRunning || jobBusy} />

                        <Field label="載波聚合" value={String(selectedRU.ca_count)} options={caOptions}
                          onChange={v => updateRU("ca_count", parseInt(v))}  effect={twinEnabled ? '虛擬配置' : '下次模擬生效'} readOnly={sim.isRunning || jobBusy} />

                        <Field label="縮放因子" value={String(selectedRU.scaling_factor)} options={scalingFactorOptions}
                          onChange={v => updateRU("scaling_factor", parseFloat(v))}  effect={twinEnabled ? '虛擬配置' : '下次模擬生效'} readOnly={sim.isRunning || jobBusy} />

                        <Field label="MIMO DL" type="number" value={selectedRU.mimo_dl} min={1} max={8}
                          onChange={v => updateRU("mimo_dl", v)}  effect={twinEnabled ? '虛擬配置' : '下次模擬生效'} readOnly={sim.isRunning || jobBusy} />

                        <Field label="MIMO UL" type="number" value={selectedRU.mimo_ul} min={1} max={4}
                          onChange={v => updateRU("mimo_ul", v)}  effect={twinEnabled ? '虛擬配置' : '下次模擬生效'} readOnly={sim.isRunning || jobBusy} />
                      </div>
                        {/* Peak Throughput */}
                        {peakThroughput && (
                          <div style={{
                            background: COLORS.card,
                            borderRadius: 6,
                            padding: "8px 10px",
                            border: `1px solid ${COLORS.border}`,
                            fontSize: 'var(--type-detail)',
                            marginTop: 12,
                          }}>

                            <div style={{ color: COLORS.muted, marginBottom: 4 }}>
                              {cellDisplay(selectedRU.id)} Cell 峰值速率
                            </div>

                            <div style={{ color: COLORS.accent, fontWeight: 700 }}>
                              DL {peakThroughput.dl} Mbps
                            </div>

                            <div style={{ color: COLORS.accent3 }}>
                              UL {peakThroughput.ul} Mbps
                            </div>

                            <div style={{ color: COLORS.muted, fontSize: 'var(--type-detail)', marginTop: 4 }}>
                              PRB={peakThroughput.currentPrb} MCS={peakThroughput.mcs}
                            </div>

                          </div>
                        )}
                    </div>
                  )}
                  {selectedUE && (
                    <div>
                      <div style={{ color: COLORS.ue, fontWeight: 700, marginBottom: 12 }}>
                        ● {selectedUE.id} 參數設定 · {ACTIVITY_LABELS[ueActivityAt(selectedUE, sim.currentTime, sim.simulationTime)]}
                      </div>
                      {selectedUE.groupId && <div style={{ fontSize: 'var(--type-detail)', marginBottom: 8 }}>所屬群組：{ueGroups.find(group => group.id === selectedUE.groupId)?.name}。移動與流量調整將套用至整組。</div>}
                      <fieldset disabled={sim.isRunning && !!selectedUE.groupId} style={{ border: 0, padding: 0, minWidth: 0 }}>
                      <UeBehaviorControls ue={selectedUE} zones={resolvedZones} routes={routeLibrary} globalMode={sim.movementMode} globalSpeed={sim.mobilitySpeed}
                        onBehavior={changes => updateUeBehavior(selectedUE.id, changes)}
                        onDemand={patch => updateUeDemand(selectedUE.id, patch)} />
                      </fieldset>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 12px" }}>
                        <Field label="X 座標" type="number" readOnly={sim.isRunning} value={selectedUE.x} unit="m"
                          onChange={v => updateUE("x", v)}  effect={twinEnabled ? '虛擬配置' : '下次模擬生效'} />
                        <Field label="Y 座標" type="number" readOnly={sim.isRunning} value={selectedUE.y} unit="m"
                          onChange={v => updateUE("y", v)}  effect={twinEnabled ? '虛擬配置' : '下次模擬生效'} />
                        <Field label="UE 高度" type="number" value={selectedUE.height ?? 1.5} min={0.1} unit="m"
                          onChange={v => updateUE("height", v)} />
                        <Field label="DL 需求" type="number" value={selectedUE.dl_demand} unit="Mbps"
                          onChange={v => updateUE("dl_demand", v)} />
                        <Field label="UL 需求" type="number" value={selectedUE.ul_demand} unit="Mbps"
                          onChange={v => updateUE("ul_demand", v)} />
                      </div>
                      <TwinBadge twin={selectedRadioUE?.twin} />
                      <TwinDifferences node={selectedRadioUE} />
                      {/* UE 的模擬指標（如果有） */}
                      {selectedRadioUE?.calculatedRsrp !== undefined && (
                        <div style={{
                          marginTop: 12, background: COLORS.card, borderRadius: 6,
                          padding: "10px 12px", border: `1px solid ${COLORS.border}`,
                          fontSize: 'var(--type-detail)',
                        }}>
                          <div style={{ color: COLORS.muted, marginBottom: 6 }}>{twinEnabled?'MQTT 回報量測':'模擬結果'}</div>
                          <div>RSRP: <span style={{ color: COLORS.accent }}>
                            {selectedRadioUE?.calculatedRsrp?.toFixed(2)} dBm
                          </span></div>
                          <div>SINR: <span style={{ color: COLORS.accent }}>
                            {selectedRadioUE?.calculatedSinr?.toFixed(2)} dB
                          </span></div>
                          <div>Path Loss: {selectedMeasurement?.path_loss_db?.toFixed(2) ?? '-'} dB</div>
                          <div>穿牆: {selectedMeasurement?.wall_count ?? '-'} 道 · 額外衰減: {selectedMeasurement?.wall_loss_db?.toFixed(1) ?? '-'} dB</div>
                          <div>CQI: {selectedRadioUE?.cqi ?? '-'}</div>
                          <div>MCS: {selectedRadioUE?.mcsIndex ?? '-'}</div>
                          <div>Spectral Efficiency: {selectedRadioUE?.spectralEfficiency?.toFixed(4) ?? '-'} bits/s/Hz</div>
                          {selectedRadioUE?.dlThroughput !== undefined && (
                            <>
                              <div>DL: <span style={{ color: COLORS.accent3 }}>
                                {selectedRadioUE?.dlThroughput?.toFixed(1)} Mbps
                              </span></div>
                              <div>UL: <span style={{ color: COLORS.accent3 }}>
                                {selectedRadioUE?.ulThroughput?.toFixed(1)} Mbps
                              </span></div>
                            </>
                          )}
                          {selectedRadioUE?.handoverTriggered && (
                            <div style={{ color: COLORS.warn, marginTop: 4 }}>
                              ⚡ HO 觸發 → {cellDisplay(selectedRadioUE?.handoverTargetRuId)}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* ── 輸出預覽 Tab ──────────────────────────────── */}
              {rightTab === "output" && (
                <div>
                  {!exported ? (
                    <div style={{ color: COLORS.muted, fontSize: 'var(--type-detail)', textAlign: "center", padding: 20 }}>
                      執行模擬或點擊「匯出 JSON」後顯示
                    </div>
                  ) : (
                    <pre style={{
                      color: COLORS.accent, fontSize: 'var(--type-detail)',
                      lineHeight: 1.6, margin: 0, whiteSpace: "pre-wrap",
                      wordBreak: "break-all",
                    }}>
                      {exported}
                    </pre>
                  )}
                </div>
              )}

            </div>
          </div>
        </div>
      </div>

      {/* 底部 Stats Bar */}
      {!twinEnabled && <TopologyLiveMetrics sceneId={sceneMgr.selectedSceneId}
        runtime={String(liveRuntime?.sceneId) === String(sceneMgr.selectedSceneId) ? liveRuntime : null}
        status={jobStatus} active={sim.isRunning} error={''} />}
      <div className="topology-stats" hidden={focused} style={{ marginTop: 14 }}>
        {[
          { label: "Cell 數量",  val: rus.length,                        color: COLORS.ru      },
          { label: "UE 數量",  val: ues.length,                        color: COLORS.ue      },
          { label: "場域面積", val: `${scene.area_w * scene.area_h}m²`, color: COLORS.accent  },
          { label: "頻段",     val: scene.freq,                        color: COLORS.warn    },
          { label: "頻寬",     val: scene.bandwidth,                   color: COLORS.accent2 },
          { label: "峰值 DL",  val: `${peakThroughput.dl} Mbps`,       color: COLORS.accent3 },
        ].map(s => (
          <div key={s.label} style={{
            flex: 1, background: COLORS.card, borderRadius: 8,
            border: `1px solid ${COLORS.border}`, padding: "8px 12px",
          }}>
            <div style={{ fontSize: 'var(--type-detail)', color: COLORS.muted }}>{s.label}</div>
            <div style={{ fontSize: 'var(--type-label)', fontWeight: 700, color: s.color, marginTop: 2 }}>{s.val}</div>
          </div>
        ))}
      </div>
    </div></TwinTheme.Provider>
  );
}
