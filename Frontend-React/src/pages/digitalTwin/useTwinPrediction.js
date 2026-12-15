import { useEffect, useMemo, useState } from 'react';
import { readJson } from '../../api/readJson';
import { API_HEADERS } from '../constants';
export function useTwinPrediction(enabled, active, scene, rus, ues, sceneId) {
  const [result,setResult]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const signature=useMemo(()=>JSON.stringify({sceneId,scene,rus:rus.map(({twin,...r})=>r),ues:ues.filter(u=>u.twin?.raw&&u.servingRuId&&u.twin.status==='live').map(u=>({id:u.id,x:u.x,y:u.y,height:u.height,active:true,
    servingRuId:u.servingRuId,dl_demand:u.dl_demand,ul_demand:u.ul_demand,rbStart:u.rbStart,rbWidth:u.rbWidth,rbStartUl:u.rbStartUl,rbWidthUl:u.rbWidthUl,
    observation:{gnbId:u.twin.binding.gnbId,ueId:u.twin.binding.ueId,cellId:u.twin.sourceCellId,timestamp:u.twin.sourceTimestamp,receivedAt:u.twin.receivedAt,
      rsrp:u.twin.raw.rsrp,sinr:u.twin.raw.sinr,dlRaw:u.twin.raw.dl_throughput,ulRaw:u.twin.raw.ul_throughput,throughputUnit:u.twin.unit || null}})),walls:[]}),[scene,rus,ues,sceneId]);
  // Walls are provided by the caller in sceneInput; the network request is debounced and abortable.
  useEffect(()=>{
    if(!enabled||!active)return;const input=JSON.parse(signature);input.walls=input.scene._twinWalls || [];delete input.scene._twinWalls;
    if(!input.ues.length){setBusy(false);return;}
    let alive=true;const abort=new AbortController();setBusy(true);setError('');
    const timer=setTimeout(async()=>{try{
      const r=await fetch('/api/digital-twin/predict',{method:'POST',headers:API_HEADERS,body:JSON.stringify(input),signal:abort.signal});
      const data=await readJson(r,'/api/digital-twin/predict');
      if(alive){setResult({signature,users:Object.fromEntries((data.ues || []).map(u=>[u.id,u]))});if(data.comparisonArchived===false)setError('公式計算完成，但比較歷史未儲存，請檢查後端資料庫。');}
    }catch(e){if(alive&&e.name!=='AbortError')setError(`公式比較失敗：${e.message}`);}finally{if(alive)setBusy(false);}},800);
    return()=>{alive=false;clearTimeout(timer);abort.abort();};
  },[signature,enabled,active]);
  return {prediction:result?.signature===signature?result.users:null,error,busy};
}
