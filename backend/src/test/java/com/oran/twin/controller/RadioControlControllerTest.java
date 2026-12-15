package com.oran.twin.controller;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.oran.twin.entity.SavedScene;
import com.oran.twin.entity.SimulationState;
import com.oran.twin.repository.SavedSceneRepository;
import com.oran.twin.repository.SimulationStateRepository;
import com.oran.twin.service.RadioControlConfigService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import java.util.Optional;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class RadioControlControllerTest {
    MockMvc mvc;
    final SavedSceneRepository scenes=mock(SavedSceneRepository.class);
    final SimulationStateRepository states=mock(SimulationStateRepository.class);
    static final String BODY="""
      {"sceneId":18,"radioControl":{"gnbId":510,"ruId":"RU1","blocks":[
       {"rbStart":0,"rbWidth":110,"interfered":0,"ueIds":["UE1"]}]}}
      """;
    @BeforeEach void setup() {
        var scene=new SavedScene();scene.setId(18L);
        scene.setRusJson("[{\"id\":\"RU1\",\"gnb_id\":510,\"pci\":511,\"plmn\":\"99966\"}]");
        when(scenes.findById(18L)).thenReturn(Optional.of(scene));
        when(scenes.findByIdForUpdate(18L)).thenReturn(Optional.of(scene));
        var state=new SimulationState();state.setTick(12);
        state.setSimulationJson("{\"rus\":"+scene.getRusJson()+",\"ues\":[{\"id\":\"UE1\",\"servingRuId\":\"RU1\"}]}");
        when(states.findBySceneId(18L)).thenReturn(Optional.of(state));
        mvc=MockMvcBuilders.standaloneSetup(new RadioControlController(new RadioControlConfigService(scenes,states,new ObjectMapper()))).build();
    }
    @Test void targetApiExposesCurrentServingUesAndCapacity() throws Exception {
        mvc.perform(get("/api/strategy/radio-control/targets/18")).andExpect(status().isOk())
            .andExpect(jsonPath("$.rus[0].prbCapacity").value(273)).andExpect(jsonPath("$.ues[0].id").value("UE1"));
    }
    @Test void previewReturnsExactPayloadWithoutWritingPolicy() throws Exception {
        mvc.perform(post("/api/strategy/radio-control/preview").contentType("application/json").content(BODY))
            .andExpect(status().isOk()).andExpect(jsonPath("$.ran_name").value("gnb_999_066_0001fe"))
            .andExpect(jsonPath("$.ctrl_msg[0].cell_id").value("511"))
            .andExpect(jsonPath("$.ctrl_msg[0].rb_content[0].ue_ids[0].ue_id").value("1"));
        verify(scenes,never()).save(any());verify(states,never()).save(any());
    }
    @Test void previewRejectsUnknownUeAndFractionalRbWith400() throws Exception {
        mvc.perform(post("/api/strategy/radio-control/preview").contentType("application/json").content(BODY.replace("UE1","UE9"))).andExpect(status().isBadRequest()).andExpect(jsonPath("$.message").exists());
        mvc.perform(post("/api/strategy/radio-control/preview").contentType("application/json").content(BODY.replace("\"rbStart\":0","\"rbStart\":0.5"))).andExpect(status().isBadRequest());
    }
}
