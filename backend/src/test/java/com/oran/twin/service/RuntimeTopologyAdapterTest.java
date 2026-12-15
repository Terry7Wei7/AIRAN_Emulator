package com.oran.twin.service;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import org.junit.jupiter.api.Test;
import static org.mockito.Mockito.*;
import static org.junit.jupiter.api.Assertions.*;
class RuntimeTopologyAdapterTest {
 @Test void editorRuntimeRunsThroughExistingJavaEngineWithWallsAndPreservesBehavior()throws Exception {
  var mapper=new ObjectMapper();var root=(ObjectNode)mapper.readTree("""
   {"scene":{"name":"shared","area_w":100,"area_h":60,"freq":"4850 MHz","bandwidth":"100 MHz","scs_khz":30,"tx_power":23,"env":"InH"},
    "rus":[{"id":"RU1","x":0,"y":0,"height":2,"gnb_id":510,"pci":511,"plmn":"99966","ant_gain":10}],
    "ues":[{"id":"UE1","x":10,"y":0,"height":1.5,"dl_demand":100,"ul_demand":20,"groupId":"group-a","behavior":{"mode":"static"},"active":true}],
    "walls":[{"x1":5,"y1":-5,"x2":5,"y2":5,"material":"light_partition","height":3,"thickness":0.2}]}
   """);
  var adapter=new RuntimeTopologyAdapter(mapper);var input=adapter.input(18L,root);
  assertEquals(18L,input.getSceneId());assertEquals(100,input.getMeta().getArea().getWidthM());
  var engine=new SimulatorService(mock(TopologyService.class),mock(GnbProvisioningEngineService.class),mock(RadioRbPolicyService.class),new UeThroughputService(mapper));
  adapter.merge(root,engine.runSimulation(input));var ue=root.path("ues").get(0);
  assertTrue(ue.path("calculatedRsrp").isNumber());assertTrue(ue.path("calculatedSinr").isNumber());assertEquals("RU1",ue.path("servingRuId").asText());
  assertEquals("group-a",ue.path("groupId").asText());assertEquals("static",ue.path("behavior").path("mode").asText());assertEquals(1,ue.path("cell_measurements").size());
  assertEquals(1,ue.path("cell_measurements").get(0).path("wall_count").asInt());
 }
 @Test void preservesFrequencyConfigurationForFr2()throws Exception {
  var mapper=new ObjectMapper();var root=(ObjectNode)mapper.readTree("{\"scene\":{\"freq_scs_config\":\"FR2_120\",\"freq\":\"28 GHz\"},\"rus\":[],\"ues\":[],\"walls\":[]}");
  var input=new RuntimeTopologyAdapter(mapper).input(18L,root);assertEquals("FR2_120",input.getMeta().getFreqScsConfig());assertEquals(120,input.getMeta().getCarrier().getScsKhz());
 }
}
