package com.oran.twin.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.oran.twin.dto.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.time.ZoneId;
import java.util.*;

/**
 * 解析每日 JSON（e2 / pm / bbu_status）→ KpiSummary DTO
 * 欄位對應完全基於真實資料結構分析
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class KpiParserService {

    private final ObjectMapper mapper;

    public KpiSummary parse(String rawJson) {
        try {
            JsonNode root = mapper.readTree(rawJson);
            long epochTs = root.path("e2").path(0).path("timestamp").asLong();
            Instant snapshotTime = Instant.ofEpochSecond(epochTs);

            List<UeInfo> allUes = parseE2Ues(root.path("e2"));
            List<GnbKpi> gnbs  = parsePm(root.path("pm"));
            List<BbuInfo> bbus = parseBbu(root.path("bbu_status"));

            int totalUe       = allUes.size();
            int interfered    = (int) allUes.stream().filter(u -> Boolean.TRUE.equals(u.getInterfered())).count();
            double totalPower = gnbs.stream().mapToDouble(g -> g.getPowerW() != null ? g.getPowerW() : 0).sum();
            double bbuPower   = bbus.stream().mapToDouble(b -> b.getTotalPowerW() != null ? b.getTotalPowerW() : 0).sum();

            List<AlertDto> alerts = generateAlerts(gnbs, allUes, bbus);
            Map<String, String> energyMode = resolveEnergyMode(snapshotTime);

            return KpiSummary.builder()
                    .snapshotTime(snapshotTime)
                    .totalUeCount(totalUe)
                    .interferedUeCount(interfered)
                    .totalPowerW(totalPower + bbuPower)
                    .energyMode(energyMode.get("name"))
                    .energyModeDesc(energyMode.get("desc"))
                    .gnbs(gnbs)
                    .ues(allUes)
                    .bbus(bbus)
                    .alerts(alerts)
                    .build();
        } catch (Exception e) {
            log.error("KPI parse error", e);
            throw new RuntimeException("JSON 解析失敗：" + e.getMessage());
        }
    }

    // ── E2 layer ──────────────────────────────────────────────
    private List<UeInfo> parseE2Ues(JsonNode e2) {
        List<UeInfo> result = new ArrayList<>();
        if (e2 == null || e2.isMissingNode()) return result;
        for (JsonNode gnb : e2) {
            String gnbId = gnb.path("gnb_id").asText();
            for (JsonNode cell : gnb.path("cells")) {
                for (JsonNode ue : cell.path("ues")) {
                    List<Map<String, Object>> neighbors = new ArrayList<>();
                    for (JsonNode nb : ue.path("neighbors")) {
                        Map<String, Object> m = new HashMap<>();
                        nb.fields().forEachRemaining(e -> m.put(e.getKey(), e.getValue()));
                        neighbors.add(m);
                    }
                    result.add(UeInfo.builder()
                            .ueId(ue.path("ue_id").asText())
                            .gnbId(gnbId)
                            .rsrp(ue.path("rsrp").asInt())
                            .rsrq(ue.path("rsrq").asInt())
                            .sinr(ue.path("sinr").asInt())
                            .interfered(ue.path("interfered").asInt() == 1)
                            .dlThroughput(ue.path("dl_throughput").asInt())
                            .ulThroughput(ue.path("ul_throughput").asInt())
                            .neighbors(neighbors)
                            .build());
                }
            }
        }
        return result;
    }

    // ── PM layer ──────────────────────────────────────────────
    private List<GnbKpi> parsePm(JsonNode pm) {
        List<GnbKpi> result = new ArrayList<>();
        if (pm == null || pm.isMissingNode()) return result;
        pm.fields().forEachRemaining(entry -> {
            String gnbKey = entry.getKey();
            JsonNode cells = entry.getValue();
            // 取第一個有 PRB 資料的 cell
            JsonNode cell = null;
            for (JsonNode c : cells) {
                if (c.path("du_RRU.PrbUsedDl").asInt(0) > 0) { cell = c; break; }
            }
            if (cell == null && cells.size() > 0) cell = cells.get(0);
            if (cell == null) return;

            int prbDl    = cell.path("du_RRU.PrbUsedDl").asInt(0);
            int prbUl    = cell.path("du_RRU.PrbUsedUl").asInt(0);
            int prbAvail = cell.path("du_RRU.PrbAvailDl").asInt(273);
            double prbPct = prbAvail > 0 ? Math.round(prbDl * 1000.0 / prbAvail) / 10.0 : 0;

            long volDl   = cell.path("du_DRB.ThpVolDl.5QI9").asLong(0);
            long timeDl  = cell.path("du_DRB.ThpTimeDl.5QI9").asLong(1);
            long volUl   = cell.path("du_DRB.ThpVolUl.5QI9").asLong(0);
            long timeUl  = cell.path("du_DRB.ThpTimeUl.5QI9").asLong(1);
            double thpDl = timeDl > 0 ? Math.round(volDl * 8.0 / timeDl / 100.0) / 10.0 : 0;
            double thpUl = timeUl > 0 ? Math.round(volUl * 8.0 / timeUl / 100.0) / 10.0 : 0;

            long totDl   = cell.path("du_TB.TotNbrDlInitial").asLong(0);
            long errDl   = cell.path("du_TB.IntialErrNbrDl").asLong(0);
            double bler  = totDl > 0 ? Math.round(errDl * 10000.0 / totDl) / 100.0 : 0;

            // CQI distribution (BinCQI 1~15)
            List<Integer> cqiDist = new ArrayList<>();
            for (int i = 1; i <= 15; i++) {
                cqiDist.add(cell.path("du_CARR.WBCQIDist.BinCQI" + i + ".BinTable2").asInt(0));
            }

            result.add(GnbKpi.builder()
                    .gnbId(gnbKey)
                    .prbUsedDl(prbDl).prbUsedUl(prbUl).prbAvail(prbAvail)
                    .prbDlPct(prbPct)
                    .thpDlMbps(thpDl).thpUlMbps(thpUl)
                    .sinrAvg(cell.path("du_gnb.UlSinr.Avg").asInt(0))
                    .cqiAvg(cell.path("du_wbCqiDist.AvgTable2").asInt(0))
                    .powerW(cell.path("du_PEE.AvgPower").asDouble(0))
                    .tempC(cell.path("du_169:PEE.AvgTemperature").asDouble(0))
                    .ueMax(cell.path("du_gnb.DRB.MaxActiveUeDl.5QI9").asInt(0))
                    .ueMean(cell.path("du_gnb.DRB.MeanActiveUeDl.5QI9").asInt(0))
                    .blerDlPct(bler)
                    .rrcMax(cell.path("cu_RRC.ConnMax").asInt(0))
                    .cqiDist(cqiDist)
                    .build());
        });
        return result;
    }

    // ── BBU layer ─────────────────────────────────────────────
    private List<BbuInfo> parseBbu(JsonNode bbu) {
        List<BbuInfo> result = new ArrayList<>();
        if (bbu == null || bbu.isMissingNode()) return result;
        bbu.fields().forEachRemaining(entry -> {
            if ("timestamp".equals(entry.getKey())) return;
            JsonNode v = entry.getValue();
            result.add(BbuInfo.builder()
                    .gnbId(entry.getKey())
                    .cpu(v.path("cpu").asDouble(0))
                    .cpuTemp(v.path("cpu_temp").asDouble(0))
                    .mem(v.path("mem").asDouble(0))
                    .totalPowerW(v.path("tot_power").asDouble(0))
                    .loadAverage(v.path("load_average").asDouble(0))
                    .build());
        });
        return result;
    }

    // ── Alert generation ──────────────────────────────────────
    private List<AlertDto> generateAlerts(List<GnbKpi> gnbs, List<UeInfo> ues, List<BbuInfo> bbus) {
        List<AlertDto> alerts = new ArrayList<>();
        gnbs.forEach(g -> {
            if (g.getPrbDlPct() != null && g.getPrbDlPct() >= 90)
                alerts.add(AlertDto.builder().type("r").gnbId(g.getGnbId())
                        .message(g.getGnbId() + " PRB DL " + g.getPrbDlPct() + "% — 過載，建議立即 cell split").build());
            if (g.getBlerDlPct() != null && g.getBlerDlPct() > 8)
                alerts.add(AlertDto.builder().type("y").gnbId(g.getGnbId())
                        .message(g.getGnbId() + " BLER " + g.getBlerDlPct() + "% — 高於建議值 5%，信道品質劣化").build());
        });
        long interfCnt = ues.stream().filter(u -> Boolean.TRUE.equals(u.getInterfered())).count();
        if (interfCnt > 0)
            alerts.add(AlertDto.builder().type("y")
                    .message("共 " + interfCnt + "/" + ues.size() + " 個 UE 受鄰頻干擾").build());
        bbus.forEach(b -> {
            if (b.getCpuTemp() != null && b.getCpuTemp() > 75)
                alerts.add(AlertDto.builder().type("y").gnbId(b.getGnbId())
                        .message(b.getGnbId() + " BBU 溫度 " + b.getCpuTemp() + "°C — 高溫警告").build());
        });
        return alerts;
    }

    // ── Energy mode ───────────────────────────────────────────
    private Map<String, String> resolveEnergyMode(Instant ts) {
        int hour = ts.atZone(ZoneId.of("Asia/Taipei")).getHour();
        Map<String, String> m = new HashMap<>();
        if      (hour <  7) { m.put("name", "💤 深夜休眠"); m.put("desc", "00–07h · 最低功耗"); }
        else if (hour <  9) { m.put("name", "🌅 預熱喚醒"); m.put("desc", "07–09h · 部分 gNB on"); }
        else if (hour < 12) { m.put("name", "⚡ 上班高效能"); m.put("desc", "09–12h · 全 gNB on"); }
        else if (hour < 14) { m.put("name", "☕ 午休輕載"); m.put("desc", "12–14h · 部分 cell 休眠"); }
        else if (hour < 18) { m.put("name", "⚡ 下午高效能"); m.put("desc", "14–18h · 全 gNB on"); }
        else if (hour < 20) { m.put("name", "🔻 下班疏散"); m.put("desc", "18–20h · 逐步節能"); }
        else                 { m.put("name", "🌙 夜間節能");  m.put("desc", "20–00h · 守護模式"); }
        return m;
    }
}
