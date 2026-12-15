package com.oran.twin.service;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.oran.twin.entity.*;
import com.oran.twin.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import java.util.*;

@Service @RequiredArgsConstructor
public class PmJournalService {
    private final PmSimulationRunRepository runs;
    private final PmTickSampleRepository samples;
    private final PmProcedureEventRepository events;
    private final SavedSceneRepository scenes;
    private final ObjectMapper mapper;
    private final RadioRbPolicyService rbPolicy;

    @Transactional
    public Map<String,String> start(Long sceneId,JsonNode config) throws Exception {
        ObjectNode validated=PmLifecycleEngine.validate(config);
        scenes.findByIdForUpdate(sceneId).orElseThrow(()->new IllegalArgumentException("Unknown scene"));
        runs.findFirstBySceneIdOrderByStartedAtDesc(sceneId).ifPresent(old->{old.setStatus("SUPERSEDED");runs.save(old);});
        rbPolicy.resetForSimulation(sceneId);
        PmSimulationRun run=new PmSimulationRun();run.setId(UUID.randomUUID().toString());run.setSceneId(sceneId);
        run.setLastTick(-1);run.setStatus("RUNNING");run.setStartedAt(java.time.Instant.now());run.setContextJson("{}");run.setConfigJson(validated.toString());runs.save(run);
        return Map.of("status","RESET","runId",run.getId());
    }
    @Transactional public void stopInterruptedRuns(){for(var run:runs.findByStatus("RUNNING")){run.setStatus("STOPPED");runs.save(run);}}
    public PmSimulationRun requireRun(Long sceneId,String id) {
        PmSimulationRun run=runs.findById(id).orElseThrow(()->new ResponseStatusException(HttpStatus.CONFLICT,"Unknown simulation run"));
        if(!run.getSceneId().equals(sceneId) || !"RUNNING".equals(run.getStatus()))throw new ResponseStatusException(HttpStatus.CONFLICT,"Simulation run has ended or been replaced");
        return run;
    }
    public Optional<PmTickSample> replay(String id,int tick){return samples.findByRunIdAndTick(id,tick);}
    public ObjectNode context(PmSimulationRun run) throws Exception {return (ObjectNode)mapper.readTree(run.getContextJson());}
    public ObjectNode configuration(PmSimulationRun run) throws Exception {
        // Runs saved by phase one have no queue/recovery settings yet.
        return PmLifecycleEngine.validate(mapper.readTree(run.getConfigJson()));
    }
    public List<PmLifecycleEngine.Event> advance(PmSimulationRun run,ObjectNode root,ObjectNode context,int tick) throws Exception {
        if(tick<0 || tick!=run.getLastTick()+1)throw new ResponseStatusException(HttpStatus.CONFLICT,"PM tick must increase and start at zero");
        return PmLifecycleEngine.advance(root,context,configuration(run),tick);
    }
    public void record(PmSimulationRun run,ObjectNode root,ObjectNode context,List<PmLifecycleEngine.Event> emitted,int tick) {
        record(run,root,context,emitted,tick,mapper.createObjectNode());
    }
    public void record(PmSimulationRun run,ObjectNode root,ObjectNode context,List<PmLifecycleEngine.Event> emitted,int tick,ObjectNode traffic) {
        double duration=run.getLastTick()<0?0:tick-run.getLastTick();
        ObjectNode cells=PmLifecycleEngine.cells(root,emitted,duration);
        PmTrafficEngine.merge(cells,traffic);
        ObjectNode summary=context.with("summary");
        cells.fields().forEachRemaining(entry->{
            JsonNode cell=entry.getValue(),m=cell.path("metrics");ObjectNode total=summary.with(entry.getKey());
            m.fields().forEachRemaining(f->{String k=f.getKey();double v=f.getValue().asDouble();
                if(isCounter(k))total.put(k,total.path(k).asDouble()+v);
                else if(k.equals("RRC.ConnMax"))total.put(k,Math.max(total.path(k).asDouble(),v));
                else {String sum=k+"_weighted";total.put(sum,total.path(sum).asDouble()+v*duration);total.put(k,v);}
            });
            total.put("Accessibility",rate(total,"RRC.ConnEstabSucc.sum","RRC.ConnEstabAtt.sum"));
            total.put("DrbSetupSuccessRate",rate(total,"DRB.EstabSucc.sum","DRB.EstabAtt.sum"));
            total.put("Mobility",rate(total,"MM.HoExeIntraSucc","MM.HoExeIntraReq"));
            for(String dir:List.of("Dl","Ul")) {
                double delivered=total.path("AIRAN.DeliveredPackets"+dir).asDouble(),dropped=total.path("AIRAN.DroppedPackets"+dir).asDouble();
                total.put("AIRAN.Delay"+dir+"Ms",delivered==0?0:total.path("AIRAN.DelaySumMs"+dir).asDouble()/delivered);
                total.put("AIRAN.PacketLoss"+dir+"Pct",delivered+dropped==0?0:100*dropped/(delivered+dropped));
            }
            total.put("DRB.PacketLossRateUl",Math.round(total.path("AIRAN.PacketLossUlPct").asDouble()*10000));
            total.set("DRB.PacketLossRateUl.9",total.get("DRB.PacketLossRateUl"));
            double attempts=total.path("RRC.ReEstabAtt").asDouble();
            total.put("AIRAN.ReestabFailurePct",attempts==0?0:100*total.path("AIRAN.ReestabFailureCount").asDouble()/attempts);
            double resolved=total.path("AIRAN.RecoveredCount").asDouble()+total.path("AIRAN.CallDropCount").asDouble();
            total.put("AIRAN.CallDropRatePct",resolved==0?0:100*total.path("AIRAN.CallDropCount").asDouble()/resolved);
            total.put("AIRAN.RetainabilityPct",100-total.path("AIRAN.CallDropRatePct").asDouble());
            double elapsed=total.path("AIRAN.MeasurementSeconds").asDouble();
            total.put("CellAvailability",elapsed==0?m.path("Sys.CellAvail").asDouble():100*total.path("AIRAN.CellAvailableSeconds").asDouble()/elapsed);
        });
        java.time.Instant recordedAt=java.time.Instant.now();
        ObjectNode pm=root.putObject("pm");pm.put("recordedAtEpochMs",recordedAt.toEpochMilli());pm.put("runId",run.getId());pm.put("tick",tick);pm.set("events",mapper.valueToTree(emitted));pm.set("cells",cells);pm.set("summary",summary.deepCopy());
        root.put("pm_run_id",run.getId());
        PmTickSample sample=new PmTickSample();sample.setRunId(run.getId());sample.setSceneId(run.getSceneId());sample.setTick(tick);sample.setDurationSeconds(duration);sample.setRecordedAt(recordedAt);sample.setCellsJson(cells.toString());sample.setRuntimeJson(root.toString());samples.save(sample);
        for(var e:emitted){PmProcedureEvent event=new PmProcedureEvent();event.setRunId(run.getId());event.setSceneId(run.getSceneId());event.setTick(tick);event.setUeId(e.ueId());event.setRuId(e.ruId());event.setTargetRuId(e.targetRuId());event.setProcedureName(e.procedure());event.setOutcome(e.outcome());events.save(event);}
        run.setLastTick(tick);run.setContextJson(context.toString());runs.save(run);
    }
    public static boolean isCounter(String k){return k.contains("EstabAtt")||k.contains("EstabSucc")||k.startsWith("MM.Ho")||k.endsWith("Seconds")||k.endsWith("Bytes")||k.startsWith("RRC.ReEstab")||k.endsWith("Count")||k.startsWith("AIRAN.DelaySumMs")||((k.startsWith("AIRAN.")&&(k.contains("Packets")||k.contains("Drops")))&&!k.contains("Pending"));}
    private static double rate(JsonNode n,String succ,String att){double a=n.path(att).asDouble();return a==0?100:100*n.path(succ).asDouble()/a;}
    @Transactional
    public void end(Long sceneId,String id){scenes.findByIdForUpdate(sceneId).orElseThrow();runs.findById(id).filter(r->r.getSceneId().equals(sceneId)&&r.getStatus().equals("RUNNING")).ifPresent(r->{r.setStatus("STOPPED");runs.save(r);});}
}
