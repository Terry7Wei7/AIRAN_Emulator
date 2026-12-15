import React, { useEffect, useRef, useState } from 'react';
import { API_HEADERS } from '../constants';
import './ScenarioLibrary.css';

async function request(path = '', options = {}) {
  const response = await fetch(`/api/scenario-templates${path}`, { headers: API_HEADERS, ...options });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.message || data.detail || data.error || `HTTP ${response.status}`);
  }
  return response.status === 204 ? null : response.json();
}
export default function ScenarioLibrary({ currentConfig, running, onApply, sceneKey }) {
  const [open, setOpen] = useState(false), [items, setItems] = useState([]);
  const [prompt, setPrompt] = useState(''), [name, setName] = useState('');
  const [preview, setPreview] = useState(null), [error, setError] = useState('');
  const [notice, setNotice] = useState(''), [busy, setBusy] = useState(false);
  const [configured, setConfigured] = useState(null);
  const dialogRef = useRef(null), closeRef = useRef(null), openerRef = useRef(null);
  const abortRef = useRef(null);
  useEffect(() => { setOpen(false); setPreview(null); setError(''); }, [sceneKey]);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController(); abortRef.current = controller;
    setError(''); setNotice('');
    const opener = openerRef.current;
    Promise.all([request('', { signal: controller.signal }), request('/status', { signal: controller.signal })])
      .then(([list, status]) => { setItems(list); setConfigured(status.configured); })
      .catch(err => { if (err.name !== 'AbortError') setError(err.message); });
    closeRef.current?.focus();
    return () => { controller.abort(); setBusy(false); opener?.focus(); };
  }, [open]);
  async function perform(work) {
    setBusy(true); setError(''); setNotice('');
    try { await work(abortRef.current?.signal); }
    catch (err) { if (err.name !== 'AbortError') setError(err.message); }
    finally { setBusy(false); }
  }
  function apply() {
    if (running || !preview) return;
    onApply(preview, name.trim() || '未命名情境');
    setNotice('已套用至目前場景，請儲存場景以保留設定。');
  }
  function trapFocus(event) {
    if (event.key === 'Escape') { setOpen(false); return; }
    if (event.key !== 'Tab') return;
    const nodes = [...dialogRef.current.querySelectorAll('button:not(:disabled),input,textarea,select,[tabindex="0"]')];
    const first = nodes[0], last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
    if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
  }
  return <div className="scenario-library">
    <button ref={openerRef} type="button" onClick={() => setOpen(true)}>AI 情境生成／情境範本</button>
    {open && <div className="scenario-overlay" onClick={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <div className="scenario-dialog" role="dialog" aria-modal="true" aria-labelledby="scenario-dialog-title"
        ref={dialogRef} onKeyDown={trapFocus}>
        <div className="scenario-dialog-heading"><h2 id="scenario-dialog-title">AI 情境生成與範本</h2>
          <button type="button" ref={closeRef} aria-label="關閉情境對話框" onClick={() => setOpen(false)}>✕</button></div>
        <p>描述模擬時間、人數變化、移動方式與每個 UE 的流量需求。生成後先預覽，再套用。</p>
        {configured === false && <p role="status">尚未設定 AI 模型。仍可儲存目前設定、套用既有範本。</p>}
        {running && <p role="status">模擬進行中，可以生成或儲存範本；請先停止模擬再套用。</p>}
        <div className="scenario-columns">
          <section><h3>描述情境</h3>
            <label>情境名稱<input maxLength={100} value={name} onChange={e => setName(e.target.value)} placeholder="例如：情境 A · 尖峰串流" /></label>
            <label>情境描述<textarea maxLength={4000} rows={5} value={prompt} onChange={e => setPrompt(e.target.value)}
              placeholder="模擬 300 秒，最初 10 個 UE，60 秒增至 30 個；在 Cell 區域隨機步行，速度 3 km/h，每人 DL 25、UL 5 Mbps。" /></label>
            <p className="scenario-hint">僅情境描述會送至設定的 AI 模型。範本管理自動生成的 UE；個別手動 UE 的行為保留。</p>
            <div className="scenario-actions">
              <button type="button" disabled={busy || configured !== true || !prompt.trim()} onClick={() => perform(async signal => {
                const config = await request('/generate', { method: 'POST', body: JSON.stringify({ prompt }), signal });
                setPreview(config); setNotice('生成完成，請檢查下方參數後再套用。');
              })}>{busy ? '處理中…' : 'AI 生成預覽'}</button>
              <button type="button" disabled={busy} onClick={() => { setPreview(currentConfig); setError(''); setNotice('已擷取目前設定，可命名後儲存。'); }}>擷取目前設定</button>
            </div>
            {preview && <section className="scenario-preview" aria-label="情境預覽"><h3>情境預覽</h3>
              <dl><dt>模擬時間</dt><dd>{preview.duration} 秒</dd><dt>移動模式</dt><dd>{{ random: "Cell 區域隨機", static: '固定位置', route: '指定路線' }[preview.mode]}</dd>
                <dt>速度</dt><dd>{preview.speed} km/h</dd><dt>每 UE DL／UL</dt><dd>{preview.dlDemand}／{preview.ulDemand} Mbps</dd>
                <dt>A3／TTT</dt><dd>{preview.a3Offset} dB／{preview.timeToTrigger} ms</dd></dl>
              <p>UE 曲線：{preview.timeline.map(slot => `${slot.t}s → ${slot.count} UE`).join('；')}</p>
              <p>路線：{preview.routes.map(route => route.name).join('、') || '無'}。指定路線模式以第一條為預設。</p>
              <p className="scenario-hint">套用會更新全域 UE 設定並加入範本路線；Cell、牆壁與場地保留。路線依場地大小縮放。</p>
              <div className="scenario-actions">
                <button type="button" disabled={busy || running} onClick={apply}>套用至目前場景</button>
                <button type="button" disabled={busy || !name.trim()} onClick={() => perform(async signal => {
                  const saved = await request('', { method: 'POST', signal, body: JSON.stringify({ name: name.trim(), description: prompt, config: preview }) });
                  setItems(previous => [saved, ...previous]); setNotice(`已儲存「${saved.name}」，可跨場景使用。`);
                })}>另存情境範本</button>
              </div></section>}
          </section>
          <section><h3>已儲存範本</h3><p className="scenario-hint">範本存入資料庫，不限目前場景。選擇後可預覽，再套用。</p>
            {!items.length && <p>尚無情境範本</p>}
            <ul className="scenario-list">{items.map(item => <li key={item.id}><strong>{item.name}</strong>
              <p>{item.description}</p><div className="scenario-actions">
                <button type="button" disabled={busy} onClick={() => {
                  try { setPreview(JSON.parse(item.configJson)); setName(item.name); setPrompt(item.description || ''); setError(''); setNotice('已載入範本預覽，尚未套用。'); }
                  catch { setError('範本格式不正確'); }
                }}>載入預覽</button>
                <button type="button" disabled={busy} onClick={() => {
                  if (window.confirm(`刪除情境範本「${item.name}」？`)) perform(async signal => {
                    await request(`/${item.id}`, { method: 'DELETE', signal }); setItems(previous => previous.filter(row => row.id !== item.id));
                  });
                }}>刪除</button></div></li>)}</ul>
          </section>
        </div>
        {error && <p role="alert" className="scenario-error">{error}</p>}
        {notice && <p role="status">{notice}</p>}
      </div>
    </div>}
  </div>;
}
