package com.oran.twin.service;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class UeMotionEngineTest {
 final ObjectMapper mapper=new ObjectMapper();
 @Test void groupRoutesStaticScheduleAndPopulationCoexist()throws Exception {
  var scene=(ObjectNode)mapper.readTree("""
   {"area_w":100,"area_h":60,"ue_defaults":{"mode":"static","duration":10,"timeline":[{"t":0,"count":2},{"t":2,"count":1}]},
    "ue_routes":[{"id":"a","points":[{"x":0,"y":0},{"x":10,"y":0}]},{"id":"b","points":[{"x":30,"y":30},{"x":30,"y":40}]}]}
   """);
  var input=mapper.readTree("""
   [{"id":"UE1","x":5,"y":6,"populationSource":"manual","behavior":{"mode":"static"}},
    {"id":"UE2","groupId":"g1","behavior":{"mode":"route","routeId":"a","speed":3.6}},
    {"id":"UE3","groupId":"g2","behavior":{"mode":"route","routeId":"b","speed":7.2,"startTime":1,"endTime":3}}]
   """);
  var motion=new UeMotionEngine(mapper,scene);var zero=motion.step(input,0,true);assertEquals(5,zero.size());assertFalse(zero.get(2).path("active").asBoolean());
  var one=motion.step(zero,1,false);assertEquals(1,one.get(1).path("x").asDouble());assertEquals(32,one.get(2).path("y").asDouble());
  assertEquals(5,one.get(0).path("x").asDouble());assertEquals(5,one.get(3).path("x").asDouble());
  var two=motion.step(one,2,false);assertEquals(4,two.size());
  var three=motion.step(two,3,false);assertEquals("departed",three.get(2).path("activityStatus").asText());assertTrue(three.get(2).path("servingRuId").isNull());
 }
 @Test void settingsChangesTakeEffectAndAutomaticIdsNeverRepeat()throws Exception {
  var scene=(ObjectNode)mapper.readTree("{\"area_w\":10,\"area_h\":10,\"ue_defaults\":{\"mode\":\"static\",\"timeline\":[{\"t\":0,\"count\":2},{\"t\":1,\"count\":0},{\"t\":2,\"count\":2}]}}");
  var motion=new UeMotionEngine(mapper,scene);var zero=motion.step(mapper.createArrayNode(),0,true);assertEquals("UE1",zero.get(0).path("id").asText());
  var one=motion.step(zero,1,false);assertTrue(one.isEmpty());var two=motion.step(one,2,false);assertEquals("UE3",two.get(0).path("id").asText());
  var changed=scene.deepCopy();((ObjectNode)changed.path("ue_defaults")).put("mode","random").put("speed",36);motion.setScene(changed);
  assertEquals(36,motion.step(two,3,false).get(0).path("speed").asDouble());
 }
}
