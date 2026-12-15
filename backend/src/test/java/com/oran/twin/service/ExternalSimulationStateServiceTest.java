package com.oran.twin.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.oran.twin.controller.SimulationStateController;
import com.oran.twin.entity.SavedScene;
import com.oran.twin.entity.SimulationState;
import com.oran.twin.repository.SavedSceneRepository;
import com.oran.twin.repository.SimulationStateRepository;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.server.ResponseStatusException;
import java.util.Optional;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class ExternalSimulationStateServiceTest {
    private final ObjectMapper mapper=new ObjectMapper();
    private final SavedSceneRepository scenes=mock(SavedSceneRepository.class);
    private final SimulationStateRepository states=mock(SimulationStateRepository.class);
    private final ExternalSimulationStateService external=new ExternalSimulationStateService(scenes,states,mapper);

    private SimulationState seed() {
        var state=new SimulationState();state.setSceneId(18L);state.setTick(167);
        state.setSimulationJson("""
            {"rus":[{"id":"RU1","gnb_id":510}],"ues":[{"id":"UE1","servingRuId":"RU1","rbStart":0,"rbWidth":35,"dlThroughput":18.216},
             {"id":"UE2","servingRuId":"RU1","rbStart":35,"rbWidth":5}],"pm_run_id":"original-run",
             "pm":{"runId":"original-run","tick":167,"events":[],"cells":{"RU1":{"dl":490.764,"ul":88.056}}}}
            """);
        when(scenes.findByIdForUpdate(18L)).thenReturn(Optional.of(new SavedScene()));
        when(states.findBySceneId(18L)).thenReturn(Optional.of(state));
        when(states.save(any())).thenAnswer(call->call.getArgument(0));return state;
    }

    @Test void partialCellUpdatePreservesOtherMetricsAndUes() throws Exception {
        seed();var result=external.update(18L,mapper.readTree("{\"pm\":{\"cells\":{\"RU1\":{\"dl\":500}}}}"));
        var data=mapper.readTree(result.getSimulationJson());
        assertEquals(500,data.path("pm").path("cells").path("RU1").path("dl").asDouble());
        assertEquals(88.056,data.path("pm").path("cells").path("RU1").path("ul").asDouble());
        assertEquals(2,data.path("ues").size());verify(scenes,never()).save(any());
    }

    @Test void completeRuntimeBodyIsAcceptedWithoutRecalculatingSubmittedKpis() throws Exception {
        var state=seed();var patch=(com.fasterxml.jackson.databind.node.ObjectNode)mapper.readTree(state.getSimulationJson());
        ((com.fasterxml.jackson.databind.node.ObjectNode)patch.path("ues").get(0)).put("dlThroughput",123.456);
        patch.put("pm_run_id","stopped-client-run");
        String request=patch.toString();var updated=external.update(18L,patch);
        var result=mapper.readTree(updated.getSimulationJson());
        assertEquals(123.456,result.path("ues").get(0).path("dlThroughput").asDouble());
        assertEquals(167,updated.getTick());assertEquals("original-run",result.path("pm_run_id").asText());
        assertEquals(request,patch.toString());
    }

    @Test void unknownUeOrInvalidRbRejectsWholePatchWithoutWriting() throws Exception {
        var state=seed();String before=state.getSimulationJson();
        for(String patch:new String[]{
                "{\"ues\":[{\"id\":\"UE1\",\"dlThroughput\":50},{\"id\":\"UE999\"}]}",
                "{\"ues\":[{\"id\":\"UE1\",\"rbStart\":250,\"rbWidth\":100}]}",
                "{\"ues\":[{\"id\":\"UE1\",\"rbWidth\":1.5}]}",
                "{\"ues\":[{\"id\":\"UE1\",\"dlThroughput\":-1}]}",
                "{\"ues\":[{\"id\":\"UE1\"},{\"id\":\"UE1\"}]}"}) {
            assertThrows(IllegalArgumentException.class,()->external.update(18L,mapper.readTree(patch)));
            assertEquals(before,state.getSimulationJson());
        }
        verify(states,never()).save(any());verify(scenes,never()).save(any());
    }

    @Test void externalEndpointAcceptsRawAndWrappedDataWithoutEnteringSimulationWriter() throws Exception {
        seed();var simulation=mock(SimulationStateService.class);var pm=mock(PmJournalService.class);
        var mvc=MockMvcBuilders.standaloneSetup(new SimulationStateController(simulation,pm,external,mock(ImRbControlService.class))).build();
        mvc.perform(put("/api/simulation-state/18/external").contentType(MediaType.APPLICATION_JSON)
                .content("{\"ues\":[{\"id\":\"UE1\",\"dlThroughput\":50}]}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.tick").value(167));
        mvc.perform(put("/api/simulation-state/18/external").contentType(MediaType.APPLICATION_JSON)
                .content("{\"tick\":0,\"data\":{\"ues\":[{\"id\":\"UE1\",\"dlThroughput\":60}]}}"))
                .andExpect(status().isOk()).andExpect(jsonPath("$.tick").value(167));
        verifyNoInteractions(simulation,pm);
    }

    @Test void originalPutStillRejectsStoppedRunAndReturnsItsReason() throws Exception {
        var simulation=mock(SimulationStateService.class);var pm=mock(PmJournalService.class);
        when(simulation.saveLatestState(eq(18L),eq(167),any())).thenThrow(
                new ResponseStatusException(HttpStatus.CONFLICT,"Simulation run has ended or been replaced"));
        var other=mock(ExternalSimulationStateService.class);
        var mvc=MockMvcBuilders.standaloneSetup(new SimulationStateController(simulation,pm,other,mock(ImRbControlService.class))).build();
        mvc.perform(put("/api/simulation-state/18/ticks").contentType(MediaType.APPLICATION_JSON)
                .content("{\"tick\":167,\"data\":{\"pm_run_id\":\"stopped-run\"}}"))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.message").value("Simulation run has ended or been replaced"));
        verifyNoInteractions(other);
    }
}
