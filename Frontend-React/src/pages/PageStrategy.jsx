import { cellDisplay } from '../utils/cellDisplay';
import { APP_THEME as C } from '../theme';
// src/pages/PageStrategy.jsx

import { useState, useRef, useEffect } from 'react';
import useOranStore from '../hooks/useOranStore';
import { deployStrategy, getSavedScenes } from '../api/api';
import useRadioControlTrend from './hooks/useRadioControlTrend';
import useImComparison from './hooks/useImComparison';
import ImComparisonChart from './components/ImComparisonChart';
import RadioControlThroughputChart from './components/RadioControlThroughputChart';
import RadioControlEditor from './components/RadioControlEditor';



export default function PageStrategy({ target, onBackToOverview }) {
  const { 
    snapshotId, 
    simScore, 
    deployLogs, 
    deployStatus, 
    addDeployLog,
    setDeployStatus, 
    setDeployRecordId, 
    clearDeployLogs 
  } = useOranStore();

  const [radioDraft, setRadioDraft] = useState(null);
  const [selStrat, setSelStrat] = useState('radio-control');
  const [pipeStep, setPipeStep] = useState(1);
  const deployInFlight = useRef(false);
  const [deployBusy, setDeployBusy] = useState(false);
  const [imResult, setImResult] = useState('尚未執行 IM 命令');
  const logRef = useRef(null);
  const [scenes, setScenes] = useState([]);
  const [sourceTarget, setSourceTarget] = useState(target);
  const [sceneId, setSceneId] = useState(() => {
    if (target?.sceneId) return String(target.sceneId);
    try { return sessionStorage.getItem('radio-control-selected-scene') || ''; } catch { return ''; }
  });
  useEffect(() => {
    try { sessionStorage.setItem('radio-control-selected-scene', sceneId); } catch { /* Storage may be unavailable. */ }
  }, [sceneId]);
  const trend = useRadioControlTrend(sceneId);
  const imTrend = useImComparison(sceneId, selStrat === 'interference-management');
  useEffect(() => {
    let alive = true;
    getSavedScenes().then(rows => {
      if (!alive) return;
      const list = Array.isArray(rows) ? rows : rows.scenes || [];
      setScenes(list);
      setSceneId(current => list.some(scene => String(scene.id) === current)
        ? current : !target && list.length === 1 ? String(list[0].id) : '');
    }).catch(error => { if (alive) addDeployLog('e', '場景載入失敗：' + error.message); });
    return () => { alive = false; };
  }, [addDeployLog, target]);


  // 自動滾動日誌到底部
  useEffect(() => {
    if (logRef.current) {
      logRef.current.scrollTop = logRef.current.scrollHeight;
    }
  }, [deployLogs]);

  const strategies = [
    { key: 'radio-control', name: 'Radio Control', tag: '可下發',
      detail: '下發無線控制指令，並回報實際執行結果。', effects: [] },
    { key: 'interference-management', name: 'Interference Management', tag: '可開啟／關閉',
      detail: '啟動或停止 RIC 主機上的 IM 自動干擾管理。', effects: [] }
  ];

  const doDeploy = async () => {
    if (deployInFlight.current || !sceneId || !radioDraft?.valid || selStrat !== 'radio-control') return;
    deployInFlight.current = true;
    setDeployBusy(true);
    trend.begin();
    setPipeStep(2);
    clearDeployLogs();
    setDeployStatus('deploying');

    try {
      const r = await deployStrategy({
        radioControl: radioDraft.value,
        strategyKey: selStrat,
        sceneId: Number(sceneId),
        ...(sourceTarget ? { expectedRunId: sourceTarget.runId }
          : { snapshotId: snapshotId ?? undefined, simScore: simScore ?? undefined })
      });
      trend.finish(r);
      setDeployRecordId(r.recordId);
      addDeployLog(r.status === 'DEPLOYED' ? 'ok' : 'e', r.message || `下發結果：${r.status}`);
      setDeployStatus(r.status === 'DEPLOYED' ? 'done' : 'failed');
    } catch (e) {
      trend.finish(null);
      addDeployLog('e', '下發失敗：' + (e.message || e));
      setDeployStatus('failed');
    } finally {
      deployInFlight.current = false;
      setDeployBusy(false);
    }
  };

  const doIm = async (action) => {
    if (deployInFlight.current || (action === 'enable' && !sceneId)) return;
    deployInFlight.current = true;
    setDeployBusy(true);
    imTrend.begin();
    clearDeployLogs();
    setDeployStatus('deploying');
    const label = action === 'enable' ? '開啟' : '關閉';
    setImResult(`${label} IM 執行中…`);
    try {
      const result = await deployStrategy({ strategyKey: 'interference-management', action, ...(sceneId ? { sceneId: Number(sceneId) } : {}) });
      imTrend.finish();
      setDeployRecordId(result.recordId);
      const success = result.status === 'DEPLOYED';
      setImResult(success ? `${label} IM 腳本已成功執行` : `${label} IM 失敗，請查看日誌`);
      addDeployLog(success ? 'ok' : 'e', result.message || `${label} IM：${result.status}`);
      setDeployStatus(success ? 'done' : 'failed');
    } catch (error) {
      imTrend.finish();
      setImResult(`${label} IM 未確認成功，請查看日誌`);
      addDeployLog('e', `${label} IM 失敗：${error.message || error}`);
      setDeployStatus('failed');
    } finally {
      deployInFlight.current = false;
      setDeployBusy(false);
    }
  };

  useEffect(() => {
    if (deployStatus === 'done') setPipeStep(4);
    if (deployStatus === 'failed') setPipeStep(1);
  }, [deployStatus]);

  const PIPE = ['🔬 模擬完成', '📋 選擇策略', '✅ 審核確認', '🚀 下發執行', '📊 效果追蹤'];

  return (
    <div>
      <h1 className="app-page-title">策略下發</h1>
      {onBackToOverview && <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <button type="button" onClick={onBackToOverview} disabled={deployBusy}>返回即時總覽</button>
        {sourceTarget && String(sourceTarget.sceneId) === sceneId && <span>來源場景：{scenes.find(scene => String(scene.id) === sceneId)?.name || sourceTarget.sceneName || sourceTarget.sceneId}
          {' · '}gNB {sourceTarget.gnbId} · {cellDisplay(sourceTarget.ruId)}</span>}
      </div>}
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
              <span style={{ fontSize: 'var(--type-subheading)' }}>{p.split(' ')[0]}</span>
              <span
                style={{
                  fontFamily: 'var(--font-ui)',
                  fontSize: 'var(--type-detail)',
                  color: i < pipeStep ? C.green : i === pipeStep ? C.cyan : C.t2,
                  textAlign: 'center'
                }}
              >
                {p.split(' ').slice(1).join(' ')}
              </span>
            </div>
            {i < PIPE.length - 1 && (
              <span style={{ color: C.border, fontSize: 'var(--type-subheading)', padding: '0 6px', flexShrink: 0 }}>→</span>
            )}
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 14, marginBottom: 14 }}>
        {/* 策略選擇 */}
        <Panel title="策略選擇">
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {strategies.map((s) => (
              <div
                key={s.key}
                onClick={() => { if (!deployBusy) setSelStrat(s.key); }}
                style={{
                  border: `1px solid ${selStrat === s.key ? C.cyan : C.border}`,
                  background: C.panel,
                  padding: 13,
                  cursor: 'pointer',
                  position: 'relative',
                  borderRadius: 6
                }}
              >
                {selStrat === s.key && (
                  <span style={{ position: 'absolute', top: 10, right: 12, fontFamily: 'var(--font-ui)', fontSize: 'var(--type-detail)', color: C.cyan }}>
                    ✓ 已選
                  </span>
                )}
                <div style={{ fontSize: 'var(--type-label)', fontWeight: 600, marginBottom: 4 }}>
                  {s.name} <span style={{ fontFamily: 'var(--font-ui)', fontSize: 'var(--type-detail)' }}>{s.tag}</span>
                </div>
                <div style={{ fontFamily: 'var(--font-ui)', fontSize: 'var(--type-detail)', color: C.t2, lineHeight: 1.8, whiteSpace: 'pre-line' }}>
                  {s.detail}
                </div>
                <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                  {s.effects.map(([t, c]) => (
                    <span
                      key={t}
                      style={{
                        fontFamily: 'var(--font-ui)',
                        fontSize: 'var(--type-detail)',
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
          {selStrat === 'radio-control' && <RadioControlEditor key={sceneId} sceneId={sceneId} initialTarget={sourceTarget}
            disabled={deployBusy || deployStatus === 'deploying'} onChange={setRadioDraft} />}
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
                fontFamily: 'var(--font-ui)',
                fontSize: 'var(--type-detail)',
                marginBottom: 10,
                borderRadius: 4
              }}
            >
              <div style={{ color: C.cyan, marginBottom: 4 }}>
                已選：{strategies.find((s) => s.key === selStrat)?.name}
              </div>
            </div>

            <label style={{ display: 'block', fontSize: 'var(--type-detail)', marginBottom: 12 }}>
              {selStrat === 'interference-management' ? '觀察場景' : '目標場景'}
              <select aria-label={selStrat === 'interference-management' ? '觀察場景' : '目標場景'} value={sceneId} onChange={e => { setRadioDraft(null); setSourceTarget(null); setSceneId(e.target.value); }}
                disabled={deployBusy || deployStatus === 'deploying'}
                style={{ display: 'block', width: '100%', marginTop: 6, padding: 8, color: C.text, background: C.bg, border: `1px solid ${C.border}` }}>
                <option value="">請選擇場景</option>
                {scenes.map(scene => <option key={scene.id} value={String(scene.id)}>{scene.name} · ID {scene.id}</option>)}
              </select>
            </label>
            {selStrat === 'radio-control' && <>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button onClick={doDeploy} disabled={deployBusy || deployStatus === 'deploying' || selStrat !== 'radio-control' || !sceneId || !radioDraft?.valid} style={{ ...btnG, opacity: selStrat !== 'radio-control' ? 0.5 : 1 }}>
                🚀 確認下發
              </button>

            </div>
            </>}
            {selStrat === 'interference-management' && <>
              <p style={{ fontSize: 'var(--type-detail)', lineHeight: 1.8 }}>控制 RIC 上的 IM 程式，作用範圍由遠端腳本決定；觀察場景只決定比較名單。開啟前請先開始該場景模擬。關閉會停止 IM；已下發的 RB 規則仍保留至新控制或重新開始模擬。</p>
              <div role="status" style={{ fontSize: 'var(--type-detail)', marginBottom: 12 }}>{imResult}</div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button onClick={() => doIm('enable')} disabled={deployBusy || deployStatus === 'deploying' || !sceneId} style={{ ...btnG, flex: 1 }}>▶ 開啟 IM</button>
                <button onClick={() => doIm('disable')} disabled={deployBusy || deployStatus === 'deploying'} style={{ ...btnG, flex: 1, color: C.red, borderColor: C.red }}>■ 關閉 IM</button>
              </div>
            </>}
          </Panel>

          {/* 執行日誌 */}
          <Panel title={`執行日誌 · ${deployStatus || '待執行'}`}>
            <div
              ref={logRef}
              style={{
                background: C.panel,
                border: `1px solid ${C.border}`,
                padding: 10,
                height: 150,
                overflowY: 'auto',
                fontFamily: 'var(--font-ui)',
                fontSize: 'var(--type-detail)',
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

      <Panel title={selStrat === 'interference-management' ? 'IM · UE Throughput Before / After' : 'Radio Control · UE Throughput Before / After'}>
        {selStrat === 'interference-management'
          ? <ImComparisonChart comparison={imTrend} sceneId={sceneId} />
          : <RadioControlThroughputChart model={trend.model} error={trend.error} />}
      </Panel>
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
        padding: 16,
        borderRadius: 6
      }}
    >
      <h2 style={{ margin: '0 0 12px', color: C.text }}>{title}</h2>
      {children}
    </div>
  );
}

const btnG = {
  padding: '10px 16px',
  border: `1px solid ${C.green}`,
  color: C.green,
  fontFamily: 'var(--font-ui)',
  fontSize: 'var(--type-label)',
  fontWeight: 600,
  cursor: 'pointer',
  background: 'none',
  borderRadius: 4,
  width: '100%'
};

export { Panel };