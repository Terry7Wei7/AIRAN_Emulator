// src/hooks/useWebSocket.js
//
// 使用 STOMP over SockJS 連接 Spring Boot WebSocket
//
// 安裝依賴：
//   npm install @stomp/stompjs sockjs-client
//
// Spring Boot 後端設定對應：
//   endpoint  : /ws          (WebSocketConfig.registerStompEndpoints)
//   subscribe : /topic/kpi   → onKpiUpdate
//              /topic/alert  → onAlert
//              /topic/deploy → onDeployLog / onDeployDone
//              /topic/ru-update → onRuUpdate

import { useEffect, useRef } from 'react';
import { Client } from '@stomp/stompjs';
import SockJS from 'sockjs-client';

export function useWebSocket({
  onKpiUpdate,
  onAlert,
  onDeployLog,
  onDeployDone,
  onRuUpdate,
}) {
  const clientRef = useRef(null);

  useEffect(() => {
    // ── 建立 STOMP Client ───────────────────────────────────
    const client = new Client({

      // SockJS 作為 WebSocket 的 fallback transport
      // 對應後端 .withSockJS()
      webSocketFactory: () =>
        new SockJS(
          `${process.env.REACT_APP_API_URL || 'http://localhost:8080'}/ws`
        ),

      // 重連設定
      reconnectDelay: 3000,

      // 連線成功後訂閱各頻道
      onConnect: () => {
        console.log('✅ STOMP 已連接');

        // /topic/kpi → KPI_UPDATE
        client.subscribe('/topic/kpi', (frame) => {
          try {
            const msg = JSON.parse(frame.body);
            console.log('📡 KPI 更新:', msg);
            onKpiUpdate?.(msg.payload ?? msg);
          } catch (e) {
            console.warn('kpi parse error', e);
          }
        });

        // /topic/alert → ALERT
        client.subscribe('/topic/alert', (frame) => {
          try {
            const msg = JSON.parse(frame.body);
            console.log('⚠️ Alert:', msg);
            onAlert?.(msg.payload ?? msg);
          } catch (e) {
            console.warn('alert parse error', e);
          }
        });

        // /topic/deploy → DEPLOY_LOG / DEPLOY_DONE
        client.subscribe('/topic/deploy', (frame) => {
          try {
            const msg = JSON.parse(frame.body);
            console.log('🔵 Deploy:', msg);
            if (msg.type === 'DEPLOY_DONE') {
              onDeployDone?.(msg.payload ?? msg);
            } else {
              onDeployLog?.(msg.payload ?? msg);
            }
          } catch (e) {
            console.warn('deploy parse error', e);
          }
        });

        // /topic/ru-update → RU_UPDATE
        client.subscribe('/topic/ru-update', (frame) => {
          try {
            const msg = JSON.parse(frame.body);
            console.log('📡 RU 更新:', msg);
            onRuUpdate?.(msg.payload ?? msg);
          } catch (e) {
            console.warn('ru-update parse error', e);
          }
        });
      },

      // 錯誤處理
      onStompError: (frame) => {
        console.error('❌ STOMP 錯誤:', frame.headers['message']);
      },

      onWebSocketError: (event) => {
        console.error('❌ WebSocket 錯誤:', event);
      },

      onDisconnect: () => {
        console.log('🔌 STOMP 已斷線');
      },
    });

    client.activate();
    clientRef.current = client;

    // 清理
    return () => {
      console.log('🔌 關閉 STOMP 連線');
      client.deactivate();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 提供手動傳送訊息的方法（若需要前端→後端，目前不需要可忽略）
  const send = (destination, body) => {
    if (clientRef.current?.connected) {
      clientRef.current.publish({
        destination,
        body: JSON.stringify(body),
      });
    }
  };

  return { send };
}