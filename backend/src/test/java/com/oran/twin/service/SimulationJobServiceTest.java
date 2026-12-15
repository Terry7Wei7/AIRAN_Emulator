package com.oran.twin.service;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.oran.twin.entity.*;
import com.oran.twin.repository.*;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.mockito.Mockito.*;
import static org.junit.jupiter.api.Assertions.*;
class SimulationJobServiceTest {
 final ObjectMapper mapper=new ObjectMapper();
 @Test void progressesWithoutBrowserRejectsDuplicateAndStopsWithoutFurtherTicks()throws Exception {
  var scenes=mock(SavedSceneRepository.class);var states=mock(SimulationStateRepository.class);var journal=mock(PmJournalService.class);var writer=mock(SimulationStateService.class);
  var propagation=mock(PropagationSimulationService.class);var e2=mock(GnbProvisioningEngineService.class);var o1=mock(O1AgentProvisioningService.class);
  var scene=new SavedScene();scene.setId(18L);scene.setName("shared");scene.setRusJson("[{\"id\":\"RU1\",\"gnb_id\":510,\"pci\":511}]");when(scenes.findById(18L)).thenReturn(Optional.of(scene));when(scenes.findByIdForUpdate(18L)).thenReturn(Optional.of(scene));
  when(journal.start(anyLong(),any())).thenReturn(Map.of("runId","server-run"));when(propagation.simulate(any())).thenAnswer(call->call.getArgument(0));
  var ticks=new java.util.concurrent.atomic.AtomicInteger(-1);
  when(writer.saveLatestState(anyLong(),anyInt(),any())).thenAnswer(call->{int tick=call.getArgument(1);ticks.set(tick);var state=new SimulationState();state.setTick(tick);state.setSimulationJson(mapper.writeValueAsString(call.getArgument(2)));return state;});
  var service=new SimulationJobService(mapper,scenes,states,journal,writer,propagation,taskRecords(),e2,o1);
  try {
   var request=mapper.readTree("""
    {"projectId":1,"scene":{"area_w":100,"area_h":60,"ue_defaults":{"mode":"static","duration":10,"timeline":[{"t":0,"count":1}]}},
     "rus":[{"id":"RU1","gnb_id":510,"pci":511}],"ues":[],"walls":[]}
    """);
   service.start(18L,request);
   await(()->ticks.get()>=1); // No HTTP requests or frontend tick writer drives this progression.
   assertThrows(org.springframework.web.server.ResponseStatusException.class,()->service.start(18L,request));
   assertEquals("RUNNING",service.status(18L,true).get("status"));
   var settings=mapper.readTree("{\"ues\":[{\"id\":\"UE1\",\"dl_demand\":25,\"x\":999}],\"rus\":[{\"id\":\"RU1\",\"enabled\":false}]}");
   var patched=(JsonNode)service.settings(18L,settings).get("data");assertEquals(25,patched.path("ues").get(0).path("dl_demand").asInt());assertNotEquals(999,patched.path("ues").get(0).path("x").asInt());
   assertThrows(org.springframework.web.server.ResponseStatusException.class,()->service.stopTask(18L,"another-task"));assertTrue(service.isActive(18L));
   var stopped=service.stop(18L);assertEquals("STOPPED",stopped.get("status"));int last=ticks.get();Thread.sleep(1200);assertEquals(last,ticks.get());verify(journal).end(18L,"server-run");
   var cleared=service.clearUes(18L);assertEquals("CLEARED",cleared.get("status"));assertTrue(((JsonNode)cleared.get("data")).path("ues").isEmpty());assertEquals("[]",scene.getUesJson());
   verify(e2).deployE2AgentsFromScene(18L);verify(o1).deployFromScene(18L);
  } finally {service.shutdown();}
 }
 @Test void invalidRoutesNeverDeployAndFailuresAreVisible()throws Exception {
  var scenes=mock(SavedSceneRepository.class);var scene=new SavedScene();scene.setName("shared");scene.setRusJson("[{\"id\":\"RU1\"}]");when(scenes.findById(18L)).thenReturn(Optional.of(scene));when(scenes.findByIdForUpdate(18L)).thenReturn(Optional.of(scene));
  var journal=mock(PmJournalService.class);var e2=mock(GnbProvisioningEngineService.class);
  var service=new SimulationJobService(mapper,scenes,mock(SimulationStateRepository.class),journal,mock(SimulationStateService.class),mock(PropagationSimulationService.class),taskRecords(),e2,mock(O1AgentProvisioningService.class));
  try {
   var invalid=mapper.readTree("{\"projectId\":1,\"scene\":{\"ue_defaults\":{\"mode\":\"route\",\"timeline\":[{\"t\":0,\"count\":3}]}},\"rus\":[{\"id\":\"RU1\"}],\"ues\":[],\"walls\":[]}");
   assertThrows(org.springframework.web.server.ResponseStatusException.class,()->service.start(18L,invalid));verifyNoInteractions(e2,journal);
   ((ObjectNode)invalid.path("scene").path("ue_defaults")).put("mode","static");
   ((ObjectNode)invalid.path("scene")).putObject("digital_twin").put("enabled",true);
   var conflict=assertThrows(org.springframework.web.server.ResponseStatusException.class,()->service.start(18L,invalid));assertEquals(409,conflict.getStatusCode().value());verifyNoInteractions(e2,journal);
   ((ObjectNode)invalid.path("scene")).remove("digital_twin");doThrow(new IllegalStateException("Helm unavailable")).when(e2).deployE2AgentsFromScene(18L);
   service.start(18L,invalid);await(()->"FAILED".equals(service.status(18L,false).get("status")));assertTrue(service.status(18L,false).get("error").toString().contains("Helm unavailable"));
  }finally{service.shutdown();}
 }
 private ProjectTaskService taskRecords(){var service=mock(ProjectTaskService.class);when(service.create(anyLong(),anyLong(),anyString(),anyInt(),any())).thenReturn("task-id");return service;}
 private void await(java.util.function.BooleanSupplier condition)throws Exception{long limit=System.currentTimeMillis()+5000;while(!condition.getAsBoolean()&&System.currentTimeMillis()<limit)Thread.sleep(40);assertTrue(condition.getAsBoolean());}
}
