package com.oran.twin.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.oran.twin.entity.SavedScene;
import com.oran.twin.entity.SimulationState;
import com.oran.twin.repository.SavedSceneRepository;
import com.oran.twin.repository.SimulationStateRepository;
import org.junit.jupiter.api.Test;
import java.util.Optional;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class SimulationStateServiceTest {
    @Test void persistsDerivedMetricsInRuntimeAndSavedSceneWithoutMutatingInput() throws Exception {
        var states = mock(SimulationStateRepository.class);
        var scenes = mock(SavedSceneRepository.class);
        var mapper = new ObjectMapper();
        var scene = new SavedScene();
        when(states.findBySceneId(15L)).thenReturn(Optional.empty());
        when(states.save(any(SimulationState.class))).thenAnswer(call -> call.getArgument(0));
        when(scenes.findByIdForUpdate(15L)).thenReturn(Optional.of(scene));
        var service = new SimulationStateService(states, scenes, mapper, new RadioRbPolicyService(scenes, mapper, states, "pci"), new UeThroughputService(mapper), mock(PmJournalService.class));
        var input = mapper.readTree("""
                {"propagation_model":"compare","propagation_details":{"engine":"sionna-rt"},"propagation_comparison":{"primary_model":"3gpp","ues":[]},"ues":[{"id":"UE1","service_type":"eMBB","serviceType":"eMBB","calculatedSinr":10,"mcsIndex":28,"spectralEfficiency":999},
                {"id":"UE2","calculated_sinr":22}, {"id":"UE3"}]}
                """);
        var saved = service.saveLatestState(15L, 2, input);
        var runtime = mapper.readTree(saved.getSimulationJson());
        assertEquals("compare", runtime.path("propagation_model").asText());
        assertEquals(input.path("propagation_comparison"), runtime.path("propagation_comparison"));
        assertEquals(input.path("propagation_details"), runtime.path("propagation_details"));
        var rows = runtime.get("ues");
        assertEquals(9, rows.get(0).get("cqi").asInt());
        assertFalse(rows.get(0).has("service_type"));
        assertFalse(rows.get(0).has("serviceType"));
        assertEquals(15, rows.get(0).get("mcsIndex").asInt());
        assertEquals(2.4063, rows.get(0).get("spectralEfficiency").asDouble());
        assertEquals(15, rows.get(1).get("cqi").asInt());
        assertTrue(rows.get(2).get("mcsIndex").isNull());
        assertEquals(rows, mapper.readTree(scene.getUesJson()));
        assertEquals(28, input.get("ues").get(0).get("mcsIndex").asInt());
        verify(states).save(any(SimulationState.class));
        verify(scenes).save(scene);
    }
}
