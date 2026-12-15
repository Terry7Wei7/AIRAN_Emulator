import { trafficLabel } from '../utils/canvasSelection';
import { useTopologyColors } from '../digitalTwin/Theme';
import { useState, useEffect } from 'react';
import UeBehaviorControls from './UeBehaviorControls';
import UeDemandButtons from './UeDemandButtons';
import { MODE_LABELS, resolveUeBehavior } from '../utils/ueBehavior';
export default function UeGroupControls({ groups, ues, routes, globalMode, globalSpeed, disabled, selectedId, selectedUeIds = [], onSelectedUeIds,
  onCreate, onUpdate, onDelete, onAssign, onSelect, onDemand }) {
  const COLORS = useTopologyColors();
  const [name, setName] = useState('');
  const [open, setOpen] = useState(null);
  const [unassignedOpen, setUnassignedOpen] = useState(true);
  const selectedGroup = ues.find(ue => ue.id === selectedId)?.groupId;
  useEffect(() => {
    if (!selectedId) return;
    if (selectedGroup) setOpen(selectedGroup);
    else setUnassignedOpen(true);
  }, [selectedId, selectedGroup]);
  const drop = (event, groupId) => {
    event.preventDefault(); if (disabled) return;
    const id = event.dataTransfer.getData('application/x-airan-ue');
    if (ues.some(ue => ue.id === id)) onAssign(id, groupId);
  };
  const member = ue => <div key={ue.id} data-topology-node={ue.id} draggable={!disabled}
    onDragStart={event => event.dataTransfer.setData('application/x-airan-ue', ue.id)}
    style={{ border: `1px solid ${selectedId === ue.id ? COLORS.ue : COLORS.border}`, padding: 6, borderRadius: 4, marginTop: 5 }}>
    {onSelectedUeIds && <input type="checkbox" aria-label={`批次選取 ${ue.id}`} disabled={disabled}
      checked={selectedUeIds.includes(ue.id)} onChange={event => onSelectedUeIds(event.target.checked
        ? [...new Set([...selectedUeIds,ue.id])] : selectedUeIds.filter(id => id !== ue.id))} />}
    <button type="button" onClick={() => onSelect(ue.id)}>{ue.id}</button>
    <span style={{ fontSize: 'var(--type-detail)', marginLeft: 5 }}>{ue.dl_demand} / {ue.ul_demand} Mbps · {MODE_LABELS[resolveUeBehavior(ue, { mode: globalMode, speed: globalSpeed, routes }).mode]}</span>
    <select aria-label={`${ue.id} 所屬群組`} disabled={disabled} value={ue.groupId || ''}
      style={{ width: '100%', marginTop: 4 }} onChange={event => onAssign(ue.id, event.target.value)}>
      <option value="">未分組</option>{groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
    </select>
    <fieldset disabled={disabled && groups.some(group => group.id === ue.groupId)}
      style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      <UeDemandButtons ue={ue} onChange={patch => onDemand(ue.id, patch)} />
    </fieldset>
  </div>;
  return <div style={{ fontSize: 'var(--type-detail)', display: 'grid', gap: 8 }}>
    <strong>UE 群組管理</strong>
    <div style={{ color: COLORS.muted }}>拖曳 UE 卡片到群組，或用下拉選單加入。同組共用移動路線、速度、出現時間及流量需求；群組 UE 不受人口曲線刪減。</div>
    <div style={{ display: 'flex', gap: 5 }}>
      <input aria-label="新群組名稱" placeholder="例如：視訊通話組" disabled={disabled} value={name}
        style={{ minWidth: 0, flex: 1 }} onChange={event => setName(event.target.value)} />
      <button type="button" disabled={disabled || !name.trim()} onClick={() => {
        if (onCreate(name.trim()) !== false) setName('');
      }}>＋ Group</button>
    </div>
    {groups.map(group => {
      const members = ues.filter(ue => ue.groupId === group.id);
      const mode = group.behavior?.mode && group.behavior.mode !== 'inherit' ? group.behavior.mode : globalMode;
      const route = routes.find(route => route.id === group.behavior?.routeId)?.name || '全域路線';
      return <section key={group.id} onDragOver={event => event.preventDefault()} onDrop={event => drop(event, group.id)}
        style={{ border: `1px solid ${COLORS.ue}`, borderRadius: 6, padding: 8 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
          <button type="button" aria-expanded={open === group.id} onClick={() => setOpen(open === group.id ? null : group.id)}>{group.name} · {members.length} UE</button>
          <button type="button" disabled={disabled} onClick={() => onDelete(group.id)}>解散</button>
        </div>
        <div style={{ fontSize: 'var(--type-detail)', color: COLORS.muted, marginTop: 5 }}>
          {MODE_LABELS[mode]}{mode === 'route' ? ` · ${route}` : ''} · {trafficLabel(group.dl_demand,group.ul_demand)} · DL {group.dl_demand} / UL {group.ul_demand} Mbps
        </div>
        {open === group.id && <fieldset disabled={disabled} style={{ border: 0, padding: 0, minWidth: 0 }}>
          <label>群組名稱<input aria-label={`${group.name} 群組名稱`} value={group.name} style={{ width: '100%' }}
            onChange={event => onUpdate(group.id, { name: event.target.value })} /></label>
          <UeBehaviorControls ue={{ ...group, id: group.name }} routes={routes} globalMode={globalMode} globalSpeed={globalSpeed}
            onBehavior={patch => onUpdate(group.id, { behavior: { ...group.behavior, ...patch } })}
            onDemand={patch => onUpdate(group.id, patch)} />
          <label>DL 需求 (Mbps)<input type="number" min="0" value={group.dl_demand} style={{ width: '100%' }}
            onChange={event => { const value = event.target.valueAsNumber; if (Number.isFinite(value) && value >= 0) onUpdate(group.id, { dl_demand: value }); }} /></label>
          <label>UL 需求 (Mbps)<input type="number" min="0" value={group.ul_demand} style={{ width: '100%' }}
            onChange={event => { const value = event.target.valueAsNumber; if (Number.isFinite(value) && value >= 0) onUpdate(group.id, { ul_demand: value }); }} /></label>
        </fieldset>}
        {members.length ? open === group.id && members.map(member) : <div style={{ padding: 12, color: COLORS.muted }}>將 UE 拖曳至此</div>}
      </section>;
    })}
    <section onDragOver={event => event.preventDefault()} onDrop={event => drop(event, '')}
      style={{ border: `1px dashed ${COLORS.border}`, padding: 8, borderRadius: 6 }}>
      <button type="button" aria-expanded={unassignedOpen} onClick={() => setUnassignedOpen(value => !value)}>未分組 · {ues.filter(ue => !groups.some(group => group.id === ue.groupId)).length} UE</button>
      {unassignedOpen && ues.filter(ue => !groups.some(group => group.id === ue.groupId)).map(member)}
    </section>
    {disabled && <div>模擬中可查看群組；停止後可調整設定及成員。</div>}
  </div>;
}
