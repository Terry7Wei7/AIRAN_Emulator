import { cellDisplay } from '../../utils/cellDisplay';
import React from 'react';
import { cellKey, userKey, inventory, dataStatus } from './model';
export default function TwinPairingPanel({config, onChange, feed, error, selectedRU, selectedUE, rus, ues, busy, predictionError, now}) {
  const cells=inventory(feed), selected=selectedRU || selectedUE, kind=selectedRU?'ru':'ue';
  const bindings=kind==='ru'?config.ruBindings || {}:config.ueBindings || {};
  const assigned=selected && bindings[selected.id];
  const key=assigned?(kind==='ru'?cellKey(assigned.gnbId,assigned.cellId):userKey(assigned.gnbId,assigned.ueId)):'';
  const options=kind==='ru'?cells.map(({gnb,cell})=>({key:cellKey(gnb.gnb_id,cell.cell_id),binding:{gnbId:String(gnb.gnb_id),cellId:cell.cell_id},label:`gNB ${gnb.gnb_id} / PCI ${cell.pci ?? '—'} / ${cell.cell_id}`})):
    cells.flatMap(({gnb,cell})=>cell.ues.map(u=>({key:userKey(gnb.gnb_id,u.ue_id),binding:{gnbId:String(gnb.gnb_id),ueId:String(u.ue_id)},label:`gNB ${gnb.gnb_id} / UE ${u.ue_id} / PCI ${cell.pci ?? '—'}`})));
  const change=value=>{
    if(!selected)return;const next={...bindings};
    if(!value)delete next[selected.id];else{
      const option=options.find(o=>o.key===value);if(!option)return;
      const owner=Object.entries(bindings).find(([id,b])=>id!==selected.id&&(kind==='ru'?rus:ues).some(node=>node.id===id)&&(kind==='ru'?cellKey(b.gnbId,b.cellId):userKey(b.gnbId,b.ueId))===value);
      if(owner){window.alert(`這個來源已配對至 ${cellDisplay(owner[0])}，請先解除配對。`);return;}
      next[selected.id]=option.binding;
    }
    onChange({...config,[kind==='ru'?'ruBindings':'ueBindings']:next});
  };
  return <section className="twin-pairing" aria-label="MQTT 手動配對">
    <strong>RAN Digital Twin · 手動配對</strong>
    <div role="status">{feed?.connected&&feed?.subscribed?'🟢 MQTT 已連線並訂閱':feed?.connected?'🟡 MQTT 已連線，等待訂閱':'⚪ MQTT 尚未連線'} · {feed?.topic || 'gnb/pm/cell'}</div>
    <div className="twin-inventory-status">{(feed?.gnbs || []).map(g=><span key={g.gnb_id} style={{marginRight:12}}>gNB {g.gnb_id} · {dataStatus(g,feed,now)==='live'?'資料更新中':'資料過期'}</span>)}</div>
    {error&&<div role="alert">{error}</div>}{feed?.error&&<div role="alert">{feed.error}</div>}
    <p>先放置節點並設定實際座標，再點選 Cell／UE 配對。位置來源：手動。配對與模式需按「儲存」保存到本場景。Cell 開關／功率等設定只影響虛擬模型，不會下發至實體設備。</p>
    {selected?<label>{cellDisplay(selected.id)} ↔ MQTT {kind === 'ru' ? 'Cell' : 'UE'}
      <select aria-label="MQTT 配對來源" value={key || ''} onChange={e=>change(e.target.value)}>
        <option value="">尚未配對／解除配對</option>
        {key&&!options.some(o=>o.key===key)&&<option value={key}>已配對來源暫無資料：{key}</option>}
        {options.map(o=><option key={o.key} value={o.key}>{o.label}</option>)}
      </select></label>:<div>請點選畫布或清單中的 Cell／UE。</div>}
    <div>已設定配對：Cell {rus.filter(r=>config.ruBindings?.[r.id]).length} / {rus.length} · UE {ues.filter(u=>config.ueBindings?.[u.id]).length} / {ues.length}</div>
    <details><summary>各 gNB Throughput 單位設定</summary><div className="twin-unit-list">{(feed?.gnbs || []).map(g=><label key={g.gnb_id}>gNB {g.gnb_id} Throughput 單位
      <select aria-label={`gNB ${g.gnb_id} Throughput 單位`} value={config.throughputUnits?.[g.gnb_id] || ''} onChange={e=>onChange({...config,throughputUnits:{...config.throughputUnits,[g.gnb_id]:e.target.value}})}>
        <option value="">尚未確認（只顯示原始值）</option><option value="kbps">kbps</option><option value="Mbps">Mbps</option><option value="bps">bps</option>
      </select></label>)}</div></details>
    <small>公式比較：{busy?'計算中…':predictionError || "依人工位置、牆面、Cell 無線設定、回報 RB 及手動 UE Demand 估計；未配對 UE 不納入資源分攤。"}{!busy&&' · 未取得新資料時不計算差值。'}</small>
  </section>;
}
