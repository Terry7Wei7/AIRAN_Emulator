import { useEffect, useState } from 'react';
import { Client } from '@stomp/stompjs';
import { createBackendSocket } from '../../api/socket';
import { readJson } from '../../api/readJson';
export function useTwinFeed(enabled, active) {
  const [feed,setFeed]=useState(null), [error,setError]=useState(''), [now,setNow]=useState(Date.now());
  useEffect(()=>{if(!enabled || !active)return;const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[enabled,active]);
  useEffect(()=>{
    if(!enabled || !active)return;
    let alive=true, wsReady=false, latestServer=0;
    const accept=data=>{if(!alive)return;if(!data||!Array.isArray(data.gnbs)||!Number.isFinite(Date.parse(data.serverTime)))throw new Error('MQTT 狀態格式不正確，請確認後端版本');const at=Date.parse(data.serverTime);if(at<latestServer)return;latestServer=at;setFeed({...data,_clockOffset:at-Date.now()});setError('');};
    const read=async()=>{try{const r=await fetch('/api/digital-twin/state');accept(await readJson(r,'/api/digital-twin/state'));}catch(e){if(alive)setError(`MQTT 狀態讀取失敗：${e.message}`);}};
    const client=new Client({webSocketFactory:createBackendSocket,reconnectDelay:3000,
      onConnect:()=>{wsReady=true;client.subscribe('/topic/digital-twin',frame=>{try{accept(JSON.parse(frame.body));}catch{if(alive)setError('MQTT 推播內容不是有效的狀態資料。');}});read();},
      onWebSocketClose:()=>{wsReady=false;if(alive)setError('即時推播中斷，正在重連；暫以 HTTP 更新。');},
      onStompError:()=>{wsReady=false;if(alive)setError('即時推播訂閱失敗，暫以 HTTP 更新。');}});
    read();client.activate();
    const timer=setInterval(()=>{if(!wsReady&&document.visibilityState!=='hidden')read();},10000);
    return()=>{alive=false;clearInterval(timer);client.deactivate();};
  },[enabled,active]);
  return {feed,error,now};
}
