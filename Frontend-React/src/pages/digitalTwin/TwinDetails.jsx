import React from 'react';
const fmt=(n,unit='')=>typeof n==='number'&&Number.isFinite(n)?`${n.toFixed(2)}${unit}`:'—';
export function TwinBadge({twin}) {
  if(!twin)return null;
  const status=twin.status, color=status==='live'?'#22c55e':status==='stale'?'#fbbf24':'#94a3b8';
  return <div className="twin-status" style={{fontSize:'var(--type-detail)',margin:'5px 0'}}><span aria-hidden="true" style={{color}}>● </span>
    {status==='live'?'MQTT 資料更新中':status==='stale'?'MQTT 資料過期／連線中斷':status==='waiting'?'已配對，等待資料':'尚未配對'}
    {twin.binding&&<span> · gNB {twin.binding.gnbId} / {twin.binding.ueId?`UE ${twin.binding.ueId}`:twin.binding.cellId}</span>}
    {twin.sourceTimestamp&&<div>來源時間：{new Date(twin.sourceTimestamp*1000).toLocaleString()}</div>}
  </div>;
}
export function TwinDifferences({node}) {
  const t=node?.twin;if(!t)return null;const p=t.prediction, live=t.status==='live';
  if(t.kind==='ru')return <div style={{borderTop:'1px solid #475569',paddingTop:6,fontSize:'var(--type-detail)'}}>
    <div>來源 Cell：{t.sourceCellId || '—'} · PCI：{t.sourcePci ?? '—'}</div>
    <div>來源 UE 數：{t.ueCount ?? '—'}</div>
    <div>Cell DL／UL：{fmt(t.dl,' Mbps')} / {fmt(t.ul,' Mbps')}</div>
    {!t.unit&&<div>Throughput 單位尚未設定，暫不加總。</div>}
    <div>位置／功率／開關為人工模型設定，非 MQTT 回報。</div>
  </div>;
  const diff=(measured,estimated,unit)=>live&&typeof measured==='number'&&Number.isFinite(measured)&&typeof estimated==='number'&&Number.isFinite(estimated)?`${measured-estimated>0?'+':''}${fmt(measured-estimated,unit)}`:'—';
  return <div style={{borderTop:'1px solid #475569',paddingTop:6,marginTop:6,fontSize:'var(--type-detail)'}}>
    {t.raw&&<><div>來源干擾標記：{t.raw.interfered===1?'YES':t.raw.interfered===0?'NO':'—'} · RSRQ：{fmt(t.raw.rsrq,' dB')}</div>
      {!t.unit&&<div>Throughput 原始 DL／UL：{t.raw.dl_throughput??'—'} / {t.raw.ul_throughput??'—'}（單位待設定）</div>}</>}
    <strong>差值＝MQTT − 3GPP 公式估計</strong>
    <div>RSRP：{diff(node.calculatedRsrp,p?.calculatedRsrp,' dB')} · SINR：{diff(node.calculatedSinr,p?.calculatedSinr,' dB')}</div>
    <div>DL：{diff(node.dlThroughput,p?.dlThroughput,' Mbps')} · UL：{diff(node.ulThroughput,p?.ulThroughput,' Mbps')}</div>
    <div>公式估計 RSRP／SINR：{fmt(p?.calculatedRsrp,' dBm')} / {fmt(p?.calculatedSinr,' dB')}</div>
    <div>公式估計 DL／UL：{fmt(p?.dlThroughput,' Mbps')} / {fmt(p?.ulThroughput,' Mbps')}</div>
    {!p&&<div>請配對 Serving Cell，等待有效資料與公式估計。</div>}
    {t.status!=='live'&&<div>資料未更新，暫停差值比較。</div>}
    {t.ueCount!==undefined&&<div>來源 UE 數：{t.ueCount} · Cell DL／UL：{fmt(t.dl,' Mbps')} / {fmt(t.ul,' Mbps')}</div>}
  </div>;
}
