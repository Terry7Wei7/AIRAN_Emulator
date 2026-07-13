// src/App.js
import { useEffect, useState } from 'react';
import useOranStore from './hooks/useOranStore';

import { useWebSocket } from './hooks/useWebSocket';
import { getLatestKpi, getHistory, uploadJson } from './api/api';

// Pages
import PageOverview from './pages/PageOverview';
import PagePrediction from './pages/PagePrediction';
import PageSimulation from './pages/PageSimulation';
import PageStrategy from './pages/PageStrategy';
import PageTopology from './pages/PageTopology_Builder';
const TABS = [
  { id: 0, label: '01 即時總覽' },
  { id: 1, label: '02 預測引擎' },
  { id: 2, label: '03 模擬環境' },
  { id: 3, label: '04 策略下發' },
  { id: 4, label: '05 拓樸設定' },
];

export default function App() {
  const [tab, setTab] = useState(0);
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
      console.log('🔧 xApp 更新 RU:', data);
      setWsRuUpdate(data);        // ← 把資料存進 state
      // 如果你有全域更新 RU 的方法，可以在這裡呼叫
      // 例如：updateRuFromExternal(data.ruId, data);
      
      addAlert({
        type: 'info',
        title: 'xApp 控制指令',
        message: `RU ${data.ruId} 的參數已被 xApp 修改`,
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
    <div style={styles.app}>
      {/* NAV */}
      <nav style={styles.nav}>
        <div style={styles.brand}>
          <div style={styles.brandDot} />
          5G O-RAN · Digital Twin
        </div>
        <div style={styles.tabs}>
          {TABS.map(t => (
            <button 
              key={t.id} 
              style={{ 
                ...styles.tab, 
                ...(tab === t.id ? styles.tabActive : {}) 
              }}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div style={styles.navRight}>
          {kpi && (
            <span style={styles.tsLabel}>
              資料時間: <span style={{ color: '#22d3ee' }}>
                {new Date(kpi.snapshotTime || kpi.timestamp).toLocaleString('zh-TW')}
              </span>
            </span>
          )}
          <label style={styles.uploadBtn}>
            {uploading ? '上傳中...' : '↑ 上傳新資料'}
            <input type="file" accept=".json" hidden onChange={handleUpload} />
          </label>
        </div>
      </nav>

      {/* PAGE CONTENT */}
      <main style={styles.main}>
        {tab === 0 && <PageOverview />}
        {tab === 1 && <PagePrediction />}
        {tab === 2 && <PageSimulation onGoStrategy={() => setTab(3)} />}
        {tab === 3 && <PageStrategy />}
        {tab === 4 && <PageTopology wsRuUpdate={wsRuUpdate} />}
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
        <span style={{ color: '#22d3ee' }}>必要結構：</span><br />
        <span style={{ color: '#22d3ee' }}>e2[]</span> → gnb_id, cells[].ues[].&#123;rsrp, sinr, interfered&#125;<br />
        <span style={{ color: '#22d3ee' }}>pm&#123;&#125;</span> → gnb-XXX[].&#123;du_RRU.PrbUsedDl, du_PEE.AvgPower...&#125;<br />
        <span style={{ color: '#22d3ee' }}>bbu_status&#123;&#125;</span> → gnb-XXX.&#123;cpu, cpu_temp, tot_power&#125;
      </div>
    </div>
  );
}

// Styles
const C = { 
  bg: '#02080f', 
  panel: '#071525', 
  border: '#0f2840',
  cyan: '#22d3ee', 
  text: '#cbd5e1', 
  t2: '#4a7090' 
};

const styles = {
  app:         { minHeight: '100vh', background: C.bg, color: C.text, fontFamily: 'IBM Plex Sans, sans-serif' },
  nav:         { display: 'flex', alignItems: 'center', padding: '0 20px', borderBottom: `1px solid ${C.border}`,
                 background: 'rgba(2,8,15,.95)', backdropFilter: 'blur(12px)', position: 'sticky', top: 0, zIndex: 100 },
  brand:       { display: 'flex', alignItems: 'center', gap: 8, fontFamily: 'IBM Plex Mono', fontSize: 13,
                 color: C.cyan, padding: '14px 0', marginRight: 28, whiteSpace: 'nowrap' },
  brandDot:    { width: 8, height: 8, borderRadius: '50%', background: C.cyan, boxShadow: `0 0 10px ${C.cyan}` },
  tabs:        { display: 'flex' },
  tab:         { padding: '15px 18px', fontFamily: 'IBM Plex Mono', fontSize: 11, color: C.t2,
                  cursor: 'pointer', background: 'none',
                  /* 🚀 將 border: 'none' 拆解，避免覆蓋到 borderBottom */
                  borderTop: 'none', borderLeft: 'none', borderRight: 'none',
                  borderBottom: '2px solid transparent', transition: 'all .2s', whiteSpace: 'nowrap' },
  tabActive:   { color: C.cyan, borderBottom: `2px solid ${C.cyan}` },
  navRight:    { marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 14 },
  tsLabel:     { fontFamily: 'IBM Plex Mono', fontSize: 10, color: C.t2 },
  uploadBtn:   { padding: '6px 14px', border: `1px solid ${C.cyan}`, color: C.cyan,
                 fontFamily: 'IBM Plex Mono', fontSize: 10, cursor: 'pointer', background: 'none',
                 transition: 'all .2s', whiteSpace: 'nowrap' },
  main:        { padding: '18px 20px 40px' },
  uploadScreen:{ minHeight: '100vh', background: C.bg, display: 'flex', flexDirection: 'column',
                 alignItems: 'center', justifyContent: 'center', gap: 20 },
  uploadBox:   { border: `2px dashed ${C.cyan}`, padding: '50px 80px', textAlign: 'center',
                 background: 'rgba(34,211,238,.04)' },
  uploadTitle: { fontFamily: 'IBM Plex Mono', fontSize: 16, color: C.cyan, marginBottom: 8 },
  uploadSub:   { fontFamily: 'IBM Plex Mono', fontSize: 11, color: C.t2, lineHeight: 1.8 },
  schemaBox:   { fontFamily: 'IBM Plex Mono', fontSize: 10, color: C.t2, background: C.panel,
                 border: `1px solid ${C.border}`, padding: '14px 20px', lineHeight: 2, maxWidth: 480 },
};