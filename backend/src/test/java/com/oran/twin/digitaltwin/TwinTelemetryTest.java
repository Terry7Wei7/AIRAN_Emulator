package com.oran.twin.digitaltwin;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import java.time.Instant;
import static org.junit.jupiter.api.Assertions.*;
class TwinTelemetryTest {
 final TwinTelemetry service=new TwinTelemetry(new ObjectMapper());
 byte[] message(String id,long timestamp,int sinr){return ("[{\"gnb_id\":\""+id+"\",\"timestamp\":"+timestamp+",\"cells\":[{\"cell_id\":\"abc\",\"ues\":[{\"ue_id\":27,\"sinr\":"+sinr+"}]}]}]").getBytes(java.nio.charset.StandardCharsets.UTF_8);}
 @Test void keepsIndependentGnbsAndIgnoresOldSnapshots()throws Exception{
  service.accept(message("131",100,5),Instant.EPOCH,false);service.accept(message("133",101,10),Instant.EPOCH,false);
  service.accept(message("131",99,1),Instant.EPOCH,false);
  var state=service.snapshot();assertEquals(2,state.path("gnbs").size());assertEquals(5,state.path("gnbs").get(0).path("cells").get(0).path("ues").get(0).path("sinr").asInt());
 }
 @Test void duplicateCannotRefreshReceivedTimeAndCopiesCannotMutateCache()throws Exception{
  service.accept(message("131",100,5),Instant.EPOCH,false);long revision=service.snapshot().path("revision").asLong();
  service.accept(message("131",100,5),Instant.EPOCH.plusSeconds(100),false);
  assertEquals(revision,service.snapshot().path("revision").asLong());assertEquals(Instant.EPOCH.toString(),service.snapshot().path("gnbs").get(0).path("receivedAt").asText());
  ((com.fasterxml.jackson.databind.node.ArrayNode)service.snapshot().path("gnbs")).removeAll();assertEquals(1,service.snapshot().path("gnbs").size());
 }
 @Test void invalidBatchDoesNotPartiallyReplaceInventory()throws Exception{
  service.accept(message("131",100,5),Instant.EPOCH,false);
  assertThrows(IllegalArgumentException.class,()->service.accept("[{\"gnb_id\":\"133\",\"timestamp\":101,\"cells\":[]},{}]".getBytes(),Instant.EPOCH,false));
  assertEquals(1,service.snapshot().path("gnbs").size());
 }
 @Test void retainedFlagPreservedAndFullGnbSnapshotReplacesMissingUes()throws Exception{
  service.accept(message("131",100,5),Instant.EPOCH,true);assertTrue(service.snapshot().path("gnbs").get(0).path("retained").asBoolean());
  service.accept("[{\"gnb_id\":\"131\",\"timestamp\":101,\"cells\":[]}]".getBytes(),Instant.EPOCH,false);
  assertEquals(0,service.snapshot().path("gnbs").get(0).path("cells").size());
 }
 @Test void rejectsAmbiguousUeIdentityWithinGnb(){
  String json=new String(message("131",100,5)).replace("{\"ue_id\":27,\"sinr\":5}","{\"ue_id\":27},{\"ue_id\":27}");
  assertThrows(IllegalArgumentException.class,()->service.accept(json.getBytes(),Instant.EPOCH,false));
 }
 @Test void keepsOnlyRequestedGnbsInBothLiveCacheAndArchivedPayload()throws Exception{
  String mixed="["+new String(message("131",100,5)).substring(1,new String(message("131",100,5)).length()-1)
   +","+new String(message("610",100,5)).substring(1,new String(message("610",100,5)).length()-1)+"]";
  byte[] archived=service.accept(mixed.getBytes(),Instant.EPOCH,false);
  var filtered=new ObjectMapper().readTree(archived);assertEquals(1,filtered.size());assertEquals("131",filtered.get(0).path("gnb_id").asText());
  assertEquals(1,service.snapshot().path("gnbs").size());assertNull(service.accept(message("610",101,5),Instant.EPOCH,false));
  for(String id:new String[]{"133","135","141"})assertNotNull(service.accept(message(id,100,5),Instant.EPOCH,false));
  assertEquals(4,service.snapshot().path("gnbs").size());
 }

}
