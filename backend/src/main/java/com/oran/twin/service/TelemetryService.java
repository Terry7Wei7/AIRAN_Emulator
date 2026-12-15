package com.oran.twin.service;

import com.oran.twin.dto.*;
import com.oran.twin.entity.TelemetrySnapshot;
import com.oran.twin.repository.TelemetrySnapshotRepository;
import com.oran.twin.websocket.WsPublisher;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.List;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class TelemetryService {

    private final TelemetrySnapshotRepository repo;
    private final KpiParserService parser;
    private final WsPublisher ws;

    // ── 上傳 JSON 並解析 ──────────────────────────────────────
    @Transactional
    public UploadResponse upload(MultipartFile file) throws Exception {
        String rawJson = new String(file.getBytes(), StandardCharsets.UTF_8);
        KpiSummary kpi = parser.parse(rawJson);

        // 計算彙總欄位
        double maxPrb  = kpi.getGnbs().stream()
                .mapToDouble(g -> g.getPrbDlPct() != null ? g.getPrbDlPct() : 0).max().orElse(0);
        double maxBler = kpi.getGnbs().stream()
                .mapToDouble(g -> g.getBlerDlPct() != null ? g.getBlerDlPct() : 0).max().orElse(0);

        TelemetrySnapshot snap = new TelemetrySnapshot();
        snap.setFilename(file.getOriginalFilename());
        snap.setSnapshotTime(kpi.getSnapshotTime());
        snap.setTotalPowerW(kpi.getTotalPowerW());
        snap.setTotalUeCount(kpi.getTotalUeCount());
        snap.setInterferedUeCount(kpi.getInterferedUeCount());
        snap.setMaxPrbDlPct(maxPrb);
        snap.setMaxBlerDlPct(maxBler);
        snap.setAlertCount(kpi.getAlerts().size());
        snap.setRawJson(rawJson);
        snap = repo.save(snap);

        // WebSocket 推播：新快照 KPI
        ws.broadcast("KPI_UPDATE", kpi);

        // 推播告警
        kpi.getAlerts().forEach(a -> ws.broadcast("ALERT", a));

        log.info("Uploaded {} → snapshot id={}", file.getOriginalFilename(), snap.getId());
        return UploadResponse.builder()
                .snapshotId(snap.getId())
                .filename(snap.getFilename())
                .snapshotTime(snap.getSnapshotTime())
                .kpi(kpi)
                .alerts(kpi.getAlerts())
                .build();
    }

    // ── 取得最新快照 KPI ──────────────────────────────────────
    @Transactional(readOnly = true)
    public KpiSummary getLatest() {
        //TelemetrySnapshot snap = repo.findTopByOrderBySnapshotTimeDesc()
                //.orElseThrow(() -> new RuntimeException("尚無資料，請先上傳 JSON"));
        //return parser.parse(snap.getRawJson());
        return repo.findTopByOrderBySnapshotTimeDesc()
                .map(snap -> parser.parse(snap.getRawJson()))
                .orElse(null);
    }

    // ── 取得指定快照 KPI ──────────────────────────────────────
    @Transactional(readOnly = true)
    public KpiSummary getById(Long id) {
        TelemetrySnapshot snap = repo.findById(id)
                .orElseThrow(() -> new RuntimeException("找不到 snapshot id=" + id));
        return parser.parse(snap.getRawJson());
    }

    // ── 歷史列表（給 Dashboard 趨勢圖） ──────────────────────
    @Transactional(readOnly = true)
    public List<SnapshotSummary> listHistory(int limit) {
        return repo.findTopNByOrderBySnapshotTimeDesc(limit).stream()
                .map(s -> SnapshotSummary.builder()
                        .id(s.getId())
                        .filename(s.getFilename())
                        .snapshotTime(s.getSnapshotTime())
                        .uploadedAt(s.getUploadedAt())
                        .totalPowerW(s.getTotalPowerW())
                        .totalUeCount(s.getTotalUeCount())
                        .interferedUeCount(s.getInterferedUeCount())
                        .maxPrbDlPct(s.getMaxPrbDlPct())
                        .maxBlerDlPct(s.getMaxBlerDlPct())
                        .alertCount(s.getAlertCount())
                        .build())
                .collect(Collectors.toList());
    }
}
