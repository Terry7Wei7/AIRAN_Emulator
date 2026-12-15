import { cellDisplay } from '../../utils/cellDisplay';
import { useEffect, useRef, useState } from 'react';
import { getRadioControlTargets, previewRadioControl } from '../../api/api';
import { RB_COLORS, validateRbConfig } from '../utils/radioControlConfig';

export default function RadioControlEditor({ sceneId, initialTarget, disabled, onChange }) {
  const [targets, setTargets] = useState({ rus: [], ues: [], tick: -1, hasRuntime: false });
  const [gnbId, setGnb] = useState(() => String(initialTarget?.gnbId ?? ''));
  const [ruId, setRu] = useState(() => initialTarget?.ruId ?? '');
  const [blocks, setBlocks] = useState([]);
  const [edge, setEdge] = useState(6), [center, setCenter] = useState(2);
  const [loading, setLoading] = useState(false), [error, setError] = useState('');
  const [preview, setPreview] = useState(null), [previewing, setPreviewing] = useState(false);
  const generation = useRef(0);
  const load = async () => {
    if (!sceneId) return;
    const token = ++generation.current;
    setLoading(true); setError('');
    try {
      const data = await getRadioControlTargets(sceneId);
      if (token === generation.current) setTargets(data);
    } catch (e) { if (token === generation.current) setError(e.message); }
    finally { if (token === generation.current) setLoading(false); }
  };
  useEffect(() => { load(); return () => { generation.current++; }; }, [sceneId]); // eslint-disable-line react-hooks/exhaustive-deps
  const config = { gnbId: gnbId === '' ? null : Number(gnbId), ruId, ueRatioEdge: edge, ueRatioCenter: center, blocks };
  const target = targets.rus.find(ru => ru.id === ruId && String(ru.gnb_id) === gnbId);
  const issue = !targets.hasRuntime ? '請先在拓樸設定開始模擬，再重新整理目標。'
    : initialTarget?.runId && targets.runId !== initialTarget.runId
      ? "此快照已切換至其他輪次，請回即時總覽重新選擇 Cell。"
    : target?.enabled === false ? "目標 Cell 已關閉，請重新選擇。"
    : target && target.prbCapacity != null && target.prbCapacity !== 273 ? `目標為 ${target.prbCapacity} PRB；第一版僅支援 273 PRB。`
    : ruId && !target ? "目標 Cell 已移除，請重新選擇。" : validateRbConfig(config, targets.ues);
  useEffect(() => {
    onChange({ value: { gnbId: gnbId === '' ? null : Number(gnbId), ruId, ueRatioEdge: edge, ueRatioCenter: center, blocks },
      valid: !issue && !loading && !error });
    setPreview(null);
  }, [gnbId, ruId, edge, center, blocks, issue, loading, error, onChange]);
  const patch = (index, changes) => setBlocks(previous => previous.map((block, i) => i === index ? { ...block, ...changes } : block));
  const rus = targets.rus.filter(ru => String(ru.gnb_id) === gnbId);
  const ues = targets.ues.filter(ue => ue.servingRuId === ruId && ue.active !== false);
  const selected = targets.rus.find(ru => ru.id === ruId && String(ru.gnb_id) === gnbId);
  const used = new Set(blocks.flatMap(b => Number.isInteger(b.rbStart) && Number.isInteger(b.rbWidth) && b.rbWidth > 0 && b.rbWidth <= 273
    ? Array.from({ length: b.rbWidth }, (_, i) => b.rbStart + i).filter(i => i >= 0 && i < 273) : [])).size;
  const field = { width: '100%', minWidth: 0, padding: 6, boxSizing: 'border-box' };
  const pickGnb = value => { setGnb(value); setRu(''); setBlocks([]); };
  return <div style={{ marginTop: 15, fontSize: 'var(--type-detail)', display: 'grid', gap: 10 }}>
    <strong>Radio Control · RB 配置</strong>
    {!sceneId ? <div>請先選擇右側的目標場景。</div> : <>
      <div>目前目標快照 tick：{targets.tick} <button type="button" disabled={disabled || loading || previewing} onClick={load}>{loading ? '讀取中…' : '重新整理目標／UE'}</button></div>
      {error && <div role="alert">{error}</div>}
      <fieldset disabled={disabled || loading || previewing} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: 'grid', gap: 10 }}>
        <label>gNB<select aria-label="Radio Control gNB" value={gnbId} style={field} onChange={e => pickGnb(e.target.value)}>
          <option value="">請選擇 gNB</option>{[...new Set(targets.rus.map(ru => String(ru.gnb_id)))].map(id => <option key={id} value={id}>{id}</option>)}
        </select></label>
        <label>Cell<select aria-label="Radio Control Cell" value={ruId} style={field} onChange={e => { setRu(e.target.value); setBlocks([]); }}>
          <option value="">請選擇 Cell</option>{rus.map(ru => <option key={ru.id} value={ru.id} disabled={ru.enabled === false}>{cellDisplay(ru.id)} · PCI {ru.pci}{ru.enabled === false ? ' · OFF' : ''}</option>)}
        </select></label>
        {selected && <div>PLMN {selected.plmn} · PCI {selected.pci} → cell_id · Serving UE：{ues.length}</div>}
        <details><summary>進階：UE 比例（預設 6／2）</summary>
          <label>Edge<input aria-label="UE ratio edge" type="number" min="0" max="100" value={Number.isNaN(edge) ? '' : edge} style={field} onChange={e => setEdge(e.target.valueAsNumber)} /></label>
          <label>Center<input aria-label="UE ratio center" type="number" min="0" max="100" value={Number.isNaN(center) ? '' : center} style={field} onChange={e => setCenter(e.target.valueAsNumber)} /></label>
        </details>
        {blocks.map((block, index) => <div key={index} style={{ border: '1px solid var(--line)', borderLeft: `4px solid ${RB_COLORS[index % RB_COLORS.length]}`, borderRadius: 5, padding: 10, display: 'grid', gap: 8 }}>
          <div>區塊 {index + 1} <button type="button" onClick={() => setBlocks(previous => previous.filter((_, i) => i !== index))}>移除</button></div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <label>RB Start<input aria-label={`區塊 ${index + 1} RB Start`} type="number" min="0" max="272" style={field}
              value={Number.isNaN(block.rbStart) ? '' : block.rbStart} onChange={e => patch(index, { rbStart: e.target.valueAsNumber })} /></label>
            <label>RB Width<input aria-label={`區塊 ${index + 1} RB Width`} type="number" min="1" max="273" style={field}
              value={Number.isNaN(block.rbWidth) ? '' : block.rbWidth} onChange={e => patch(index, { rbWidth: e.target.valueAsNumber })} /></label>
          </div>
          <label>干擾標記<select aria-label={`區塊 ${index + 1} 干擾標記`} style={field} value={block.interfered} onChange={e => patch(index, { interfered: Number(e.target.value) })}>
            <option value={0}>0 · 無干擾</option><option value={1}>1 · 有干擾</option>
          </select></label>
          <div>選擇 UE（複選，同區塊共用相同 RB 區間）</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>{ues.map(ue => <label key={ue.id}>
            <input type="checkbox" aria-label={`區塊 ${index + 1} ${ue.id}`} checked={block.ueIds.includes(ue.id)}
              onChange={e => patch(index, { ueIds: e.target.checked ? [...block.ueIds, ue.id] : block.ueIds.filter(id => id !== ue.id) })} />{ue.id}
          </label>)}</div>
          {block.ueIds.filter(id => !ues.some(ue => ue.id === id)).map(id => <div key={id} style={{ color: 'var(--danger)' }}>{id} 已不在目前 Cell <button type="button" onClick={() => patch(index, { ueIds: block.ueIds.filter(item => item !== id) })}>取消選擇</button></div>)}
        </div>)}
        <button type="button" disabled={!selected || selected.enabled === false || blocks.length >= 273} onClick={() => {
          const start = blocks.reduce((max, block) => Math.max(max, Number.isInteger(block.rbStart + block.rbWidth) ? block.rbStart + block.rbWidth : 0), 0);
          setBlocks(previous => [...previous, { rbStart: start, rbWidth: Math.max(1, Math.min(50, 273 - start)), interfered: 0, ueIds: [] }]);
        }}>＋ 新增 RB 區塊（自動接續 Start）</button>
      </fieldset>
      <div>PRB 0～272 · 已配置 {used}／273 · 剩餘 {273 - used}</div>
      <div aria-label="RB 分配示意" style={{ height: 26, background: 'transparent', border: '1px solid var(--line)', position: 'relative', overflow: 'hidden', borderRadius: 4 }}>
        {blocks.map((block, i) => <div key={i} title={`區塊 ${i + 1}：${block.rbStart}～${block.rbStart + block.rbWidth - 1} · ${block.ueIds.join('、')}`}
          style={{ position: 'absolute', left: `${block.rbStart / 273 * 100}%`, width: `${block.rbWidth / 273 * 100}%`, top: 0, bottom: 0,
            background: RB_COLORS[i % RB_COLORS.length], color: 'white', textAlign: 'center', lineHeight: '26px', fontSize: 'var(--type-detail)' }}>{i + 1}</div>)}
      </div>
      {issue && <div role="status" style={{ color: 'var(--warning)' }}>{issue}</div>}
      <button type="button" disabled={disabled || !!issue || loading || !!error || previewing} onClick={async () => {
        setPreviewing(true); setPreview(null);
        try { setPreview(await previewRadioControl(sceneId, config, initialTarget?.runId)); }
        catch (e) { setError('驗證失敗：' + e.message); }
        finally { setPreviewing(false); }
      }}>{previewing ? '驗證中…' : '驗證並預覽 JSON（不下發）'}</button>
      {preview && <details open><summary>實際控制 JSON · ran_func_id 固定 55</summary><pre style={{ overflowX: 'auto', maxHeight: 350 }}>{JSON.stringify(preview, null, 2)}</pre></details>}
      <div style={{ color: 'var(--text-secondary)' }}>確認下發會再次驗證最新 serving 狀態；成功後保留指定 RB，其餘 UE 分配剩餘資源。重新開始情境模擬會清除控制。</div>
    </>}
  </div>;
}
