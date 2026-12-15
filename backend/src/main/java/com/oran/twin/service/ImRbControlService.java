package com.oran.twin.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.oran.twin.entity.SimulationState;
import com.oran.twin.repository.SavedSceneRepository;
import com.oran.twin.repository.SimulationStateRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import java.util.*;

/** IM is a control operation, never a PM tick or a client snapshot replacement. */
@Service
@RequiredArgsConstructor
public class ImRbControlService {
    private final SavedSceneRepository scenes;
    private final SimulationStateRepository states;
    private final RadioRbPolicyService policies;
    private final ObjectMapper mapper;

    @Transactional(rollbackFor = Exception.class)
    public SimulationState update(Long sceneId, JsonNode request) throws Exception {
        JsonNode data = request.has("data") ? request.path("data") : request;
        if (!data.isObject() || !data.path("ues").isArray() || data.path("ues").isEmpty())
            throw new IllegalArgumentException("IM control requires a nonempty ues array");
        var scene = scenes.findByIdForUpdate(sceneId).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,"Scene not found"));
        var state = states.findBySceneId(sceneId).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND,"Start a simulation first"));
        JsonNode current = mapper.readTree(state.getSimulationJson());
        Map<String,JsonNode> users = new HashMap<>(), rus = new HashMap<>();
        for (var ue:current.path("ues")) users.put(ue.path("id").asText(),ue);
        for (var ru:current.path("rus")) rus.put(ru.path("id").asText(),ru);
        var policy = mapper.createObjectNode(); var rules = policy.putArray("rules");
        Set<String> seen = new HashSet<>();
        for (var ue:data.path("ues")) {
            String id = ue.path("id").asText();
            if (!seen.add(id)) throw new IllegalArgumentException("Duplicate UE: " + id);
            JsonNode live = users.get(id);
            if (live == null) throw new IllegalArgumentException("Unknown UE: " + id);
            String ruId = live.path("servingRuId").asText();
            if (ue.has("servingRuId") && !ruId.equals(ue.path("servingRuId").asText()))
                throw new ResponseStatusException(HttpStatus.CONFLICT,"UE serving RU changed; fetch current data: " + id);
            JsonNode ru = rus.get(ruId);
            if (ru == null) throw new IllegalArgumentException("UE has no serving RU: " + id);
            if (!ue.has("rbStart") && !ue.has("rbWidth") && !ue.has("rbStartUl") && !ue.has("rbWidthUl")) continue;
            int capacity = capacity(ru,current.path("scene"));
            int start = integer(ue,"rbStart"), width = integer(ue,"rbWidth");
            validate(start,width,capacity);
            int ulStart = ue.has("rbStartUl") ? integer(ue,"rbStartUl") : start;
            int ulWidth = ue.has("rbWidthUl") ? integer(ue,"rbWidthUl") : width;
            validate(ulStart,ulWidth,capacity);
            var rule = rules.addObject();
            rule.put("ruId",ruId);rule.put("ueId",id);rule.put("gnbId",ru.path("gnb_id").asLong());
            rule.put("cellField","pci");rule.set("cell",ru.path("pci"));rule.put("plmn",ru.path("plmn").asText());
            rule.put("rbStart",start);rule.put("rbWidth",width);rule.put("rbStartUl",ulStart);rule.put("rbWidthUl",ulWidth);
            rule.put("source","IM");rule.put("controlledAt",java.time.Instant.now().toString());
        }
        if (rules.isEmpty()) throw new IllegalArgumentException("No RB control fields supplied");
        policies.activateTarget(sceneId,policy);
        return states.findBySceneId(sceneId).orElseThrow();
    }
    private int integer(JsonNode node,String key) {
        JsonNode value=node.path(key);
        if (!value.isIntegralNumber() || !value.canConvertToInt()) throw new IllegalArgumentException(key + " must be an integer");
        return value.intValue();
    }
    private void validate(int start,int width,int capacity) {
        if (start<0 || width<0 || (long)start+width>capacity) throw new IllegalArgumentException("RB interval exceeds cell capacity " + capacity);
    }
    static int capacity(JsonNode ru,JsonNode scene) {
        int bw=ru.path("bandwidth_mhz").asInt((int)RadioFrequency.parseMhz(scene.path("bandwidth").asText("100 MHz")));
        int scs=ru.path("scs_khz").asInt(scene.path("scs_khz").asInt(30));
        int count=SimulatorService.configuredPrbCount(bw,scs,RadioFrequency.parseMhz(ru.path("frequency").asText(scene.path("freq").asText("4850 MHz")))>=24250);
        if(count<=0) throw new IllegalArgumentException("Unsupported bandwidth/SCS");
        return count;
    }
}
