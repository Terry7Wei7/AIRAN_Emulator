package com.oran.twin.service;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.oran.twin.entity.*;
import com.oran.twin.repository.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.*;
import org.springframework.transaction.annotation.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
@DataJpaTest(properties={"spring.jpa.database-platform=org.hibernate.dialect.H2Dialect","spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.H2Dialect","spring.jpa.hibernate.ddl-auto=create-drop"},showSql=false)
@Import({ImComparisonService.class,ImComparisonServiceTest.Config.class})
@Transactional(propagation=Propagation.NOT_SUPPORTED)
class ImComparisonServiceTest {
 @TestConfiguration static class Config{@Bean ObjectMapper mapper(){return new ObjectMapper().registerModule(new com.fasterxml.jackson.datatype.jsr310.JavaTimeModule());}}
 @Autowired ImComparisonService service;@Autowired ImComparisonRepository comparisons;@Autowired SimulationStateRepository states;
 @Autowired PmSimulationRunRepository runs;@Autowired PmTickSampleRepository samples;@Autowired ObjectMapper mapper;
 @BeforeEach void clear(){comparisons.deleteAll();states.deleteAll();samples.deleteAll();runs.deleteAll();}
 ObjectNode root(String run,double rate,double sinr)throws Exception{return (ObjectNode)mapper.readTree("""
  {"pm_run_id":"%s","rus":[{"id":"RU1","frequency":"4850 MHz"},{"id":"RU2","frequency":"4850 MHz"}],
   "ues":[{"id":"UE1","servingRuId":"RU1","active":true,"pmConnected":true,"dlThroughput":%s,"ulThroughput":2,"calculatedSinr":%s,
    "cell_measurements":[{"ru_id":"RU1","rsrp_dbm":-75},{"ru_id":"RU2","rsrp_dbm":-82}]}]}
  """.formatted(run,rate,sinr));}
 void store(int tick,ObjectNode data){String id=data.path("pm_run_id").asText();var run=runs.findById(id).orElseGet(PmSimulationRun::new);run.setId(id);run.setSceneId(18L);run.setLastTick(tick);run.setStatus("RUNNING");run.setStartedAt(java.time.Instant.now());runs.saveAndFlush(run);
  var state=states.findBySceneId(18L).orElseGet(SimulationState::new);state.setSceneId(18L);state.setTick(tick);state.setSimulationJson(data.toString());states.saveAndFlush(state);}
 void history(String run,int from,int to,double rate,double sinr)throws Exception{history(run,from,to,rate,sinr,false);}
 void history(String run,int from,int to,double rate,double sinr,boolean handover)throws Exception{var rows=new ArrayList<PmTickSample>();for(int tick=from;tick<=to;tick++){var row=new PmTickSample();row.setRunId(run);row.setSceneId(18L);row.setTick(tick);var data=root(run,rate,sinr);if(handover)((ObjectNode)data.path("ues").get(0)).put("servingRuId","RU2");row.setRuntimeJson(data.toString());rows.add(row);}samples.saveAllAndFlush(rows);}
 JsonNode view(){return mapper.valueToTree(service.view(18L,"all","dl"));}
 List<JsonNode> values(JsonNode view,String field){List<JsonNode> result=new ArrayList<>();for(var p:view.path("points"))if(p.path(field).isNumber())result.add(p);return result;}
 @Test void freezesCohortExcludesCommandTicksTracksHandoverAndLimitsEachSideToThirty()throws Exception{
  history("one",0,40,10,0);store(40,root("one",10,0));String id=service.prepare(18L);
  history("one",41,43,999,99);store(43,root("one",999,99));assertTrue(service.activate(id,7L));
  history("one",44,83,20,5,true);var current=root("one",20,5);var ue=(ObjectNode)current.path("ues").get(0);ue.put("servingRuId","RU2");
  ((ObjectNode)ue.path("cell_measurements").get(0)).put("rsrp_dbm",-100);((ObjectNode)ue.path("cell_measurements").get(1)).put("rsrp_dbm",-60);store(83,current);
  var result=view();assertEquals("UE1",result.path("cohort").get(0).path("ueId").asText());assertEquals("RU1",result.path("cohort").get(0).path("ruId").asText());assertFalse(result.path("current").get(0).path("edge").asBoolean());
  var before=values(result,"throughputBefore");var after=values(result,"throughputAfter");assertEquals(30,before.size());assertEquals(30,after.size());assertEquals(11,before.get(0).path("tick").asInt());assertEquals(44,after.get(0).path("tick").asInt());assertEquals(73,after.get(29).path("tick").asInt());
  assertTrue(after.stream().allMatch(p->p.path("throughputAfter").asDouble()==20));
  assertTrue(values(result,"sinrAfter").stream().allMatch(p->p.path("sinrAfter").asDouble()==5));
 }
 @Test void stopCutsOffPendingCommandTicksEvenIfAnotherViewerReadThem()throws Exception{
  history("one",0,40,10,0);store(40,root("one",10,0));String id=service.prepare(18L);service.activate(id,1L);
  history("one",41,50,20,5);store(50,root("one",20,5));Map<String,Integer> cutoff=service.captureStops();
  history("one",51,55,999,99);store(55,root("one",999,99));assertEquals(15,values(view(),"throughputAfter").size());
  service.closeAll(cutoff);var closed=view();assertEquals("CLOSED",closed.path("phase").asText());assertEquals(10,values(closed,"throughputAfter").size());
  assertTrue(values(closed,"throughputAfter").stream().allMatch(p->p.path("tick").asInt()<=50));
 }
 @Test void failureDoesNotCreateAfterAndNewRunCannotInheritOldComparison()throws Exception{
  history("one",0,2,0,-2);store(2,root("one",0,-2));String failed=service.prepare(18L);service.failed(failed);assertEquals("BEFORE",view().path("phase").asText());assertFalse(view().has("comparison"));
  String pending=service.prepare(18L);store(0,root("two",5,6));history("two",0,0,5,6);assertFalse(service.activate(pending,2L));assertEquals("SUPERSEDED",comparisons.findById(pending).orElseThrow().getStatus());
  assertEquals("two",view().path("runId").asText());assertFalse(view().has("comparison"));
 }
 @Test void missingCohortMembersDoNotProduceBiasedGroupAverages()throws Exception{
  var data=root("group",10,2);var second=((ObjectNode)data.path("ues").get(0)).deepCopy();second.put("id","UE2");((ArrayNode)data.path("ues")).add(second);store(1,data);
  var before=new PmTickSample();before.setSceneId(18L);before.setRunId("group");before.setTick(1);before.setRuntimeJson(data.toString());samples.saveAndFlush(before);
  String id=service.prepare(18L);service.activate(id,3L);
  history("group",2,4,50,9);store(4,root("group",50,9));var result=view();assertEquals(2,result.path("cohort").size());assertTrue(values(result,"throughputAfter").isEmpty());
  var single=mapper.valueToTree(service.view(18L,"UE1","dl"));assertEquals(3,values(single,"throughputAfter").size());
 }
}
