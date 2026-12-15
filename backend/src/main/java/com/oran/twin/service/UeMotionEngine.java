package com.oran.twin.service;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import java.util.*;
/** One-second mobility/population steps. Matches the editor's per-UE/group contract. */
public final class UeMotionEngine {
 private final ObjectMapper mapper; private ObjectNode scene;private int nextId;private double anchorX,anchorY;private boolean anchored;
 public UeMotionEngine(ObjectMapper mapper,ObjectNode scene){this.mapper=mapper;this.scene=scene;}
 public void setScene(ObjectNode scene){this.scene=scene;}
 private JsonNode defaults(){return scene.path("ue_defaults");}
 private boolean manual(JsonNode ue){return ue.hasNonNull("groupId") || "manual".equals(ue.path("populationSource").asText()) || (!ue.path("behavior").path("mode").asText("inherit").equals("inherit"));}
 public ArrayNode step(JsonNode input,int tick,boolean initialize){
  String global=defaults().path("mode").asText("random");var manual=new ArrayList<ObjectNode>();var auto=new ArrayList<ObjectNode>();
  for(var value:input){var ue=(ObjectNode)value.deepCopy();try{nextId=Math.max(nextId,Integer.parseInt(ue.path("id").asText().replaceFirst("^UE","")));}catch(NumberFormatException ignored){}
   if(initialize && !global.equals("static") && !manual(ue))continue;
   (manual(ue)?manual:auto).add(ue);
  }
  if(!anchored){JsonNode first=!manual.isEmpty()?manual.get(0):input.path(0);anchorX=first.path("x").asDouble(scene.path("area_w").asDouble(100)/2);anchorY=first.path("y").asDouble(scene.path("area_h").asDouble(60)/2);anchored=true;}
  int count=0,best=Integer.MIN_VALUE;for(var slot:defaults().path("timeline")){int t=slot.path("t").asInt();if(t<=tick && t>=best){best=t;count=slot.path("count").asInt();}}
  count=Math.min(Math.max(0,count),Math.max(0,512-manual.size()));while(auto.size()>count)auto.remove(auto.size()-1);
  while(auto.size()<count){var ue=mapper.createObjectNode();ue.put("id","UE"+(++nextId));ue.put("populationSource","auto");ue.putObject("behavior").put("mode","inherit");
   ue.put("x",global.equals("static")?anchorX:Math.random()*scene.path("area_w").asDouble(100));ue.put("y",global.equals("static")?anchorY:Math.random()*scene.path("area_h").asDouble(60));
   ue.put("dl_demand",defaults().path("dlDemand").asDouble(100));ue.put("ul_demand",defaults().path("ulDemand").asDouble(20));auto.add(ue);}
  manual.addAll(auto);var result=mapper.createArrayNode();
  for(var ue:manual){var b=ue.path("behavior");boolean inherit=b.path("mode").asText("inherit").equals("inherit");String mode=inherit?global:b.path("mode").asText();
   int start=manual(ue)?b.path("startTime").asInt():0,end=manual(ue)?b.path("endTime").asInt(defaults().path("duration").asInt(300)):Integer.MAX_VALUE;
   if(tick<start || tick>=end){inactive(ue,tick<start?"waiting":"departed");result.add(ue);continue;}
   boolean init=initialize || !ue.path("active").asBoolean(true);ue.put("active",true);ue.put("activityStatus","active");
   double speed=mode.equals("static")?0:inherit?defaults().path("speed").asDouble(3):b.path("speed").asDouble(ue.path("speed").asDouble(3));ue.put("speed",speed);
   if(init){ue.putNull("servingRuId");ue.put("handoverTriggered",false);ue.putNull("routeKey");ue.put("routeIndex",1);}
   if(mode.equals("route")){
    String routeId=inherit?scene.path("default_ue_route_id").asText():b.path("routeId").asText();JsonNode points=mapper.createArrayNode();
    for(var route:scene.path("ue_routes"))if(route.path("id").asText().equals(routeId))points=route.path("points");
    if(points.size()>=2){String key=routeId+points.toString()+b.path("loop").asBoolean(true);boolean changed=!key.equals(ue.path("routeKey").asText());
     if(changed || init){ue.put("x",points.get(0).path("x").asDouble());ue.put("y",points.get(0).path("y").asDouble());ue.put("routeIndex",1);ue.put("routeKey",key);}
     if(!initialize){int index=ue.path("routeIndex").asInt(1);if(index>=points.size()){
       if((inherit||b.path("loop").asBoolean(true))&&speed>0){ue.put("x",points.get(0).path("x").asDouble());ue.put("y",points.get(0).path("y").asDouble());ue.put("routeIndex",1);}else ue.put("speed",0);
      }else{double dx=points.get(index).path("x").asDouble()-ue.path("x").asDouble(),dy=points.get(index).path("y").asDouble()-ue.path("y").asDouble(),dist=Math.hypot(dx,dy),step=speed/3.6;
       if(step>0){double fraction=dist==0?1:Math.min(1,step/dist);ue.put("x",ue.path("x").asDouble()+dx*fraction);ue.put("y",ue.path("y").asDouble()+dy*fraction);if(dist<=step)ue.put("routeIndex",index+1);}
      }}
    }
   }else if(mode.equals("random")&&!initialize){double angle=Math.random()*Math.PI*2;ue.put("x",Math.max(0,Math.min(scene.path("area_w").asDouble(100),ue.path("x").asDouble()+Math.cos(angle)*speed/3.6)));ue.put("y",Math.max(0,Math.min(scene.path("area_h").asDouble(60),ue.path("y").asDouble()+Math.sin(angle)*speed/3.6)));}
   result.add(ue);
  }
  return result;
 }
 private void inactive(ObjectNode ue,String status){ue.put("active",false);ue.put("activityStatus",status);ue.putNull("servingRuId");ue.putArray("cell_measurements");
  for(String key:List.of("dlThroughput","ulThroughput","rbStart","rbWidth","rbStartUl","rbWidthUl","rbUtilDl","rbUtilUl","requiredPrbsDl","requiredPrbsUl","cqi","spectralEfficiency"))ue.put(key,0);
  ue.putNull("calculatedRsrp");ue.putNull("calculatedSinr");ue.putNull("mcsIndex");ue.put("rbControlled",false);ue.put("handoverTriggered",false);
 }
}
