package com.oran.twin.service;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.oran.twin.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import jakarta.annotation.PreDestroy;
import java.util.*;
import java.util.concurrent.*;

@Service @RequiredArgsConstructor
public class SimulationJobService {
 private final ObjectMapper mapper;private final SavedSceneRepository scenes;private final SimulationStateRepository states;
 private final PmJournalService journal;private final SimulationStateService writer;private final PropagationSimulationService propagation;
 private final ProjectTaskService taskRecords;
 private final GnbProvisioningEngineService e2;private final O1AgentProvisioningService o1;
 private final ConcurrentMap<Long,Object> actions=new ConcurrentHashMap<>();
 private final ConcurrentMap<Long,Job> jobs=new ConcurrentHashMap<>();
 private final ScheduledExecutorService executor=Executors.newScheduledThreadPool(4,r->{var t=new Thread(r,"simulation-job");t.setDaemon(true);return t;});
 static final class Job {
  final Long id;final Long projectId;final String taskId;final ObjectNode root;final UeMotionEngine motion;int duration;volatile String status="STARTING",runId,error="";int tick=-1;
  ScheduledFuture<?> future;
  Job(Long id,Long projectId,String taskId,ObjectNode root,ObjectMapper mapper){this.id=id;this.projectId=projectId;this.taskId=taskId;this.root=root;duration=root.path("scene").path("ue_defaults").path("duration").asInt(300);motion=new UeMotionEngine(mapper,(ObjectNode)root.path("scene"));}
 }
 public Map<String,Object> start(Long id,JsonNode request) throws Exception {synchronized(actions.computeIfAbsent(id,key->new Object())){return startLocked(id,request);}}
 private Map<String,Object> startLocked(Long id,JsonNode request) throws Exception {
  var saved=scenes.findById(id).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"場景不存在"));
  ObjectNode root=mapper.createObjectNode();
  root.set("scene",request.has("scene")?request.path("scene").deepCopy():mapper.readTree(saved.getSceneJson()));
  root.set("rus",request.has("rus")?request.path("rus").deepCopy():mapper.readTree(saved.getRusJson()));
  root.set("ues",request.has("ues")?request.path("ues").deepCopy():mapper.readTree(saved.getUesJson()));
  root.set("walls",request.has("walls")?request.path("walls").deepCopy():mapper.readTree(saved.getWallsJson()==null?"[]":saved.getWallsJson()));
  validate(root);((ObjectNode)root.path("scene")).put("name",saved.getName());
  if(isActive(id))throw new ResponseStatusException(HttpStatus.CONFLICT,"此場景已有執行中的後端模擬");
  if(!request.path("projectId").isIntegralNumber() || !request.path("projectId").canConvertToLong())throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"請先選擇所屬專案");
  Long projectId=request.path("projectId").longValue();
  String taskId=taskRecords.create(projectId,id,saved.getName(),root.path("scene").path("ue_defaults").path("duration").asInt(300),root);
  var job=new Job(id,projectId,taskId,root,mapper);jobs.put(id,job);
  synchronized(job){job.future=executor.schedule(()->initialize(job),0,TimeUnit.MILLISECONDS);}return status(id,false);
 }
 private void validate(ObjectNode root){
  if(root.path("scene").path("digital_twin").path("enabled").asBoolean())throw new ResponseStatusException(HttpStatus.CONFLICT,"Digital Twin 模式請先切回模擬模式再啟動情境模擬");
  if(!root.path("scene").isObject() || !root.path("rus").isArray() || root.path("rus").isEmpty() || !root.path("ues").isArray() || !root.path("walls").isArray())throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"需提供 scene、至少一個 RU、UE 與牆面清單");
  int duration=root.path("scene").path("ue_defaults").path("duration").asInt(300);
  if(duration<1 || duration>86400 || root.path("ues").size()>512)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"模擬時間限 1–86400 秒，最多 512 個 UE");
  var d=root.path("scene").path("ue_defaults");String mode=d.path("mode").asText("random");if(!Set.of("static","random","route").contains(mode))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"未知 UE 移動模式");
  for(var point:d.path("timeline"))if(point.path("count").asInt(-1)<0 || point.path("count").asInt()>512 || point.path("t").asInt(-1)<0)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"無效 UE Population Curve");
  // Validate routes before deploying agents or starting PM.
  if(mode.equals("route") && (d.path("timeline").findValues("count").stream().anyMatch(n->n.asInt()>0) || java.util.stream.StreamSupport.stream(root.path("ues").spliterator(),false).anyMatch(ue->ue.path("behavior").path("mode").asText("inherit").equals("inherit"))))requireRoute(root.path("scene"),root.path("scene").path("default_ue_route_id").asText());
  for(var ue:root.path("ues")) {
   for(String key:List.of("dl_demand","ul_demand","speed"))if(ue.hasNonNull(key)&&(!ue.path(key).isNumber()||!Double.isFinite(ue.path(key).asDouble())||ue.path(key).asDouble()<0))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"無效 UE demand/speed");
   var behavior=ue.path("behavior");String local=behavior.path("mode").asText("inherit");
   if(!Set.of("inherit","static","random","route").contains(local))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"無效 UE 行為");
   if(behavior.path("startTime").asInt()<0 || (behavior.hasNonNull("endTime")&&behavior.path("endTime").asInt()<=behavior.path("startTime").asInt()))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"無效 UE 出現時間");
   if(local.equals("route"))requireRoute(root.path("scene"),behavior.path("routeId").asText());
  }
 }
 private void requireRoute(JsonNode scene,String id){for(var route:scene.path("ue_routes"))if(route.path("id").asText().equals(id)&&route.path("points").size()>=2)return;throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"指定路線需至少兩個節點");}
 private void initialize(Job job){synchronized(job){try{
  if(!job.status.equals("STARTING"))return;
  // Deployment reads saved RU identities, just as the existing deploy endpoint does.
  var saved=scenes.findById(job.id).orElseThrow();var savedRus=mapper.readTree(saved.getRusJson());
  if(!sameRadios(savedRus,job.root.path("rus")))throw new IllegalArgumentException("RU 設定已修改，請先儲存場景再開始模擬");
  e2.deployE2AgentsFromScene(job.id);o1.deployFromScene(job.id);
  job.runId=journal.start(job.id,job.root.path("scene").path("pm_config")).get("runId");job.root.put("pm_run_id",job.runId);job.status="RUNNING";
  job.root.set("ues",job.motion.step(job.root.path("ues"),0,true));calculate(job,0);schedule(job);
 }catch(Exception e){fail(job,e);}}}
 private boolean sameRadios(JsonNode saved,JsonNode requested){
  if(saved.size()!=requested.size())return false;
  for(var ru:requested){JsonNode match=null;for(var old:saved)if(old.path("id").asText().equals(ru.path("id").asText()))match=old;
   if(match==null)return false;for(String key:List.of("gnb_id","pci","cell_id","nci","x","y","tx_power","frequency","bandwidth_mhz","scs_khz"))if(match.hasNonNull(key)&&ru.hasNonNull(key)&&!match.get(key).asText().equals(ru.get(key).asText()))return false;
  }return true;
 }
 private void schedule(Job job){if(job.tick>=job.duration){finish(job,"COMPLETED");return;}job.future=executor.schedule(()->advance(job),1,TimeUnit.SECONDS);}
 private void advance(Job job){synchronized(job){if(!job.status.equals("RUNNING"))return;try{
  int tick=job.tick+1;job.motion.setScene((ObjectNode)job.root.path("scene"));job.root.set("ues",job.motion.step(job.root.path("ues"),tick,false));calculate(job,tick);schedule(job);
 }catch(Exception e){fail(job,e);}}}
 private void calculate(Job job,int tick)throws Exception{
  var adapter=new RuntimeTopologyAdapter(mapper);var topology=propagation.simulate(adapter.input(job.id,job.root));adapter.merge(job.root,topology);
  var saved=writer.saveLatestState(job.id,tick,job.root);var authoritative=(ObjectNode)mapper.readTree(saved.getSimulationJson());job.root.removeAll();job.root.setAll(authoritative);job.tick=tick;
  taskRecords.progress(job.taskId,tick,job.duration,job.runId,job.root);
 }
 @org.springframework.transaction.annotation.Transactional(rollbackFor=Exception.class)
 public Map<String,Object> clearUes(Long id) throws Exception {synchronized(actions.computeIfAbsent(id,key->new Object())){return clearLocked(id);}}
 private Map<String,Object> clearLocked(Long id) throws Exception {
  stop(id);
  var scene=scenes.findByIdForUpdate(id).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"場景不存在"));
  var job=jobs.get(id);
  ObjectNode root=job==null?mapper.createObjectNode():job.root.deepCopy();
  if(job==null){root.set("scene",mapper.readTree(scene.getSceneJson()));root.set("rus",mapper.readTree(scene.getRusJson()));root.set("walls",mapper.readTree(scene.getWallsJson()==null?"[]":scene.getWallsJson()));}
  root.putArray("ues");root.remove(List.of("pm","pm_run_id","radio_control_reservations","propagation_details","propagation_comparison"));
  ((ObjectNode)root.path("scene")).with("ue_defaults").putArray("timeline").addObject().put("t",0).put("count",0);
  scene.setUesJson("[]");scene.setSceneJson(root.path("scene").toString());scenes.save(scene);
  var stored=states.findBySceneId(id).orElse(null);if(stored!=null){stored.setSimulationJson(root.toString());stored.setTick(0);stored.setUpdatedAt(java.time.LocalDateTime.now());states.save(stored);}
  if(job!=null)synchronized(job){job.root.removeAll();job.root.setAll(root);job.status="CLEARED";job.tick=0;}
  var response=new LinkedHashMap<String,Object>(status(id,true));response.put("data",root);return response;
 }
 public Map<String,Object> stop(Long id){synchronized(actions.computeIfAbsent(id,key->new Object())){return stopLocked(id);}}
 private Map<String,Object> stopLocked(Long id){var job=jobs.get(id);if(job==null)return status(id,true);synchronized(job){if(job.status.equals("RUNNING")||job.status.equals("STARTING")){if(job.future!=null)job.future.cancel(false);finish(job,"STOPPED");}}return status(id,true);}
 private void finish(Job job,String status){job.status=status;try{if(job.runId!=null)journal.end(job.id,job.runId);}finally{taskRecords.finish(job.taskId,status,job.runId,job.error);}}
 private void fail(Job job,Exception e){job.error=e.getMessage()==null?e.getClass().getSimpleName():e.getMessage();finish(job,"FAILED");org.slf4j.LoggerFactory.getLogger(getClass()).error("Simulation job scene={} failed",job.id,e);}
 public Map<String,Object> status(Long id,boolean runtime){var job=jobs.get(id);if(job==null){var result=new LinkedHashMap<String,Object>();result.put("sceneId",id);result.put("status","IDLE");result.put("tick",0);if(runtime)states.findBySceneId(id).ifPresent(s->{try{result.put("data",mapper.readTree(s.getSimulationJson()));result.put("tick",s.getTick());}catch(Exception ignored){}});return result;}
  synchronized(job){var result=new LinkedHashMap<String,Object>();result.put("sceneId",id);result.put("projectId",job.projectId);result.put("taskId",job.taskId);result.put("status",job.status);result.put("tick",Math.max(0,job.tick));result.put("duration",job.duration);result.put("error",job.error);result.put("runId",job.runId);if(runtime)result.put("data",job.root.deepCopy());return result;}
 }
 public void stopTask(Long sceneId,String taskId){synchronized(actions.computeIfAbsent(sceneId,key->new Object())){
  var job=jobs.get(sceneId);
  if(job==null || !job.taskId.equals(taskId))throw new ResponseStatusException(HttpStatus.CONFLICT,"此任務不在目前程序執行；請重新整理狀態");
  stopLocked(sceneId);
 }}
 public boolean isActive(Long id){var job=jobs.get(id);return job!=null&&(job.status.equals("STARTING")||job.status.equals("RUNNING"));}
 public List<Map<String,Object>> list(){return jobs.keySet().stream().sorted().map(id->status(id,false)).toList();}
 public Map<String,Object> settings(Long id,JsonNode request){var job=jobs.get(id);if(job==null)throw new ResponseStatusException(HttpStatus.CONFLICT,"此場景沒有執行中的後端模擬");synchronized(job){
  if(!job.status.equals("RUNNING"))throw new ResponseStatusException(HttpStatus.CONFLICT,"模擬未執行中");
  // Only editable settings; positions, KPIs and control reservations stay server owned.
  var candidate=job.root.deepCopy();if(request.path("scene").isObject()){var s=(ObjectNode)candidate.path("scene");for(String key:List.of("ue_defaults","ue_routes","default_ue_route_id","ue_groups"))if(request.path("scene").has(key))s.set(key,request.path("scene").get(key).deepCopy());}
  mergeSettings(candidate,"ues",request,List.of("behavior","speed","dl_demand","ul_demand","groupId","populationSource","height"));
  mergeSettings(candidate,"rus",request,List.of("enabled","tx_power","azimuth","tilt","ant_gain","antenna_pattern"));
  validate(candidate);job.root.setAll(candidate);job.duration=candidate.path("scene").path("ue_defaults").path("duration").asInt(job.duration);if(job.tick>=job.duration){if(job.future!=null)job.future.cancel(false);finish(job,"COMPLETED");}return status(id,true);
 }}
 private void mergeSettings(ObjectNode root,String name,JsonNode patch,List<String> fields){for(var changed:patch.path(name))for(var value:root.path(name))if(value.path("id").asText().equals(changed.path("id").asText()))for(var key:fields)if(changed.has(key))((ObjectNode)value).set(key,changed.get(key).deepCopy());}
 @org.springframework.context.event.EventListener(org.springframework.boot.context.event.ApplicationReadyEvent.class)
 public void markInterruptedRuns(){journal.stopInterruptedRuns();taskRecords.recover();}
 @PreDestroy public void shutdown(){executor.shutdownNow();for(var job:jobs.values())synchronized(job){if(job.status.equals("RUNNING")||job.status.equals("STARTING"))finish(job,"STOPPED");}}
}
