package com.oran.twin.service;

import com.oran.twin.dto.*;
import com.oran.twin.entity.StrategyRecord;
import com.oran.twin.repository.StrategyRecordRepository;
import com.oran.twin.repository.TelemetrySnapshotRepository;
import com.oran.twin.websocket.WsPublisher;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Async;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.util.*;

// ─────────────────────────────────────────────────────────────
// 策略下發 Service
// ─────────────────────────────────────────────────────────────
@Service
@RequiredArgsConstructor
@Slf4j
public class StrategyService {

    private final StrategyRecordRepository stratRepo;
    private final TelemetrySnapshotRepository snapRepo;
    private final WsPublisher ws;

    // 可用策略定義
    public static final Map<String, String> STRATEGY_NAMES = Map.of(
            "cell-split",    "Cell Split + MLB 分流",
            "energy-night",  "智能節能策略",
            "downtilt",      "天線傾角調整"
    );

    @Transactional
    public DeployResponse deploy(DeployRequest req) {
        StrategyRecord record = new StrategyRecord();
        record.setStrategyKey(req.getStrategyKey());
        record.setStrategyName(STRATEGY_NAMES.getOrDefault(req.getStrategyKey(), req.getStrategyKey()));
        record.setSimScore(req.getSimScore());
        record.setStatus("DEPLOYING");

        if (req.getSnapshotId() != null) {
            snapRepo.findById(req.getSnapshotId()).ifPresent(record::setSnapshot);
        }

        if (req.getScheduledAt() != null && !req.getScheduledAt().isBlank()) {
            record.setScheduledAt(Instant.parse(req.getScheduledAt()));
            record.setStatus("PENDING");
            record = stratRepo.save(record);
            return DeployResponse.builder()
                    .recordId(record.getId())
                    .status("PENDING")
                    .message("已排程：" + req.getScheduledAt())
                    .build();
        }

        record.setDeployedAt(Instant.now());
        record = stratRepo.save(record);

        // 非同步執行下發流程
        executeDeployAsync(record.getId());

        return DeployResponse.builder()
                .recordId(record.getId())
                .status("DEPLOYING")
                .message("策略下發已啟動，請透過 WebSocket 追蹤進度")
                .build();
    }

    @Async
    public void executeDeployAsync(Long recordId) {
        StrategyRecord record = stratRepo.findById(recordId).orElseThrow();
        List<String> logs = new ArrayList<>();

        try {
            deployStep(recordId, logs, "i", "連接 O1 介面...成功");
            sleep(500);
            deployStep(recordId, logs, "i", "Non-RT RIC：策略驗證通過");
            sleep(500);
            deployStep(recordId, logs, "ok", "E2 介面：推送配置至 " + record.getStrategyName());
            sleep(600);
            deployStep(recordId, logs, "ok", "備用 cell 啟用成功");
            sleep(500);
            deployStep(recordId, logs, "w",  "MLB xApp：重新分配 UE 連線中...");
            sleep(700);
            deployStep(recordId, logs, "ok", "MLB 完成：UE 重新分佈至各 cell");
            sleep(400);
            deployStep(recordId, logs, "ok", "PRB 監控：已開始追蹤");
            sleep(300);
            deployStep(recordId, logs, "ok", "策略下發完成 ✓");

            // 模擬效果數值（實際應接 O1 API 回讀）
            record.setStatus("DEPLOYED");
            record.setAfterPrbPct(58.0);
            record.setAfterInterferedCount(1);
            record.setDeployLog(String.join("\n", logs));
            stratRepo.save(record);

            ws.broadcast("DEPLOY_DONE", Map.of("recordId", recordId, "status", "DEPLOYED",
                    "afterPrbPct", 58.0, "afterInterferedCount", 1));
        } catch (Exception e) {
            record.setStatus("FAILED");
            stratRepo.save(record);
            ws.broadcast("DEPLOY_DONE", Map.of("recordId", recordId, "status", "FAILED", "error", e.getMessage()));
        }
    }

    private void deployStep(Long id, List<String> logs, String type, String msg) {
        String line = "[" + type.toUpperCase() + "] " + msg;
        logs.add(line);
        ws.broadcast("DEPLOY_LOG", Map.of("recordId", id, "type", type, "message", msg));
        log.info("Deploy[{}] {}", id, line);
    }

    @Transactional(readOnly = true)
    public List<StrategyRecord> listRecent(int limit) {
        return stratRepo.findTopNByOrderByCreatedAtDesc(limit);
    }

    private void sleep(long ms) {
        try { Thread.sleep(ms); } catch (InterruptedException ignored) {}
    }
}
