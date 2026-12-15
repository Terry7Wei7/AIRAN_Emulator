import { cellDisplay } from '../utils/cellDisplay';
import './PageOverview.css';
import { APP_THEME as C } from '../theme';
import { useEffect, useMemo, useState } from 'react';
import { watchServerSimulation } from './hooks/serverSimulation';
import { TASK_STATUS_LABELS } from '../api/projects';
import { fetchRuntime } from './utils/runtimeService';
import RuTrendCard from './components/RuTrendCard';
import ServingDistributionChart from './components/ServingDistributionChart';
import QualityDistributionDonut from './components/QualityDistributionDonut';
import { QualityGroupedBarChart, QualityScatterChart } from './components/QualityComparisonCharts';
import { buildQualityDistribution } from './utils/qualityDistribution';
import { aggregateRuMetrics, appendRuHistory, buildRuSeries } from './utils/ruHistory';
import { getServingMeasurement } from './utils/servingMeasurement';



export default function PageOverview({ scene, onBackToTopology, onPrepareStrategy }) {
  const [runtimes, setRuntimes] = useState([]);
  const [ruHistory, setRuHistory] = useState([]);
  const [selectedScene, setSelectedScene] = useState(() => scene?.sceneId ? String(scene.sceneId) : 'all');
  const [job, setJob] = useState(() => scene?.status ? scene : null);
  useEffect(() => {
    if (selectedScene === 'all') return;
    return watchServerSimulation(selectedScene,
      result => setJob({ sceneId: selectedScene, ...result }),
      () => setJob({ sceneId: selectedScene, status: 'UNKNOWN' }));
  }, [selectedScene]);
  const task = String(job?.sceneId) === selectedScene ? job : null;
  const pinned = String(scene?.sceneId) === selectedScene ? scene : null;
  const replaced = !!(pinned?.taskId && task?.taskId && String(task.taskId) !== String(pinned.taskId));
  const firstRunPending = !!(pinned?.taskId && !pinned.runId && !task?.runId);
  const currentRunId = pinned?.runId || task?.runId;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastRefresh, setLastRefresh] = useState(null);

  // =========================================================
  // 每秒直接抓 simulation_state
  // =========================================================
  useEffect(() => {
    let timer;
    let alive = true;

    const load = async () => {
      try {
        const response = await fetchRuntime();

        if (!alive) return;

        const rows = normalizeRuntimeResponse(response);

        console.log('[RAN Emulator][simulation_state]', rows);

        const timestamp = Date.now();
        const snapshot = buildDashboard(rows);
        setRuHistory((history) => appendRuHistory(history, timestamp, aggregateRuMetrics(snapshot.rus, snapshot.ues)));
        setRuntimes(rows);
        setError('');
        setLastRefresh(new Date());
      } catch (err) {
        console.error('[RAN Emulator] runtime fetch failed', err);

        if (alive) {
          setError(err?.message || 'Runtime API 讀取失敗');
          setRuHistory((history) => appendRuHistory(history, Date.now(), []));
        }
      } finally {
        if (alive) {
          setLoading(false);
          timer = setTimeout(load, 1000);
        }
      }
    };

    load();


    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, []);

  const allDashboard = useMemo(() => buildDashboard(runtimes), [runtimes]);
  const sceneOptions = useMemo(() => (
    Array.from(new Map(allDashboard.scenes.map((scene) => [String(scene.sceneId), scene])).values())
  ), [allDashboard]);
  const activeScene = selectedScene === 'all'
    ? null
    : sceneOptions.find((scene) => String(scene.sceneId) === selectedScene);
  const scopeLabel = selectedScene === 'all'
    ? '全部場景'
    : activeScene?.name || (String(scene?.sceneId) === selectedScene && scene.sceneName) || task?.data?.scene?.name || `場景 ${selectedScene}`;
  const dashboard = useMemo(() => {
    if (selectedScene === 'all') return allDashboard;
    // 先保留原始場景 ID，避免篩選後 fallback index 改變。
    if (replaced || firstRunPending || task?.status === 'STARTING') return buildDashboard([]);
    const scoped = runtimes.map((runtime, index) => ({
      ...runtime,
      sceneId: getSceneId(runtime, index)
    })).filter(runtime => String(runtime.sceneId) === selectedScene &&
      (!currentRunId || getRuntimeData(runtime).pm_run_id === currentRunId));
    return buildDashboard(scoped);
  }, [runtimes, selectedScene, allDashboard, task?.status, currentRunId, replaced, firstRunPending]);

  const ruSeries = useMemo(() => dashboard.runtimeCount ? buildRuSeries(ruHistory, selectedScene, currentRunId) : [],
    [ruHistory, selectedScene, currentRunId, dashboard.runtimeCount]);

  if (loading) {
    return (
      <div style={loadingStyle}>
        正在讀取即時資料…
      </div>
    );
  }

  return (
    <div style={{ paddingBottom: 30 }}>
      <div className="overview-heading">
        <h1>即時總覽</h1>
        {onBackToTopology && <button onClick={onBackToTopology}>返回拓樸</button>}
      </div>

      {/* =====================================================
          API / DB Status
      ====================================================== */}

      <div
        style={{
          ...panelStyle,
          marginBottom: 14,
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center'
        }}
      >
        <div>
          <div style={sectionTitle}>
            資料更新
          </div>

          <div
            style={{
              fontFamily: 'var(--font-ui)',
              fontSize: 'var(--type-detail)',
              color: error ? C.red : C.green
            }}
          >
            {error
              ? `● 更新失敗：${error}`
              : '● 自動更新中'}
          </div>
        </div>

        <div
          style={{
            fontFamily: 'var(--font-ui)',
            fontSize: 'var(--type-detail)',
            color: C.t2,
            textAlign: 'right'
          }}
        >
          <div>
            每秒更新
          </div>
          <div>
            最後成功更新：{lastRefresh
              ? lastRefresh.toLocaleTimeString()
              : '-'}
          </div>
        </div>
      </div>

      <div style={{ ...panelStyle, marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <label htmlFor="overview-scene" style={{ color: C.text, fontSize: 'var(--type-label)' }}>場景範圍</label>
          <select
            id="overview-scene"
            value={selectedScene}
            onChange={(event) => setSelectedScene(event.target.value)}
            style={{ background: C.bg2, color: C.text, border: `1px solid ${C.border}`, padding: '9px 12px', maxWidth: '100%', fontSize: 'var(--type-label)' }}
          >
            <option value="all">全部場景（{sceneOptions.length}）</option>
            {sceneOptions.map((scene) => (
              <option key={scene.sceneId} value={String(scene.sceneId)}>
                {scene.name} · ID {scene.sceneId}
              </option>
            ))}
            {selectedScene !== 'all' && !activeScene && (
              <option value={selectedScene}>{scopeLabel}（目前無資料）</option>
            )}
          </select>
          <span style={{ color: C.cyan, fontSize: 'var(--type-label)' }}>目前顯示：{scopeLabel}</span>
        </div>
        <div style={{ color: C.t2, fontSize: 'var(--type-detail)', marginTop: 10 }}>
          KPI、圖表與明細皆依選取場景同步更新，每秒自動重新整理。
        </div>
        {selectedScene !== 'all' && <p role="status">
          模擬任務：{replaced ? '已切換至另一輪' : TASK_STATUS_LABELS[task?.status] || (task?.status === 'UNKNOWN' ? '暫時無法取得' : task ? '未執行' : '正在查詢…')}
        </p>}
        {!replaced && task?.error && <p role="alert">{task.error}</p>}
        {!replaced && task?.status === 'STARTING' && <p role="status">等待本輪模擬的第一筆 KPI。</p>}
        {!dashboard.runtimeCount && !replaced && task?.status !== 'STARTING' && (
          <div role="status" style={{ color: C.yellow, marginTop: 12, fontSize: 'var(--type-label)' }}>
            {error ? '暫時無法取得即時資料。' : selectedScene === 'all' ? '目前沒有場景即時資料。' : task?.status === 'RUNNING' ? '模擬執行中，等待第一筆 KPI。' : '此場景目前沒有即時資料。'}
          </div>
        )}
      </div>

      {/* =====================================================
          Main KPI
      ====================================================== */}

      <div className="overview-kpi-row overview-kpi-counts">
        <KpiCard label="gNB" value={dashboard.gnbCount} color={C.cyan} />
        <KpiCard label="Cell" value={dashboard.ruCount} color={C.yellow} />
        <KpiCard label="UE" value={dashboard.ueCount} color={C.green} />
      </div>
      <div className="overview-kpi-row overview-kpi-measurements">
        <KpiCard label="DL Throughput (Mbps)" value={fmt(dashboard.totalDl, 2)} color={C.cyan} />
        <KpiCard label="UL Throughput (Mbps)" value={fmt(dashboard.totalUl, 2)} color={C.green} />
        <KpiCard label="AVG SINR (dB)" value={fmt(dashboard.avgSinr, 2)} color={C.purple} />
        <KpiCard label="AVG RSRP (dBm)" value={fmt(dashboard.avgRsrp, 2)} color={C.yellow} />
      </div>

      {/* =====================================================
          圓餅圖
      ====================================================== */}

      <div className="overview-distributions">

        <Panel title="UE · Serving gNB / Cell Distribution">
          <ServingDistributionChart ues={dashboard.ues} />
        </Panel>

        <Panel title="RSRP / SINR 品質分布">
          <QualityDistributionDonut rsrp={dashboard.rsrpDistribution}
            sinr={dashboard.sinrDistribution} ueCount={dashboard.ueCount} />
        </Panel>

      </div>

      <div className="overview-quality-charts">
        <Panel title="RSRP / SINR · Quality Comparison">
          <QualityGroupedBarChart data={dashboard.qualityCounts} />
        </Panel>
        <Panel title="UE · RSRP / SINR Cross Distribution">
          <QualityScatterChart data={dashboard.qualityPoints} />
        </Panel>
      </div>

      <div style={{ color: C.t2, fontSize: 'var(--type-detail)', marginBottom: 12 }}>
        Cell 時間趨勢 · 最近 5 分鐘 · 從開啟此頁開始累積 · X 軸為資料讀取時間
      </div>
      {!ruSeries.length && <div role="status" style={{ color: C.t2, padding: 20 }}>目前沒有 Cell 趨勢資料</div>}
      {ruSeries.map(series => <RuTrendCard key={series.key} series={series} />)}

      {/* =====================================================
          gNB / RU
      ====================================================== */}

      <Panel title="gNB / Cell Runtime">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns:
              'repeat(auto-fit, minmax(400px, 1fr))',
            gap: 12
          }}
        >
          {dashboard.gnbs.map((g) => (
            <GnbCard
              key={g.key}
              g={g}
            />
          ))}
        </div>
      </Panel>

      {/* =====================================================
          RU Table
      ====================================================== */}

      <Panel title="Cell Database Data">
        <div style={{ overflowX: 'auto' }}>
          <table style={tableStyle}>
            <thead>
              <tr>
                <Th>Scene</Th>
                <Th>Cell</Th>
                <Th>gNB</Th>
                <Th>Cell</Th>
                <Th>NCI</Th>
                <Th>PCI</Th>
                <Th>Frequency</Th>
                <Th>PLMN</Th>
                <Th>Tx Power</Th>
                <Th>Gain</Th>
                <Th>Height</Th>
                <Th>MIMO DL/UL</Th>
                <Th>SCS</Th>
                <Th>Position</Th>
                {onPrepareStrategy && <Th>策略</Th>}
              </tr>
            </thead>

            <tbody>
              {dashboard.rus.map((ru) => (
                <tr key={`${ru.sceneId}-${ru.id}`}>
                  <Td>{ru.sceneId}</Td>

                  <Td color={C.cyan}>
                    {cellDisplay(ru.id)}
                  </Td>

                  <Td>
                    {ru.gnb_id}
                  </Td>

                  <Td>
                    {ru.cell_id}
                  </Td>

                  <Td>
                    {ru.nci}
                  </Td>

                  <Td>
                    {ru.pci}
                  </Td>

                  <Td>
                    {ru.frequency ?? ru.Frequency ?? '-'}
                  </Td>

                  <Td>
                    {ru.plmn}
                  </Td>

                  <Td>
                    {ru.tx_power} dBm
                  </Td>

                  <Td>
                    {ru.ant_gain} dBi
                  </Td>

                  <Td>
                    {ru.height} m
                  </Td>

                  <Td>
                    {ru.mimo_dl} / {ru.mimo_ul}
                  </Td>

                  <Td>
                    {ru.scs_khz} kHz
                  </Td>

                  <Td>
                    ({fmt(ru.x, 1)}, {fmt(ru.y, 1)})
                  </Td>
                  {onPrepareStrategy && <Td>
                    <button type="button" className="overview-action" disabled={ru.enabled === false || ru.gnb_id == null || !ru.runId}
                      aria-label={cellDisplay(`為 ${ru.id} 準備策略`)} onClick={() => onPrepareStrategy({
                        sceneId: ru.sceneId, sceneName: ru.sceneName, gnbId: ru.gnb_id, ruId: ru.id,
                        runId: ru.runId, taskId: task?.taskId, projectId: task?.projectId || pinned?.projectId,
                      })}>準備策略</button>
                  </Td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      {/* =====================================================
          UE KPI Table
      ====================================================== */}

      <Panel title={`UE Runtime KPI · ${scopeLabel}`}>
        <div
          style={{
            overflowX: 'auto',
            maxHeight: 520,
            overflowY: 'auto'
          }}
        >
          <table style={tableStyle}>
            <thead
              style={{
                position: 'sticky',
                top: 0,
                background: C.panel,
                zIndex: 2
              }}
            >
              <tr>
                <Th>Scene</Th>
                <Th>UE</Th>
                <Th>Serving Cell</Th>
                <Th>gNB</Th>
                <Th>PCI</Th>
                <Th>Frequency</Th>
                <Th>PLMN</Th>
                <Th>Path Loss</Th>
                <Th>RSRP</Th>
                <Th>SINR</Th>
                <Th>CQI</Th>
                <Th>MCS</Th>
                <Th>SE (bps/Hz)</Th>
                <Th>DL</Th>
                <Th>UL</Th>
                <Th>連線狀態</Th>
                <Th>DL 延遲（估算）</Th>
                <Th>UL 延遲（估算）</Th>
                <Th>UL 丟包率</Th>
                <Th>RB Start</Th>
                <Th>RB Width</Th>
                <Th>PRB DL</Th>
                <Th>PRB UL</Th>
                <Th>Speed</Th>
                <Th>HO</Th>
                <Th>Position</Th>
              </tr>
            </thead>

            <tbody>
              {dashboard.ues.map((ue) => (
                <tr key={ue.uniqueId}>
                  <Td>
                    {ue.sceneId}
                  </Td>

                  <Td color={C.cyan}>
                    {ue.id}
                  </Td>

                  <Td>
                    {cellDisplay(ue.servingRuId || '-')}
                  </Td>

                  <Td>
                    {ue.gnbId ?? '-'}
                  </Td>

                  <Td>{ue.servingMeasurement?.pci ?? '-'}</Td>
                  <Td>{ue.servingMeasurement?.frequency ?? ue.servingMeasurement?.Frequency ?? '-'}</Td>
                  <Td>{ue.servingMeasurement?.plmn || '-'}</Td>
                  <Td>{ue.servingMeasurement?.path_loss_db == null
                    ? '-' : `${fmt(ue.servingMeasurement.path_loss_db, 2)} dB`}</Td>

                  <Td
                    color={rsrpColor(
                      ue.calculatedRsrp
                    )}
                  >
                    {fmt(
                      ue.calculatedRsrp,
                      2
                    )} dBm
                  </Td>

                  <Td
                    color={sinrColor(
                      ue.calculatedSinr
                    )}
                  >
                    {fmt(
                      ue.calculatedSinr,
                      2
                    )} dB
                  </Td>

                  <Td>{ue.cqi ?? '-'}</Td>
                  <Td>{ue.mcsIndex ?? ue.mcs_index ?? '-'}</Td>
                  <Td>{ue.spectralEfficiency == null && ue.spectral_efficiency == null
                    ? '-' : fmt(ue.spectralEfficiency ?? ue.spectral_efficiency, 4)}</Td>

                  <Td>
                    {fmt(
                      ue.dlThroughput,
                      2
                    )} Mbps
                  </Td>

                  <Td>
                    {fmt(
                      ue.ulThroughput,
                      2
                    )} Mbps
                  </Td>

                  <Td>{ue.pmConnectionState || '-'}</Td>
                  <Td>{ue.dlDelayMs == null ? '-' : `${fmt(ue.dlDelayMs, 2)} ms`}</Td>
                  <Td>{ue.ulDelayMs == null ? '-' : `${fmt(ue.ulDelayMs, 2)} ms`}</Td>
                  <Td>{ue.ulPacketLossPct == null ? '-' : `${fmt(ue.ulPacketLossPct, 2)}%`}</Td>

                  <Td>
                    {ue.rbStart ?? '-'}
                  </Td>

                  <Td>
                    {ue.rbWidth ?? '-'}
                  </Td>

                  <Td>
                    {fmt(
                      ue.rbUtilDl,
                      1
                    )}%
                  </Td>

                  <Td>
                    {fmt(
                      ue.rbUtilUl,
                      1
                    )}%
                  </Td>


                  <Td>
                    {ue.speed ?? '-'}
                  </Td>

                  <Td
                    color={
                      ue.handoverTriggered
                        ? C.yellow
                        : C.green
                    }
                  >
                    {cellDisplay(ue.handoverTriggered
                      ? `YES ${ue.handoverFromRuId || '?'} → ${ue.handoverTargetRuId || '?'}${Number.isFinite(ue.handoverRsrpDiffDb) ? ` (Δ${ue.handoverRsrpDiffDb.toFixed(1)}dB)` : ''}`
                      : 'NO')}
                  </Td>

                  <Td>
                    ({fmt(ue.x, 1)}, {fmt(ue.y, 1)})
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>


    </div>
  );
}

/* =========================================================
   DATA
========================================================= */

function normalizeRuntimeResponse(response) {
  if (!response) {
    return [];
  }

  // axios response
  const body =
    response?.data !== undefined &&
    !Array.isArray(response)
      ? response.data
      : response;

  if (Array.isArray(body)) {
    return body;
  }

  // 有些 backend 包成 { data: [...] }
  if (Array.isArray(body?.data)) {
    return body.data;
  }

  // 單筆
  if (body && typeof body === 'object') {
    return [body];
  }

  return [];
}

function getRuntimeData(runtime) {
  /*
   * 正常 API:
   * {
   *   sceneId,
   *   tick,
   *   updatedAt,
   *   data: {
   *      scene,
   *      rus,
   *      ues
   *   }
   * }
   */

  if (
    runtime?.data &&
    typeof runtime.data === 'object' &&
    !Array.isArray(runtime.data)
  ) {
    return runtime.data;
  }

  // 相容 API 直接回傳 simulation JSON
  return runtime || {};
}

function getSceneId(runtime, index) {
  return runtime.sceneId ?? runtime.scene_id ?? getRuntimeData(runtime)?.scene?.id ?? index;
}

function buildDashboard(runtimes) {
  const scenes = [];
  const rus = [];
  const ues = [];

  const ruLookup = new Map();

  // =========================================================
  // 第一輪：Scene + RU
  // =========================================================
  runtimes.forEach((runtime, runtimeIndex) => {
    const data =
      getRuntimeData(runtime);

    const scene =
      data.scene || {};

    const sceneId = getSceneId(runtime, runtimeIndex);

    const sceneRus =
      Array.isArray(data.rus)
        ? data.rus
        : [];

    const sceneUes =
      Array.isArray(data.ues)
        ? data.ues.filter(ue => ue.active !== false)
        : [];

    sceneRus.forEach((ru) => {
      const normalized = {
        ...ru,
        sceneId,
        sceneName: scene.name,
        runId: data.pm_run_id,
      };

      rus.push(normalized);

      ruLookup.set(
        `${sceneId}:${ru.id}`,
        normalized
      );
    });

    scenes.push({
      sceneId,

      tick:
        runtime.tick ?? '-',

      updatedAt:
        runtime.updatedAt ??
        runtime.updated_at ??
        null,

      name:
        scene.name ||
        scene.label ||
        `Scene ${sceneId}`,

      freq:
        scene.freq,

      bandwidth:
        scene.bandwidth,

      scsKhz:
        scene.scs_khz,

      txPower:
        scene.tx_power,

      env:
        scene.env,

      ruCount:
        sceneRus.length,

      ueCount:
        sceneUes.length,

      gnbIds:
        [
          ...new Set(
            sceneRus
              .map((ru) => ru.gnb_id)
              .filter(
                (v) =>
                  v !== undefined &&
                  v !== null
              )
          )
        ]
    });
  });

  // =========================================================
  // 第二輪：UE + measurement
  // =========================================================
  runtimes.forEach((runtime, runtimeIndex) => {
    const data =
      getRuntimeData(runtime);

    const sceneId = getSceneId(runtime, runtimeIndex);

    const sceneUes =
      Array.isArray(data.ues)
        ? data.ues.filter(ue => ue.active !== false)
        : [];

    sceneUes.forEach((ue) => {
      const servingRu =
        ruLookup.get(
          `${sceneId}:${ue.servingRuId}`
        );

      const normalized = {
        ...ue,

        sceneId,

        uniqueId:
          `${sceneId}:${ue.id}`,

        gnbId:
          servingRu?.gnb_id ?? null,
        servingMeasurement: getServingMeasurement(ue)
      };

      ues.push(normalized);
    });
  });

  // =========================================================
  // gNB
  // =========================================================
  const gnbMap = new Map();

  rus.forEach((ru) => {
    const key =
      `${ru.sceneId}:${ru.gnb_id}`;

    if (!gnbMap.has(key)) {
      gnbMap.set(key, {
        key,
        sceneId: ru.sceneId,
        gnbId: ru.gnb_id,
        rus: [],
        ues: []
      });
    }

    gnbMap
      .get(key)
      .rus.push(ru);
  });

  ues.forEach((ue) => {
    if (
      ue.gnbId === null ||
      ue.gnbId === undefined
    ) {
      return;
    }

    const gnb =
      gnbMap.get(
        `${ue.sceneId}:${ue.gnbId}`
      );

    if (gnb) {
      gnb.ues.push(ue);
    }
  });

  const gnbs =
    Array.from(
      gnbMap.values()
    ).map((g) => ({
      ...g,

      ruCount:
        g.rus.length,

      ueCount:
        g.ues.length,

      dlThroughput:
        sum(
          g.ues.map(
            (u) =>
              u.dlThroughput
          )
        ),

      ulThroughput:
        sum(
          g.ues.map(
            (u) =>
              u.ulThroughput
          )
        ),

      avgRsrp:
        avg(
          g.ues.map(
            (u) =>
              u.calculatedRsrp
          )
        ),

      avgSinr:
        avg(
          g.ues.map(
            (u) =>
              u.calculatedSinr
          )
        ),

      avgPrbDl:
        avg(
          g.ues.map(
            (u) =>
              u.rbUtilDl
          )
        ),

      avgPrbUl:
        avg(
          g.ues.map(
            (u) =>
              u.rbUtilUl
          )
        )
    }));

  // =========================================================
  // Distribution
  // =========================================================

  const { rsrpDistribution, sinrDistribution, qualityCounts, qualityPoints } = buildQualityDistribution(ues);

  return {
    runtimeCount:
      runtimes.length,

    gnbCount:
      gnbs.length,

    ruCount:
      rus.length,

    cellCount:
      new Set(
        rus.map(
          (ru) =>
            `${ru.sceneId}:${ru.cell_id}`
        )
      ).size,

    ueCount:
      ues.length,

    avgRsrp:
      avg(
        ues.map(
          (u) =>
            u.calculatedRsrp
        )
      ),

    avgSinr:
      avg(
        ues.map(
          (u) =>
            u.calculatedSinr
        )
      ),

    totalDl:
      sum(
        ues.map(
          (u) =>
            u.dlThroughput
        )
      ),

    totalUl:
      sum(
        ues.map(
          (u) =>
            u.ulThroughput
        )
      ),

    scenes,
    rus,
    ues,
    gnbs,

    rsrpDistribution,
    sinrDistribution,
    qualityCounts,
    qualityPoints
  };
}

/* =========================================================
   Components
========================================================= */

function KpiCard({
  label,
  value,
  color
}) {
  return (
    <div
      style={{
        background: C.panel,
        border:
          `1px solid ${C.border}`,
        padding: 14,
        borderBottom:
          `2px solid ${color}`
      }}
    >
      <div
        style={{
          fontFamily:
            'var(--font-ui)',
          fontSize: 'var(--type-detail)',
          color: C.t2,
          marginBottom: 6
        }}
      >
        {label}
      </div>

      <div
        style={{
          fontSize: 'var(--type-metric)',
          fontWeight: 700,
          fontFamily:
            'var(--font-ui)',
          color,
          lineHeight: 1
        }}
      >
        {value}
      </div>

    </div>
  );
}

function GnbCard({ g }) {
  return (
    <div
      style={{
        background: C.p2,
        border:
          `1px solid ${C.border}`,
        borderLeft:
          `3px solid ${C.cyan}`,
        padding: 14
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent:
            'space-between',
          marginBottom: 12
        }}
      >
        <span
          style={{
            color: C.cyan,
            fontFamily:
              'var(--font-ui)',
            fontWeight: 700
          }}
        >
          Scene {g.sceneId} · gNB-{g.gnbId}
        </span>

        <span
          style={{
            color: C.green,
            fontFamily:
              'var(--font-ui)',
            fontSize: 'var(--type-detail)'
          }}
        >
          ACTIVE
        </span>
      </div>

      <MetricGrid
        items={[
          ["Cell", g.ruCount],
          ['UE', g.ueCount],

          [
            'DL',
            `${fmt(
              g.dlThroughput,
              2
            )} Mbps`
          ],

          [
            'UL',
            `${fmt(
              g.ulThroughput,
              2
            )} Mbps`
          ],

          [
            'AVG RSRP',
            `${fmt(
              g.avgRsrp,
              2
            )} dBm`
          ],

          [
            'AVG SINR',
            `${fmt(
              g.avgSinr,
              2
            )} dB`
          ],

          [
            'PRB DL',
            `${fmt(
              g.avgPrbDl,
              1
            )}%`
          ],

          [
            'PRB UL',
            `${fmt(
              g.avgPrbUl,
              1
            )}%`
          ]
        ]}
      />

      <div
        style={{
          marginTop: 12,
          paddingTop: 10,
          borderTop:
            `1px solid ${C.border}`
        }}
      >
        {g.rus.map((ru) => (
          <div
            key={`${ru.sceneId}-${ru.id}`}
            style={{
              display: 'grid',
              gridTemplateColumns:
                '70px 1fr 1fr 1fr',
              gap: 8,
              fontFamily:
                'var(--font-ui)',
              fontSize: 'var(--type-detail)',
              color: C.t2,
              marginBottom: 5
            }}
          >
            <span
              style={{
                color: C.green
              }}
            >
              {cellDisplay(ru.id)}
            </span>

            <span>
              Cell {ru.cell_id}
            </span>

            <span>
              PCI {ru.pci}
            </span>

            <span>
              NCI {ru.nci}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function MetricGrid({ items }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns:
          '1fr 1fr',
        gap: 7
      }}
    >
      {items.map(
        ([label, value]) => (
          <div
            key={label}
            style={{
              fontFamily:
                'var(--font-ui)',
              fontSize: 'var(--type-detail)',
              color: C.t2
            }}
          >
            {label}{' '}

            <span
              style={{
                color: C.text
              }}
            >
              {value}
            </span>
          </div>
        )
      )}
    </div>
  );
}

/* =========================================================
   Table
========================================================= */

function Panel({
  title,
  children
}) {
  return (
    <div
      style={{
        ...panelStyle,
        marginBottom: 14
      }}
    >
      <h2 style={sectionTitle}>{title}</h2>

      {children}
    </div>
  );
}

function Th({ children }) {
  return (
    <th
      style={{
        padding: '9px 10px',
        borderBottom:
          `1px solid ${C.border}`,
        color: C.t2,
        fontFamily:
          'var(--font-ui)',
        fontSize: 'var(--type-detail)',
        textAlign: 'left',
        whiteSpace: 'nowrap'
      }}
    >
      {children}
    </th>
  );
}

function Td({
  children,
  color
}) {
  return (
    <td
      style={{
        padding: '8px 10px',
        borderBottom:
          `1px solid ${C.border}`,
        color:
          color || C.text,
        fontFamily:
          'var(--font-ui)',
        fontSize: 'var(--type-detail)',
        whiteSpace: 'nowrap'
      }}
    >
      {children}
    </td>
  );
}

/* =========================================================
   Helpers
========================================================= */

function numberOrNull(value) {
  const n =
    Number(value);

  return Number.isFinite(n)
    ? n
    : null;
}

function avg(values) {
  const nums =
    values
      .map(numberOrNull)
      .filter(
        (v) => v !== null
      );

  if (!nums.length) {
    return 0;
  }

  return (
    nums.reduce(
      (a, b) => a + b,
      0
    ) /
    nums.length
  );
}

function sum(values) {
  return values
    .map(numberOrNull)
    .filter(
      (v) => v !== null
    )
    .reduce(
      (a, b) => a + b,
      0
    );
}

function fmt(
  value,
  digits = 1
) {
  const n =
    Number(value);

  if (!Number.isFinite(n)) {
    return '-';
  }

  return n.toFixed(digits);
}

function rsrpColor(value) {
  const n =
    Number(value);

  if (n >= -80) {
    return C.green;
  }

  if (n >= -90) {
    return C.cyan;
  }

  if (n >= -100) {
    return C.yellow;
  }

  return C.red;
}

function sinrColor(value) {
  const n =
    Number(value);

  if (n >= 20) {
    return C.green;
  }

  if (n >= 13) {
    return C.cyan;
  }

  if (n >= 0) {
    return C.yellow;
  }

  return C.red;
}

/* =========================================================
   Style
========================================================= */

const panelStyle = {
  background: C.panel,
  border:
    `1px solid ${C.border}`,
  borderRadius: 10,
  padding: 16
};

const sectionTitle = {
  fontFamily:
    'var(--font-ui)',
  fontSize: 'var(--type-heading)',
  fontWeight: 700,
  color: C.text,
  margin: '0 0 12px'
};

const loadingStyle = {
  padding: 40,
  fontFamily:
    'var(--font-ui)',
  color: C.cyan
};

const tableStyle = {
  width: '100%',
  borderCollapse:
    'collapse'
};
