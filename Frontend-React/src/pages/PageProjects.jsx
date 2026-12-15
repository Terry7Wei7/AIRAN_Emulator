import { useEffect, useRef, useState } from 'react';
import { projectRequest, ACTIVE_TASK_STATUSES, TASK_STATUS_LABELS } from '../api/projects';
import TaskTopologySvg from './components/TaskTopologySvg';
import './PageProjects.css';
export default function PageProjects({ onOpenScene, selectedProjectId, onProjectChange }) {
  const [projects, setProjects] = useState([]), [projectId, setProjectId] = useState(selectedProjectId ?? null), [project, setProject] = useState(null);
  const selectProject = id => {
    setProjectId(id);
    onProjectChange?.(id);
  };
  const [name, setName] = useState(''), [error, setError] = useState(''), [busyId, setBusyId] = useState(''), [expandedId, setExpandedId] = useState(null);
  const mutationVersion = useRef(0), selectedProjectRef = useRef(projectId);
  selectedProjectRef.current = projectId;
  const [readError, setReadError] = useState('');
  const [search, setSearch] = useState(''), [status, setStatus] = useState('all');
  useEffect(() => {
    let alive = true, timer;
    const poll = async () => {
      const version = mutationVersion.current;
      try { const result = await projectRequest(projectId ? `/${projectId}/monitor` : '');
        if (alive && version === mutationVersion.current) { if (projectId) setProject(result); else setProjects(result);setReadError(''); }
      } catch (e) { if (alive) setReadError(`讀取專案失敗：${e.message}`); }
      if (alive) timer = setTimeout(poll, 1000);
    };
    poll();return () => {alive = false;clearTimeout(timer);};
  }, [projectId]);
  useEffect(() => { const close = e => { if (e.key === 'Escape') setExpandedId(null); };window.addEventListener('keydown', close);return () => window.removeEventListener('keydown', close); }, []);
  const create = async e => { e.preventDefault();if(busyId)return;setBusyId('create');setError('');try {
    const created = await projectRequest('', { method: 'POST', body: JSON.stringify({ name: name.trim() }) });setName('');setProject(null);selectProject(created.id);
  }catch(e){setError(e.message);}finally{setBusyId('');}};
  const action = async (task, kind) => {
    if (busyId) return;mutationVersion.current += 1;setBusyId(task.id);setError('');
    try { const result = await projectRequest(`/${projectId}/tasks/${task.id}${kind === 'stop' ? '/stop' : ''}`, { method: kind === 'stop' ? 'POST' : 'DELETE' });mutationVersion.current += 1;if(selectedProjectRef.current === projectId)setProject(result);if(kind === 'remove' && expandedId === task.id)setExpandedId(null);
    } catch(e){setError(e.message);}finally{setBusyId('');}
  };
  const tasks = project?.tasks || [], expanded = tasks.find(t => t.id === expandedId);
  const visible = tasks.filter(task => task.sceneName.toLowerCase().includes(search.toLowerCase()) && (status === 'all' || task.status === status));
  return <div className="projects-page">
    <header className="projects-heading"><div><h1>專案管理</h1><p>{projectId ? project?.name || '載入專案中…' : '選擇專案，監看旗下場景的模擬任務。'}</p></div>
      {projectId && <button onClick={() => {selectProject(null);setProject(null);setExpandedId(null);setSearch('');setStatus('all');}}>← 返回專案列表</button>}</header>
    {(error || readError) && <p role="alert" className="project-error">{error || readError}</p>}
    {!projectId ? <>
      <form className="projects-create" onSubmit={create}><label>新增專案<input aria-label="新增專案名稱" required maxLength={120} value={name} onChange={e => setName(e.target.value)} placeholder="例如：51館驗證專案" /></label><button disabled={!!busyId || !name.trim()}>＋ 建立專案</button></form>
      <div className="projects-grid">{projects.map(row => <button className="project-card" key={row.id} onClick={() => {setProject(null);selectProject(row.id);}}>
        <h2>{row.name}</h2><p>場景任務：{row.taskCount || 0}</p><p>執行中 {(row.counts?.STARTING || 0) + (row.counts?.RUNNING || 0)} · 已完成 {row.counts?.COMPLETED || 0} · 已停止 {row.counts?.STOPPED || 0} · 失敗 {row.counts?.FAILED || 0}</p><span>查看專案 →</span>
      </button>)}</div>{!projects.length && <p className="project-muted">尚無專案。建立專案後即可新增場景。</p>}
    </> : <>
      {project && <section className="project-scenes" aria-labelledby="project-scenes-heading">
        <div className="projects-heading">
          <h2 id="project-scenes-heading">場景</h2>
          <button onClick={() => onOpenScene({ projectId })}>＋ 新增場景</button>
        </div>
        {project.scenes?.length ? <ul>{project.scenes.map(scene => (
          <li key={scene.id}><span>{scene.name}</span>
            <button onClick={() => onOpenScene({ sceneId: scene.id, projectId })}>編輯拓樸</button>
          </li>
        ))}</ul> : <p className="project-muted">尚無已儲存場景。</p>}
      </section>}
      <h2>模擬任務</h2>
      {!!project?.sharedGnbIds?.length && <p className="project-warning">執行中的不同場景共用 gNB ID：{project.sharedGnbIds.join('、')}；E2／O1 Agent 部署可能互相更新。</p>}
      <div className="projects-filters"><label>搜尋場景<input value={search} onChange={e => setSearch(e.target.value)} /></label><label>任務狀態<select value={status} onChange={e => setStatus(e.target.value)}><option value="all">全部狀態</option>{Object.entries(TASK_STATUS_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label><span>共 {tasks.length} 輪任務 · 每秒更新</span></div>
      <div className="projects-grid">{visible.map(task => <TaskCard key={task.id} task={task} disabled={!!busyId} onExpand={() => setExpandedId(task.id)} onOpen={() => onOpenScene({ sceneId: task.sceneId, projectId: task.projectId })} onStop={() => action(task, 'stop')} onRemove={() => action(task, 'remove')} />)}</div>
      {project && !visible.length && <p className="project-muted">{tasks.length ? "沒有符合條件的任務。" : "在場景中啟動模擬後，任務會顯示在這裡。"}</p>}
    </>}
    {expanded && <div className="project-modal-backdrop" onClick={e => {if(e.target === e.currentTarget)setExpandedId(null);}}><section className="project-modal" role="dialog" aria-modal="true" aria-label={`${expanded.sceneName} 拓樸放大`}><button autoFocus className="project-modal-close" aria-label="關閉放大視窗" onClick={() => setExpandedId(null)}>×</button><TaskCard task={expanded} disabled={!!busyId} onOpen={() => {setExpandedId(null);onOpenScene({sceneId: expanded.sceneId, projectId: expanded.projectId});}} onStop={() => action(expanded, 'stop')} onRemove={() => action(expanded, 'remove')} /></section></div>}
  </div>;
}
function TaskCard({ task, disabled, onExpand, onOpen, onStop, onRemove }) {
  const active = ACTIVE_TASK_STATUSES.includes(task.status), users = (task.data?.ues || []).filter(ue => ue.active !== false);
  const connected = users.filter(ue => ue.servingRuId && ue.pmConnected !== false);
  const sum = key => users.reduce((value, ue) => value + (Number.isFinite(ue[key]) ? ue[key] : 0), 0).toFixed(2);
  const sinrs = connected.map(ue => ue.calculatedSinr).filter(Number.isFinite), sinr = sinrs.length ? (sinrs.reduce((a,b) => a+b,0) / sinrs.length).toFixed(2) : '—';
  const tick = Math.max(0, task.tick || 0), duration = task.duration || 1;
  return <article className="task-card">
    <header><div><h2>{task.sceneName}</h2><span>場景 {task.sceneId} · {new Date(task.startedAt).toLocaleString('zh-TW')}</span></div><div><span className={`task-status task-${task.status.toLowerCase()}`}>{TASK_STATUS_LABELS[task.status] || task.status}</span>
      <button className="task-remove" aria-label={`移除任務 ${task.id}`} title={active ? '請先停止任務再移除' : '移除卡片，不刪除原始場景或 PM 歷史'} disabled={active || disabled} onClick={onRemove}>×</button></div></header>
    <TaskTopologySvg data={task.data} label={`${task.sceneName} 任務 ${task.id} 3D 拓樸`} />
    <div className="task-progress"><progress max={duration} value={Math.min(tick, duration)} /> <span>{tick} / {duration} 秒</span></div>
    {task.tick < 0 ? <p className="project-muted">尚未產生本輪 KPI。</p> : <div className="task-kpis"><span>Cell <b>{task.data?.rus?.length || 0}</b></span><span>啟用 UE <b>{users.length}</b></span><span>DL <b>{sum('dlThroughput')}</b> Mbps</span><span>UL <b>{sum('ulThroughput')}</b> Mbps</span><span>平均 SINR <b>{sinr}</b> dB</span></div>}
    {task.error && <p className="project-error">{task.error}</p>}
    {!active && <p className="project-muted">保留最後快照，直到手動移除。</p>}
    <footer>{onExpand && <button onClick={onExpand}>放大查看</button>}<button onClick={onOpen} title="載入目前場景設定，不會還原歷史任務快照">編輯目前場景</button>{active && <button disabled={disabled} onClick={onStop}>停止模擬</button>}</footer>
  </article>;
}
