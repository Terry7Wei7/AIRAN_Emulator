import { projectTwin, dataStatus } from './model';
const now=Date.parse('2026-11-27T01:00:00Z');
const gnb=(id,cell,rsrp)=>({gnb_id:id,timestamp:now/1000,receivedAt:new Date(now).toISOString(),cells:[{cell_id:cell,pci:611,ues:[{ue_id:27,rsrp,sinr:5,dl_throughput:90105,ul_throughput:0,rb_start:0,rb_width:15,neighbors:[]}]}]});
const feed={connected:true,subscribed:true,staleSeconds:40,gnbs:[gnb('610','abc',-75),gnb('133','def',-50)]};
const scene={digital_twin:{enabled:true,ruBindings:{RU1:{gnbId:'610',cellId:'abc'}},ueBindings:{UE1:{gnbId:'610',ueId:'27'}}}};
const rus=[{id:'RU1',x:1,y:2}],ues=[{id:'UE1',x:5,y:8,calculatedRsrp:-10,dlThroughput:999}];
test('manual positions and source records remain untouched while UE IDs are scoped by gNB',()=>{
 const before=JSON.stringify({scene,rus,ues,feed});const result=projectTwin(scene,rus,ues,feed,null,now);
 expect(result.ues[0]).toMatchObject({x:5,y:8,calculatedRsrp:-75,servingRuId:'RU1',twin:{status:'live'}});
 expect(JSON.stringify({scene,rus,ues,feed})).toBe(before);
 expect(result.ues[0].dlThroughput).toBeUndefined();expect(result.ues[0].twin.raw.dl_throughput).toBe(90105);
});
test('explicit source units preserve zero and convert kbps without guessing',()=>{
 const configured={digital_twin:{...scene.digital_twin,throughputUnits:{610:'kbps'}}};
 const result=projectTwin(configured,rus,ues,feed,null,now);
 expect(result.ues[0].dlThroughput).toBe(90.105);expect(result.ues[0].ulThroughput).toBe(0);
 expect(result.rus[0].twin.dl).toBe(90.105);
});
test('stale source and disconnected broker do not show green',()=>{
 expect(dataStatus(feed.gnbs[0],feed,now+41000)).toBe('stale');
 expect(dataStatus(feed.gnbs[0],{...feed,connected:false},now)).toBe('stale');
 const retained={...feed.gnbs[0],timestamp:now/1000-1000,receivedAt:new Date(now).toISOString(),retained:true};
 expect(dataStatus(retained,feed,now)).toBe('stale');
});
test('handover follows the same gNB UE identity and maps the newly reported cell',()=>{
 const changed={...feed,gnbs:[gnb('610','xyz',-77)]};
 const configured={digital_twin:{...scene.digital_twin,ruBindings:{...scene.digital_twin.ruBindings,RU2:{gnbId:'610',cellId:'xyz'}}}};
 const result=projectTwin(configured,[...rus,{id:'RU2'}],ues,changed,null,now);
 expect(result.ues[0].servingRuId).toBe('RU2');expect(result.ues[0].x).toBe(5);
});
test('missing or unpaired MQTT values never fall back to simulated KPI',()=>{
 const result=projectTwin(scene,rus,ues,{...feed,gnbs:[]},null,now);
 expect(result.ues[0].calculatedRsrp).toBeUndefined();expect(result.ues[0].dlThroughput).toBeUndefined();expect(result.ues[0].twin.status).toBe('waiting');
});

test('server allowlist excludes other gNBs from pairing and live projection',()=>{
 const filtered={...feed,allowedGnbIds:['131','133','135','141']};
 const result=projectTwin(scene,rus,ues,filtered,null,now);
 expect(result.ues[0].twin.status).toBe('waiting');
 expect(result.ues[0].calculatedRsrp).toBeUndefined();
});
