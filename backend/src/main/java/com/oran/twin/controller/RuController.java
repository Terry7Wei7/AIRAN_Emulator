package com.oran.twin.controller;

import com.oran.twin.dto.RuUpdateRequest;
import com.oran.twin.service.TopologyService;
import com.oran.twin.websocket.WsPublisher;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/ru")
@CrossOrigin(
    originPatterns = "*",     // 使用 originPatterns 取代 origins = "*"
    allowedHeaders = "*",
    allowCredentials = "true",   // 先關閉 credentials
    maxAge = 3600
)
public class RuController {

    private final TopologyService topologyService;
    private final WsPublisher wsPublisher;

    public RuController(TopologyService topologyService, WsPublisher wsPublisher) {
        this.topologyService = topologyService;
        this.wsPublisher = wsPublisher;
    }

    /**
     * xApp 呼叫此 API 來修改 RU 參數
     * 前端會即時收到更新並顯示通知
     */
    @PostMapping("/update")
    public ResponseEntity<?> updateRu(@RequestBody RuUpdateRequest request) {
        try {
            if (request.getRuId() == null) {
                return ResponseEntity.badRequest().body(Map.of(
                    "success", false,
                    "message", "ruId 不能為空"
                ));
            }

            // 檢查 Topology 是否已載入
            if (topologyService.getCurrentTopology() == null) {
                return ResponseEntity.badRequest().body(Map.of(
                    "success", false,
                    "message", "後端尚未載入 Topology 資料，請先在前端執行一次模擬"
                ));
            }

            boolean updated = topologyService.updateRuParameters(request);

            if (!updated) {
                return ResponseEntity.badRequest().body(Map.of(
                    "success", false,
                    "message", "找不到指定的 RU: " + request.getRuId()
                ));
            }

            // 推播給前端
            wsPublisher.broadcastRuUpdate(request);

            return ResponseEntity.ok(Map.of(
                "success", true,
                "message", "RU 參數更新成功並已推播至前端",
                "ruId", request.getRuId()
            ));

        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.internalServerError().body(Map.of(
                "success", false,
                "message", "伺服器內部錯誤: " + e.getMessage()
            ));
        }
    }

    /**
     * 取得特定 RU 的目前設定（供 xApp 查詢用）
     */
    @GetMapping("/{ruId}")
    public ResponseEntity<?> getRuConfig(@PathVariable String ruId) {
        var ru = topologyService.getRuById(ruId);
        if (ru == null) {
            return ResponseEntity.notFound().build();
        }
        return ResponseEntity.ok(ru);
    }
}