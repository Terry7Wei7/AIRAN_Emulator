package com.oran.twin.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.oran.twin.dto.Topology;
import com.oran.twin.repository.SavedSceneRepository;
import com.oran.twin.repository.SimulationStateRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

@EnabledIfSystemProperty(named="sionna.integration.url", matches="http.*")
class SionnaIntegrationTest {
    @Test void realPythonHttpRayTracingFeedsJavaKpiAndComparison() throws Exception {
        var mapper = new ObjectMapper(); var storage = mock(TopologyService.class);
        var policy = new RadioRbPolicyService(mock(SavedSceneRepository.class), mapper, mock(SimulationStateRepository.class), "pci");
        var javaEngine = new SimulatorService(storage, mock(GnbProvisioningEngineService.class), policy, new UeThroughputService(mapper));
        var client = new SionnaClient(mapper, System.getProperty("sionna.integration.url"), 90);
        var service = new PropagationSimulationService(javaEngine, client, storage, mapper);
        assertTrue(client.health().path("ready").asBoolean());
        String json = """
            {"scene_name":"Sionna 整合驗證", "propagation_model":"compare",
             "meta":{"carrier":{"frequency":"4850 MHz","bandwidth":"100 MHz","scs_khz":30},"tx_power_dbm":30},
             "ru_list":[{"ru_id":"RU1","position":{"x_m":0,"y_m":0,"height_m":3},"tx_power_dbm":30,"frequency":"4850 MHz"}],
             "ue_list":[{"ue_id":"UE1","position":{"x_m":20,"y_m":0,"height_m":1.5},"traffic":{"dl_demand_mbps":100,"ul_demand_mbps":20}}],
             "topology":{"walls":[]}}
            """;
        var open = service.simulate(mapper.readValue(json, Topology.class));
        var wallInput = mapper.readTree(json);
        ((com.fasterxml.jackson.databind.node.ObjectNode)wallInput.path("topology")).putArray("walls").addObject()
            .put("x1_m",10).put("y1_m",-5).put("x2_m",10).put("y2_m",5).put("height_m",4).put("thickness_m",.2).put("material","concrete");
        var blocked = service.simulate(mapper.treeToValue(wallInput, Topology.class));
        var openRt = open.getPropagationComparison().path("ues").get(0).path("sionna");
        var blockedRt = blocked.getPropagationComparison().path("ues").get(0).path("sionna");
        double gain = openRt.path("cell_measurements").get(0).path("channel_gain_db").asDouble();
        assertEquals(-72.2076, gain, .05);
        assertTrue(gain - blockedRt.path("cell_measurements").get(0).path("channel_gain_db").asDouble() > 10);
        assertTrue(openRt.path("dl_throughput").asDouble() > 0);
        assertTrue(openRt.path("rb_width").asInt() > 0);
        assertTrue(open.getPropagationDetails().path("elapsed_ms").asDouble() > 0);
        assertTrue(openRt.path("cell_measurements").get(0).path("path_count").asInt() >= 1);
        verify(storage, times(2)).setCurrentTopology(any());
        System.out.printf("[Sionna live] LOS gain %.4f dB, wall gain %.4f dB, DL %.4f Mbps%n", gain,
            blockedRt.path("cell_measurements").get(0).path("channel_gain_db").asDouble(), openRt.path("dl_throughput").asDouble());
    }
    @Test void realCoverageHttpReturnsRsrpSinrGridAndCache() throws Exception {
        var mapper = new ObjectMapper();
        var client = new SionnaClient(mapper, System.getProperty("sionna.integration.url"), 90);
        var input = mapper.readValue("""
            {"meta":{"carrier":{"frequency":"4850 MHz","bandwidth":"100 MHz","scs_khz":30},"area":{"width_m":20,"height_m":10},"tx_power_dbm":30},
             "ru_list":[{"ru_id":"RU1","position":{"x_m":2,"y_m":5,"height_m":3},"tx_power_dbm":30}], "ue_list":[],"topology":{"walls":[]}}
            """, Topology.class);
        var simulator = new SimulatorService(mock(TopologyService.class), mock(GnbProvisioningEngineService.class),
                mock(RadioRbPolicyService.class), new UeThroughputService(mapper));
        var radio = simulator.coverageRadioConfig(input);
        assertEquals(273, radio.get("n_prb"));
        var result = client.coverage(input, 5, 1.5, radio);
        assertEquals(4, result.path("columns").asInt()); assertEquals(2, result.path("rows").asInt());
        assertEquals(8, result.path("rsrp_dbm").size()); assertEquals(8, result.path("sinr_db").size());
        assertTrue(result.path("rsrp_dbm").get(0).isNumber());
        assertTrue(client.coverage(input, 5, 1.5, radio).path("cache_hit").asBoolean());
        input.getRuList().get(0).setEnabled(false);
        var off = client.coverage(input, 5, 1.5, radio);
        for (var value : off.path("rsrp_dbm")) assertTrue(value.isNull());
        for (var value : off.path("sinr_db")) assertTrue(value.isNull());
    }
    @Test void realSelectedUePathsAntennaAndInterferenceInspection() throws Exception {
        var mapper = new ObjectMapper();
        var client = new SionnaClient(mapper, System.getProperty("sionna.integration.url"), 90);
        var input = mapper.readValue("""
          {"meta":{"carrier":{"frequency":"4850 MHz","bandwidth":"100 MHz","scs_khz":30},"area":{"width_m":40,"height_m":20},"tx_power_dbm":30},
           "ru_list":[{"ru_id":"RU1","position":{"x_m":2,"y_m":5,"height_m":3},"tx_power_dbm":30,"antenna":{"pattern":"tr38901","azimuth_deg":0,"tilt_deg":0,"gain_dbi":10}},
                      {"ru_id":"RU2","position":{"x_m":30,"y_m":5,"height_m":3},"tx_power_dbm":30,"antenna":{"pattern":"iso"}}],
           "ue_list":[{"ue_id":"UE1","serving_ru_id":"RU1","position":{"x_m":22,"y_m":5,"height_m":1.5}}],"topology":{"walls":[]}}
          """, Topology.class);
        var simulator = new SimulatorService(mock(TopologyService.class), mock(GnbProvisioningEngineService.class), mock(RadioRbPolicyService.class), new UeThroughputService(mapper));
        var radio = simulator.coverageRadioConfig(input);
        var before = client.inspect(input, "UE1", radio);
        assertTrue(before.path("paths").size() >= 2);
        assertEquals("RU1", before.path("analysis").path("serving_ru_id").asText());
        assertEquals("RU2", before.path("analysis").path("ranking").get(0).path("ru_id").asText());
        assertTrue(before.path("paths").get(0).path("delay_ns").asDouble() > 0);
        input.getRuList().get(1).setEnabled(false);
        var after = client.inspect(input, "UE1", radio);
        assertTrue(after.path("analysis").path("interference_dbm").isNull());
        assertTrue(after.path("analysis").path("sinr_db").asDouble() > before.path("analysis").path("sinr_db").asDouble());
        input.getRuList().get(0).getAntenna().setAzimuthDeg(180.0);
        var back = client.inspect(input, "UE1", radio);
        assertTrue(after.path("analysis").path("signal_dbm").asDouble() - back.path("analysis").path("signal_dbm").asDouble() > 25);
    }
}
