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
// 預測引擎 Service
// ─────────────────────────────────────────────────────────────
@Service
@RequiredArgsConstructor
@Slf4j
public class PredictionService {

    private final TelemetryService telemetryService;

    public PredictionResult predict(PredictionRequest req) {
        KpiSummary baseline = req.getSnapshotId() != null
                ? telemetryService.getById(req.getSnapshotId())
                : telemetryService.getLatest();

        double startH = req.getStartHour() != null ? req.getStartHour() : 8.0;
        double endH   = req.getEndHour()   != null ? req.getEndHour()   : 18.0;
        int staff     = req.getStaffCount() != null ? req.getStaffCount() : 80;
        double ratio  = req.getUeRatio()    != null ? req.getUeRatio()   : 1.2;

        double maxPrb = baseline.getGnbs().stream()
                .mapToDouble(g -> g.getPrbDlPct() != null ? g.getPrbDlPct() : 0).max().orElse(0);
        int interfered = baseline.getInterferedUeCount();

        List<PredEvent> events = new ArrayList<>();
        List<StrategyTrigger> triggers = new ArrayList<>();

        events.add(PredEvent.builder()
                .time(fmtH(startH - 1))
                .title("🌅 gNB 預熱排程")
                .detail("距上班 1 小時前喚醒 " + baseline.getGnbs().size() + " 台 gNB，預熱 RF 鏈路")
                .color("#f59e0b").actionTag("預熱排程").build());
        triggers.add(StrategyTrigger.builder().time(fmtH(startH - 1))
                .eventName("gNB 喚醒需求").strategy("預熱排程").confidencePct(95).build());

        events.add(PredEvent.builder()
                .time(fmtH(startH))
                .title("⚡ 上班高效能模式")
                .detail("預測 UE 峰值 " + (int)(staff * ratio) + " 台，全 gNB on")
                .color("#22d3ee").actionTag("高效能模式").build());
        triggers.add(StrategyTrigger.builder().time(fmtH(startH))
                .eventName("UE 高峰到達").strategy("Cell Split").confidencePct(87).build());

        if (maxPrb >= 85) {
            events.add(PredEvent.builder()
                    .time(fmtH(startH + 0.25))
                    .title("🚨 PRB 過載預警")
                    .detail(String.format("根據實測 PRB %.1f%%，預測上班後達飽和，建議提前 cell split", maxPrb))
                    .color("#ef4444").actionTag("立即分流").build());
            triggers.add(StrategyTrigger.builder().time(fmtH(startH + 0.25))
                    .eventName("PRB " + (int)maxPrb + "% 預警").strategy("MLB 分流").confidencePct(83).build());
        }

        events.add(PredEvent.builder()
                .time("12:00")
                .title("☕ 午休節能機會")
                .detail("UE 預測降至 30%，可休眠部分 cell 節省 ~200W")
                .color("#10b981").actionTag("午休節能").build());
        triggers.add(StrategyTrigger.builder().time("12:00")
                .eventName("午休輕載").strategy("午休節能").confidencePct(92).build());

        events.add(PredEvent.builder()
                .time(fmtH(endH))
                .title("🔻 下班疏散偵測")
                .detail("UE 快速下降，觸發漸進節能序列")
                .color("#f59e0b").actionTag("漸進節能").build());
        triggers.add(StrategyTrigger.builder().time(fmtH(endH))
                .eventName("下班疏散").strategy("漸進節能").confidencePct(89).build());

        events.add(PredEvent.builder()
                .time("20:00")
                .title("🌙 夜間守護模式")
                .detail("UE < 3，切換至守護模式，功耗 ~120W")
                .color("#8b5cf6").actionTag("夜間模式").build());
        triggers.add(StrategyTrigger.builder().time("20:00")
                .eventName("深夜守護").strategy("夜間模式").confidencePct(96).build());

        return PredictionResult.builder()
                .events(events)
                .triggers(triggers)
                .confidencePct(87)
                .build();
    }

    private String fmtH(double h) {
        int hh = (int) h;
        String mm = h % 1 != 0 ? "30" : "00";
        return String.format("%02d:%s", hh, mm);
    }
}
