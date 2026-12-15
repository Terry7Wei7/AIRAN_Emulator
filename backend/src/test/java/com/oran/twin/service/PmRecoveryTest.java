package com.oran.twin.service;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class PmRecoveryTest {
    final ObjectMapper mapper=new ObjectMapper();
    ObjectNode config(String json)throws Exception{return PmLifecycleEngine.validate(mapper.readTree(json));}
    ObjectNode root()throws Exception{return (ObjectNode)mapper.readTree("""
        {"rus":[{"id":"RU1","gnb_id":510},{"id":"RU2","gnb_id":510}],
         "ues":[{"id":"UE1","servingRuId":"RU1","calculatedSinr":15}]}
        """);}
    void outage(ObjectNode root){((ObjectNode)root.path("rus").get(0)).put("enabled",false);((ObjectNode)root.path("ues").get(0)).put("servingRuId","RU2");}
    @Test void outagePausesTrafficAndRecoversWithRetainedContext()throws Exception {
        var r=root();var ctx=mapper.createObjectNode();var c=config("{\"retrySeconds\":1}");
        PmLifecycleEngine.advance(r,ctx,c,0);outage(r);
        var loss=PmLifecycleEngine.advance(r,ctx,c,1);assertEquals("RADIO_LOSS",loss.get(0).procedure());
        assertFalse(r.path("ues").get(0).path("pmConnected").asBoolean());
        var recovered=PmLifecycleEngine.advance(r,ctx,c,2);
        assertEquals("SUCCESS_WITH_CONTEXT",recovered.get(0).outcome());
        assertTrue(r.path("ues").get(0).path("pmConnected").asBoolean());
        var cells=PmLifecycleEngine.cells(r,recovered,1);
        assertEquals(1,cells.path("RU1").path("metrics").path("RRC.ReEstabSuccWithUeContext").asInt());
        assertTrue(PmLifecycleEngine.advance(r,ctx,c,3).isEmpty());
    }
    @Test void expiredContextFallsBackWithoutContext()throws Exception {
        var r=root();var ctx=mapper.createObjectNode();var c=config("{\"retrySeconds\":1,\"contextRetentionSeconds\":0}");
        PmLifecycleEngine.advance(r,ctx,c,0);outage(r);PmLifecycleEngine.advance(r,ctx,c,1);
        assertEquals("SUCCESS_WITHOUT_CONTEXT",PmLifecycleEngine.advance(r,ctx,c,2).get(0).outcome());
    }
    @Test void boundedRetriesProduceOneTerminalDropThenFreshAccess()throws Exception {
        var r=root();var ctx=mapper.createObjectNode();var c=config("{\"retrySeconds\":1,\"reestabFailurePct\":100,\"reestabMaxAttempts\":2}");
        PmLifecycleEngine.advance(r,ctx,c,0);outage(r);PmLifecycleEngine.advance(r,ctx,c,1);
        assertEquals(1,PmLifecycleEngine.advance(r,ctx,c,2).size());
        var last=PmLifecycleEngine.advance(r,ctx,c,3);
        assertEquals(2,last.size());assertEquals("CALL_DROP",last.get(1).procedure());
        assertTrue(r.path("ues").get(0).path("pmCallDropped").asBoolean());
        var fresh=PmLifecycleEngine.advance(r,ctx,c,4);
        assertEquals("RRC",fresh.get(0).procedure());
    }
    @Test void lowSinrMustPersistAndNoTargetDoesNotCreateAttempts()throws Exception {
        var r=root();var ctx=mapper.createObjectNode();var c=config("{\"rlfTimeoutSeconds\":2,\"retrySeconds\":1,\"reestabWindowSeconds\":3}");
        PmLifecycleEngine.advance(r,ctx,c,0);var ue=(ObjectNode)r.path("ues").get(0);ue.put("calculatedSinr",-20);
        assertTrue(PmLifecycleEngine.advance(r,ctx,c,1).isEmpty());
        assertEquals("RADIO_LOSS",PmLifecycleEngine.advance(r,ctx,c,2).get(0).procedure());
        assertTrue(PmLifecycleEngine.advance(r,ctx,c,3).isEmpty());
        assertEquals("CALL_DROP",PmLifecycleEngine.advance(r,ctx,c,5).get(0).procedure());
    }
    @Test void invalidQueueAndRecoveryConfigurationIsRejected()throws Exception {
        for(String json:new String[]{"{\"packetBytes\":0}","{\"queueMaxDelayMs\":1}","{\"reestabMaxAttempts\":0}","{\"ulPacketLossPct\":101}"})
            assertThrows(IllegalArgumentException.class,()->config(json));
    }
}
