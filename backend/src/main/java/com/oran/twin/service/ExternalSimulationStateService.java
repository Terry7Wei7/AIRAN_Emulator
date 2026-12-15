package com.oran.twin.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.oran.twin.entity.SimulationState;
import com.oran.twin.repository.SavedSceneRepository;
import com.oran.twin.repository.SimulationStateRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import java.time.LocalDateTime;
import java.util.*;

/** External updates change the latest snapshot, never the immutable PM journal or scheduler policy. */
@Service
@RequiredArgsConstructor
public class ExternalSimulationStateService {
    private final SavedSceneRepository scenes;
    private final SimulationStateRepository states;
    private final ObjectMapper mapper;
    private static final Set<String> PROTECTED = Set.of("pm_run_id", "tick", "external_update", "radio_control_reservations");

    @Transactional
    public SimulationState update(Long sceneId, JsonNode patch) throws Exception {
        if (patch == null || !patch.isObject() || patch.isEmpty())
            throw new IllegalArgumentException("External runtime data must be a nonempty JSON object");
        var scene = scenes.findByIdForUpdate(sceneId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Saved scene not found"));
        var state = states.findBySceneId(sceneId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No runtime snapshot; start a simulation first"));
        JsonNode parsed = mapper.readTree(state.getSimulationJson());
        if (!(parsed instanceof ObjectNode root)) throw new IllegalStateException("Stored runtime is not an object");
        boolean changed = false;
        for (var fields = patch.fields(); fields.hasNext();) {
            var field = fields.next(); String key = field.getKey(); JsonNode value = field.getValue();
            if (PROTECTED.contains(key)) continue;
            if (key.equals("ues") || key.equals("rus")) mergeRows(root, key, value);
            else if (key.equals("pm")) {
                if (!value.isObject()) throw new IllegalArgumentException("pm must be an object");
                ObjectNode pm = root.path("pm") instanceof ObjectNode current ? current : root.putObject("pm");
                for (var items = value.fields(); items.hasNext();) {
                    var item = items.next();
                    // The execution identity, tick and events belong to the PM journal writer.
                    if (!Set.of("runId", "tick", "events").contains(item.getKey())) mergeField(pm, item.getKey(), item.getValue());
                }
            } else mergeField(root, key, value);
            changed = true;
        }
        if (!changed) throw new IllegalArgumentException("No editable runtime fields supplied");
        validateUes(root);
        var now = LocalDateTime.now();
        root.putObject("external_update").put("mode", "snapshot").put("updatedAt", now.toString());
        state.setSimulationJson(mapper.writeValueAsString(root));
        state.setUpdatedAt(now);
        if (patch.has("ues")) {
            scene.setUesJson(mapper.writeValueAsString(root.path("ues")));
            scenes.save(scene);
        }
        return states.save(state);
    }

    private static void mergeField(ObjectNode target, String key, JsonNode value) {
        if (value.isObject() && target.path(key) instanceof ObjectNode current) {
            value.fields().forEachRemaining(field -> mergeField(current, field.getKey(), field.getValue()));
        } else target.set(key, value.deepCopy());
    }

    private static void mergeRows(ObjectNode root, String key, JsonNode patch) {
        if (!patch.isArray() || !root.path(key).isArray()) throw new IllegalArgumentException(key + " must be an array of existing objects with id");
        Map<String, ObjectNode> existing = new HashMap<>();
        for (JsonNode row : root.path(key)) if (row instanceof ObjectNode object) existing.put(row.path("id").asText(), object);
        Set<String> seen = new HashSet<>();
        for (JsonNode row : patch) {
            if (!row.isObject() || !row.path("id").isTextual() || row.path("id").asText().isBlank())
                throw new IllegalArgumentException(key + " entries require a string id");
            String id = row.path("id").asText();
            if (!seen.add(id)) throw new IllegalArgumentException("Duplicate " + key + " id: " + id);
            ObjectNode current = existing.get(id);
            if (current == null) throw new IllegalArgumentException("Unknown " + key + " id: " + id + "; reload the latest snapshot");
            row.fields().forEachRemaining(field -> { if (!field.getKey().equals("id")) mergeField(current, field.getKey(), field.getValue()); });
        }
    }

    private static void validateUes(ObjectNode root) {
        Map<String, JsonNode> rus = new HashMap<>();
        root.path("rus").forEach(ru -> rus.put(ru.path("id").asText(), ru));
        for (JsonNode ue : root.path("ues")) {
            for (String key : List.of("dlThroughput", "ulThroughput", "dl_demand", "ul_demand")) {
                JsonNode n = ue.get(key);
                if (n != null && (!n.isNumber() || !Double.isFinite(n.asDouble()) || n.asDouble() < 0))
                    throw new IllegalArgumentException(key + " must be a finite nonnegative number");
            }
            String ruId = ue.path("servingRuId").asText("");
            if (ruId.isEmpty()) continue;
            JsonNode ru = rus.get(ruId);
            if (ru == null) throw new IllegalArgumentException("Unknown servingRuId: " + ruId);
            JsonNode defaults = root.path("scene");
            double bw = ru.path("bandwidth_mhz").asDouble(Double.parseDouble(defaults.path("bandwidth").asText("100 MHz").replaceAll("[^0-9.]", "")));
            int scs = ru.path("scs_khz").asInt(defaults.path("scs_khz").asInt(30));
            double frequency = RadioFrequency.parseMhz(ru.path("frequency").asText(defaults.path("freq").asText("4850 MHz")));
            int capacity = SimulatorService.configuredPrbCount((int) bw, scs, frequency >= 24250);
            if (capacity <= 0) throw new IllegalArgumentException("Unsupported PRB capacity");
            for (String[] keys : List.of(new String[]{"rbStart", "rbWidth"}, new String[]{"rbStartUl", "rbWidthUl"})) {
                JsonNode start = ue.get(keys[0]), width = ue.get(keys[1]);
                if (start == null && width == null) continue;
                if (start == null || width == null || !start.isIntegralNumber() || !width.isIntegralNumber()
                        || !start.canConvertToInt() || !width.canConvertToInt() || start.asInt() < 0 || width.asInt() < 0
                        || (long) start.asInt() + width.asInt() > capacity)
                    throw new IllegalArgumentException(ue.path("id").asText() + " " + keys[0] + "/" + keys[1] + " must fit 0.." + (capacity - 1));
            }
        }
    }
}
