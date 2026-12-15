package com.oran.twin.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.oran.twin.dto.Topology;
import com.oran.twin.entity.SavedScene;
import com.oran.twin.repository.SavedSceneRepository;
import com.oran.twin.repository.SimulationStateRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;

@Service
public class RadioRbPolicyService {
    private final SavedSceneRepository scenes;
    private final ObjectMapper mapper;
    private final String cellField;
    private final SimulationStateRepository states;
    public RadioRbPolicyService(SavedSceneRepository scenes, ObjectMapper mapper,
            SimulationStateRepository states,
            @Value("${radio-control.cell-id-field:pci}") String cellField) {
        this.scenes = scenes; this.mapper = mapper; this.cellField = cellField; this.states = states;
    }

    public JsonNode prepare(Long sceneId, String script) throws Exception {
        if (sceneId == null) throw new IllegalArgumentException("請選擇 Radio Control 目標場景");
        var pattern = java.util.regex.Pattern.compile("(?s)-d\\s*(?:\\\\\\s*)?'(\\{.*\\})'");
        var match = pattern.matcher(script);
        if (!match.find()) throw new IllegalArgumentException("無法從遠端腳本取得 send_ctrl JSON；未執行控制");
        JsonNode payload = mapper.readTree(match.group(1));
        return preparePayload(sceneId, payload, cellField);
    }

    public JsonNode preparePayload(Long sceneId, JsonNode payload) throws Exception {
        return preparePayload(sceneId, payload, "pci");
    }

    private JsonNode preparePayload(Long sceneId, JsonNode payload, String targetField) throws Exception {
        if (sceneId == null) throw new IllegalArgumentException("請選擇 Radio Control 目標場景");
        SavedScene scene = scenes.findByIdForUpdate(sceneId).orElseThrow(() -> new IllegalArgumentException("找不到目標場景"));
        var ran = java.util.regex.Pattern.compile("^gnb_(\\d{3})_(\\d{3})_([0-9a-fA-F]+)$").matcher(payload.path("ran_name").asText());
        if (!ran.matches()) throw new IllegalArgumentException("無法解析 ran_name");
        long gnbId = Long.parseLong(ran.group(3), 16);
        String mcc = ran.group(1), mnc = ran.group(2);
        JsonNode rus = mapper.readTree(scene.getRusJson());
        var rules = mapper.createArrayNode();
        JsonNode controls = payload.path("ctrl_msg");
        if (!controls.isArray() || controls.isEmpty()) throw new IllegalArgumentException("ctrl_msg 不可為空");
        for (JsonNode control : controls) {
            long cell = Long.parseLong(control.path("cell_id").asText());
            List<JsonNode> matches = new ArrayList<>();
            Map<String, String> matchedFields = new HashMap<>();
            for (JsonNode ru : rus) {
                String plmn = ru.path("plmn").asText();
                boolean samePlmn = plmn.length() >= 5 && plmn.substring(0, 3).equals(mcc)
                        && Integer.parseInt(plmn.substring(3)) == Integer.parseInt(mnc);
                String field = targetField;
                if ("auto".equals(field)) {
                    field = ru.path("cell_id").asLong(-1) == cell ? "cell_id" : "pci";
                }
                if (samePlmn && ru.path("gnb_id").asLong(-1) == gnbId && ru.path(field).asLong(-1) == cell) {
                    matches.add(ru);
                    matchedFields.put(ru.path("id").asText(), field);
                }
            }
            if (matches.size() != 1) throw new IllegalArgumentException("場景中找不到唯一匹配 RU：gNB=" + gnbId + ", " + cellField + "=" + cell);
            String ruId = matches.get(0).path("id").asText();
            Set<String> ids = new HashSet<>();
            JsonNode blocks = control.path("rb_content");
            if (!blocks.isArray() || blocks.isEmpty()) throw new IllegalArgumentException("rb_content 不可為空");
            for (JsonNode block : blocks) {
                int start = block.path("rb_start").asInt(-1), width = block.path("rb_width").asInt(-1);
                if (start < 0 || width <= 0 || (long) start + width > 273) throw new IllegalArgumentException("RB 區間超出目前 273 PRB 模型");
                JsonNode users = block.path("ue_ids");
                if (!users.isArray() || users.isEmpty()) throw new IllegalArgumentException("ue_ids 不可為空");
                for (JsonNode user : users) {
                    String id = user.path("ue_id").asText();
                    if (!id.matches("\\d+")) throw new IllegalArgumentException("無法對應 UE ID：" + id);
                    id = "UE" + Long.parseLong(id);
                    if (!ids.add(id)) throw new IllegalArgumentException("同一 RU 的 UE 重複分配");
                    ObjectNode rule = mapper.createObjectNode();
                    rule.put("ruId", ruId); rule.put("gnbId", gnbId); rule.put("cellField", matchedFields.get(ruId)); rule.put("cell", cell);
                    rule.put("plmn", matches.get(0).path("plmn").asText());
                    rule.put("ueId", id); rule.put("rbStart", start); rule.put("rbWidth", width);
                    rule.put("source", "Radio Control"); rule.put("controlledAt", java.time.Instant.now().toString());
                    rules.add(rule);
                }
            }
        }
        ObjectNode policy = mapper.createObjectNode(); policy.set("rules", rules);
        return policy;
    }

    /** Replace only this request's RU rules; retain successful controls on other RUs. */
    @Transactional(rollbackFor = Exception.class)
    public void activateTarget(Long sceneId, JsonNode policy) throws Exception {
        SavedScene scene = scenes.findByIdForUpdate(sceneId).orElseThrow();
        var merged = mapper.createObjectNode(); var rules = merged.putArray("rules");
        Set<String> targets = new HashSet<>();
        for (var rule : policy.path("rules")) targets.add(rule.path("ruId").asText());
        if (scene.getRadioControlJson() != null && !scene.getRadioControlJson().isBlank()) {
            for (var rule : mapper.readTree(scene.getRadioControlJson()).path("rules"))
                if (!targets.contains(rule.path("ruId").asText())) rules.add(rule.deepCopy());
        }
        for (var rule : policy.path("rules")) {
            var copy = (ObjectNode) rule.deepCopy();
            if (!copy.has("source")) copy.put("source", "Radio Control");
            if (!copy.has("controlledAt")) copy.put("controlledAt", java.time.Instant.now().toString());
            rules.add(copy);
        }
        activate(sceneId, merged);
    }

    @Transactional(rollbackFor = Exception.class)
    public void activate(Long sceneId, JsonNode policy) throws Exception {
        SavedScene scene = scenes.findByIdForUpdate(sceneId).orElseThrow();
        scene.setRadioControlJson(policy == null ? null : mapper.writeValueAsString(policy));
        var state = states.findBySceneId(sceneId).orElse(null);
        if (state != null) {
            JsonNode root = mapper.readTree(state.getSimulationJson());
            Map<String,double[]> delivered=new HashMap<>();
            for(JsonNode ue:root.path("ues")) if(ue.has("pmTraffic")) delivered.put(ue.path("id").asText(),
                    new double[]{ue.path("dlThroughput").asDouble(),ue.path("ulThroughput").asDouble()});
            applyRuntime(root, scene);
            new UeThroughputService(mapper).applyRuntime(root);
            // Control changes capacity now; delivered packets change on the next PM tick.
            for(JsonNode ue:root.path("ues")) if(ue instanceof ObjectNode row && delivered.containsKey(row.path("id").asText())) {
                row.set("dlScheduledMbps",row.get("dlThroughput"));row.set("ulScheduledMbps",row.get("ulThroughput"));
                double[] actual=delivered.get(row.path("id").asText());row.put("dlThroughput",actual[0]);row.put("ulThroughput",actual[1]);
            }
            state.setSimulationJson(mapper.writeValueAsString(root));
            state.setUpdatedAt(java.time.LocalDateTime.now());
            if (root.path("ues").isArray()) scene.setUesJson(mapper.writeValueAsString(root.path("ues")));
            states.save(state);
        }
        scenes.save(scene);
    }

    @Transactional
    public void resetForSimulation(Long sceneId) throws Exception {
        // The same scene lock serializes reset, deployment and runtime writes.
        activate(sceneId, null);
    }

    public void applyRuntime(JsonNode root, SavedScene scene) throws Exception {
        clearControl(root, false);
        if (scene.getRadioControlJson() == null || scene.getRadioControlJson().isBlank()) return;
        apply(root, mapper.readTree(scene.getRadioControlJson()), 273, false);
    }

    @Transactional(readOnly = true)
    public void applyTopology(Topology topology, int nPrb) throws Exception {
        SavedScene scene = topology.getSceneId() != null ? scenes.findById(topology.getSceneId()).orElse(null)
                : scenes.findByName(topology.getSceneName()).orElse(null);
        ObjectNode tree = mapper.valueToTree(topology);
        clearControl(tree, true);
        if (scene != null && scene.getRadioControlJson() != null && !scene.getRadioControlJson().isBlank()) {
            apply(tree, mapper.readTree(scene.getRadioControlJson()), nPrb, true);
        }
        Topology updated = mapper.treeToValue(tree, Topology.class);
        topology.setUeList(updated.getUeList());
        topology.setRadioControlReservations(updated.getRadioControlReservations());
    }

    private void clearControl(JsonNode root, boolean api) {
        ((ObjectNode) root).remove("radio_control_reservations");
        for (JsonNode ue : root.path(api ? "ue_list" : "ues")) {
            if (ue instanceof ObjectNode row) {
                row.remove("rb_controlled"); row.remove("rbControlled");
            }
        }
    }

    private void apply(JsonNode root, JsonNode policy, int nPrb, boolean api) {
        JsonNode rus = root.path(api ? "ru_list" : "rus"), ues = root.path(api ? "ue_list" : "ues");
        var reservations = mapper.createArrayNode();
        ((ObjectNode) root).set("radio_control_reservations", reservations);
        for (JsonNode rule : policy.path("rules")) {
            boolean matched = false;
            for (JsonNode ru : rus) {
                String id = ru.path(api ? "ru_id" : "id").asText();
                if (id.equals(rule.path("ruId").asText()) && ru.path("gnb_id").asLong(-1) == rule.path("gnbId").asLong()
                        && ru.path(rule.path("cellField").asText()).asLong(-1) == rule.path("cell").asLong()
                        && ru.path("plmn").asText().equals(rule.path("plmn").asText())) matched = true;
            }
            if (!matched) continue;
            int start = rule.path("rbStart").asInt(), width = rule.path("rbWidth").asInt();
            int capacity = nPrb;
            for (var ru : rus) if (ru.path(api ? "ru_id" : "id").asText().equals(rule.path("ruId").asText()))
                capacity = ImRbControlService.capacity(ru, root.path(api ? "meta" : "scene"));
            if (api) capacity = Math.min(capacity, nPrb);
            int ulStart = rule.path("rbStartUl").asInt(start), ulWidth = rule.path("rbWidthUl").asInt(width);
            if (start < 0 || width < 0 || (long)start + width > capacity || ulStart < 0 || ulWidth < 0 || (long)ulStart + ulWidth > capacity) throw new IllegalArgumentException("已下發 RB 超出目前場景 PRB 容量；請檢查頻寬設定");
            ObjectNode reservation = mapper.createObjectNode();
            reservation.put("ruId", rule.path("ruId").asText());
            reservation.put("rbStart", start); reservation.put("rbWidth", width);
            reservation.put("rbStartUl", ulStart); reservation.put("rbWidthUl", ulWidth);
            reservation.put("source", rule.path("source").asText("Radio Control"));
            reservation.put("controlledAt", rule.path("controlledAt").asText());
            reservations.add(reservation);
            for (JsonNode ue : ues) {
                if (!(ue instanceof ObjectNode row)) continue;
                if (!row.path(api ? "ue_id" : "id").asText().equals(rule.path("ueId").asText())
                        || !row.path(api ? "serving_ru_id" : "servingRuId").asText().equals(rule.path("ruId").asText())) continue;
                row.put(api ? "rb_controlled" : "rbControlled", true);
                row.put(api ? "rb_start_ul" : "rbStartUl", ulStart);
                row.put(api ? "rb_width_ul" : "rbWidthUl", ulWidth);
                row.put(api ? "rb_start" : "rbStart", start);
                row.put(api ? "rb_width" : "rbWidth", width);
                row.put(api ? "rb_util_dl" : "rbUtilDl", Math.round(width * 10000.0 / nPrb) / 100.0);
            }
        }
    }
}
