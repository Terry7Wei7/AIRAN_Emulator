package com.oran.twin.service;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.oran.twin.entity.*;
import com.oran.twin.repository.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.orm.jpa.DataJpaTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.*;
import static org.junit.jupiter.api.Assertions.*;
@DataJpaTest(properties={"spring.jpa.database-platform=org.hibernate.dialect.H2Dialect","spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.H2Dialect","spring.jpa.hibernate.ddl-auto=create-drop"},showSql=false)
@Import({ProjectTaskService.class,SceneService.class,ProjectTaskServiceTest.Config.class})
class ProjectTaskServiceTest {
 @TestConfiguration static class Config {@Bean ObjectMapper mapper(){return new ObjectMapper();}}
 @Autowired SceneService sceneService;
 @Autowired ProjectTaskService service;@Autowired ProjectSimulationTaskRepository tasks;@Autowired SimulationProjectRepository projects;
 @Autowired jakarta.persistence.EntityManager entityManager;
 @Autowired SavedSceneRepository scenes;@Autowired PmTickSampleRepository samples;@Autowired ObjectMapper mapper;
 ObjectNode snapshot(int x)throws Exception{return (ObjectNode)mapper.readTree("{\"scene\":{\"area_w\":100,\"area_h\":60},\"rus\":[{\"id\":\"RU1\",\"gnb_id\":510}],\"walls\":[],\"ues\":[{\"id\":\"UE1\",\"x\":"+x+",\"y\":10,\"active\":true,\"servingRuId\":\"RU1\",\"dlThroughput\":25,\"pmTraffic\":{\"large\":true}}]}");}
 @Test void savedScenesAppearBeforeAnySimulationAndLegacyScenesRemainVisible()throws Exception {
  var project = service.createProject("project with scenes");
  var other = service.createProject("another project");
  var saved = sceneService.saveScene("new scene", "{}", "[]", "[]", "[]", project.getId());
  var legacy = sceneService.saveScene("legacy scene", "{}", "[]", "[]", "[]", null);
  service.create(project.getId(), legacy.getId(), legacy.getName(), 300, snapshot(10));

  var visible = mapper.valueToTree(service.monitor(project.getId()).get("scenes"));
  assertEquals(2, visible.size());
  assertTrue(visible.findValuesAsText("name").containsAll(java.util.List.of(saved.getName(), legacy.getName())));
  assertEquals(0, mapper.valueToTree(service.monitor(other.getId()).get("scenes")).size());
  assertThrows(IllegalArgumentException.class,
    () -> sceneService.saveScene(saved.getName(), "{}", "[]", "[]", "[]", other.getId()));
  assertEquals(project.getId(), scenes.findById(saved.getId()).orElseThrow().getProjectId());
 }
 @Test void eachRoundRetainsItsOwnSnapshotAndRemovalDoesNotDeleteSceneOrPm()throws Exception{
  var project=service.createProject("51館驗證");var scene=new SavedScene();scene.setName("51館5樓");scenes.saveAndFlush(scene);
  var sample=new PmTickSample();sample.setRunId("run-1");sample.setSceneId(scene.getId());sample.setTick(1);sample.setRuntimeJson("{}");samples.saveAndFlush(sample);
  var root=snapshot(10);String first=service.create(project.getId(),scene.getId(),scene.getName(),300,root);
  assertEquals(-1,tasks.findById(first).orElseThrow().getTick());assertFalse(mapper.readTree(tasks.findById(first).orElseThrow().getSnapshotJson()).path("ues").get(0).has("dlThroughput"));
  service.progress(first,1,300,"run-1",root);service.finish(first,"STOPPED","run-1","");
  ((ObjectNode)root.path("ues").get(0)).put("x",50);root.putArray("ues");
  var firstData=(java.util.List<?>)service.monitor(project.getId()).get("tasks");assertEquals(1,firstData.size());
  String second=service.create(project.getId(),scene.getId(),scene.getName(),300,snapshot(40));assertNotEquals(first,second);
  service.progress(second,2,300,"run-2",snapshot(60));service.finish(second,"COMPLETED","run-2","");
  assertEquals(10,mapper.readTree(tasks.findById(first).orElseThrow().getSnapshotJson()).path("ues").get(0).path("x").asInt());
  assertFalse(mapper.readTree(tasks.findById(first).orElseThrow().getSnapshotJson()).path("ues").get(0).has("pmTraffic"));
  assertEquals(2,((java.util.List<?>)service.monitor(project.getId()).get("tasks")).size());
  service.remove(project.getId(),first);assertTrue(scenes.existsById(scene.getId()));assertEquals(1,samples.count());assertTrue(tasks.existsById(second));
  assertEquals(1L,service.listProjects().get(0).get("taskCount"));
 }
 @Test void activeCardsCannotBeRemovedAndProjectScopeIsEnforced()throws Exception {
  var a=service.createProject("A");var b=service.createProject("B");String task=service.create(a.getId(),18L,"場景",300,snapshot(1));
  assertThrows(org.springframework.web.server.ResponseStatusException.class,()->service.remove(a.getId(),task));
  assertThrows(org.springframework.web.server.ResponseStatusException.class,()->service.remove(b.getId(),task));
  assertThrows(org.springframework.web.server.ResponseStatusException.class,()->service.requireTask(b.getId(),task));assertTrue(tasks.existsById(task));
  service.finish(task,"FAILED",null,"部署失敗");assertNotNull(tasks.findById(task).orElseThrow().getFinishedAt());
  service.remove(a.getId(),task);assertFalse(tasks.existsById(task));
 }
 @Test void restartKeepsLastSnapshotsAndMarksOnlyUnfinishedTasksStopped()throws Exception {
  var a=service.createProject("restart");String running=service.create(a.getId(),18L,"run",300,snapshot(1));service.progress(running,12,300,"run-id",snapshot(12));
  String done=service.create(a.getId(),19L,"done",10,snapshot(10));service.finish(done,"COMPLETED","finished-run","");
  String before=tasks.findById(running).orElseThrow().getSnapshotJson();tasks.flush();service.recover();entityManager.clear();
  // Bulk recovery bypasses already-managed entity instances.
  var row=tasks.findByProjectIdOrderByStartedAtDesc(a.getId());
  assertEquals(2,row.size());assertEquals("STOPPED",tasks.findById(running).orElseThrow().getStatus());assertEquals("COMPLETED",tasks.findById(done).orElseThrow().getStatus());assertEquals(12,tasks.findById(running).orElseThrow().getTick());assertEquals(before,tasks.findById(running).orElseThrow().getSnapshotJson());
 }
 @Test void detectsSharedGnbAcrossDifferentActiveScenesAndRejectsMissingProject()throws Exception {
  var p=service.createProject("shared");service.create(p.getId(),18L,"one",300,snapshot(1));var other=service.createProject("other-project");service.create(other.getId(),19L,"two",300,snapshot(2));
  assertEquals(java.util.List.of("510"),service.monitor(p.getId()).get("sharedGnbIds"));
  assertThrows(org.springframework.web.server.ResponseStatusException.class,()->service.create(null,18L,"missing",1,snapshot(1)));
  assertThrows(org.springframework.web.server.ResponseStatusException.class,()->service.createProject(" "));
 }
}
