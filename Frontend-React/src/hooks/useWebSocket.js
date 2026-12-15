// src/hooks/useWebSocket.js

import { useEffect, useRef } from 'react';
import { Client } from '@stomp/stompjs';
import { createBackendSocket } from '../api/socket';

export function useWebSocket({
  onKpiUpdate,
  onAlert,
  onDeployLog,
  onDeployDone,
  onRuUpdate,
}) {
  const clientRef = useRef(null);

  useEffect(() => {

    // ======================================================
    // WebSocket URL
    //
    // Local:
    //   REACT_APP_API_URL=http://localhost:8080
    //   → http://localhost:8080/ws
    //
    // ngrok / production:
    //   → https://xxxxx.ngrok-free.app/ws
    // ======================================================

    const apiUrl =
      process.env.REACT_APP_API_URL?.replace(/\/$/, '');

    const wsUrl = apiUrl
      ? `${apiUrl}/ws`
      : `${window.location.origin}/ws`;

    console.log('🔌 SockJS URL:', wsUrl);

    // ======================================================
    // STOMP Client
    // ======================================================

    const client = new Client({

      webSocketFactory: () => {
        return createBackendSocket();
      },

      // 3 秒後自動重連
      reconnectDelay: 3000,

      // ====================================================
      // Connection success
      // ====================================================

      onConnect: () => {
        console.log('✅ STOMP 已連接');

        // KPI_UPDATE
        client.subscribe('/topic/kpi', (frame) => {
          try {
            const msg = JSON.parse(frame.body);

            console.log('📡 KPI 更新:', msg);

            onKpiUpdate?.(
              msg.payload ?? msg
            );

          } catch (e) {
            console.warn(
              'kpi parse error',
              e
            );
          }
        });

        // ALERT
        client.subscribe('/topic/alert', (frame) => {
          try {
            const msg = JSON.parse(frame.body);

            console.log('⚠️ Alert:', msg);

            onAlert?.(
              msg.payload ?? msg
            );

          } catch (e) {
            console.warn(
              'alert parse error',
              e
            );
          }
        });

        // DEPLOY_LOG / DEPLOY_DONE
        client.subscribe('/topic/deploy', (frame) => {
          try {
            const msg = JSON.parse(frame.body);

            console.log('🔵 Deploy:', msg);

            if (msg.type === 'DEPLOY_DONE') {

              onDeployDone?.(
                msg.payload ?? msg
              );

            } else {

              onDeployLog?.(
                msg.payload ?? msg
              );
            }

          } catch (e) {
            console.warn(
              'deploy parse error',
              e
            );
          }
        });

        // RU_UPDATE
        client.subscribe(
          '/topic/ru-update',
          (frame) => {
            try {
              const msg =
                JSON.parse(frame.body);

              console.log(
                "📡 Cell 更新:",
                msg
              );

              onRuUpdate?.(
                msg.payload ?? msg
              );

            } catch (e) {
              console.warn(
                'ru-update parse error',
                e
              );
            }
          }
        );
      },

      // ====================================================
      // STOMP Error
      // ====================================================

      onStompError: (frame) => {
        console.error(
          '❌ STOMP 錯誤:',
          frame.headers['message']
        );

        console.error(
          'STOMP body:',
          frame.body
        );
      },

      // ====================================================
      // WebSocket Error
      // ====================================================

      onWebSocketError: (event) => {
        console.error(
          '❌ WebSocket 錯誤:',
          event
        );
      },

      // ====================================================
      // Disconnect
      // ====================================================

      onDisconnect: () => {
        console.log(
          '🔌 STOMP 已斷線'
        );
      },
    });

    // 啟動連線
    client.activate();

    clientRef.current = client;

    // ======================================================
    // Cleanup
    // ======================================================

    return () => {

      console.log(
        '🔌 關閉 STOMP 連線'
      );

      client.deactivate();

      clientRef.current = null;
    };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ========================================================
  // Frontend → Backend
  // ========================================================

  const send = (
    destination,
    body
  ) => {

    if (
      clientRef.current?.connected
    ) {

      clientRef.current.publish({
        destination,
        body: JSON.stringify(body),
      });

    } else {

      console.warn(
        '⚠️ STOMP 尚未連線'
      );
    }
  };

  return {
    send,
  };
}