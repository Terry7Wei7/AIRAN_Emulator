package com.oran.twin.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.oran.twin.entity.SavedScene;
import com.oran.twin.repository.SavedSceneRepository;
import com.oran.twin.repository.SimulationStateRepository;
import org.junit.jupiter.api.Test;
import java.util.Optional;
import static org.mockito.Mockito.*;
import static org.junit.jupiter.api.Assertions.*;

class RadioRbPolicyServiceTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private final SavedSceneRepository scenes = mock(SavedSceneRepository.class);
    private final SimulationStateRepository states = mock(SimulationStateRepository.class);
    private final RadioRbPolicyService service = new RadioRbPolicyService(scenes, mapper, states, "pci");
    private static final String RUS = """
        [{"id":"RU1","gnb_id":510,"pci":511,"cell_id":1,"plmn":"99966"}]
        """;
    private static final String SCRIPT = """
        curl -X POST "http://host:9080/api/v1/send_ctrl" -d \
        '{"ran_name":"gnb_999_066_0001fe","ran_func_id":55,"ctrl_msg":[
        {"cell_id":"511","rb_content":[
        {"rb_start":0,"rb_width":110,"ue_ids":[{"ue_id":"1"},{"ue_id":"2"}]},
        {"rb_start":110,"rb_width":97,"ue_ids":[{"ue_id":"3"}]}]}]}'
        """;

    private SavedScene scene() throws Exception {
        var scene = new SavedScene(); scene.setId(18L); scene.setRusJson(RUS);
        when(scenes.findByIdForUpdate(18L)).thenReturn(Optional.of(scene));
        return scene;
    }

    @Test void readsActualScriptAndRetainsSharedRbGroups() throws Exception {
        var scene = scene();
        var policy = service.prepare(18L, SCRIPT);
        scene.setRadioControlJson(mapper.writeValueAsString(policy));
        var data = mapper.readTree("{\"rus\":" + RUS + ",\"ues\":[{\"id\":\"UE1\",\"servingRuId\":\"RU1\",\"rbStart\":30,\"rbWidth\":20},"
                + "{\"id\":\"UE2\",\"servingRuId\":\"RU1\"},{\"id\":\"UE3\",\"servingRuId\":\"RU1\"}]}");
        service.applyRuntime(data, scene);
        assertEquals(0, data.path("ues").get(0).path("rbStart").asInt());
        assertEquals(110, data.path("ues").get(0).path("rbWidth").asInt());
        assertEquals(110, data.path("ues").get(1).path("rbWidth").asInt());
        assertEquals(110, data.path("ues").get(2).path("rbStart").asInt());
        assertEquals(97, data.path("ues").get(2).path("rbWidth").asInt());
        // A stale tick cannot overwrite a persisted policy, even with a new service instance.
        ((com.fasterxml.jackson.databind.node.ObjectNode)data.path("ues").get(0)).put("rbWidth", 1);
        new RadioRbPolicyService(scenes, mapper, states, "pci").applyRuntime(data, scene);
        assertEquals(110, data.path("ues").get(0).path("rbWidth").asInt());
    }

    @Test void replacingOneRuRetainsOtherRuReservations() throws Exception {
        var scene = scene();
        scene.setRadioControlJson("{\"rules\":[{\"ruId\":\"RU2\",\"ueId\":\"UE8\"},{\"ruId\":\"RU1\",\"ueId\":\"UE9\"}]}");
        var policy=service.prepare(18L,SCRIPT);
        service.activateTarget(18L,policy);
        var rules=mapper.readTree(scene.getRadioControlJson()).path("rules");
        assertEquals(4,rules.size());
        assertEquals("RU2",rules.get(0).path("ruId").asText());
        for (var rule:rules) assertNotEquals("UE9",rule.path("ueId").asText());
    }

    @Test void restartingClearsOldReservationsAndRedeploymentProtectsRbAgain() throws Exception {
        var scene = scene();
        var policy = service.prepare(18L, SCRIPT);
        scene.setRadioControlJson(mapper.writeValueAsString(policy));
        var state = new com.oran.twin.entity.SimulationState();
        state.setSceneId(18L);
        state.setSimulationJson("{\"rus\":" + RUS + ",\"ues\":[{\"id\":\"UE1\",\"servingRuId\":\"RU1\",\"rbControlled\":true,\"rbStart\":0,\"rbWidth\":110}],\"radio_control_reservations\":[{\"ruId\":\"RU1\",\"rbStart\":0,\"rbWidth\":110}]}");
        when(states.findBySceneId(18L)).thenReturn(Optional.of(state));
        service.resetForSimulation(18L);
        assertNull(scene.getRadioControlJson());
        var cleared = mapper.readTree(state.getSimulationJson());
        assertFalse(cleared.has("radio_control_reservations"));
        assertFalse(cleared.path("ues").get(0).path("rbControlled").asBoolean());
        assertNotEquals(110, cleared.path("ues").get(0).path("rbWidth").asInt());
        service.activate(18L, policy);
        var controlled = mapper.readTree(state.getSimulationJson());
        assertEquals(110, controlled.path("ues").get(0).path("rbWidth").asInt());
        ((com.fasterxml.jackson.databind.node.ObjectNode)controlled.path("ues").get(0)).put("rbWidth", 1);
        service.applyRuntime(controlled, scene);
        assertEquals(110, controlled.path("ues").get(0).path("rbWidth").asInt());
        verify(scenes, times(3)).findByIdForUpdate(18L);
        verify(scenes, never()).findByIdForUpdate(19L);
    }

    @Test void resolvesUniquePciOrCellIdentityAndAcceptsShellLineContinuation() throws Exception {
        scene();
        var auto = new RadioRbPolicyService(scenes, mapper, states, "auto");
        var policy = auto.prepare(18L, SCRIPT.replace("-d ", "-d " + '\\' + "\n"));
        assertEquals("pci", policy.path("rules").get(0).path("cellField").asText());
        assertEquals(3, policy.path("rules").size());
    }

    @Test void rejectsUnmatchedSceneBeforeRemoteExecutionAndDoesNotAffectAnotherRu() throws Exception {
        var scene = scene();
        var policy = service.prepare(18L, SCRIPT);
        scene.setRadioControlJson(mapper.writeValueAsString(policy));
        var data = mapper.readTree("{\"rus\":" + RUS + ",\"ues\":[{\"id\":\"UE1\",\"servingRuId\":\"RU2\",\"rbWidth\":22}]}");
        service.applyRuntime(data, scene);
        assertEquals(22, data.path("ues").get(0).path("rbWidth").asInt());
        scene.setRusJson(RUS.replace("510", "520"));
        assertThrows(IllegalArgumentException.class, () -> service.prepare(18L, SCRIPT));
    }

    @Test void simulatorResponseAlsoRetainsControlValues() throws Exception {
        var scene = scene(); scene.setRadioControlJson(mapper.writeValueAsString(service.prepare(18L, SCRIPT)));
        when(scenes.findById(18L)).thenReturn(Optional.of(scene));
        var topology = mapper.readValue("""
            {"scene_id":18,"ru_list":[{"ru_id":"RU1","gnb_id":510,"pci":511,"plmn":"99966"}],
            "ue_list":[{"ue_id":"UE3","serving_ru_id":"RU1","rb_start":20,"rb_width":20}]}
            """, com.oran.twin.dto.Topology.class);
        service.applyTopology(topology, 273);
        assertEquals(110, topology.getUeList().get(0).getRbStart());
        assertEquals(97, topology.getUeList().get(0).getRbWidth());
        assertThrows(IllegalArgumentException.class, () -> service.applyTopology(topology, 51));
    }

    @Test void radioControlDoesNotInventDeliveredPacketsBetweenPmTicks() throws Exception {
        scene();var state=new com.oran.twin.entity.SimulationState();state.setSceneId(18L);
        state.setSimulationJson("{\"rus\":"+RUS+",\"ues\":[{\"id\":\"UE1\",\"servingRuId\":\"RU1\",\"calculatedSinr\":20,\"dl_demand\":100,\"ul_demand\":20,\"dlThroughput\":1,\"ulThroughput\":0,\"pmTraffic\":{}}]}");
        when(states.findBySceneId(18L)).thenReturn(Optional.of(state));
        service.activate(18L,service.prepare(18L,SCRIPT));
        var ue=mapper.readTree(state.getSimulationJson()).path("ues").get(0);
        assertEquals(1,ue.path("dlThroughput").asDouble());assertEquals(0,ue.path("ulThroughput").asDouble());
        assertEquals(110,ue.path("rbWidth").asInt());assertTrue(ue.path("dlScheduledMbps").asDouble()>1);
    }
}
