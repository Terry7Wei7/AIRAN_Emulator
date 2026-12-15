package com.oran.twin.digitaltwin;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.oran.twin.service.*;
import org.junit.jupiter.api.Test;
import static org.mockito.Mockito.*;
import static org.junit.jupiter.api.Assertions.*;
class TwinPredictionTest {
 @Test void predictionPreservesRequestedServingAndRbWithoutPolicyPublicationOrDeployment()throws Exception{
  var mapper=new ObjectMapper();var root=(ObjectNode)mapper.readTree("""
   {"scene":{"name":"twin","area_w":100,"area_h":60,"freq":"4850 MHz","bandwidth":"100 MHz","scs_khz":30,"tx_power":23,"env":"InH"},
    "rus":[{"id":"RU1","x":0,"y":0,"height":2,"gnb_id":610,"pci":611,"plmn":"99966","ant_gain":10}],
    "ues":[{"id":"UE1","x":10,"y":0,"height":1.5,"dl_demand":100,"ul_demand":20,"servingRuId":"RU1","rbStart":0,"rbWidth":15,"rbStartUl":0,"rbWidthUl":15}],"walls":[]}
   """);var before=root.deepCopy();
  var published=mock(TopologyService.class);var deploy=mock(GnbProvisioningEngineService.class);var policy=mock(RadioRbPolicyService.class);var rates=new UeThroughputService(mapper);
  var simulator=new SimulatorService(published,deploy,policy,rates);
  var controller=new TwinController(mock(TwinMqttClient.class),simulator,mapper,rates,mock(TwinComparisonRepository.class));
  var result=(ObjectNode)controller.predict(root);var ue=result.path("ues").get(0);
  assertEquals(before,root);assertEquals(15,ue.path("rbWidth").asInt());assertEquals("RU1",ue.path("servingRuId").asText());
  assertTrue(ue.path("calculatedRsrp").isNumber());assertTrue(ue.path("dlThroughput").asDouble()>0);
  verifyNoInteractions(published,deploy,policy);
 }
}
