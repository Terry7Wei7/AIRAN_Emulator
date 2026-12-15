package com.oran.twin.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;

/** Event-level approximation; does not generate RRC/DRB protocol packets. */
public class PmLifecycleEngine {
    public record Event(String ueId, String ruId, String targetRuId, String procedure, String outcome) {}
    public static ObjectNode validate(JsonNode input) {
        ObjectNode c = JsonNodeFactory.instance.objectNode();
        for (String key : List.of("rrcFailurePct", "drbFailurePct", "hoFailurePct")) {
            JsonNode v = input == null ? null : input.get(key);
            double value = v == null ? 0 : v.asDouble(Double.NaN);
            if (!Double.isFinite(value) || value < 0 || value > 100) throw new IllegalArgumentException(key+" must be 0..100");
            c.put(key,value);
        }
        int retry = input == null ? 3 : input.path("retrySeconds").asInt(3);
        if (retry < 1 || retry > 300) throw new IllegalArgumentException("retrySeconds must be 1..300");
        c.put("retrySeconds",retry); c.put("seed",input == null ? 1 : input.path("seed").asLong(1));
        PmTrafficEngine.bounded(input,c,"reestabFailurePct",0,0,100,false);
        PmTrafficEngine.bounded(input,c,"rlfPctPerMinute",0,0,100,false);
        PmTrafficEngine.bounded(input,c,"rlfSinrThresholdDb",-10,-50,30,false);
        PmTrafficEngine.bounded(input,c,"rlfTimeoutSeconds",2,1,60,true);
        PmTrafficEngine.bounded(input,c,"contextRetentionSeconds",30,0,600,true);
        PmTrafficEngine.bounded(input,c,"reestabMaxAttempts",3,1,20,true);
        PmTrafficEngine.bounded(input,c,"reestabWindowSeconds",30,2,600,true);
        PmTrafficEngine.validate(input,c);
        return c;
    }
    private static boolean success(JsonNode config, String key, String ue, String proc, int tick) {
        // Each event has a deterministic draw, independent of HTTP retries and UE iteration order.
        long seed=config.path("seed").asLong() ^ ((long)Objects.hash(ue,proc,tick)<<32) ^ Objects.hash(proc,ue,tick);
        return new Random(seed).nextDouble()*100 >= config.path(key).asDouble();
    }
    private static String serving(JsonNode ue) { return ue.path("servingRuId").asText(ue.path("serving_ru_id").asText("")); }
    public static List<Event> advance(ObjectNode root, ObjectNode context, JsonNode config, int tick) {
        ObjectNode users=context.with("users"); Set<String> active=new HashSet<>();
        Map<String,JsonNode> rus=new HashMap<>();root.path("rus").forEach(r->rus.put(r.path("id").asText(),r));
        List<Event> events=new ArrayList<>();
        for(JsonNode node:root.path("ues")) {
            if(!(node instanceof ObjectNode ue))continue;
            String id=ue.path("id").asText();ue.put("pmConnected",false);ue.put("pmHandoverFailed",false);ue.put("pmCallDropped",false);
            if(!ue.path("active").asBoolean(true)){ue.put("pmConnectionState","INACTIVE");continue;}
            active.add(id);ObjectNode state=users.with(id);
            String target=serving(ue),old=state.path("ru").asText("");
            boolean targetUp=up(rus,target),oldUp=up(rus,old);
            String status=state.path("status").asText("IDLE");
            boolean recovering=status.equals("REESTABLISHING");
            if(status.equals("CONNECTED")) {
                double sinr=measurementSinr(ue,old);
                int bad=(!oldUp||sinr<config.path("rlfSinrThresholdDb").asDouble())?state.path("badTicks").asInt()+1:0;
                state.put("badTicks",bad);
                double perMinute=config.path("rlfPctPerMinute").asDouble()/100;
                double perTick=1-Math.pow(1-perMinute,1.0/60);
                boolean injected=draw(config,id,"RLF",tick)<perTick;
                if(!oldUp||bad>=config.path("rlfTimeoutSeconds").asInt()||injected) {
                    state.put("status","REESTABLISHING");state.put("lossTick",tick);state.put("sourceRu",old);
                    state.put("sourceGnb",rus.containsKey(old)?rus.get(old).path("gnb_id").asText():"");
                    state.put("attempts",0);state.put("next",tick+config.path("retrySeconds").asInt());
                    events.add(new Event(id,old,target,"RADIO_LOSS","DISCONNECTED"));recovering=true;
                }
            }
            if(recovering) {
                recover(ue,state,rus,config,tick,events);
            } else {
                // An unfinished initial access cannot carry RRC context to another cell.
                if(!status.equals("CONNECTED") && !old.isEmpty() && (!oldUp||(!target.equals(old)&&targetUp))){state.removeAll();status="IDLE";}
                if(status.equals("CONNECTED") && !target.equals(old) && targetUp && tick>=state.path("next").asInt()) {
                    boolean ok=success(config,"hoFailurePct",id,"HO",tick);
                    events.add(new Event(id,old,target,"HO",ok?"SUCCESS":"FAILURE"));
                    state.put("next",tick+config.path("retrySeconds").asInt());
                    if(ok){ue.put("handoverTriggered",true);ue.put("handoverFromRuId",old);ue.put("handoverTargetRuId",target);state.put("ru",target);}
                    else {ue.put("pmHandoverFailed",true);ue.put("handoverTriggered",false);}
                } else if(!status.equals("CONNECTED") && targetUp && tick>=state.path("next").asInt()) {
                    state.put("ru",target);
                    boolean rrc=status.equals("RRC_CONNECTED")||success(config,"rrcFailurePct",id,"RRC",tick);
                    if(!status.equals("RRC_CONNECTED"))events.add(new Event(id,target,null,"RRC",rrc?"SUCCESS":"FAILURE"));
                    if(rrc){status=establishDrb(id,target,state,config,tick,events);}else status="RRC_RETRY";
                    state.put("status",status);state.put("next",tick+config.path("retrySeconds").asInt());
                }
            }
            String serving=state.path("ru").asText();
            boolean connected=state.path("status").asText().equals("CONNECTED")&&up(rus,serving);
            ue.put("pmConnected",connected);ue.put("pmConnectionState",state.path("status").asText("WAITING_CELL"));
            if(connected)setServing(ue,serving);
        }
        List<String> gone=new ArrayList<>();users.fieldNames().forEachRemaining(id->{if(!active.contains(id))gone.add(id);});gone.forEach(users::remove);
        return events;
    }
    private static boolean up(Map<String,JsonNode> rus,String id){return rus.containsKey(id)&&rus.get(id).path("enabled").asBoolean(true);}
    private static double draw(JsonNode config,String id,String procedure,int tick) {
        long seed=config.path("seed").asLong() ^ ((long)Objects.hash(id,procedure,tick)<<32) ^ Objects.hash(procedure,id,tick);
        return new Random(seed).nextDouble();
    }
    private static double measurementSinr(JsonNode ue,String ru) {
        for(JsonNode m:ue.path("cell_measurements"))if(m.path("ru_id").asText(m.path("ruId").asText()).equals(ru)) {
            JsonNode value=m.hasNonNull("sinr_db")?m.get("sinr_db"):m.get("sinrDb");
            if(value!=null&&value.isNumber())return value.asDouble();
        }
        // Absence of a value is unknown, never an invented low-SINR observation.
        JsonNode value=ue.get("calculatedSinr");return value!=null&&value.isNumber()?value.asDouble():Double.POSITIVE_INFINITY;
    }
    private static String establishDrb(String id,String ru,ObjectNode state,JsonNode config,int tick,List<Event> events) {
        boolean ok=success(config,"drbFailurePct",id,"DRB",tick);
        events.add(new Event(id,ru,null,"DRB",ok?"SUCCESS":"FAILURE"));return ok?"CONNECTED":"RRC_CONNECTED";
    }
    private static void recover(ObjectNode ue,ObjectNode state,Map<String,JsonNode> rus,JsonNode config,int tick,List<Event> events) {
        String id=ue.path("id").asText(),source=state.path("sourceRu").asText(),target=serving(ue);
        int elapsed=tick-state.path("lossTick").asInt();
        if(elapsed>=config.path("reestabWindowSeconds").asInt()) {dropCall(ue,state,config,tick,source,events);return;}
        if(tick<state.path("next").asInt()||!up(rus,target))return;
        // Re-establishment requires a usable radio target, not merely an enabled RU.
        if(measurementSinr(ue,target)<config.path("rlfSinrThresholdDb").asDouble())return;
        boolean retained=elapsed<=config.path("contextRetentionSeconds").asInt()
                && state.path("sourceGnb").asText().equals(rus.get(target).path("gnb_id").asText());
        boolean ok=success(config,"reestabFailurePct",id,"REESTAB",tick);
        events.add(new Event(id,source,target,"RRC_REESTAB",ok?(retained?"SUCCESS_WITH_CONTEXT":"SUCCESS_WITHOUT_CONTEXT"):"FAILURE"));
        state.put("attempts",state.path("attempts").asInt()+1);state.put("next",tick+config.path("retrySeconds").asInt());
        if(ok) {
            // Without context this represents the RRC Setup fallback completion.
            state.put("ru",target);state.put("badTicks",0);
            state.put("status",establishDrb(id,target,state,config,tick,events));
            events.add(new Event(id,source,target,"RLF_RESOLVED","RECOVERED"));
        } else if(state.path("attempts").asInt()>=config.path("reestabMaxAttempts").asInt())dropCall(ue,state,config,tick,source,events);
    }
    private static void dropCall(ObjectNode ue,ObjectNode state,JsonNode config,int tick,String source,List<Event> events) {
        events.add(new Event(ue.path("id").asText(),source,null,"CALL_DROP","FAILURE"));
        state.removeAll();state.put("status","IDLE");state.put("next",tick+config.path("retrySeconds").asInt());ue.put("pmCallDropped",true);
    }
    private static void setServing(ObjectNode ue,String id) {
        ue.put("servingRuId",id);
        for(JsonNode n:ue.path("cell_measurements")) if(n instanceof ObjectNode m) {
            boolean serving=m.path("ru_id").asText(m.path("ruId").asText()).equals(id);
            m.put("serving",serving); m.put("is_serving",serving); m.put("neighbor",!serving);
            if(serving) {
                if(m.has("sinr_db"))ue.set("calculatedSinr",m.get("sinr_db"));
                if(m.has("rsrp_dbm"))ue.set("calculatedRsrp",m.get("rsrp_dbm"));
                if(m.has("path_loss_db"))ue.set("pathLoss",m.get("path_loss_db"));
            }
        }
    }
    public static ObjectNode cells(ObjectNode root,List<Event> events,double seconds) {
        ObjectNode cells=JsonNodeFactory.instance.objectNode();
        for(JsonNode ru:root.path("rus")) {
            String id=ru.path("id").asText(); ObjectNode c=cells.putObject(id);
            int n=0; double dl=0,ul=0; Set<Integer> rbDl=new HashSet<>(), rbUl=new HashSet<>();
            for(JsonNode ue:root.path("ues")) if(ue.path("active").asBoolean(true) && serving(ue).equals(id)) {
                if(ue.path("pmConnectionState").asText().equals("CONNECTED") || ue.path("pmConnectionState").asText().equals("RRC_CONNECTED"))n++;
                dl+=ue.path("dlThroughput").asDouble(); ul+=ue.path("ulThroughput").asDouble();
                for(int k=0;k<ue.path("rbWidth").asInt();k++)rbDl.add(ue.path("rbStart").asInt()+k);
                for(int k=0;k<ue.path("rbWidthUl").asInt();k++)rbUl.add(ue.path("rbStartUl").asInt()+k);
            }
            JsonNode scene=root.path("scene");
            int bw=ru.path("bandwidth_mhz").asInt(Integer.parseInt(scene.path("bandwidth").asText("100 MHz").replaceAll("[^0-9]","")));
            int scs=ru.path("scs_khz").asInt(scene.path("scs_khz").asInt(30));
            double freq=RadioFrequency.parseMhz(ru.path("frequency").asText("4850 MHz"));
            int capacity=SimulatorService.configuredPrbCount(bw,scs,freq>=24250);
            if(capacity<=0) throw new IllegalArgumentException("Unsupported PM PRB capacity");
            boolean up=ru.path("enabled").asBoolean(true);
            c.put("gnb_id",ru.path("gnb_id").asText()); c.put("n",n); c.put("dl",dl); c.put("ul",ul);c.put("rbDl",rbDl.size());c.put("rbUl",rbUl.size());c.put("seconds",seconds);
            ObjectNode m=c.putObject("metrics");
            m.put("RRC.ConnMean",n);m.put("RRC.ConnMax",n);
            m.put("DRB.UEThpDl",n==0?0:dl*1000/n); m.put("DRB.UEThpUl",n==0?0:ul*1000/n);
            m.set("PDCP.UEThpDl",m.get("DRB.UEThpDl"));m.set("PDCP.UEThpUl",m.get("DRB.UEThpUl"));
            m.put("RRU.PrbUsedDl",rbDl.size());m.put("RRU.PrbUsedUl",rbUl.size());
            m.put("RRU.PrbTotDl",100.0*rbDl.size()/capacity);m.put("RRU.PrbTotUl",100.0*rbUl.size()/capacity);
            m.put("RRU.PrbAvailDl",up?capacity:0);m.put("RRU.PrbAvailUl",up?capacity:0);
            m.put("Sys.CellAvail",up?100:0);
            m.put("AIRAN.CellAvailableSeconds",up?seconds:0);m.put("AIRAN.MeasurementSeconds",seconds);
            m.put("AIRAN.CellThpDlKbps",dl*1000);m.put("AIRAN.CellThpUlKbps",ul*1000);
            m.put("AIRAN.VolumeDlBytes",dl*1e6/8*seconds);m.put("AIRAN.VolumeUlBytes",ul*1e6/8*seconds);
            for(String name:List.of("RRC.ReEstabAtt","RRC.ReEstabSuccWithUeContext","RRC.ReEstabSuccWithoutUeContext","RRC.ReEstabSuccWithoutUeContext.sum","AIRAN.ReestabFailureCount","AIRAN.RadioLinkFailureCount","AIRAN.CallDropCount","AIRAN.RecoveredCount","RRC.ConnEstabAtt.sum","RRC.ConnEstabSucc.sum","DRB.EstabAtt.sum","DRB.EstabSucc.sum","MM.HoExeIntraReq","MM.HoExeIntraSucc","MM.HoExeIntraFail","MM.HoExeInterReq","MM.HoExeInterSucc","MM.HoExeInterFail")) m.put(name,0);
        }
        Map<String,String> gnb=new HashMap<>();root.path("rus").forEach(r->gnb.put(r.path("id").asText(),r.path("gnb_id").asText()));
        for(Event e:events) {
            if(!cells.has(e.ruId()))continue;
            ObjectNode m=(ObjectNode)cells.path(e.ruId()).path("metrics");
            if(e.procedure().equals("RRC_REESTAB")) {
                increment(m,"RRC.ReEstabAtt");
                if(e.outcome().equals("SUCCESS_WITH_CONTEXT"))increment(m,"RRC.ReEstabSuccWithUeContext");
                else if(e.outcome().equals("SUCCESS_WITHOUT_CONTEXT")){increment(m,"RRC.ReEstabSuccWithoutUeContext");increment(m,"RRC.ReEstabSuccWithoutUeContext.sum");}
                else increment(m,"AIRAN.ReestabFailureCount");
            } else if(e.procedure().equals("RADIO_LOSS"))increment(m,"AIRAN.RadioLinkFailureCount");
            else if(e.procedure().equals("CALL_DROP"))increment(m,"AIRAN.CallDropCount");
            else if(e.procedure().equals("RLF_RESOLVED"))increment(m,"AIRAN.RecoveredCount");
            else if(e.procedure().equals("HO")) {
                String p=Objects.equals(gnb.get(e.ruId()),gnb.get(e.targetRuId()))?"MM.HoExeIntra":"MM.HoExeInter";
                increment(m,p+"Req");increment(m,p+(e.outcome().equals("SUCCESS")?"Succ":"Fail"));
            } else if(e.procedure().equals("RRC") || e.procedure().equals("DRB")) {
                String p=e.procedure().equals("RRC")?"RRC.ConnEstab":"DRB.Estab";
                increment(m,p+"Att.sum");if(e.outcome().equals("SUCCESS"))increment(m,p+"Succ.sum");
                // Explicit simulator bucket: establishment cause 0, default 5QI 9.
                String bucket=e.procedure().equals("RRC")?".0":".9";
                increment(m,p+"Att"+bucket);if(e.outcome().equals("SUCCESS"))increment(m,p+"Succ"+bucket);
            }
        }
        return cells;
    }
    private static void increment(ObjectNode n,String key){n.put(key,n.path(key).asInt()+1);}
}
