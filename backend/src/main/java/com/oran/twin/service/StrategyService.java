package com.oran.twin.service;

import com.oran.twin.dto.*;
import com.oran.twin.entity.StrategyRecord;
import com.oran.twin.repository.StrategyRecordRepository;
import com.oran.twin.repository.TelemetrySnapshotRepository;
import com.oran.twin.websocket.WsPublisher;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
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
    private final RadioControlSshService radioControl;
    private final RadioRbPolicyService rbPolicy;
    private final RadioControlConfigService controlConfig;
    private final ImComparisonService imComparison;
    private final java.util.concurrent.atomic.AtomicBoolean running = new java.util.concurrent.atomic.AtomicBoolean();

    // 可用策略定義
    public static final Map<String, String> STRATEGY_NAMES = Map.of(
            "radio-control", "Radio Control", "interference-management", "Interference Management");

    @Transactional
    public DeployResponse deploy(DeployRequest req) {
        boolean im = "interference-management".equals(req.getStrategyKey());
        if (!STRATEGY_NAMES.containsKey(req.getStrategyKey() == null ? "" : req.getStrategyKey())) {
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.BAD_REQUEST, "未知策略");
        }
        if (im && !Set.of("enable", "disable").contains(req.getAction() == null ? "" : req.getAction())) {
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.BAD_REQUEST, "IM action 必須為 enable 或 disable");
        }
        if (im && "enable".equals(req.getAction()) && req.getSceneId() == null) {
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.BAD_REQUEST, "請先選擇 IM 觀察場景");
        }
        if (req.getScheduledAt() != null && !req.getScheduledAt().isBlank()) {
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.BAD_REQUEST, "目前僅支援立即下發");
        }
        if (!running.compareAndSet(false, true)) {
            throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT, "策略命令已在執行中，請等待完成");
        }
        try {
            StrategyRecord record = new StrategyRecord();
            record.setStrategyKey(req.getStrategyKey());
            record.setStrategyName(STRATEGY_NAMES.get(req.getStrategyKey()));
            record.setSimScore(req.getSimScore());
            record.setStatus("DEPLOYING");
            record.setDeployedAt(Instant.now());
            if (req.getSnapshotId() != null) snapRepo.findById(req.getSnapshotId()).ifPresent(record::setSnapshot);
            record = stratRepo.save(record);
            Long recordId = record.getId();
            List<String> logs = new ArrayList<>();
            String message;
            List<Map<String, String>> affectedUes = new ArrayList<>();
            String comparisonId = null;
            try {
                if (im) {
                    String operation = "enable".equals(req.getAction()) ? "開啟" : "關閉";
                    deployStep(recordId, logs, "i", "Interference Management：" + operation + " IM，開始執行遠端腳本");
                    java.util.Map<String,Integer> stopCutoffs = java.util.Map.of();
                    if ("enable".equals(req.getAction())) comparisonId = imComparison.prepare(req.getSceneId());
                    else stopCutoffs = imComparison.captureStops();
                    message = radioControl.executeIm(req.getAction());
                    if ("enable".equals(req.getAction())) {
                        if (!imComparison.activate(comparisonId, recordId)) deployStep(recordId, logs, "w", "IM 腳本成功，但模擬已換輪；本次比較未套用至新 Run。");
                    } else imComparison.closeAll(stopCutoffs);
                    deployStep(recordId, logs, "ok", operation + " IM 腳本執行完成：" + message);
                    record.setStatus("DEPLOYED");
                } else {
                    deployStep(recordId, logs, "i", "Radio Control：開始連線並執行遠端控制");
                    var payload = req.getExpectedRunId() == null
                            ? controlConfig.build(req.getSceneId(), req.getRadioControl())
                            : controlConfig.build(req.getSceneId(), req.getRadioControl(), req.getExpectedRunId());
                    var policy = rbPolicy.preparePayload(req.getSceneId(), payload);
                    deployStep(recordId, logs, "i", "控制內容：" + payload.toString());
                    message = radioControl.execute(payload.toString());
                    rbPolicy.activateTarget(req.getSceneId(), policy);
                    deployStep(recordId, logs, "ok", message);
                    record.setStatus("DEPLOYED");
                    if (policy != null) for (var rule : policy.path("rules")) {
                        var target = Map.of("ruId", rule.path("ruId").asText(),
                                "ueId", rule.path("ueId").asText());
                        if (!affectedUes.contains(target)) affectedUes.add(target);
                    }
                }
            } catch (Exception e) {
                if (comparisonId != null) imComparison.failed(comparisonId);
                if (e instanceof InterruptedException) Thread.currentThread().interrupt();
                message = radioControl.redact(e.getMessage());
                deployStep(recordId, logs, "e", message);
                record.setStatus("FAILED");
            }
            record.setDeployLog(String.join("\n", logs));
            stratRepo.save(record);
            ws.broadcast("DEPLOY_DONE", Map.of("recordId", recordId, "status", record.getStatus()));
            return DeployResponse.builder().recordId(recordId).status(record.getStatus()).message(message).affectedUes(affectedUes).build();
        } finally { running.set(false); }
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

}
