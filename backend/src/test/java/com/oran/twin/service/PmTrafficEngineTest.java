package com.oran.twin.service;

import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import org.junit.jupiter.api.Test;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;

class PmTrafficEngineTest {
    final ObjectMapper mapper=new ObjectMapper();
    ObjectNode config(String json)throws Exception{return PmLifecycleEngine.validate(mapper.readTree(json));}
    ObjectNode root(double demand,double capacity)throws Exception {
        var root=(ObjectNode)mapper.readTree("""
            {"rus":[{"id":"RU1","gnb_id":510}],"ues":[{"id":"UE1","servingRuId":"RU1","active":true}]}
            """);
        var ue=(ObjectNode)root.path("ues").get(0);for(String d:List.of("dl","ul")){ue.put(d+"_demand",demand);ue.put(d+"Throughput",capacity);}return root;
    }
    void capacity(ObjectNode root,double rate){for(String d:List.of("dl","ul"))((ObjectNode)root.path("ues").get(0)).put(d+"Throughput",rate);}
    JsonNode stats(ObjectNode root){return root.path("ues").get(0).path("pmTraffic").path("ul");}
    @Test void packetConservationWithOverflowAndActualGoodput()throws Exception {
        var root=root(8,4);var context=mapper.createObjectNode();var c=config("{\"packetBytes\":1000,\"queueCapacityPackets\":10}");
        PmTrafficEngine.prepare(root,context,1,0);var metrics=PmTrafficEngine.finish(root,context,c,1,0);
        var r=stats(root);assertEquals(1000,r.path("offeredPackets").asLong());
        assertEquals(r.path("offeredPackets").asLong(),r.path("deliveredPackets").asLong()+r.path("droppedPackets").asLong()+r.path("pendingPackets").asLong());
        assertTrue(r.path("overflowDrops").asLong()>0);assertTrue(r.path("delayMs").asDouble()>5);
        assertEquals(4,root.path("ues").get(0).path("ulThroughput").asDouble(),.01);
        assertTrue(metrics.path("RU1").path("AIRAN.OverflowDropsUl").asDouble()>0);
    }
    @Test void radioErrorsConsumeCapacityButNeverCountAsSuccessfulThroughput()throws Exception {
        var root=root(8,8);var context=mapper.createObjectNode();var c=config("{\"ulPacketLossPct\":100,\"packetBytes\":1000}");
        PmTrafficEngine.prepare(root,context,1,0);var traffic=PmTrafficEngine.finish(root,context,c,1,0);
        assertEquals(100,stats(root).path("lossPct").asDouble());assertTrue(stats(root).path("delayMs").isNull());
        assertEquals(0,root.path("ues").get(0).path("ulThroughput").asDouble());
        assertTrue(root.path("ues").get(0).path("dlThroughput").asDouble()>0);
        var cells=PmLifecycleEngine.cells(root,List.of(),1);PmTrafficEngine.merge(cells,traffic);
        assertEquals(1000000,cells.path("RU1").path("metrics").path("DRB.PacketLossRateUl").asLong());
    }
    @Test void queuedTrafficCanDrainAfterOfferedLoadBecomesZero()throws Exception {
        var root=root(1,0);var context=mapper.createObjectNode();var c=config("{\"queueMaxDelayMs\":5000}");
        PmTrafficEngine.prepare(root,context,1,0);PmTrafficEngine.finish(root,context,c,1,0);
        assertTrue(stats(root).path("pendingPackets").asLong()>0);
        for(String d:List.of("dl","ul"))((ObjectNode)root.path("ues").get(0)).put(d+"_demand",0);
        PmTrafficEngine.prepare(root,context,2,1);
        assertTrue(root.path("ues").get(0).path("ul_demand").asDouble()>0);
        capacity(root,8);PmTrafficEngine.finish(root,context,c,2,1);
        assertEquals(0,root.path("ues").get(0).path("ul_demand").asDouble());
        assertEquals(0,stats(root).path("offeredPackets").asLong());assertTrue(stats(root).path("deliveredPackets").asLong()>0);
        assertEquals(0,stats(root).path("pendingPackets").asLong());
    }
    @Test void expiryAndRemovalResolveEveryQueuedPacketExactlyOnce()throws Exception {
        var root=root(1,0);var context=mapper.createObjectNode();var c=config("{\"queueMaxDelayMs\":50}");
        PmTrafficEngine.prepare(root,context,1,0);PmTrafficEngine.finish(root,context,c,1,0);
        assertTrue(stats(root).path("timeoutDrops").asLong()>0);
        long pending=stats(root).path("pendingPackets").asLong();root.putArray("ues");
        var m=PmTrafficEngine.finish(root,context,c,2,1);
        assertEquals(pending,m.path("RU1").path("AIRAN.ReleaseDropsUl").asLong());
        assertTrue(PmTrafficEngine.finish(root,context,c,3,2).isEmpty());
    }
    @Test void fixedSeedAndZeroTimeAreReproducible()throws Exception {
        var a=root(8,8);var b=a.deepCopy();var ca=mapper.createObjectNode();var cb=mapper.createObjectNode();var c=config("{\"ulPacketLossPct\":17}");
        PmTrafficEngine.prepare(a,ca,0,-1);PmTrafficEngine.finish(a,ca,c,0,-1);
        assertEquals(0,stats(a).path("offeredPackets").asLong());
        PmTrafficEngine.prepare(b,cb,0,-1);PmTrafficEngine.finish(b,cb,c,0,-1);
        capacity(a,8);capacity(b,8);PmTrafficEngine.prepare(a,ca,1,0);PmTrafficEngine.prepare(b,cb,1,0);
        assertEquals(PmTrafficEngine.finish(a,ca,c,1,0),PmTrafficEngine.finish(b,cb,c,1,0));
    }

    @Test void handoverTransfersPendingQueueWithoutCreatingNewOfferedPackets()throws Exception {
        var root=root(1,0);var context=mapper.createObjectNode();var c=config("{\"queueMaxDelayMs\":5000}");
        ((ArrayNode)root.path("rus")).addObject().put("id","RU2").put("gnb_id",510);
        PmTrafficEngine.prepare(root,context,1,0);PmTrafficEngine.finish(root,context,c,1,0);
        long pending=stats(root).path("pendingPackets").asLong();
        var ue=(ObjectNode)root.path("ues").get(0);ue.put("servingRuId","RU2");ue.put("ul_demand",0);ue.put("dl_demand",0);
        PmTrafficEngine.prepare(root,context,2,1);capacity(root,8);
        var traffic=PmTrafficEngine.finish(root,context,c,2,1);
        assertEquals(pending,traffic.path("RU1").path("AIRAN.TransferredOutPacketsUl").asLong());
        assertEquals(pending,traffic.path("RU2").path("AIRAN.TransferredInPacketsUl").asLong());
        assertEquals(0,stats(root).path("offeredPackets").asLong());assertEquals(pending,stats(root).path("deliveredPackets").asLong());
        var cells=PmLifecycleEngine.cells(root,java.util.List.of(),1);PmTrafficEngine.merge(cells,traffic);
        assertEquals(0,cells.path("RU1").path("metrics").path("AIRAN.PendingPacketsUl").asLong());
    }
}
