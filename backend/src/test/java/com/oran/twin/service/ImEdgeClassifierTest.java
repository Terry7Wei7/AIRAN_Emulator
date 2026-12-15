package com.oran.twin.service;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class ImEdgeClassifierTest {
 final ObjectMapper mapper=new ObjectMapper();
 ObjectNode root()throws Exception{return (ObjectNode)mapper.readTree("""
  {"rus":[{"id":"RU1","frequency":"4850 MHz"},{"id":"RU2","frequency":"4.85 GHz"},{"id":"OFF","frequency":"4850 MHz","enabled":false},{"id":"OTHER","frequency":"3500 MHz"}],
   "ues":[{"id":"UE1","servingRuId":"RU1","cell_measurements":[{"ru_id":"RU1","rsrp_dbm":-65},{"ru_id":"RU2","rsrp_dbm":-72},{"ru_id":"OFF","rsrp_dbm":-66},{"ru_id":"OTHER","rsrp_dbm":-60}]}]}
  """);}
 @Test void selectsStrongestEnabledCochannelNeighborAndAppliesInclusiveSirBoundary()throws Exception{
  var root=root();var user=ImEdgeClassifier.users(root).get(0);assertEquals("RU2",user.neighborRuId());assertEquals(7,user.differenceDb());assertTrue(user.edge());
  ((ObjectNode)root.path("ues").get(0).path("cell_measurements").get(1)).put("rsrp_dbm",-77);
  assertTrue(ImEdgeClassifier.users(root).get(0).edge());
  ((ObjectNode)root.path("ues").get(0).path("cell_measurements").get(0)).put("rsrp_dbm",-80);
  ((ObjectNode)root.path("ues").get(0).path("cell_measurements").get(1)).put("rsrp_dbm",-105);
  assertTrue(ImEdgeClassifier.users(root).get(0).edge());
 }
 @Test void noNeighborIsNotEdgeEvenWithWeakSignalAndDisconnectedUesAreExcluded()throws Exception{
  var root=root();((ObjectNode)root.path("rus").get(1)).put("enabled",false);var ue=(ObjectNode)root.path("ues").get(0);
  assertFalse(ImEdgeClassifier.users(root).get(0).edge());ue.putArray("cell_measurements");ue.put("calculatedRsrp",-80);
  var weak=ImEdgeClassifier.users(root).get(0);assertFalse(weak.edge());assertNull(weak.neighborRsrp());
  ue.put("active",false);assertFalse(ImEdgeClassifier.users(root).get(0).eligible());assertNull(ImEdgeClassifier.users(root).get(0).edge());
 }
 @Test void sumsCochannelInterferenceRatherThanUsingOnlyStrongestNeighbor()throws Exception{
  var root=root();var measurements=(ArrayNode)root.path("ues").get(0).path("cell_measurements");
  ((ObjectNode)measurements.get(1)).put("rsrp_dbm",-80); // one neighbor: SIR 15 dB
  assertFalse(ImEdgeClassifier.users(root).get(0).edge());
  ((ObjectNode)root.path("rus").get(2)).put("enabled",true);
  ((ObjectNode)measurements.get(2)).put("rsrp_dbm",-80); // two neighbors: SIR ~11.99 dB
  assertTrue(ImEdgeClassifier.users(root).get(0).edge());
 }

 @Test void inrGateRejectsWeakSignalWhenInterferenceIsBelowNoise()throws Exception{
  var root=root();var measurements=root.path("ues").get(0).path("cell_measurements");
  ((ObjectNode)measurements.get(0)).put("rsrp_dbm",-110);
  ((ObjectNode)measurements.get(1)).put("rsrp_dbm",-130);
  var user=ImEdgeClassifier.users(root).get(0);
  assertTrue(user.inrDb()<0);assertFalse(user.edge());
 }
 @Test void inrZeroIsInclusiveAndLossMatchesImageFormula()throws Exception{
  var root=root();double noise=-174+10*Math.log10(12*30*1000)+7;
  var measurements=root.path("ues").get(0).path("cell_measurements");
  ((ObjectNode)measurements.get(0)).put("rsrp_dbm",-80);
  ((ObjectNode)measurements.get(1)).put("rsrp_dbm",noise);
  var user=ImEdgeClassifier.users(root).get(0);
  assertEquals(0,user.inrDb(),1e-12);assertTrue(user.edge());
  assertEquals(10*Math.log10(2),user.deltaSinrDb(),1e-12);
  assertEquals(user.snrDb()-user.interferenceSinrDb(),user.deltaSinrDb(),1e-12);
 }
 @Test void legacyCohortWithoutNewFieldsStillDeserializes()throws Exception{
  var old=mapper.readTree(mapper.writeValueAsString(ImEdgeClassifier.users(root()).get(0)));
  for(String key:new String[]{"sirDb","inrDb","snrDb","interferenceSinrDb","deltaSinrDb"})((ObjectNode)old).remove(key);
  assertNull(mapper.treeToValue(old,ImEdgeClassifier.User.class).deltaSinrDb());
 }

}
