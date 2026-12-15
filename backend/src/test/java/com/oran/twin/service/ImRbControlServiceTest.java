package com.oran.twin.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.oran.twin.entity.*;
import com.oran.twin.repository.*;
import com.oran.twin.controller.SimulationStateController;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.http.MediaType;
import java.util.Optional;
import static org.mockito.Mockito.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class ImRbControlServiceTest {
    final ObjectMapper mapper=new ObjectMapper();
    final SavedSceneRepository scenes=mock(SavedSceneRepository.class);
    final SimulationStateRepository states=mock(SimulationStateRepository.class);
    final RadioRbPolicyService policy=new RadioRbPolicyService(scenes,mapper,states,"pci");
    final ImRbControlService im=new ImRbControlService(scenes,states,policy,mapper);
    SavedScene scene;SimulationState state;
    void seed() throws Exception {
        scene=new SavedScene();scene.setId(18L);
        state=new SimulationState();state.setSceneId(18L);state.setTick(167);
        state.setSimulationJson("""
            {"scene":{"name":"original"},"pm_run_id":"stopped-run","pm":{"tick":167,"events":[],"summary":{"keep":1}},
             "rus":[{"id":"RU1","gnb_id":510,"pci":511,"plmn":"99966"},{"id":"RU2","gnb_id":510,"pci":512,"plmn":"99966"}],
             "ues":[{"id":"UE1","x":16,"servingRuId":"RU1","dl_demand":1000,"ul_demand":1000,"calculatedSinr":10},
                    {"id":"UE2","servingRuId":"RU1","dl_demand":1000,"ul_demand":1000,"calculatedSinr":10},
                    {"id":"UE3","servingRuId":"RU2","dl_demand":1000,"calculatedSinr":10}]}
            """);
        when(scenes.findByIdForUpdate(18L)).thenReturn(Optional.of(scene));
        when(states.findBySceneId(18L)).thenReturn(Optional.of(state));
    }
    @Test void oldUrlAcceptsStoppedRunButOnlyUsesRbAndRetainsPolicyAcrossTicks() throws Exception {
        seed();var writer=mock(SimulationStateService.class);var journal=mock(PmJournalService.class);
        var mvc=MockMvcBuilders.standaloneSetup(new SimulationStateController(writer,journal,mock(ExternalSimulationStateService.class),im)).build();
        mvc.perform(put("/api/simulation-state/18").contentType(MediaType.APPLICATION_JSON).content("""
            {"tick":167,"data":{"pm_run_id":"stopped-run","scene":{"name":"stale"},"pm":{"tick":999},"ues":[
             {"id":"UE1","x":999,"calculatedSinr":-20,"dlThroughput":999,"servingRuId":"RU1","rbStart":50,"rbWidth":100},
             {"id":"UE2","rbStart":50,"rbWidth":100}]}}
            """)).andExpect(status().isOk()).andExpect(jsonPath("$.tick").value(167));
        verifyNoInteractions(writer,journal);
        var root=mapper.readTree(state.getSimulationJson());
        assertEquals(16,root.path("ues").get(0).path("x").asInt());
        assertEquals(10,root.path("ues").get(0).path("calculatedSinr").asInt());
        assertEquals("original",root.path("scene").path("name").asText());
        assertEquals(167,root.path("pm").path("tick").asInt());
        assertEquals(3,root.path("ues").size());
        assertEquals(100,root.path("ues").get(1).path("rbWidth").asInt());
        var rules=mapper.readTree(scene.getRadioControlJson()).path("rules");
        assertEquals("IM",rules.get(0).path("source").asText());assertTrue(rules.get(0).hasNonNull("controlledAt"));
        ((ObjectNode)root.path("ues").get(0)).put("rbWidth",1);
        policy.applyRuntime(root,scene);new UeThroughputService(mapper).applyRuntime(root);
        assertEquals(100,root.path("ues").get(0).path("rbWidth").asInt());
        assertEquals(root.path("ues").get(0).path("dlThroughput"),root.path("ues").get(1).path("dlThroughput"));
    }
    @Test void perRuLastWriterWinsAndRestartResetsBothSources() throws Exception {
        seed();im.update(18L,mapper.readTree("{\"ues\":[{\"id\":\"UE3\",\"rbStart\":150,\"rbWidth\":100}]}"));
        im.update(18L,mapper.readTree("{\"ues\":[{\"id\":\"UE1\",\"rbStart\":0,\"rbWidth\":50}]}"));
        var rc=(ObjectNode)mapper.readTree(scene.getRadioControlJson());
        var rule=(ObjectNode)rc.path("rules").get(1);rule.put("source","Radio Control");rule.put("rbWidth",80);
        var selected=mapper.createObjectNode();selected.putArray("rules").add(rule);
        policy.activateTarget(18L,selected);
        var rules=mapper.readTree(scene.getRadioControlJson()).path("rules");
        assertEquals(2,rules.size());assertEquals("RU2",rules.get(0).path("ruId").asText());
        assertEquals("Radio Control",rules.get(1).path("source").asText());
        policy.resetForSimulation(18L);assertNull(scene.getRadioControlJson());
        assertFalse(mapper.readTree(state.getSimulationJson()).has("radio_control_reservations"));
    }
    @Test void validatesAllRowsBeforeActivationAndDoesNotTrustClientServingRu() throws Exception {
        seed();String original=state.getSimulationJson();
        for(String patch:new String[]{
            "{\"ues\":[{\"id\":\"UE1\",\"rbStart\":0,\"rbWidth\":10},{\"id\":\"UE9\",\"rbStart\":0,\"rbWidth\":10}]}",
            "{\"ues\":[{\"id\":\"UE1\",\"rbStart\":270,\"rbWidth\":10}]}",
            "{\"ues\":[{\"id\":\"UE1\",\"rbStart\":0.5,\"rbWidth\":10}]}",
            "{\"ues\":[{\"id\":\"UE1\",\"servingRuId\":\"RU2\",\"rbStart\":0,\"rbWidth\":10}]}"}) {
            assertThrows(Exception.class,()->im.update(18L,mapper.readTree(patch)));
            assertEquals(original,state.getSimulationJson());assertNull(scene.getRadioControlJson());
        }
        verify(states,never()).save(any());verify(scenes,never()).save(any());
    }
}
