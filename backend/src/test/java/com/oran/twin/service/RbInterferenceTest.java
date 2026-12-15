package com.oran.twin.service;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class RbInterferenceTest {
 final ObjectMapper mapper=new ObjectMapper();
 @Test void disjointBandsImproveSinrAndCapacityAndRepeatedTicksDoNotAccumulateGain() throws Exception {
  var root=mapper.readTree("""
   {"rus":[{"id":"RU1","frequency":"4850 MHz"},{"id":"RU2","frequency":"4850 MHz"}],
    "radio_control_reservations":[{"ruId":"RU1","rbStart":0,"rbWidth":100},{"ruId":"RU2","rbStart":0,"rbWidth":100}],
    "ues":[{"id":"UE1","servingRuId":"RU1","rbControlled":true,"rbStart":0,"rbWidth":100,"rbStartUl":0,"rbWidthUl":50,"dl_demand":10000,"ul_demand":10000,"calculatedSinr":1,
      "cell_measurements":[{"ru_id":"RU1","rsrp_dbm":-80},{"ru_id":"RU2","rsrp_dbm":-80}]},
      {"id":"UE2","servingRuId":"RU2","rbControlled":true,"rbStart":0,"rbWidth":100,"rbStartUl":0,"rbWidthUl":100,"dl_demand":10000,"ul_demand":10000,"calculatedSinr":1,
      "cell_measurements":[{"ru_id":"RU1","rsrp_dbm":-80},{"ru_id":"RU2","rsrp_dbm":-80}]}]}
   """);
  var service=new UeThroughputService(mapper);service.applyRuntime(root);
  double before=root.path("ues").get(0).path("calculatedSinr").asDouble();
  double throughput=root.path("ues").get(0).path("dlThroughput").asDouble();
  ((ObjectNode)root.path("ues").get(1)).put("rbStart",150);
  ((ObjectNode)root.path("radio_control_reservations").get(1)).put("rbStart",150);
  service.applyRuntime(root);
  double after=root.path("ues").get(0).path("calculatedSinr").asDouble();
  assertTrue(after>before+10);assertTrue(root.path("ues").get(0).path("dlThroughput").asDouble()>throughput);
  assertEquals(-80,root.path("ues").get(0).path("cell_measurements").get(0).path("rsrp_dbm").asDouble());
  assertEquals(50,root.path("ues").get(0).path("rbWidthUl").asInt());
  service.applyRuntime(root);assertEquals(after,root.path("ues").get(0).path("calculatedSinr").asDouble());
 }
}
