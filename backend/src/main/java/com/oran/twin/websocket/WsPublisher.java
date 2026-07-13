package com.oran.twin.websocket;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.oran.twin.dto.WsMessage;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.stereotype.Component;
import org.springframework.web.socket.config.annotation.*;

import java.time.Instant;
import com.oran.twin.dto.RuUpdateRequest;
import java.util.HashMap;
import java.util.Map;
// ─────────────────────────────────────────────────────────────
// WsPublisher — 後端主動推播給所有前端訂閱者
//
// 頻道設計：
//   /topic/kpi      → KPI_UPDATE   (新上傳後推播)
//   /topic/alert    → ALERT        (告警)
//   /topic/deploy   → DEPLOY_LOG   (下發日誌行)
//                   → DEPLOY_DONE  (下發完成)
// ─────────────────────────────────────────────────────────────
@Component
@RequiredArgsConstructor
@Slf4j
public class WsPublisher {

    
    private final SimpMessagingTemplate messaging;

    public void broadcast(String type, Object payload) {
        WsMessage msg = WsMessage.builder()
                .type(type)
                .payload(payload)
                .timestamp(Instant.now())
                .build();
        String topic = switch (type) {
            case "KPI_UPDATE"  -> "/topic/kpi";
            case "ALERT"       -> "/topic/alert";
            case "DEPLOY_LOG",
                 "DEPLOY_DONE" -> "/topic/deploy";
            case "RU_UPDATE"   -> "/topic/ru-update";   // ← 新增
            default            -> "/topic/general";
        };
        messaging.convertAndSend(topic, msg);
        log.debug("WS broadcast [{}] → {}", type, topic);
    }
    /**
     * xApp 更新 RU 專用推播
     */
    public void broadcastRuUpdate(RuUpdateRequest request) {
        Map<String, Object> payload = new HashMap<>();
        payload.put("ruId", request.getRuId());
        payload.put("updatedAt", Instant.now().toString());
        payload.put("message", "xApp 已更新 RU 參數");

        if (request.getArfcn() != null) payload.put("arfcn", request.getArfcn());
        if (request.getPci() != null) payload.put("pci", request.getPci());
        if (request.getPlmn() != null) payload.put("plmn", request.getPlmn());
        if (request.getTxPowerDbm() != null) payload.put("txPowerDbm", request.getTxPowerDbm());
        if (request.getBandwidthMhz() != null) payload.put("bandwidthMhz", request.getBandwidthMhz());
        if (request.getScsKhz() != null) payload.put("scsKhz", request.getScsKhz());
        if (request.getTddPattern() != null) payload.put("tddPattern", request.getTddPattern());
        if (request.getFrequency() != null) payload.put("frequency", request.getFrequency());

        broadcast("RU_UPDATE", payload);

        log.info("xApp 更新 RU 推播完成: {}", request.getRuId());
    }
    /**
     * 系統通知（可供未來使用）
     */
    public void sendNotification(String title, String message, String level) {
        Map<String, Object> notif = Map.of(
            "title", title,
            "message", message,
            "level", level,           // success / info / warning / error
            "timestamp", Instant.now()
        );
        broadcast("NOTIFICATION", notif);
    }

}
