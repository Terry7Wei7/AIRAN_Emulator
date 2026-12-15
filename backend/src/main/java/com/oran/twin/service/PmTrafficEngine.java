package com.oran.twin.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;

/** FIFO packet cohorts at 10 ms resolution. No real sockets, PHY/HARQ or core network. */
public final class PmTrafficEngine {
    private PmTrafficEngine() {}
    private static final double STEP_MS=10;
    private static final class Batch {
        long count; final double arrival;
        Batch(long count,double arrival){this.count=count;this.arrival=arrival;}
    }
    public static void validate(JsonNode input,ObjectNode config) {
        bounded(input,config,"dlPacketLossPct",0,0,100,false);
        bounded(input,config,"ulPacketLossPct",0,0,100,false);
        bounded(input,config,"packetBytes",1500,64,9000,true);
        bounded(input,config,"queueCapacityPackets",1024,1,100000,true);
        bounded(input,config,"queueMaxDelayMs",1000,10,60000,true);
        bounded(input,config,"baseLatencyMs",5,0,10000,false);
    }
    static void bounded(JsonNode input,ObjectNode config,String key,double fallback,double min,double max,boolean integer) {
        JsonNode n=input==null?null:input.get(key);double value=n==null?fallback:n.asDouble(Double.NaN);
        if(!Double.isFinite(value)||value<min||value>max||(integer&&value!=Math.rint(value)))throw new IllegalArgumentException(key+" out of range");
        if(integer)config.put(key,(long)value);else config.put(key,value);
    }
    /** Add backlog to the scheduler demand, without changing the user's offered load. */
    public static void prepare(ObjectNode root,ObjectNode context,int tick,int previousTick) {
        ObjectNode traffic=context.with("traffic");
        for(JsonNode n:root.path("ues")) if(n instanceof ObjectNode ue) {
            ObjectNode state=traffic.with(ue.path("id").asText());
            for(String dir:List.of("dl","ul")) {
                String key=dir+"_demand";double demand=Math.max(0,ue.path(key).asDouble());
                if(!Double.isFinite(demand)||demand>1e6)throw new IllegalArgumentException("UE demand must be finite and <= 1000000 Mbps");
                state.put(dir+"OfferedMbps",demand);
                long pending=0;for(JsonNode b:state.path(dir).path("queue"))pending+=b.path("count").asLong();
                // Packet size is a run constant, so pendingBytes survives pause/restart.
                double backlog=state.path(dir).path("pendingBytes").asDouble();
                if(pending>0 && previousTick>=0)ue.put(key,demand+backlog*8/1e6/Math.max(1,tick-previousTick));
            }
        }
    }
    public static ObjectNode finish(ObjectNode root,ObjectNode context,JsonNode config,int tick,int previousTick) {
        ObjectNode traffic=context.with("traffic"),cellMetrics=JsonNodeFactory.instance.objectNode();
        Set<String> active=new HashSet<>();
        double seconds=previousTick<0?0:tick-previousTick;
        for(JsonNode n:root.path("ues")) if(n instanceof ObjectNode ue) {
            String id=ue.path("id").asText();ObjectNode state=traffic.with(id);
            String previousRu=state.path("ru").asText("");
            String ru=ue.path("servingRuId").asText("");
            if(ru.isEmpty()||(!ue.path("pmConnected").asBoolean(true)&&!previousRu.isEmpty()))ru=previousRu;
            if(!ru.isEmpty())state.put("ru",ru);
            if(!previousRu.isEmpty()&&!ru.isEmpty()&&!previousRu.equals(ru)) {
                for(String dir:List.of("dl","ul")) {
                    long count=0;for(JsonNode b:state.path(dir).path("queue"))count+=b.path("count").asLong();
                    String suffix=dir.equals("dl")?"Dl":"Ul";
                    add(cellMetrics.with(previousRu),"AIRAN.TransferredOutPackets"+suffix,count);
                    add(cellMetrics.with(ru),"AIRAN.TransferredInPackets"+suffix,count);
                }
            }
            boolean present=ue.path("active").asBoolean(true);
            if(present)active.add(id);
            ObjectNode display=ue.putObject("pmTraffic");
            for(String dir:List.of("dl","ul")) {
                double offered=state.path(dir+"OfferedMbps").asDouble();
                double scheduled=ue.path(dir+"Throughput").asDouble();
                ue.put(dir+"ScheduledMbps",scheduled);
                ObjectNode result=step(state.with(dir),config,id,dir,offered,scheduled,seconds,tick,
                        !present||ue.path("pmCallDropped").asBoolean(false));
                display.set(dir,result);
                ue.put(dir+"_demand",offered);
                ue.put(dir+"Throughput",seconds==0?0:result.path("deliveredPackets").asLong()*config.path("packetBytes").asDouble()*8/1e6/seconds);
                ue.set(dir+"DelayMs",result.get("delayMs"));
                ue.put(dir+"PacketLossPct",result.path("lossPct").asDouble());
                if(!ru.isEmpty())accumulate(cellMetrics.with(ru),dir,result);
            }
        }
        // UE removed entirely from a population curve: account for every queued packet.
        List<String> gone=new ArrayList<>();traffic.fieldNames().forEachRemaining(id->{if(!active.contains(id))gone.add(id);});
        for(String id:gone) {
            ObjectNode state=(ObjectNode)traffic.get(id);String ru=state.path("ru").asText("");
            if(!ru.isEmpty())for(String dir:List.of("dl","ul")) {
                long pending=0;for(JsonNode b:state.path(dir).path("queue"))pending+=b.path("count").asLong();
                if(pending>0){ObjectNode r=JsonNodeFactory.instance.objectNode();r.put("droppedPackets",pending);r.put("releaseDrops",pending);accumulate(cellMetrics.with(ru),dir,r);}
            }
            traffic.remove(id);
        }
        return cellMetrics;
    }
    private static ObjectNode step(ObjectNode state,JsonNode config,String id,String dir,double offered,double scheduled,double seconds,int tick,boolean release) {
        long size=config.path("packetBytes").asLong(),limit=config.path("queueCapacityPackets").asLong();
        double deadline=config.path("queueMaxDelayMs").asDouble(),base=config.path("baseLatencyMs").asDouble();
        Deque<Batch> q=new ArrayDeque<>();long pending=0;
        for(JsonNode b:state.path("queue")){long count=b.path("count").asLong();if(count>0){q.add(new Batch(count,b.path("arrival").asDouble()));pending+=count;}}
        long offeredCount=0,delivered=0,overflow=0,expired=0,radio=0,released=0;double delaySum=0;
        double arrivals=state.path("arrivalCredit").asDouble(),service=state.path("serviceCredit").asDouble();
        if(release){released=pending;q.clear();pending=0;service=0;offered=0;}
        double start=(tick-seconds)*1000;
        for(int i=0;i<(int)Math.round(seconds*1000/STEP_MS);i++) {
            double now=start+(i+1)*STEP_MS;
            while(!q.isEmpty() && now-q.peek().arrival>=deadline){expired+=q.peek().count;pending-=q.remove().count;}
            arrivals+=offered*1e6/8*(STEP_MS/1000)/size;
            long count=(long)Math.floor(arrivals);arrivals-=count;offeredCount+=count;
            long accepted=Math.min(count,Math.max(0,limit-pending));overflow+=count-accepted;
            if(accepted>0){q.add(new Batch(accepted,now-STEP_MS/2));pending+=accepted;}
            // Never bank unused radio capacity across idle periods.
            service=pending==0?0:service+Math.max(0,scheduled)*1e6/8*(STEP_MS/1000);
            long budget=Math.min(pending,(long)Math.floor(service/size));service-=budget*size;
            while(budget>0 && !q.isEmpty()) {
                Batch batch=q.peek();long sent=Math.min(budget,batch.count);
                long failed=errors(sent,config.path(dir+"PacketLossPct").asDouble()/100,config.path("seed").asLong(),id,dir,tick,i,batch.arrival);
                radio+=failed;delivered+=sent-failed;delaySum+=(sent-failed)*(now-batch.arrival+base);
                pending-=sent;budget-=sent;batch.count-=sent;if(batch.count==0)q.remove();
            }
            if(pending==0)service=0;
        }
        ArrayNode batches=state.putArray("queue");for(Batch b:q){ObjectNode row=batches.addObject();row.put("count",b.count);row.put("arrival",b.arrival);}
        state.put("arrivalCredit",arrivals);state.put("serviceCredit",service);state.put("pendingBytes",pending*size);
        long dropped=overflow+expired+radio+released;
        ObjectNode r=JsonNodeFactory.instance.objectNode();r.put("offeredPackets",offeredCount);r.put("deliveredPackets",delivered);r.put("droppedPackets",dropped);
        r.put("overflowDrops",overflow);r.put("timeoutDrops",expired);r.put("radioDrops",radio);r.put("releaseDrops",released);r.put("pendingPackets",pending);r.put("delaySumMs",delaySum);
        if(delivered==0)r.putNull("delayMs");else r.put("delayMs",delaySum/delivered);
        r.put("lossPct",delivered+dropped==0?0:100.0*dropped/(delivered+dropped));return r;
    }
    private static long errors(long n,double p,long seed,String id,String dir,int tick,int substep,double arrival) {
        if(p<=0)return 0;if(p>=1)return n;
        Random random=new Random(seed ^ Objects.hash(id,dir,tick,substep,arrival));
        if(n<64){long count=0;for(int i=0;i<n;i++)if(random.nextDouble()<p)count++;return count;}
        // Bounded normal binomial approximation for large cohorts, avoiding per-packet objects.
        return Math.max(0,Math.min(n,Math.round(n*p+Math.sqrt(n*p*(1-p))*random.nextGaussian())));
    }
    private static void accumulate(ObjectNode m,String dir,JsonNode r) {
        String suffix=dir.equals("dl")?"Dl":"Ul";
        for(String k:List.of("offeredPackets","deliveredPackets","droppedPackets","overflowDrops","timeoutDrops","radioDrops","releaseDrops","delaySumMs")) {
            String key="AIRAN."+Character.toUpperCase(k.charAt(0))+k.substring(1)+suffix;
            m.put(key,m.path(key).asDouble()+r.path(k).asDouble());
        }
        m.put("AIRAN.PendingPackets"+suffix,m.path("AIRAN.PendingPackets"+suffix).asDouble()+r.path("pendingPackets").asDouble());
    }
    private static void add(ObjectNode m,String key,double value){m.put(key,m.path(key).asDouble()+value);}
    public static void merge(ObjectNode cells,ObjectNode traffic) {
        for(JsonNode cell:cells)if(cell.path("metrics") instanceof ObjectNode m) {
            m.put("AIRAN.PendingPacketsDl",0);m.put("AIRAN.PendingPacketsUl",0);
        }
        traffic.fields().forEachRemaining(e->{if(cells.path(e.getKey()).path("metrics") instanceof ObjectNode m)m.setAll((ObjectNode)e.getValue());});
        for(JsonNode c:cells) if(c.path("metrics") instanceof ObjectNode m) {
            for(String suffix:List.of("Dl","Ul")) {
                double delivered=m.path("AIRAN.DeliveredPackets"+suffix).asDouble(),dropped=m.path("AIRAN.DroppedPackets"+suffix).asDouble();
                m.put("AIRAN.Delay"+suffix+"Ms",delivered==0?0:m.path("AIRAN.DelaySumMs"+suffix).asDouble()/delivered);
                m.put("AIRAN.PacketLoss"+suffix+"Pct",delivered+dropped==0?0:100*dropped/(delivered+dropped));
            }
            double ul=m.path("AIRAN.PacketLossUlPct").asDouble()*10000;
            m.put("DRB.PacketLossRateUl",Math.round(ul));m.put("DRB.PacketLossRateUl.9",Math.round(ul));
        }
    }
}
