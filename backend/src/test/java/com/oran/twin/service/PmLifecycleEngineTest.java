package com.oran.twin.service;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class PmLifecycleEngineTest {
    final ObjectMapper mapper=new ObjectMapper();
    ObjectNode root() throws Exception {return (ObjectNode)mapper.readTree("""
      {"scene":{"bandwidth":"100 MHz"},"rus":[{"id":"RU1","gnb_id":510},{"id":"RU2","gnb_id":510}],
       "ues":[{"id":"UE1","servingRuId":"RU1","active":true,"dl_demand":20,"ul_demand":5,"calculatedSinr":15}]}
      """);}
    ObjectNode config(double rrc,double drb,double ho){ObjectNode c=mapper.createObjectNode();c.put("rrcFailurePct",rrc);c.put("drbFailurePct",drb);c.put("hoFailurePct",ho);return PmLifecycleEngine.validate(c);}
    @Test void rrcFailureBlocksDrbAndTrafficAndRetriesOnlyAtInterval() throws Exception {
        var r=root();var context=mapper.createObjectNode();var c=config(100,0,0);
        var e=PmLifecycleEngine.advance(r,context,c,0);
        assertEquals(1,e.size());assertEquals("FAILURE",e.get(0).outcome());
        new UeThroughputService(mapper).applyRuntime(r);
        assertEquals(0,r.path("ues").get(0).path("dlThroughput").asDouble());
        assertTrue(PmLifecycleEngine.advance(r,context,c,1).isEmpty());
        assertEquals(1,PmLifecycleEngine.advance(r,context,c,3).size());
    }
    @Test void drbRetryDoesNotCreateAnotherRrcAttempt() throws Exception {
        var r=root();var context=mapper.createObjectNode();var c=config(0,100,0);
        assertEquals(2,PmLifecycleEngine.advance(r,context,c,0).size());
        var e=PmLifecycleEngine.advance(r,context,c,3);
        assertEquals(1,e.size());assertEquals("DRB",e.get(0).procedure());
    }
    @Test void handoverFailureKeepsSourceAndCountsOneAttemptPerRetry() throws Exception {
        var r=root();var context=mapper.createObjectNode();var c=config(0,0,100);
        PmLifecycleEngine.advance(r,context,c,0);
        ((ObjectNode)r.path("ues").get(0)).put("servingRuId","RU2");
        var e=PmLifecycleEngine.advance(r,context,c,3);
        assertEquals("RU1",r.path("ues").get(0).path("servingRuId").asText());
        var cells=PmLifecycleEngine.cells(r,e,1);
        assertEquals(1,cells.path("RU1").path("metrics").path("MM.HoExeIntraReq").asInt());
        assertEquals(0,cells.path("RU1").path("metrics").path("MM.HoExeIntraSucc").asInt());
    }
    @Test void sharedPrbsAreCountedOnceAndCellSwitchControlsAvailability() throws Exception {
        var r=root();var ue=(ObjectNode)r.path("ues").get(0);
        ue.put("rbStart",0);ue.put("rbWidth",110);ue.put("dlThroughput",10);
        var copy=ue.deepCopy();copy.put("id","UE2");((ArrayNode)r.path("ues")).add(copy);
        ((ObjectNode)r.path("rus").get(1)).put("enabled",false);
        var cells=PmLifecycleEngine.cells(r,java.util.List.of(),1);
        assertEquals(110,cells.path("RU1").path("rbDl").asInt());
        assertEquals(20*1e6/8,cells.path("RU1").path("metrics").path("AIRAN.VolumeDlBytes").asDouble());
        assertEquals(0,cells.path("RU2").path("metrics").path("Sys.CellAvail").asDouble());
    }
    @Test void validatesRatesAndSeedIsReproducible() throws Exception {
        assertThrows(IllegalArgumentException.class,()->config(101,0,0));
        var a=root();var b=root();var c=config(50,50,50);
        assertEquals(PmLifecycleEngine.advance(a,mapper.createObjectNode(),c,0),PmLifecycleEngine.advance(b,mapper.createObjectNode(),c,0));
    }

    @Test void movingWhileDrbPendingRequiresFreshRrcOnNewCell() throws Exception {
        var r=root();var context=mapper.createObjectNode();var c=config(0,100,0);
        PmLifecycleEngine.advance(r,context,c,0);
        ((ObjectNode)r.path("ues").get(0)).put("servingRuId","RU2");
        var e=PmLifecycleEngine.advance(r,context,c,1);
        assertEquals(2,e.size());assertEquals("RRC",e.get(0).procedure());
        assertEquals("RU2",e.get(0).ruId());
    }
    @Test void successfulInterGnbHandoverAndRuOutageHaveConsistentCounters() throws Exception {
        var r=root();var context=mapper.createObjectNode();var c=config(0,0,0);
        PmLifecycleEngine.advance(r,context,c,0);
        ((ObjectNode)r.path("rus").get(1)).put("gnb_id",610);
        ((ObjectNode)r.path("ues").get(0)).put("servingRuId","RU2");
        var e=PmLifecycleEngine.advance(r,context,c,3);
        assertEquals("SUCCESS",e.get(0).outcome());
        assertEquals(1,PmLifecycleEngine.cells(r,e,1).path("RU1").path("metrics").path("MM.HoExeInterSucc").asInt());
        ((ObjectNode)r.path("rus").get(1)).put("enabled",false);
        PmLifecycleEngine.advance(r,context,c,4);
        new UeThroughputService(mapper).applyRuntime(r);
        assertFalse(r.path("ues").get(0).path("pmConnected").asBoolean());
        assertEquals(0,r.path("ues").get(0).path("dlThroughput").asDouble());
    }
}
