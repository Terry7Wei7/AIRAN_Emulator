export const DARK_COLORS = { bg:'#0b1423',surface:'transparent',card:'transparent',border:'#334b65',text:'#e2e8f0',muted:'#a5b7ca',accent:'#38bdf8',accent2:'#c4b5fd',accent3:'#34d399',warn:'#fbbf24',ru:'#38bdf8',ue:'#34d399',link:'#c4b5fd' };
const finite = x => typeof x === 'number' && Number.isFinite(x) ? x : undefined;
export const cellKey = (g, c) => JSON.stringify([String(g),String(c)]);
export const userKey = (g, u) => JSON.stringify([String(g),String(u)]);
export function inventory(feed) {
  return (feed?.gnbs || []).filter(g=>!feed?.allowedGnbIds || feed.allowedGnbIds.includes(String(g.gnb_id))).flatMap(gnb => (gnb.cells || []).map(cell => ({gnb,cell,key:cellKey(gnb.gnb_id,cell.cell_id)})));
}
export function dataStatus(gnb, feed, now = Date.now()) {
  if (!gnb) return 'waiting';
  const serverNow=now+(feed?._clockOffset || 0), stale=(feed?.staleSeconds || 40)*1000;
  const received=Date.parse(gnb.receivedAt), source=gnb.timestamp*1000;
  return feed?.connected && feed?.subscribed && Number.isFinite(received) && Number.isFinite(source)
    && serverNow-received<=stale && serverNow-source<=stale && source-serverNow<300000 ? 'live' : 'stale';
}
export function mbps(raw, unit) {
  return finite(raw) === undefined ? undefined : unit==='Mbps'?raw:unit==='kbps'?raw/1000:unit==='bps'?raw/1000000:undefined;
}
export function projectTwin(scene, rus, ues, feed, prediction, now=Date.now()) {
  const config=scene.digital_twin || {}, cells=inventory(feed), ruBindings=config.ruBindings || {}, ueBindings=config.ueBindings || {};
  const cellIndex=new Map(cells.map(c=>[c.key,c]));
  const userIndex=new Map(cells.flatMap(c=>c.cell.ues.map(measured=>[userKey(c.gnb.gnb_id,measured.ue_id),{...c,measured}])));
  const ruIndex=new Map(rus.filter(ru=>ruBindings[ru.id]).map(ru=>{const b=ruBindings[ru.id];return[cellKey(b.gnbId,b.cellId),ru.id];}));
  const matchingRu=(g,c)=>ruIndex.get(cellKey(g,c));
  const users=ues.map(ue=>{
    const b=ueBindings[ue.id];
    const found=b && userIndex.get(userKey(b.gnbId,b.ueId));
    const measured=found?.measured, unit=config.throughputUnits?.[b?.gnbId];
    const twin={kind:'ue',status:b?dataStatus(found?.gnb,feed,now):'unmapped',binding:b,raw:measured,sourceTimestamp:found?.gnb.timestamp,receivedAt:found?.gnb.receivedAt,unit,
      sourceCellId:found?.cell.cell_id,sourcePci:found?.cell.pci,prediction:prediction?.[ue.id]};
    const serving=found?matchingRu(found.gnb.gnb_id,found.cell.cell_id):undefined;
    const measurement=measured?[{ru_id:serving || found.cell.cell_id,pci:found.cell.pci,rsrp_dbm:finite(measured.rsrp),sinr_db:finite(measured.sinr),serving:true,is_serving:true},
      ...(measured.neighbors || []).flatMap(n=>Object.entries(n).map(([id,m])=>({ru_id:matchingRu(found.gnb.gnb_id,id)||id,rsrp_dbm:finite(m.rsrp),sinr_db:finite(m.sinr),neighbor:true})))]:[];
    return {...ue,twin,active:true,servingRuId:serving,cell_measurements:measurement,calculatedRsrp:finite(measured?.rsrp),calculatedSinr:finite(measured?.sinr),
      dlThroughput:mbps(measured?.dl_throughput,unit),ulThroughput:mbps(measured?.ul_throughput,unit),
      rbStart:finite(measured?.rb_start_dl ?? measured?.rb_start),rbWidth:finite(measured?.rb_width_dl ?? measured?.rb_width),
      rbStartUl:finite(measured?.rb_start_ul ?? measured?.rb_start),rbWidthUl:finite(measured?.rb_width_ul ?? measured?.rb_width),
      cqi:undefined,mcsIndex:undefined,spectralEfficiency:undefined,rbUtilDl:undefined,rbUtilUl:undefined,handoverTriggered:false};
  });
  const radios=rus.map(ru=>{
    const b=ruBindings[ru.id],found=b&&cellIndex.get(cellKey(b.gnbId,b.cellId));
    const unit=config.throughputUnits?.[b?.gnbId];
    const sum=key=>found?.cell.ues.reduce((s,u)=>{const n=mbps(u[key],unit);return s===undefined || n===undefined?undefined:s+n;},0);
    return {...ru,twin:{kind:'ru',status:b?dataStatus(found?.gnb,feed,now):'unmapped',binding:b,receivedAt:found?.gnb.receivedAt,sourceTimestamp:found?.gnb.timestamp,
      sourcePci:found?.cell.pci,sourceCellId:found?.cell.cell_id,ueCount:found?.cell.ues.length,dl:sum('dl_throughput'),ul:sum('ul_throughput'),unit}};
  });
  return {rus:radios,ues:users};
}
