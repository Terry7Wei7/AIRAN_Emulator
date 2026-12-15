package com.oran.twin.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.oran.twin.dto.RadioControlConfig;
import com.oran.twin.entity.SavedScene;
import com.oran.twin.repository.SavedSceneRepository;
import com.oran.twin.repository.SimulationStateRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;

@Service
@RequiredArgsConstructor
public class RadioControlConfigService {
    private final SavedSceneRepository scenes;
    private final SimulationStateRepository states;
    private final ObjectMapper mapper;
    private static void require(boolean condition, String message) {
        if (!condition) throw new IllegalArgumentException(message);
    }
    private SavedScene scene(Long id, boolean lock) {
        require(id != null, "請選擇場景");
        return (lock ? scenes.findByIdForUpdate(id) : scenes.findById(id))
                .orElseThrow(() -> new IllegalArgumentException("找不到目標場景"));
    }
    private JsonNode runtime(Long id) throws Exception {
        var state = states.findBySceneId(id).orElse(null);
        require(state != null, "請先開始情境模擬，取得目前 serving UE 資料");
        return mapper.readTree(state.getSimulationJson());
    }
    private int capacity(JsonNode ru, JsonNode defaults) {
        int scs = ru.path("scs_khz").asInt(defaults.path("scs_khz").asInt(30));
        String frequency = ru.path("frequency").asText(ru.path("Frequency").asText(defaults.path("freq").asText("4850 MHz")));
        String bandwidth = defaults.path("bandwidth").asText("100 MHz").replaceAll("[^0-9.]", "");
        double bw = ru.path("bandwidth_mhz").asDouble(Double.parseDouble(bandwidth));
        return SimulatorService.configuredPrbCount((int)bw, scs, RadioFrequency.parseMhz(frequency) >= 24250);
    }
    @Transactional(readOnly = true)
    public Map<String,Object> targets(Long id) throws Exception {
        var scene = scene(id, false);
        var state = states.findBySceneId(id).orElse(null);
        JsonNode data = state == null ? mapper.createObjectNode() : mapper.readTree(state.getSimulationJson());
        JsonNode defaults = data.path("scene");
        var rus = mapper.createArrayNode();
        for (var ru : mapper.readTree(scene.getRusJson())) {
            var row = (ObjectNode)ru.deepCopy(); row.put("prbCapacity",capacity(ru,defaults)); rus.add(row);
        }
        return Map.of("rus", rus, "ues", data.path("ues").isArray() ? data.path("ues") : mapper.createArrayNode(),
                "tick", state == null ? -1 : state.getTick(), "hasRuntime", state != null,
                "runId", data.path("pm_run_id").asText(""));
    }
    @Transactional(noRollbackFor = IllegalArgumentException.class)
    public JsonNode build(Long sceneId, RadioControlConfig config) throws Exception {
        return build(sceneId, config, null);
    }

    @Transactional(noRollbackFor = IllegalArgumentException.class)
    public JsonNode build(Long sceneId, RadioControlConfig config, String expectedRunId) throws Exception {
        require(config != null, "請設定 Radio Control 目標及 RB 區塊");
        var scene = scene(sceneId, true);
        var data = runtime(sceneId);
        require(expectedRunId == null || expectedRunId.equals(data.path("pm_run_id").asText()),
                "場景已切換至其他輪次，請回即時總覽重新選擇 RU");
        var matches = new ArrayList<JsonNode>();
        for (var ru : mapper.readTree(scene.getRusJson())) {
            if (ru.path("id").asText().equals(config.ruId()) && config.gnbId() != null
                    && ru.path("gnb_id").asLong(-1) == config.gnbId()) matches.add(ru);
        }
        require(matches.size() == 1, "選擇的 gNB／RU 不屬於目前場景");
        var ru = matches.get(0);
        require(ru.path("enabled").asBoolean(true), "目標 RU 已關閉");
        require(capacity(ru, data.path("scene")) == 273, "第一版 Radio Control 僅支援 273 PRB（FR1 100 MHz／30 kHz）配置");
        String plmn = ru.path("plmn").asText();
        require(plmn.matches("[0-9]{5,6}"), "RU 的 PLMN 必須為 5 或 6 位數字");
        long gnb = config.gnbId();
        require(gnb >= 0 && gnb <= 0xffffffffL, "gNB ID 超出支援範圍");
        require(ru.path("pci").canConvertToInt() && ru.path("pci").asInt() >= 0 && ru.path("pci").asInt() <= 1007, "RU 缺少有效 PCI");
        // Confirm the live inventory still agrees with the saved scene used to build the target.
        boolean liveRu = false;
        for (var current : data.path("rus")) if (current.path("id").asText().equals(config.ruId())
                && current.path("gnb_id").asLong(-1) == gnb && current.path("pci").asInt(-1) == ru.path("pci").asInt()
                && current.path("plmn").asText().equals(plmn) && current.path("enabled").asBoolean(true)) liveRu = true;
        require(liveRu, "目前模擬的 RU 與場景設定不一致，請重新開始模擬");
        int edge = config.ueRatioEdge() == null ? 6 : config.ueRatioEdge();
        int center = config.ueRatioCenter() == null ? 2 : config.ueRatioCenter();
        require(edge >= 0 && edge <= 100 && center >= 0 && center <= 100 && edge + center > 0, "UE 比例必須為 0～100，且不可同時為 0");
        require(config.blocks() != null && !config.blocks().isEmpty() && config.blocks().size() <= 273, "請設定 1～273 個 RB 區塊");
        ObjectNode payload = mapper.createObjectNode();
        payload.put("ran_name", String.format("gnb_%s_%03d_%06x", plmn.substring(0,3), Integer.parseInt(plmn.substring(3)), gnb));
        payload.put("ran_func_id",55);
        var control = payload.putArray("ctrl_msg").addObject();
        control.put("cell_id", ru.path("pci").asText()); control.put("ue_ratio_edge",edge); control.put("ue_ratio_center",center);
        var blocks = control.putArray("rb_content");
        boolean[] occupied = new boolean[273]; Set<String> used = new HashSet<>();
        for (var block : config.blocks()) {
            require(block != null && block.rbStart() != null && block.rbWidth() != null, "RB Start／Width 必須為整數");
            int start = block.rbStart(), width = block.rbWidth();
            require(start >= 0 && width > 0 && (long)start + width <= 273, "RB 區間必須落在 0～272，Width 大於 0");
            for (int i=start;i<start+width;i++) { require(!occupied[i], "不同 RB 區塊不可重疊"); occupied[i]=true; }
            require(block.interfered() != null && (block.interfered() == 0 || block.interfered() == 1), "干擾標記必須為 0 或 1");
            require(block.ueIds() != null && !block.ueIds().isEmpty() && block.ueIds().size() <= 512, "每個區塊至少選擇一個 UE");
            var target = blocks.addObject(); target.put("interfered",block.interfered()); target.put("rb_start",start); target.put("rb_width",width);
            var users = target.putArray("ue_ids");
            for (String id : block.ueIds()) {
                require(id != null && id.matches("UE[1-9][0-9]{0,8}"), "不支援的 UE ID");
                require(used.add(id), "同一個 UE 不可重複配置到不同區塊");
                int count = 0;
                for (var ue : data.path("ues")) if (ue.path("id").asText().equals(id)
                        && ue.path("servingRuId").asText().equals(config.ruId()) && ue.path("active").asBoolean(true)) count++;
                require(count == 1, id + " 已離場或換手，請重新整理 UE 清單後下發");
                var user = users.addObject(); user.put("ue_id",id.substring(2)); user.put("interference_factor",0); user.put("throughput",0);
            }
        }
        return payload;
    }
}
