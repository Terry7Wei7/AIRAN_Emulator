package com.oran.twin.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.oran.twin.dto.Topology;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import java.util.*;

/** Estimated delivered traffic, not hardware throughput measurement. */
@Service
@RequiredArgsConstructor
public class UeThroughputService {
    private final ObjectMapper mapper;

    public void applyTopology(Topology topology) throws Exception {
        JsonNode tree = mapper.valueToTree(topology);
        calculate(tree, true, true);
        topology.setUeList(mapper.treeToValue(tree, Topology.class).getUeList());
    }

    public void applyRuntime(JsonNode root) {
        calculate(root, false, true);
    }

    public void calculateAllocatedRuntime(JsonNode root) { calculate(root, false, false); }

    private void calculate(JsonNode root, boolean api, boolean schedule) {
        JsonNode rus = root.path(api ? "ru_list" : "rus"), ues = root.path(api ? "ue_list" : "ues");
        JsonNode defaults = root.path(api ? "meta" : "scene");
        String startKey = api ? "rb_start" : "rbStart", widthKey = api ? "rb_width" : "rbWidth";
        Set<JsonNode> processed = Collections.newSetFromMap(new IdentityHashMap<>());
        for (JsonNode ru : rus) {
            if (ru.has("enabled") && !ru.path("enabled").asBoolean(true)) continue;
            String ruId = ru.path(api ? "ru_id" : "id").asText();
            JsonNode carrier = api ? defaults.path("carrier") : defaults;
            int scs = ru.path("scs_khz").asInt(carrier.path("scs_khz").asInt(30));
            String frequency = ru.path("frequency").asText(ru.path("Frequency").asText(carrier.path(api ? "frequency" : "freq").asText("4850 MHz")));
            boolean fr2 = RadioFrequency.parseMhz(frequency) >= 24250;
            String bwText = carrier.path("bandwidth").asText("100 MHz");
            double bw = ru.path("bandwidth_mhz").asDouble(Double.parseDouble(bwText.replaceAll("[^0-9.]", "")));
            int total = SimulatorService.configuredPrbCount((int) bw, scs, fr2);
            if (total <= 0) throw new IllegalArgumentException("不支援的 bandwidth/SCS：" + bw + " MHz / " + scs + " kHz");
            String tdd = ru.path("tdd_pattern").asText(carrier.path("tdd_pattern").asText("DDDSU")).toUpperCase(Locale.ROOT);
            double dlRatio = tdd.chars().filter(c -> c == 'D').count() + 0.7428 * tdd.chars().filter(c -> c == 'S').count();
            double ulRatio = tdd.chars().filter(c -> c == 'U').count() + 0.2572 * tdd.chars().filter(c -> c == 'S').count();
            dlRatio /= Math.max(1, tdd.length()); ulRatio /= Math.max(1, tdd.length());
            int dlLayers = ru.path("mimo_dl").asInt(defaults.path(api ? "mimo_layers_dl" : "mimo_dl").asInt(4));
            int ulLayers = ru.path("mimo_ul").asInt(defaults.path(api ? "mimo_layers_ul" : "mimo_ul").asInt(2));
            double scale = positive(ru.path("scaling_factor").asDouble(defaults.path("scaling_factor").asDouble(1)));
            int carriers = ru.path("ca_count").asInt(defaults.path("ca_count").asInt(1));
            List<ObjectNode> users = new ArrayList<>();
            for (JsonNode ue : ues) {
                if (ue instanceof ObjectNode row && row.path("active").asBoolean(true) && row.path("pmConnected").asBoolean(true) && row.path(api ? "serving_ru_id" : "servingRuId").asText().equals(ruId)) users.add(row);
            }
            Map<ObjectNode, Double> dlRates = new IdentityHashMap<>(), ulRates = new IdentityHashMap<>();
            for (ObjectNode ue : users) {
                JsonNode sinr = ue.path(api ? "calculated_sinr" : "calculatedSinr");
                double se = LinkAdaptation.fromSinr(sinr.isNumber() ? sinr.doubleValue() : null).spectralEfficiency();
                double base = 12 * 14 * 1000.0 * (scs / 15.0) * se * scale * Math.max(1, carriers) / 1e6;
                dlRates.put(ue, base * Math.max(1, dlLayers) * (fr2 ? 0.82 : 0.86) * dlRatio);
                ulRates.put(ue, base * Math.max(1, ulLayers) * (fr2 ? 0.90 : 0.92) * ulRatio);
            }
            String ulStartKey = api ? "rb_start_ul" : "rbStartUl", ulWidthKey = api ? "rb_width_ul" : "rbWidthUl";
            if (schedule) {
                boolean[] reserved = new boolean[total], reservedUl = new boolean[total];
                for (JsonNode block : root.path("radio_control_reservations")) {
                    if (!block.path("ruId").asText().equals(ruId)) continue;
                    reserve(reserved, block.path("rbStart").asInt(), block.path("rbWidth").asInt());
                    reserve(reservedUl, block.path("rbStartUl").asInt(block.path("rbStart").asInt()), block.path("rbWidthUl").asInt(block.path("rbWidth").asInt()));
                }
                boolean dlCongested = allocate(users, reserved.clone(), dlRates, api, true);
                boolean ulCongested = allocate(users, reservedUl, ulRates, api, false);
                for (ObjectNode ue : users) ue.put(api ? "rb_congested" : "rbCongested", dlCongested || ulCongested);
            }
            int[] dlOccupancy = occupancy(users, total, startKey, widthKey, startKey, widthKey);
            int[] ulOccupancy = occupancy(users, total, ulStartKey, ulWidthKey, startKey, widthKey);
            for (ObjectNode ue : users) {
                processed.add(ue);
                ue.put(api ? "required_prbs_dl" : "requiredPrbsDl", required(demand(ue, api, true), dlRates.get(ue)));
                ue.put(api ? "required_prbs_ul" : "requiredPrbsUl", required(demand(ue, api, false), ulRates.get(ue)));
                int start = ue.path(startKey).asInt(0), width = ue.path(widthKey).asInt(0);
                int ulStart = ue.path(ulStartKey).asInt(start), ulWidth = ue.path(ulWidthKey).asInt(width);
                double dlPrbs = effectivePrbs(dlOccupancy, start, width), ulPrbs = effectivePrbs(ulOccupancy, ulStart, ulWidth);
                ue.put(api ? "dl_throughput" : "dlThroughput", round(Math.min(demand(ue, api, true), dlPrbs * dlRates.get(ue))));
                ue.put(api ? "ul_throughput" : "ulThroughput", round(Math.min(demand(ue, api, false), ulPrbs * ulRates.get(ue))));
                ue.put(api ? "rb_util_dl" : "rbUtilDl", round(dlPrbs * 100 / total));
                ue.put(api ? "rb_util_ul" : "rbUtilUl", round(ulPrbs * 100 / total));
            }
        }
        for (JsonNode ue : ues) {
            if (ue instanceof ObjectNode row && !processed.contains(row)) {
                row.put(api ? "dl_throughput" : "dlThroughput", 0);
                row.put(api ? "ul_throughput" : "ulThroughput", 0);
                row.put(api ? "rb_start" : "rbStart", 0); row.put(api ? "rb_width" : "rbWidth", 0);
                row.put(api ? "rb_start_ul" : "rbStartUl", 0); row.put(api ? "rb_width_ul" : "rbWidthUl", 0);
                row.put(api ? "rb_util_dl" : "rbUtilDl", 0); row.put(api ? "rb_util_ul" : "rbUtilUl", 0);
            }
        }
        if (schedule && !root.path("radio_control_reservations").isEmpty()) {
            RbInterference.recalculate(root, api);
            calculate(root, api, false);
        }
    }

    private static double demand(ObjectNode ue, boolean api, boolean dl) {
        return positive((api ? ue.path("traffic") : ue).path(api ? (dl ? "dl_demand_mbps" : "ul_demand_mbps") : (dl ? "dl_demand" : "ul_demand")).asDouble(0));
    }

    private static long required(double demand, double rate) {
        if (rate <= 0 || demand <= 0) return 0;
        return (long) Math.min(1e12, Math.ceil(demand / rate));
    }

    private static void reserve(boolean[] used, int start, int width) {
        if (start < 0 || width < 0 || (long) start + width > used.length) throw new IllegalArgumentException("RB 區間超出 Cell PRB 容量");
        Arrays.fill(used, start, start + width, true);
    }

    private static boolean allocate(List<ObjectNode> users, boolean[] used, Map<ObjectNode, Double> rates, boolean api, boolean dl) {
        String startKey = api ? (dl ? "rb_start" : "rb_start_ul") : (dl ? "rbStart" : "rbStartUl");
        String widthKey = api ? (dl ? "rb_width" : "rb_width_ul") : (dl ? "rbWidth" : "rbWidthUl");
        List<ObjectNode> automatic = new ArrayList<>();
        List<Long> requirements = new ArrayList<>();
        double sum = 0;
        for (ObjectNode ue : users) {
            long need = required(demand(ue, api, dl), rates.get(ue));
            ue.put(api ? (dl ? "required_prbs_dl" : "required_prbs_ul") : (dl ? "requiredPrbsDl" : "requiredPrbsUl"), need);
            if (ue.path(api ? "rb_controlled" : "rbControlled").asBoolean(false)) {
                reserve(used, ue.path(startKey).asInt(0), ue.path(widthKey).asInt(0));
            } else {
                automatic.add(ue); requirements.add(need); sum += need;
            }
        }
        int free = 0;
        for (boolean reserved : used) if (!reserved) free++;
        boolean congested = sum > free;
        int[] widths = new int[automatic.size()];
        double[] fractions = new double[widths.length];
        int assigned = 0;
        for (int i = 0; i < widths.length; i++) {
            double exact = congested ? free * (requirements.get(i) / sum) : requirements.get(i);
            widths[i] = (int) Math.floor(exact); fractions[i] = exact - widths[i]; assigned += widths[i];
        }
        if (congested) {
            List<Integer> order = new ArrayList<>();
            for (int i = 0; i < widths.length; i++) if (requirements.get(i) > 0) order.add(i);
            order.sort((a, b) -> Double.compare(fractions[b], fractions[a]));
            for (int i : order) {
                if (assigned >= free) break;
                if (widths[i] < requirements.get(i)) { widths[i]++; assigned++; }
            }
        }
        for (int i = 0; i < widths.length; i++) {
            int desired = widths[i], bestStart = 0, bestWidth = 0;
            for (int start = 0; start < used.length;) {
                if (used[start]) { start++; continue; }
                int end = start;
                while (end < used.length && !used[end]) end++;
                int length = end - start;
                if (length >= desired && desired > 0) { bestStart = start; bestWidth = desired; break; }
                if (length > bestWidth) { bestStart = start; bestWidth = Math.min(length, desired); }
                start = end;
            }
            if (bestWidth < desired) congested = true; // Fragmentation: each UE gets one contiguous block.
            automatic.get(i).put(startKey, bestStart); automatic.get(i).put(widthKey, bestWidth);
            reserve(used, bestStart, bestWidth);
        }
        return congested;
    }

    private static int[] occupancy(List<ObjectNode> users, int total, String startKey, String widthKey, String fallbackStart, String fallbackWidth) {
        int[] counts = new int[total];
        for (ObjectNode ue : users) {
            int start = ue.path(startKey).asInt(ue.path(fallbackStart).asInt(0));
            int width = ue.path(widthKey).asInt(ue.path(fallbackWidth).asInt(0));
            if (start < 0 || width < 0 || (long) start + width > total) throw new IllegalArgumentException("UE RB 區間超出 Cell PRB 容量");
            for (int rb = start; rb < start + width; rb++) counts[rb]++;
        }
        return counts;
    }

    private static double effectivePrbs(int[] counts, int start, int width) {
        double result = 0;
        for (int rb = start; rb < start + width; rb++) result += 1.0 / counts[rb];
        return result;
    }

    private static double positive(double value) { return Double.isFinite(value) ? Math.max(0, value) : 0; }
    private static double round(double value) { return Math.round(value * 100) / 100.0; }
}
