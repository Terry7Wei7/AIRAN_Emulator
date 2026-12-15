package com.oran.twin.digitaltwin;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import org.springframework.stereotype.Service;
import java.time.Instant;
import java.util.*;
/** Cache contains independent gNB snapshots; never writes simulation_state or saved scene nodes. */
@Service
public class TwinTelemetry {
 public static final List<String> ALLOWED_GNB_IDS=List.of("131","133","135","141");
 private final ObjectMapper mapper;
 private final LinkedHashMap<String,ObjectNode> gnbs=new LinkedHashMap<>();
 private long revision=0; private String error="";private boolean connected,subscribed;
 public TwinTelemetry(ObjectMapper mapper){this.mapper=mapper;}
 public synchronized void connection(boolean connected,boolean subscribed,String error){this.connected=connected;this.subscribed=subscribed;this.error=error;revision++;}
 public synchronized byte[] accept(byte[] payload,Instant received,boolean retained)throws Exception{
  if(payload.length>4*1024*1024)throw new IllegalArgumentException("MQTT message exceeds 4 MiB");
  JsonNode root=mapper.reader().with(DeserializationFeature.FAIL_ON_TRAILING_TOKENS).readTree(payload);
  if(root==null||!root.isArray()||root.size()>256)throw new IllegalArgumentException("Expected gNB array");
  Map<String,ObjectNode> accepted=new LinkedHashMap<>();
  ArrayNode filtered=mapper.createArrayNode();
  for(var g:root){
   if(g.isObject()&&g.path("gnb_id").asText().matches("[0-9]{1,12}")&&!ALLOWED_GNB_IDS.contains(g.path("gnb_id").asText()))continue;
   if(!g.isObject()||!g.path("gnb_id").asText().matches("[0-9]{1,12}")||!g.path("timestamp").isIntegralNumber()||!g.path("timestamp").canConvertToLong()||g.path("timestamp").asLong()<0||g.path("timestamp").asLong()>32503680000L||!g.path("cells").isArray()||g.path("cells").size()>256)throw new IllegalArgumentException("Invalid gNB snapshot");
   String id=g.path("gnb_id").asText();Set<String> cells=new HashSet<>(),users=new HashSet<>();
   for(var c:g.path("cells")){
    if(!c.isObject()||!c.path("cell_id").isTextual()||c.path("cell_id").asText().isBlank()||c.path("cell_id").asText().length()>128||!cells.add(c.path("cell_id").asText())||!c.path("ues").isArray()||c.path("ues").size()>2048)throw new IllegalArgumentException("Invalid or duplicate Cell");
    for(var u:c.path("ues")){
     String uid=u.path("ue_id").asText();
     if(!u.isObject()||uid.isBlank()||uid.length()>128||!users.add(uid))throw new IllegalArgumentException("UE id must be unique within gNB snapshot");
     for(String key:List.of("rsrp","rsrq","sinr","dl_throughput","ul_throughput","rb_start","rb_width","rb_start_dl","rb_width_dl","rb_start_ul","rb_width_ul","ul_pusch_snr","ul_tpc_power_offset"))
      if(u.hasNonNull(key)&&(!u.path(key).isNumber()||!Double.isFinite(u.path(key).doubleValue())))throw new IllegalArgumentException("Invalid numeric measurement");
    }
   }
   filtered.add(g);
   var previous=gnbs.get(id);
   if(previous!=null&&previous.path("timestamp").asLong()>g.path("timestamp").asLong())continue;
   if(previous!=null&&previous.path("timestamp").equals(g.path("timestamp"))&&previous.path("cells").equals(g.path("cells")))continue;
   ObjectNode copy=g.deepCopy();copy.put("receivedAt",received.toString());copy.put("retained",retained);accepted.put(id,copy);
  }
  accepted.forEach((id,g)->{gnbs.remove(id);gnbs.put(id,g);});
  while(gnbs.size()>512)gnbs.remove(gnbs.keySet().iterator().next());
  if(!accepted.isEmpty())revision++;
  return filtered.isEmpty()?null:mapper.writeValueAsBytes(filtered);
 }
 public synchronized ObjectNode snapshot(){
  ObjectNode out=mapper.createObjectNode();out.put("connected",connected);out.put("subscribed",subscribed);out.put("error",error);out.put("revision",revision);
  out.set("allowedGnbIds",mapper.valueToTree(ALLOWED_GNB_IDS));
  out.put("serverTime",Instant.now().toString());ArrayNode list=out.putArray("gnbs");gnbs.values().forEach(g->list.add(g.deepCopy()));return out;
 }
}
