package com.oran.twin.dto;
import lombok.Builder;
import lombok.Data;

import java.time.Instant;
import java.util.List;
import java.util.Map;
// ─────────────────────────────────────────────────────────────
// WebSocket 推播 Envelope
// ─────────────────────────────────────────────────────────────
@Data @Builder
public class WsMessage {
    /** KPI_UPDATE / ALERT / DEPLOY_LOG / DEPLOY_DONE */
    private String type;
    private Object payload;
    private Instant timestamp;
}
