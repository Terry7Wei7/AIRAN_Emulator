package com.oran.twin.service;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.oran.twin.entity.*;
import com.oran.twin.repository.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.*;
import static org.junit.jupiter.api.Assertions.*;

@DataJpaTest(properties={"spring.jpa.database-platform=org.hibernate.dialect.H2Dialect","spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.H2Dialect","spring.jpa.hibernate.ddl-auto=create-drop"},showSql=false)
@Import({SimulationStateService.class,ExternalSimulationStateService.class,UeThroughputService.class,PmJournalService.class,PmJournalIntegrationTest.Config.class})
class PmJournalIntegrationTest {
    @TestConfiguration static class Config { @Bean ObjectMapper mapper(){return new ObjectMapper();} }
    @Autowired PmJournalService service;
    @Autowired SavedSceneRepository scenes;
    @Autowired PmTickSampleRepository samples;
    @Autowired PmProcedureEventRepository events;
    @Autowired ObjectMapper mapper;
    @Autowired SimulationStateService states;
    @Autowired ExternalSimulationStateService external;
    @Autowired PmSimulationRunRepository runs;
    @Autowired org.springframework.boot.test.autoconfigure.orm.jpa.TestEntityManager entityManager;
    @MockBean RadioRbPolicyService rb;
    @Test void durableSamplesEventsIdempotencyAndRunIsolation() throws Exception {
        SavedScene scene=new SavedScene();scene.setName("PM test");scenes.saveAndFlush(scene);
        Long id=scene.getId();String runId=service.start(id,mapper.readTree("{\"rrcFailurePct\":100}")).get("runId");
        var run=service.requireRun(id,runId);var context=service.context(run);
        ObjectNode root=(ObjectNode)mapper.readTree("""
          {"rus":[{"id":"RU1","gnb_id":510}],"ues":[{"id":"UE1","servingRuId":"RU1"}]}
          """);
        var emitted=service.advance(run,root,context,0);new UeThroughputService(mapper).applyRuntime(root);
        service.record(run,root,context,emitted,0);
        assertEquals(1,samples.count());assertEquals(1,events.count());
        assertTrue(service.replay(runId,0).isPresent());
        assertEquals(service.replay(runId,0).orElseThrow().getRecordedAt().toEpochMilli(),
                     root.path("pm").path("recordedAtEpochMs").asLong());
        assertEquals(1,root.path("pm").path("summary").path("RU1").path("RRC.ConnEstabAtt.sum").asInt());
        assertEquals(0,root.path("pm").path("summary").path("RU1").path("Accessibility").asInt());
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->service.advance(run,root,context,2));
        service.start(id,mapper.createObjectNode());
        assertThrows(org.springframework.web.server.ResponseStatusException.class,()->service.requireRun(id,runId));
        assertEquals(1,samples.count()); // Old run retained, never overwritten by the next run.
    }

    @Test void packetModelPersistsAndReplayedTickNeverDuplicatesTraffic() throws Exception {
        SavedScene scene=new SavedScene();scene.setName("PM traffic");scenes.saveAndFlush(scene);
        String id=service.start(scene.getId(),mapper.readTree("{\"ulPacketLossPct\":100,\"packetBytes\":1000}")).get("runId");
        ObjectNode root=(ObjectNode)mapper.readTree("""
            {"rus":[{"id":"RU1","gnb_id":510}],"ues":[{"id":"UE1","servingRuId":"RU1","active":true,"calculatedSinr":20,"dl_demand":8,"ul_demand":8}]}
            """);
        root.put("pm_run_id",id);states.saveLatestState(scene.getId(),0,root);
        var one=states.saveLatestState(scene.getId(),1,root);
        var data=mapper.readTree(one.getSimulationJson());
        assertEquals(0,data.path("ues").get(0).path("ulThroughput").asDouble());
        assertTrue(data.path("ues").get(0).path("dlThroughput").asDouble()>0);
        assertEquals(1000000,data.path("pm").path("summary").path("RU1").path("DRB.PacketLossRateUl").asInt());
        assertEquals(one.getSimulationJson(),states.saveLatestState(scene.getId(),1,root).getSimulationJson());
        assertEquals(2,samples.count());assertEquals(2,events.count());
    }

    @Test void largeUeMeasurementsPersistWithPmAndSavedSceneAfterFlush() throws Exception {
        SavedScene scene=new SavedScene();scene.setName("Large UE measurements");scenes.saveAndFlush(scene);
        Long sceneId=scene.getId();
        String runId=service.start(sceneId,mapper.createObjectNode()).get("runId");
        ObjectNode root=mapper.createObjectNode();root.put("pm_run_id",runId);
        root.putArray("rus").addObject().put("id","RU1").put("gnb_id",510);
        ArrayNode ues=root.putArray("ues");
        for(int i=1;i<=80;i++) {
            ObjectNode ue=ues.addObject();ue.put("id","UE"+i).put("servingRuId","RU1")
                    .put("active",true).put("calculatedSinr",20).put("dl_demand",8).put("ul_demand",1);
            ArrayNode measurements=ue.putArray("cell_measurements");
            for(int cell=1;cell<=8;cell++) measurements.addObject().put("pci",510+cell)
                    .put("description","量測資料".repeat(20)).put("rsrp",-70-cell);
        }
        assertTrue(ues.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length>65535);

        SimulationState saved=states.saveLatestState(sceneId,0,root);
        JsonNode expectedUes=mapper.readTree(saved.getSimulationJson()).path("ues");
        entityManager.flush();
        entityManager.clear();

        assertEquals(expectedUes,mapper.readTree(scenes.findById(sceneId).orElseThrow().getUesJson()));
        var sample=samples.findByRunIdAndTick(runId,0).orElseThrow();
        assertEquals(expectedUes,mapper.readTree(sample.getRuntimeJson()).path("ues"));
        assertEquals(80,expectedUes.size());
    }

    @Test void externalPatchOfStoppedRunUpdatesSnapshotButNotJournalOrExecutionIdentity() throws Exception {
        SavedScene scene=new SavedScene();scene.setName("External snapshot");scenes.saveAndFlush(scene);
        Long sceneId=scene.getId();String runId=service.start(sceneId,mapper.createObjectNode()).get("runId");
        ObjectNode root=(ObjectNode)mapper.readTree("""
            {"rus":[{"id":"RU1","gnb_id":510}],"ues":[
             {"id":"UE1","servingRuId":"RU1","dl_demand":8,"ul_demand":1,"calculatedSinr":20},
             {"id":"UE2","servingRuId":"RU1","dl_demand":8,"ul_demand":1,"calculatedSinr":20}]}
            """);
        root.put("pm_run_id",runId);states.saveLatestState(sceneId,0,root);service.end(sceneId,runId);
        String recorded=samples.findByRunIdAndTick(runId,0).orElseThrow().getRuntimeJson();
        String context=runs.findById(runId).orElseThrow().getContextJson();long eventCount=events.count();
        JsonNode patch=mapper.readTree("""
            {"pm_run_id":"stale-client-run","tick":999,
             "ues":[{"id":"UE1","rbStart":0,"rbWidth":100,"dlThroughput":50.0}],
             "pm":{"runId":"stale-client-run","tick":999,"events":[{"fake":true}],"cells":{"RU1":{"dl":321.5}}}}
            """);
        var saved=external.update(sceneId,patch);var data=mapper.readTree(saved.getSimulationJson());
        assertEquals(0,saved.getTick());assertEquals(runId,data.path("pm_run_id").asText());
        assertEquals(runId,data.path("pm").path("runId").asText());assertEquals(0,data.path("pm").path("tick").asInt());
        assertEquals(2,data.path("ues").size());assertEquals(100,data.path("ues").get(0).path("rbWidth").asInt());
        assertEquals(50,data.path("ues").get(0).path("dlThroughput").asDouble());
        assertEquals(321.5,data.path("pm").path("cells").path("RU1").path("dl").asDouble());
        assertFalse(data.path("pm").path("events").get(0).has("fake"));
        entityManager.flush();entityManager.clear();
        assertEquals(data.path("ues"),mapper.readTree(scenes.findById(sceneId).orElseThrow().getUesJson()));
        assertEquals(recorded,samples.findByRunIdAndTick(runId,0).orElseThrow().getRuntimeJson());
        assertEquals(1,samples.count());assertEquals(eventCount,events.count());
        var run=runs.findById(runId).orElseThrow();assertEquals("STOPPED",run.getStatus());assertEquals(0,run.getLastTick());
        assertEquals(context,run.getContextJson());
    }
}
