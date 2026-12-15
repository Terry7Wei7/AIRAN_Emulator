import { useEffect, useState } from 'react';
import { projectRequest } from '../../api/projects';
export default function ProjectPicker({ value, onChange, disabled, isActive = true }) {
  const [projects, setProjects] = useState([]), [creating, setCreating] = useState(false);
  const [name, setName] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!isActive) return;
    let alive = true;
    projectRequest().then(rows => { if (alive) setProjects(rows); }).catch(e => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, [isActive]);
  const create = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);setError('');
    try { const project = await projectRequest('', { method: 'POST', body: JSON.stringify({ name: name.trim() }) });
      setProjects(rows => [project, ...rows]);onChange(String(project.id));setName('');setCreating(false);
    } catch(e) {setError(e.message);} finally {setBusy(false);}
  };
  return <div className="project-picker">
    <label>所屬專案<select aria-label="所屬專案" value={value} disabled={disabled || busy} onChange={e => onChange(e.target.value)}>
      <option value="">請選擇專案</option>{projects.map(project => <option key={project.id} value={String(project.id)}>{project.name}</option>)}
    </select></label>
    <button type="button" disabled={disabled || busy} onClick={() => setCreating(v => !v)}>＋ 新增專案</button>
    {creating && <div className="project-create-inline"><label>專案名稱<input aria-label="專案名稱" value={name} maxLength={120} disabled={busy || disabled} onChange={e => setName(e.target.value)} /></label><button type="button" disabled={busy || disabled || !name.trim()} onClick={create}>建立並選擇</button></div>}
    {error && <p role="alert" className="project-error">{error}</p>}
  </div>;
}
