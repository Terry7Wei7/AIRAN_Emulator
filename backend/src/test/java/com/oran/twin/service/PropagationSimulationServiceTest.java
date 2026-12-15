package com.oran.twin.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.oran.twin.dto.Topology;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import java.util.Map;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class PropagationSimulationServiceTest {
    final ObjectMapper mapper = new ObjectMapper();
    final TopologyService storage = mock(TopologyService.class);
    final SionnaClient rt = mock(SionnaClient.class);
    final SimulatorService javaEngine = new SimulatorService(storage, mock(GnbProvisioningEngineService.class), mock(RadioRbPolicyService.class), new UeThroughputService(mapper));
    final PropagationSimulationService service = new PropagationSimulationService(javaEngine, rt, storage, mapper);
    Topology input(String mode) throws Exception {
        var input = mapper.readValue("""
            {"scene_name":"測試", "meta":{"carrier":{"frequency":"4850 MHz","bandwidth":"100 MHz","scs_khz":30},"tx_power_dbm":30},
             "ru_list":[{"ru_id":"RU1","position":{"x_m":0,"y_m":0,"height_m":3},"tx_power_dbm":30,"frequency":"4850 MHz"}],
             "ue_list":[{"ue_id":"UE1","position":{"x_m":20,"y_m":0},"traffic":{"dl_demand_mbps":100,"ul_demand_mbps":20}}],
             "topology":{"walls":[{"x1_m":10,"y1_m":-5,"x2_m":10,"y2_m":5,"material":"concrete","height_m":4,"thickness_m":0.2}]}}
            """, Topology.class);
        input.setPropagationModel(mode); return input;
    }
    void gain(int count) {
        when(rt.propagate(any())).thenReturn(new SionnaClient.Result(Map.of(new SimulatorService.LinkKey("UE1", "RU1"), new SimulatorService.RtLink(-96, count)), mapper.createObjectNode().put("engine", "sionna-rt")));
    }
    @Test void legacyModeNeverNeedsPython() throws Exception {
        var result = service.simulate(input(null));
        assertEquals("3gpp", result.getPropagationModel());
        assertNotNull(result.getUeList().get(0).getCalculatedRsrp());
        verifyNoInteractions(rt);
    }
    @Test void actualGainFeedsExistingKpiEngineWithoutAddingWallLossOrShadowTwice() throws Exception {
        gain(2);
        var result = service.simulate(input("sionna"));
        var ue = result.getUeList().get(0); var cell = ue.getCellMeasurements().get(0);
        assertEquals(96, cell.getPathLossDb()); assertEquals(-96, cell.getChannelGainDb());
        assertEquals(2, cell.getPathCount()); assertNull(cell.getWallLossDb());
        assertEquals(30 - 10*Math.log10(273) - 96, cell.getRsrpDbm(), 1e-9);
        assertNotNull(ue.getCqi()); assertNotNull(ue.getRbWidth()); assertNotNull(ue.getDlThroughput());
        assertEquals(4, result.getTopology().getWalls().get(0).getHeightM());
        verify(storage, times(1)).setCurrentTopology(result);
    }
    @Test void comparisonPublishesOnlyJavaAndReturnsBothModelsWithoutMutatingRequest() throws Exception {
        gain(1); var input = input("compare"); var result = service.simulate(input);
        var row = result.getPropagationComparison().path("ues").get(0);
        assertEquals("3gpp", result.getPropagationComparison().path("primary_model").asText());
        assertEquals(result.getUeList().get(0).getCalculatedRsrp(), row.path("3gpp").path("calculated_rsrp").asDouble(), 1e-9);
        assertEquals(96, row.path("sionna").path("cell_measurements").get(0).path("path_loss_db").asDouble());
        assertNull(input.getUeList().get(0).getCalculatedRsrp());
        verify(storage, times(1)).setCurrentTopology(result);
    }
    @Test void noPathsDisconnectsAndMissingLinksAreRejected() throws Exception {
        gain(0); var ue = service.simulate(input("sionna")).getUeList().get(0);
        assertNull(ue.getServingRuId()); assertEquals(0, ue.getDlThroughput());
        when(rt.propagate(any())).thenReturn(new SionnaClient.Result(Map.of(), mapper.createObjectNode()));
        assertThrows(IllegalArgumentException.class, () -> service.simulate(input("sionna")));
    }
    @Test void failureDoesNotPublishOrFallBackAndInvalidModeIsRejected() throws Exception {
        when(rt.propagate(any())).thenThrow(new ResponseStatusException(org.springframework.http.HttpStatus.SERVICE_UNAVAILABLE));
        assertThrows(ResponseStatusException.class, () -> service.simulate(input("compare")));
        verifyNoInteractions(storage);
        assertThrows(ResponseStatusException.class, () -> service.simulate(input("unknown")));
    }
    @Test void radioControlReservationsAreKeptInBothComparisonBranches() throws Exception {
        gain(1);
        var scenes = mock(com.oran.twin.repository.SavedSceneRepository.class);
        var states = mock(com.oran.twin.repository.SimulationStateRepository.class);
        var scene = new com.oran.twin.entity.SavedScene();
        scene.setRadioControlJson("""
          {"rules":[{"ruId":"RU1","gnbId":510,"cellField":"pci","cell":511,"plmn":"99966","ueId":"UE1","rbStart":110,"rbWidth":97}]}
          """);
        when(scenes.findById(18L)).thenReturn(java.util.Optional.of(scene));
        var policy = new RadioRbPolicyService(scenes, mapper, states, "pci");
        var simulator = new SimulatorService(storage, mock(GnbProvisioningEngineService.class), policy, new UeThroughputService(mapper));
        var input = input("compare"); input.setSceneId(18L);
        input.getRuList().get(0).setGnbId(510); input.getRuList().get(0).setPci(511); input.getRuList().get(0).setPlmn("99966");
        var result = new PropagationSimulationService(simulator, rt, storage, mapper).simulate(input);
        var row = result.getPropagationComparison().path("ues").get(0);
        for (String model : java.util.List.of("3gpp", "sionna")) {
            assertEquals(110, row.path(model).path("rb_start").asInt());
            assertEquals(97, row.path(model).path("rb_width").asInt());
            assertTrue(row.path(model).path("rb_controlled").asBoolean());
        }
    }
}
