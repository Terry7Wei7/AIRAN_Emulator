package com.oran.twin.service;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.oran.twin.entity.*;
import com.oran.twin.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;
@Service @RequiredArgsConstructor
public class ProjectTaskService {
 private final SavedSceneRepository scenes;
 private final SimulationProjectRepository projects;private final ProjectSimulationTaskRepository tasks;private final ObjectMapper mapper;
 public static boolean active(String status){return Set.of("STARTING","RUNNING").contains(status);}
 @Transactional public SimulationProject createProject(String name){
  if(name==null || name.trim().isEmpty() || name.trim().length()>120)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"專案名稱需為 1–120 個字元");
  name=name.trim();if(projects.existsByName(name))throw new ResponseStatusException(HttpStatus.CONFLICT,"專案名稱已存在");
  var p=new SimulationProject();p.setName(name);return projects.saveAndFlush(p);
 }
 @Transactional(readOnly=true) public List<Map<String,Object>> listProjects(){
  var grouped=new HashMap<Long,Map<String,Long>>();for(var row:tasks.counts())grouped.computeIfAbsent(row.getProjectId(),id->new HashMap<>()).put(row.getStatus(),row.getTotal());
  return projects.findAllByOrderByCreatedAtDesc().stream().map(p->{var result=new LinkedHashMap<String,Object>();result.put("id",p.getId());result.put("name",p.getName());result.put("createdAt",p.getCreatedAt());var counts=grouped.getOrDefault(p.getId(),Map.of());result.put("counts",counts);result.put("taskCount",counts.values().stream().mapToLong(Long::longValue).sum());return (Map<String,Object>)result;}).toList();
 }
 @Transactional(readOnly=true) public Map<String,Object> monitor(Long projectId){
  var p=projects.findById(projectId).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"專案不存在"));
  var rows=tasks.findByProjectIdOrderByStartedAtDesc(projectId);var result=new LinkedHashMap<String,Object>();result.put("id",p.getId());result.put("name",p.getName());result.put("tasks",rows.stream().map(this::view).toList());
  result.put("scenes", scenes.findProjectScenes(projectId));
  // Same gNB deployment names can be shared across scenes; do not imply agent isolation.
  var projectGnbIds=new HashSet<String>();for(var task:rows)if(active(task.getStatus()))for(var ru:data(task).path("rus"))if(ru.hasNonNull("gnb_id"))projectGnbIds.add(ru.path("gnb_id").asText());
  var owners=new HashMap<String,Set<Long>>();for(var task:tasks.findByStatusIn(Set.of("STARTING","RUNNING")))for(var ru:data(task).path("rus"))if(ru.hasNonNull("gnb_id"))owners.computeIfAbsent(ru.path("gnb_id").asText(),key->new HashSet<>()).add(task.getSceneId());
  result.put("sharedGnbIds",owners.entrySet().stream().filter(e->projectGnbIds.contains(e.getKey()) && e.getValue().size()>1).map(Map.Entry::getKey).sorted().toList());return result;
 }
 @Transactional public String create(Long projectId,Long sceneId,String name,int duration,JsonNode root){
  if(projectId==null || !projects.existsById(projectId))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"請先選擇有效的所屬專案");
  var row=new ProjectSimulationTask();row.setId(UUID.randomUUID().toString());row.setProjectId(projectId);row.setSceneId(sceneId);row.setSceneName(name);row.setDuration(duration);var initial=snapshot(root);
  for(var ue:initial.path("ues"))((ObjectNode)ue).remove(List.of("servingRuId","pmConnected","dlThroughput","ulThroughput","calculatedRsrp","calculatedSinr","cqi","mcsIndex","rbStart","rbWidth"));
  row.setSnapshotJson(initial.toString());tasks.save(row);return row.getId();
 }
 @Transactional public void progress(String id,int tick,int duration,String runId,JsonNode root){
  var task=tasks.lock(id).orElseThrow(()->new IllegalStateException("模擬任務紀錄不存在"));if(!active(task.getStatus()))throw new IllegalStateException("模擬任務已結束");
  task.setTick(tick);task.setDuration(duration);task.setRunId(runId);task.setStatus("RUNNING");task.setSnapshotJson(snapshot(root).toString());tasks.save(task);
 }
 @Transactional public void finish(String id,String status,String runId,String error){
  tasks.lock(id).filter(t->active(t.getStatus())).ifPresent(t->{t.setStatus(status);t.setRunId(runId);t.setError(error==null?"":error);t.setFinishedAt(java.time.Instant.now());tasks.save(t);});
 }
 @Transactional(readOnly=true) public ProjectSimulationTask requireTask(Long projectId,String id){return tasks.findById(id).filter(t->t.getProjectId().equals(projectId)).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"任務不存在"));}
 @Transactional public void remove(Long projectId,String id){var task=tasks.lock(id).filter(t->t.getProjectId().equals(projectId)).orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"任務不存在"));if(active(task.getStatus()))throw new ResponseStatusException(HttpStatus.CONFLICT,"請先停止任務，再移除卡片");tasks.delete(task);}
 @Transactional public void recover(){tasks.recover(java.time.Instant.now());}
 private JsonNode data(ProjectSimulationTask task){try{return mapper.readTree(task.getSnapshotJson());}catch(Exception e){throw new IllegalStateException("任務快照解析失敗",e);}}
 private Map<String,Object> view(ProjectSimulationTask t){var result=new LinkedHashMap<String,Object>();result.put("id",t.getId());result.put("projectId",t.getProjectId());result.put("sceneId",t.getSceneId());result.put("sceneName",t.getSceneName());result.put("status",t.getStatus());result.put("tick",t.getTick());result.put("duration",t.getDuration());result.put("runId",t.getRunId());result.put("error",t.getError());result.put("startedAt",t.getStartedAt());result.put("finishedAt",t.getFinishedAt());result.put("data",data(t));return result;}
 private ObjectNode snapshot(JsonNode root){var result=mapper.createObjectNode();for(String key:List.of("scene","rus","walls"))if(root.has(key))result.set(key,root.get(key).deepCopy());
  var users=result.putArray("ues");for(var ue:root.path("ues")){var copy=users.addObject();for(String key:List.of("id","x","y","active","pmConnected","activityStatus","servingRuId","speed","dlThroughput","ulThroughput","calculatedRsrp","calculatedSinr","cqi","mcsIndex","rbStart","rbWidth"))if(ue.has(key))copy.set(key,ue.get(key).deepCopy());}return result;
 }
}
