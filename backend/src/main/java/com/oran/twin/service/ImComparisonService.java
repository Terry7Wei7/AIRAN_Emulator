package com.oran.twin.service;

import com.fasterxml.jackson.databind.*;
import com.oran.twin.entity.*;
import com.oran.twin.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;

@Service @RequiredArgsConstructor
public class ImComparisonService {
 private final ImComparisonRepository comparisons;
 private final SimulationStateRepository states;
 private final PmSimulationRunRepository runs;
 private final PmTickSampleRepository samples;
 private final ObjectMapper mapper;
 private static final int WINDOW=30;
 private record Value(int tick,double value){}
 private static final class Window {
  final List<Value> throughputBefore=new ArrayList<>(),sinrBefore=new ArrayList<>(),throughputAfter=new ArrayList<>(),sinrAfter=new ArrayList<>();
  boolean beforeLoaded;int afterCursor;
 }
 // Limited cache of compact windows, never raw runtime/PM documents.
 private final Map<String,Window> windows=Collections.synchronizedMap(new LinkedHashMap<>(64,.75f,true){
  @Override protected boolean removeEldestEntry(Map.Entry<String,Window> entry){return size()>256;}
 });
 private SimulationState state(Long sceneId){if(sceneId==null)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"請先選擇 IM 觀察場景");return states.findBySceneId(sceneId).orElseThrow(()->new ResponseStatusException(HttpStatus.BAD_REQUEST,"請先開始場景模擬"));}
 private JsonNode root(SimulationState state){try{return mapper.readTree(state.getSimulationJson());}catch(Exception e){throw new IllegalStateException("無法讀取模擬快照",e);}}
 private List<ImEdgeClassifier.User> cohort(ImComparisonRecord row){try{return Arrays.asList(mapper.readValue(row.getCohortJson(),ImEdgeClassifier.User[].class));}catch(Exception e){throw new IllegalStateException("無法讀取 Edge UE 名單",e);}}

 // Separate transactions see ticks committed while the remote SSH command is running.
 @Transactional(propagation=Propagation.REQUIRES_NEW)
 public String prepare(Long sceneId){
  var state=state(sceneId);var root=root(state);String runId=root.path("pm_run_id").asText();
  var run=runs.findById(runId).orElseThrow(()->new ResponseStatusException(HttpStatus.BAD_REQUEST,"請先開始新版情境模擬"));
  if(!run.getSceneId().equals(sceneId)||!"RUNNING".equals(run.getStatus()))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"觀察場景必須正在模擬中");
  var row=new ImComparisonRecord();row.setId(UUID.randomUUID().toString());row.setSceneId(sceneId);row.setRunId(runId);row.setBeforeTick(state.getTick());
  try{row.setCohortJson(mapper.writeValueAsString(ImEdgeClassifier.users(root).stream().filter(u->Boolean.TRUE.equals(u.edge())).toList()));}catch(Exception e){throw new IllegalStateException(e);}
  comparisons.save(row);return row.getId();
 }
 @Transactional(propagation=Propagation.REQUIRES_NEW)
 public boolean activate(String id,Long strategyRecordId){
  var row=comparisons.findById(id).orElseThrow();var current=state(row.getSceneId());
  if(!row.getRunId().equals(root(current).path("pm_run_id").asText())){row.setStatus("SUPERSEDED");comparisons.save(row);return false;}
  closeAll(captureStops());
  row.setStatus("ACTIVE");row.setAfterTick(current.getTick());row.setEnabledAt(java.time.Instant.now());row.setStrategyRecordId(strategyRecordId);comparisons.save(row);return true;
 }
 @Transactional(propagation=Propagation.REQUIRES_NEW)
 public void failed(String id){if(id!=null)comparisons.findById(id).filter(r->"PENDING".equals(r.getStatus())).ifPresent(r->{r.setStatus("FAILED");comparisons.save(r);});}
 @Transactional(propagation=Propagation.REQUIRES_NEW,readOnly=true)
 public Map<String,Integer> captureStops(){var result=new HashMap<String,Integer>();for(var row:comparisons.findByStatus("ACTIVE"))runs.findById(row.getRunId()).ifPresent(run->result.put(row.getId(),run.getLastTick()));return result;}
 @Transactional(propagation=Propagation.REQUIRES_NEW)
 public void closeAll(Map<String,Integer> cutoffs){for(var row:comparisons.findByStatus("ACTIVE")){
  row.setStatus("CLOSED");row.setEndTick(cutoffs.getOrDefault(row.getId(),row.getAfterTick()));row.setStoppedAt(java.time.Instant.now());comparisons.save(row);
 }}

 @Transactional(readOnly=true)
 public Map<String,Object> view(Long sceneId,String requestedTarget,String direction){
  if(!Set.of("dl","ul").contains(direction))throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"吞吐量方向必須為 dl 或 ul");
  var stored=states.findBySceneId(sceneId).orElse(null);if(stored==null)return Map.of("ready",false,"message","此場景尚無模擬資料，請先開始模擬。","cohort",List.of(),"points",List.of());
  var currentRoot=root(stored);String runId=currentRoot.path("pm_run_id").asText();var run=runs.findById(runId).orElse(null);
  if(run==null)return Map.of("ready",false,"message","此場景尚無 PM tick 紀錄，請先開始新版模擬。","cohort",List.of(),"points",List.of());
  var record=comparisons.findFirstBySceneIdAndRunIdAndStatusInOrderByCreatedAtDesc(sceneId,runId,List.of("ACTIVE","CLOSED")).orElse(null);
  var current=ImEdgeClassifier.users(currentRoot);var fixed=record==null?current.stream().filter(u->Boolean.TRUE.equals(u.edge())).toList():cohort(record);
  String target=fixed.stream().anyMatch(u->u.ueId().equals(requestedTarget))?requestedTarget:"all";
  var ids=fixed.stream().filter(u->target.equals("all")||u.ueId().equals(target)).map(ImEdgeClassifier.User::ueId).toList();
  int beforeTick=record==null?stored.getTick():record.getBeforeTick();Integer afterTick=record==null?null:record.getAfterTick();
  int end=record!=null&&record.getEndTick()!=null?Math.min(record.getEndTick(),stored.getTick()):stored.getTick();
  String key=(record==null?runId+":preview:"+beforeTick:record.getId())+":"+target+":"+direction+":"+ids;
  Window window;
  synchronized(windows){window=windows.computeIfAbsent(key,k->{var w=new Window();w.afterCursor=afterTick==null?-1:afterTick;return w;});}
  List<Map<String,Object>> points;
  synchronized(window){
   if(!window.beforeLoaded){readBefore(window,runId,beforeTick,ids,direction);window.beforeLoaded=true;}
   if(afterTick!=null && end>window.afterCursor)readAfter(window,runId,end,ids,direction);
   points=points(window,end);
  }
  var result=new LinkedHashMap<String,Object>();result.put("ready",true);result.put("runId",runId);result.put("currentTick",stored.getTick());result.put("window",WINDOW);result.put("target",target);result.put("direction",direction);result.put("cohort",fixed);result.put("current",current);result.put("points",points);
  if(record!=null){var event=new LinkedHashMap<String,Object>();event.put("id",record.getId());event.put("beforeTick",record.getBeforeTick());event.put("afterTick",record.getAfterTick());event.put("endTick",record.getEndTick());event.put("enabledAt",record.getEnabledAt());event.put("stoppedAt",record.getStoppedAt());result.put("comparison",event);}
  result.put("phase",record==null?"BEFORE":record.getEndTick()!=null?"CLOSED":!"RUNNING".equals(run.getStatus())?"ENDED":"AFTER");
  return result;
 }
 private boolean full(List<Value> values){return values.size()>=WINDOW;}
 private void readBefore(Window window,String runId,int tick,List<String> ids,String direction){
  if(ids.isEmpty())return;int cursor=tick;
  while(cursor>=0 && (!full(window.throughputBefore)||!full(window.sinrBefore))){
   var page=samples.findByRunIdAndTickLessThanEqualOrderByTickDesc(runId,cursor,PageRequest.of(0,50));if(page.isEmpty())break;
   for(var sample:page){append(window.throughputBefore,window.sinrBefore,sample,ids,direction);cursor=sample.getTick()-1;if(full(window.throughputBefore)&&full(window.sinrBefore))break;}
   if(page.size()<50)break;
  }
 }
 private void readAfter(Window window,String runId,int end,List<String> ids,String direction){
  if(ids.isEmpty()){window.afterCursor=end;return;}
  while(window.afterCursor<end && (!full(window.throughputAfter)||!full(window.sinrAfter))){
   var page=samples.findByRunIdAndTickGreaterThanAndTickLessThanEqualOrderByTickAsc(runId,window.afterCursor,end,PageRequest.of(0,50));if(page.isEmpty())break;
   for(var sample:page){append(window.throughputAfter,window.sinrAfter,sample,ids,direction);window.afterCursor=sample.getTick();if(full(window.throughputAfter)&&full(window.sinrAfter))break;}
   if(page.size()<50)break;
  }
 }
 private void append(List<Value> throughput,List<Value> sinr,PmTickSample sample,List<String> ids,String direction){
  try {JsonNode root=mapper.readTree(sample.getRuntimeJson());Map<String,JsonNode> users=new HashMap<>();for(var ue:root.path("ues"))users.put(ue.path("id").asText(),ue);
   Double rate=average(users,ids,direction.equals("dl")?"dlThroughput":"ulThroughput",false),signal=average(users,ids,"calculatedSinr",true);
   if(rate!=null&&!full(throughput))throughput.add(new Value(sample.getTick(),rate));if(signal!=null&&!full(sinr))sinr.add(new Value(sample.getTick(),signal));
  }catch(com.fasterxml.jackson.core.JsonProcessingException e){throw new IllegalStateException("PM 樣本解析失敗",e);}
 }
 private Double average(Map<String,JsonNode> users,List<String> ids,String field,boolean signal){
  double total=0;for(var id:ids){var ue=users.get(id);if(ue==null)return null;if(signal&&(!ue.path("active").asBoolean(true)||!ue.path("pmConnected").asBoolean(true)||ue.path("servingRuId").asText("").isBlank()))return null;
   Double value=ImEdgeClassifier.number(ue.path(field));if(value==null)return null;total+=value;
  }return ids.isEmpty()?null:total/ids.size();
 }
 private List<Map<String,Object>> points(Window w,int end){var points=new TreeMap<Integer,Map<String,Object>>();
  add(points,w.throughputBefore,"throughputBefore",Integer.MAX_VALUE);add(points,w.sinrBefore,"sinrBefore",Integer.MAX_VALUE);add(points,w.throughputAfter,"throughputAfter",end);add(points,w.sinrAfter,"sinrAfter",end);return new ArrayList<>(points.values());
 }
 private void add(Map<Integer,Map<String,Object>> target,List<Value> values,String field,int end){for(var value:values)if(value.tick()<=end){var row=target.computeIfAbsent(value.tick(),tick->{var point=new LinkedHashMap<String,Object>();point.put("tick",tick);point.put("throughputBefore",null);point.put("throughputAfter",null);point.put("sinrBefore",null);point.put("sinrAfter",null);return point;});row.put(field,value.value());}}
}
