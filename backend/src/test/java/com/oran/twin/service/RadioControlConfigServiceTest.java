package com.oran.twin.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.oran.twin.dto.RadioControlConfig;
import com.oran.twin.entity.SavedScene;
import com.oran.twin.entity.SimulationState;
import com.oran.twin.repository.SavedSceneRepository;
import com.oran.twin.repository.SimulationStateRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class RadioControlConfigServiceTest {
    final ObjectMapper mapper = new ObjectMapper();
    final SavedSceneRepository scenes = mock(SavedSceneRepository.class);
    final SimulationStateRepository states = mock(SimulationStateRepository.class);
    final RadioControlConfigService service = new RadioControlConfigService(scenes,states,mapper);
    SimulationState state;
    @BeforeEach void setup() throws Exception {
        var scene = new SavedScene(); scene.setId(18L);
        scene.setRusJson("[{\"id\":\"RU1\",\"gnb_id\":510,\"pci\":511,\"plmn\":\"99966\"}]");
        when(scenes.findByIdForUpdate(18L)).thenReturn(Optional.of(scene));
        state = new SimulationState();state.setTick(1);
        state.setSimulationJson("{\"rus\":"+scene.getRusJson()+",\"ues\":[{\"id\":\"UE1\",\"servingRuId\":\"RU1\"},{\"id\":\"UE2\",\"servingRuId\":\"RU1\"},{\"id\":\"UE3\",\"servingRuId\":\"RU1\"}]}");
        when(states.findBySceneId(18L)).thenReturn(Optional.of(state));
    }
    RadioControlConfig config(RadioControlConfig.Block... blocks) {return new RadioControlConfig(510L,"RU1",6,2,List.of(blocks));}
    RadioControlConfig.Block block(int start,int width,String... ids) {return new RadioControlConfig.Block(start,width,0,List.of(ids));}
    @Test void generatesOneCellAndSharedBlocksAndSamePolicy() throws Exception {
        var payload=service.build(18L,config(block(0,110,"UE1","UE2"),block(110,97,"UE3")));
        assertEquals("gnb_999_066_0001fe",payload.path("ran_name").asText());
        assertEquals(55,payload.path("ran_func_id").asInt());
        assertEquals("511",payload.path("ctrl_msg").get(0).path("cell_id").asText());
        assertEquals(2,payload.path("ctrl_msg").get(0).path("rb_content").size());
        var policy=new RadioRbPolicyService(scenes,mapper,states,"cell_id").preparePayload(18L,payload);
        assertEquals(3,policy.path("rules").size());
        assertEquals("pci",policy.path("rules").get(0).path("cellField").asText());
    }
    @Test void validatesThatPreviewAndDeploymentUseTheSelectedRun() throws Exception {
        var data = (com.fasterxml.jackson.databind.node.ObjectNode) mapper.readTree(state.getSimulationJson());
        data.put("pm_run_id", "new-run");
        state.setSimulationJson(data.toString());
        var config = config(block(0, 50, "UE1"));
        assertThrows(IllegalArgumentException.class, () -> service.build(18L, config, "old-run"));
        assertNotNull(service.build(18L, config, "new-run"));
    }
    @Test void rejectsOverlapDuplicatesOverflowAndEmptyUsers() {
        assertThrows(IllegalArgumentException.class,()->service.build(18L,config(block(0,110,"UE1"),block(100,50,"UE2"))));
        assertThrows(IllegalArgumentException.class,()->service.build(18L,config(block(0,100,"UE1"),block(100,20,"UE1"))));
        assertThrows(IllegalArgumentException.class,()->service.build(18L,config(block(270,10,"UE1"))));
        assertThrows(IllegalArgumentException.class,()->service.build(18L,config(block(0,10))));
    }
    @Test void rejectsUnsupportedCapacityBeforeSending() {
        state.setSimulationJson(state.getSimulationJson().replace("\"gnb_id\":510", "\"bandwidth_mhz\":20,\"gnb_id\":510"));
        // Current capacity is derived from saved RU plus runtime scene defaults.
        state.setSimulationJson(state.getSimulationJson().replace("{\"rus\":", "{\"scene\":{\"bandwidth\":\"20 MHz\"},\"rus\":"));
        assertThrows(IllegalArgumentException.class,()->service.build(18L,config(block(0,50,"UE1"))));
    }
    @Test void rejectsInactiveUe() {
        state.setSimulationJson(state.getSimulationJson().replace("\"id\":\"UE1\"", "\"id\":\"UE1\",\"active\":false"));
        assertThrows(IllegalArgumentException.class,()->service.build(18L,config(block(0,50,"UE1"))));
    }
    @Test void rejectsFractionalRbInsteadOfSilentlyTruncating() {
        assertThrows(com.fasterxml.jackson.databind.JsonMappingException.class, () -> mapper.readValue(
            "{\"gnbId\":510,\"ruId\":\"RU1\",\"blocks\":[{\"rbStart\":0.5,\"rbWidth\":10,\"interfered\":0,\"ueIds\":[\"UE1\"]}]}", RadioControlConfig.class));
    }
    @Test void rejectsMovedInactiveOrMissingUsersAndTargetMismatch() {
        state.setSimulationJson(state.getSimulationJson().replace("\"servingRuId\":\"RU1\"","\"servingRuId\":\"RU2\""));
        assertThrows(IllegalArgumentException.class,()->service.build(18L,config(block(0,100,"UE1"))));
        assertThrows(IllegalArgumentException.class,()->service.build(18L,new RadioControlConfig(610L,"RU1",6,2,List.of(block(0,100,"UE1")))));
        assertThrows(IllegalArgumentException.class,()->service.build(18L,config(block(0,100,"UE9"))));
    }
}
