import AccountMenu from './auth/AccountMenu';
import AccountManager from './auth/AccountManager';
import { useAuth } from './auth/AuthContext';
import AuthGate from './auth/AuthGate';
import { APP_THEME as C } from './theme';
// src/App.js
import { useEffect, useRef, useState } from 'react';
import useOranStore from './hooks/useOranStore';

import { useWebSocket } from './hooks/useWebSocket';
import { getLatestKpi, getHistory, uploadJson } from './api/api';

// Pages
import PageOverview from './pages/PageOverview';
import PagePrediction from './pages/PagePrediction';
import PageSimulation from './pages/PageSimulation';
import PageStrategy from './pages/PageStrategy';
import PageProjects from './pages/PageProjects';
import PageTopology from './pages/TopologyBuilder';
//import PageTopology from './pages/PageTopology_Builder';
const TABS = [
  { id: 5, label: '專案管理' },
  { id: 4, label: '拓樸設定' },
  { id: 0, label: '即時總覽' },
  { id: 3, label: '策略下發' },
];

export default function App() { return <AuthGate><AuthenticatedApp /></AuthGate>; }

function AuthenticatedApp() {
  const auth = useAuth();
  const [accountsPage, setAccountsPage] = useState(() => window.location.hash === '#/accounts');
  useEffect(() => {
    const navigate = () => setAccountsPage(window.location.hash === '#/accounts');
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);
  const closeAccounts = () => { if (window.location.hash === '#/accounts') window.location.hash = ''; setAccountsPage(false); };

  const [entry] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return {
      view: params.get('view'), projectId: params.get('project'), sceneId: params.get('scene'),
      taskId: params.get('task'), runId: params.get('run'), gnbId: params.get('gnb'), ruId: params.get('ru'),
    };
  });
  const [tab, setTab] = useState(() => ({ overview: 0, topology: 4, strategy: 3 }[entry.view] ?? 5));
  const projectsPage = !accountsPage && tab === 5;
  const [projectId, setProjectId] = useState(entry.projectId);
  const [monitorScene, setMonitorScene] = useState(() => ['overview', 'strategy'].includes(entry.view) && entry.sceneId
    ? entry : null);
  const [strategyTarget, setStrategyTarget] = useState(() => entry.view === 'strategy' && entry.sceneId && entry.ruId ? entry : null);
  const [topologyFocused, setTopologyFocused] = useState(false);
  const showMonitor = context => { setMonitorScene(context); setTab(0); };
  const [topologyContext, setTopologyContext] = useState(() => entry.view === 'topology' ? entry : null);
  const canOpenScene = useRef(null);
  const [twinMode, setTwinMode] = useState({ enabled:false, locked:false });
  const [twinModeRequest, setTwinModeRequest] = useState(null);
  const [topologyOpened, setTopologyOpened] = useState(entry.view === 'topology');
  const [topologyRequest, setTopologyRequest] = useState(() => entry.view === 'topology' && (entry.sceneId || entry.projectId) ? entry : null);
  const openScene = request => {
    if (canOpenScene.current && !canOpenScene.current()) return;
    setProjectId(request.projectId);
    setTopologyContext(request);
    setTopologyRequest({ ...request, requestId: Date.now() });
    setTopologyOpened(true);
    setTab(4);
  };

  useEffect(() => {
    const url = new URL(window.location.href);
    const view = { 0: 'overview', 3: 'strategy', 4: 'topology' }[tab];
    const context = tab === 4 ? topologyContext : tab === 0 ? monitorScene : tab === 3 ? strategyTarget : null;
    const setParam = (key, value) => value != null && value !== '' ? url.searchParams.set(key, value) : url.searchParams.delete(key);
    setParam('view', view);
    setParam('project', tab === 5 ? projectId : context?.projectId);
    setParam('scene', context?.sceneId);
    setParam('task', context?.taskId);
    setParam('run', context?.runId);
    setParam('gnb', tab === 3 ? strategyTarget?.gnbId : null);
    setParam('ru', tab === 3 ? strategyTarget?.ruId : null);
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url);
  }, [tab, projectId, topologyContext, monitorScene, strategyTarget]);
  const [uploading, setUploading] = useState(false);
  const [hasData, setHasData] = useState(false);
  const [wsRuUpdate, setWsRuUpdate] = useState(null);
  const { 
    kpi,
    setKpi, 
    setSnapshotId,
    setHistory,
    addAlert, 
    addDeployLog,
    setDeployStatus
  } = useOranStore();

  useWebSocket({
    onKpiUpdate: (data) => {
      console.log('📡 收到即時 KPI 更新:', data);
      setKpi(data);
      setHasData(true);
    },
    onAlert: (a) => { addAlert(a); },
    onDeployLog: (p) => { addDeployLog(p.type, p.message); },
    onDeployDone: (p) => {
      setDeployStatus(p.status === 'DEPLOYED' ? 'done' : 'failed');
    },
    // 新增：接收 xApp 對 RU 的更新
    onRuUpdate: (data) => {
      console.log("🔧 xApp 更新 Cell:", data);
      setWsRuUpdate(data);        // ← 把資料存進 state
      // 如果你有全域更新 RU 的方法，可以在這裡呼叫
      // 例如：updateRuFromExternal(data.ruId, data);
      
      addAlert({
        type: 'info',
        title: 'xApp 控制指令',
        message: `Cell ${data.ruId} 的參數已被 xApp 修改`,
        time: new Date().toLocaleTimeString('zh-TW')
      });
    },  
  });

  // 初始載入最新資料
  useEffect(() => {
    getLatestKpi()
      .then(k => {
        if (k) {
          setKpi(k);
          setHasData(true);
        }
      })
      .catch(err => {
        console.warn("初始載入 KPI 失敗", err);
        setHasData(false);
      });

    getHistory(30)
      .then(setHistory)
      .catch(() => {});
  }, [setKpi, setHistory]);

  // 上傳 JSON
  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const res = await uploadJson(file);
      setKpi(res.kpi);
      setSnapshotId(res.snapshotId);
      setHasData(true);
      res.alerts?.forEach(a => addAlert(a));
      getHistory(30).then(setHistory);
    } catch (err) {
      console.error('Upload failed', err);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  // 如果還沒有資料，顯示上傳畫面
  //if (!hasData) {
    //return <UploadScreen onUpload={handleUpload} uploading={uploading} />;
  //}

  return (
    <div className="ran-app">
      {/* NAV */}
      <nav className="app-navigation" hidden={topologyFocused && tab === 4 && !accountsPage}>
        <div className="app-brand">
          <img
            src={`${process.env.PUBLIC_URL}/itri-mark.svg`}
            alt="ITRI 工業技術研究院"
            width={28}
            height={28}
          />
          <span>{twinMode.enabled ? 'RAN Digital Twin' : 'RAN EMULATOR'}</span>
          <button type="button" role="switch" aria-label="RAN Digital Twin" aria-checked={twinMode.enabled}
            disabled={twinMode.locked} title={twinMode.locked ? '請先停止情境模擬' : '切換 RAN 模式'}
            onClick={()=>{closeAccounts();setTopologyOpened(true);setTab(4);setTwinModeRequest(previous=>({id:(previous?.id || 0)+1,enabled:!twinMode.enabled}));}}
            style={{position:'relative',width:42,height:24,padding:0,border:'1px solid '+(twinMode.enabled?'#0e7490':'#94a3b8'),borderRadius:999,
              background:twinMode.enabled?'#0e7490':'#cbd5e1',cursor:twinMode.locked?'not-allowed':'pointer',opacity:twinMode.locked?.5:1,flexShrink:0,transition:'background .2s'}}>
            <span style={{position:'absolute',top:3,left:3,width:16,height:16,borderRadius:'50%',background:'#fff',boxShadow:'0 1px 3px #0003',
              transform:twinMode.enabled?'translateX(18px)':'translateX(0)',transition:'transform .2s'}} />
          </button>
        </div>
        <div className="app-tabs">
          {TABS.map(t => (
            <button 
              key={t.id} 
              aria-current={tab === t.id && !accountsPage ? 'page' : undefined}
              onClick={() => {
                closeAccounts();
                if (t.id === 0) setMonitorScene(null);
                if (t.id === 3) setStrategyTarget(null);
                if (t.id === 4) setTopologyOpened(true);
                setTab(t.id);
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/*
        <div style={styles.navRight}>
          {kpi && (
            <span style={styles.tsLabel}>
              資料時間: <span style={{ color: C.cyan }}>
                {new Date(kpi.snapshotTime || kpi.timestamp).toLocaleString('zh-TW')}
              </span>
            </span>
          )}
          <label style={styles.uploadBtn}>
            {uploading ? '上傳中...' : '↑ 上傳新資料'}
            <input type="file" accept=".json" hidden onChange={handleUpload} />
          </label>
        </div>
        */}
        <AccountMenu onOpen={() => { window.location.hash = '/accounts'; setAccountsPage(true); }} />
      </nav>

      {/* PAGE CONTENT */}
      <main>
        {accountsPage && auth && <div className="account-page">
          <a href="#" onClick={event => { event.preventDefault(); closeAccounts(); }}>← 返回原頁面</a>
          <AccountManager currentUser={auth.user} />
        </div>}
        {!accountsPage && tab === 0 && <PageOverview scene={monitorScene}
          onPrepareStrategy={target => { setStrategyTarget(target); setTab(3); }}
          onBackToTopology={monitorScene ? () => {
          if (topologyOpened) setTab(4);
          else openScene({ ...monitorScene, projectId: monitorScene.projectId || entry.projectId });
        } : undefined} />}
        {!accountsPage && tab === 1 && <PagePrediction />}
        {!accountsPage && tab === 2 && <PageSimulation onGoStrategy={() => setTab(3)} />}
        {!accountsPage && tab === 3 && <PageStrategy key={strategyTarget ? JSON.stringify(strategyTarget) : 'manual'}
          target={strategyTarget} onBackToOverview={strategyTarget ? () => setTab(0) : undefined} />}
        {projectsPage && <PageProjects selectedProjectId={projectId} onProjectChange={setProjectId} onOpenScene={openScene} />}
        {topologyOpened && (
          <div hidden={accountsPage || tab !== 4}>
            <PageTopology twinModeRequest={twinModeRequest} onTwinModeChange={setTwinMode} wsRuUpdate={wsRuUpdate} isActive={!accountsPage && tab === 4} openSceneRequest={topologyRequest}
              onContextChange={setTopologyContext} canOpenScene={canOpenScene}
              onMonitor={showMonitor}
              onFocusModeChange={setTopologyFocused} />
          </div>
        )}
      </main>
    </div>
  );
}

// Upload Screen
function UploadScreen({ onUpload, uploading }) {
  return (
    <div style={styles.uploadScreen}>
      <div style={styles.uploadBox}>
        <div style={{ fontSize: 48, marginBottom: 16 }}>📡</div>
        <div style={styles.uploadTitle}>上傳基地台每日資料</div>
        <div style={styles.uploadSub}>
          支援每日輸出的 JSON 檔案<br />
          格式：YYYYMMDD_HHMMSS.json
        </div>
        <label style={{ ...styles.uploadBtn, marginTop: 20, display: 'inline-block' }}>
          {uploading ? '⏳ 解析中...' : '📂 選擇檔案'}
          <input 
            type="file" 
            accept=".json" 
            hidden 
            onChange={onUpload} 
            disabled={uploading} 
          />
        </label>
      </div>
      <div style={styles.schemaBox}>
        <span style={{ color: C.cyan }}>必要結構：</span><br />
        <span style={{ color: C.cyan }}>e2[]</span> → gnb_id, cells[].ues[].&#123;rsrp, sinr, interfered&#125;<br />
        <span style={{ color: C.cyan }}>pm&#123;&#125;</span> → gnb-XXX[].&#123;du_RRU.PrbUsedDl, du_PEE.AvgPower...&#125;<br />
        <span style={{ color: C.cyan }}>bbu_status&#123;&#125;</span> → gnb-XXX.&#123;cpu, cpu_temp, tot_power&#125;
      </div>
    </div>
  );
}

// Styles


const styles = {
  navRight:    { marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 14 },
  tsLabel:     { fontFamily: 'var(--font-ui)', fontSize: 'var(--type-detail)', color: C.t2 },
  uploadBtn:   { padding: '6px 14px', border: `1px solid ${C.cyan}`, color: C.cyan,
                 fontFamily: 'var(--font-ui)', fontSize: 'var(--type-detail)', cursor: 'pointer', background: 'none',
                 transition: 'all .2s', whiteSpace: 'nowrap' },
  uploadScreen:{ minHeight: '100vh', display: 'flex', flexDirection: 'column',
                 alignItems: 'center', justifyContent: 'center', gap: 20 },
  uploadBox:   { border: `2px dashed ${C.cyan}`, padding: '50px 80px', textAlign: 'center',
                 background: 'rgba(34,211,238,.04)' },
  uploadTitle: { fontFamily: 'var(--font-ui)', fontSize: 'var(--type-subheading)', color: C.cyan, marginBottom: 8 },
  uploadSub:   { fontFamily: 'var(--font-ui)', fontSize: 'var(--type-detail)', color: C.t2, lineHeight: 1.8 },
  schemaBox:   { fontFamily: 'var(--font-ui)', fontSize: 'var(--type-detail)', color: C.t2, background: C.panel,
                 border: `1px solid ${C.border}`, padding: '14px 20px', lineHeight: 2, maxWidth: 480 },
};
