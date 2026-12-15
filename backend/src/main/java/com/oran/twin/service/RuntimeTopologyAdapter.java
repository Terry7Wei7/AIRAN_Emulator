package com.oran.twin.service;
import com.fasterxml.jackson.databind.*;
import com.fasterxml.jackson.databind.node.*;
import com.oran.twin.dto.Topology;
import java.util.*;
/** Bridges editor runtime JSON and the existing Java/Sionna engine without losing behavior fields. */
public class RuntimeTopologyAdapter {
 private final ObjectMapper mapper;
 public RuntimeTopologyAdapter(ObjectMapper mapper){this.mapper=mapper;}
 public Topology input(Long id,ObjectNode root) throws Exception {
  JsonNode s=root.path("scene");var top=mapper.createObjectNode();top.put("scene_id",id);top.put("scene_name",s.path("name").asText("scene-"+id));top.put("propagation_model",s.path("propagation_model").asText("3gpp"));
  String config=s.path("freq_scs_config").asText("FR1_30");int scs=s.path("scs_khz").asInt(30);
  try{scs=Integer.parseInt(config.substring(config.lastIndexOf('_')+1));}catch(NumberFormatException ignored){}
  var meta=top.putObject("meta");meta.put("freq_scs_config",config);meta.put("generated_at",java.time.Instant.now().toString());meta.put("scene_name",top.path("scene_name").asText());meta.put("scenario",s.path("label").asText("自訂"));meta.put("environment",s.path("env").asText("InH"));meta.set("area",mapper.createObjectNode().put("width_m",s.path("area_w").asDouble(100)).put("height_m",s.path("area_h").asDouble(60)));
  var carrier=meta.putObject("carrier");carrier.put("frequency",s.path("freq").asText("4850 MHz"));carrier.put("bandwidth",s.path("bandwidth").asText("100 MHz"));carrier.put("scs_khz",scs);carrier.put("tdd_pattern",s.path("tdd_pattern").asText("DDDSU"));
  meta.put("tx_power_dbm",s.path("tx_power").asDouble(23));if(s.has("noise_figure_db"))meta.set("noise_figure_db",s.path("noise_figure_db"));meta.put("a3_offset_db",s.path("ue_defaults").path("a3Offset").asDouble(3));
  meta.put("mimo_layers_dl",s.path("mimo_dl").asInt(4));meta.put("mimo_layers_ul",s.path("mimo_ul").asInt(2));meta.put("ca_count",s.path("ca_count").asInt(1));meta.put("scaling_factor",s.path("scaling_factor").asDouble(1));meta.put("modulation",s.path("modulation").asText("256QAM"));
  var radios=top.putArray("ru_list");for(var ru:root.path("rus")){var r=radios.addObject();r.put("ru_id",ru.path("id").asText());r.put("enabled",ru.path("enabled").asBoolean(true));r.set("position",position(ru));
   r.set("antenna",mapper.createObjectNode().put("pattern",ru.path("antenna_pattern").asText("tr38901")).put("azimuth_deg",ru.path("azimuth").asDouble()).put("tilt_deg",ru.path("tilt").asDouble(6)).put("gain_dbi",ru.path("ant_gain").asDouble(10)));
   for(String key:List.of("gnb_id","cell_id","nci","pci","plmn","arfcn"))if(ru.has(key))r.set(key,ru.get(key));
   r.put("frequency",ru.path("frequency").asText(s.path("freq").asText("4850 MHz")));r.put("tx_power_dbm",ru.path("tx_power").asDouble(s.path("tx_power").asDouble(23)));
   r.put("bandwidth_mhz",ru.path("bandwidth_mhz").asDouble(RadioFrequency.parseMhz(s.path("bandwidth").asText("100 MHz"))));r.put("scs_khz",ru.path("scs_khz").asInt(scs));r.put("tdd_pattern",ru.path("tdd_pattern").asText(carrier.path("tdd_pattern").asText()));
  }
  var users=top.putArray("ue_list");for(var ue:root.path("ues"))if(ue.path("active").asBoolean(true)){var u=users.addObject();u.put("ue_id",ue.path("id").asText());u.set("position",position(ue));if(ue.has("servingRuId"))u.set("serving_ru_id",ue.get("servingRuId"));
   u.set("mobility",mapper.createObjectNode().put("speed_kmh",ue.path("speed").asDouble()));u.set("traffic",mapper.createObjectNode().put("dl_demand_mbps",ue.path("dl_demand").asDouble(100)).put("ul_demand_mbps",ue.path("ul_demand").asDouble(20)));}
  var topology=top.putObject("topology");topology.put("n_ru",radios.size());topology.put("n_ue",users.size());topology.putArray("edge_list");var walls=topology.putArray("walls");for(var w:root.path("walls")){var wall=walls.addObject();for(String k:List.of("x1","y1","x2","y2"))wall.set(k+"_m",w.path(k));wall.put("height_m",w.path("height").asDouble(3));wall.put("thickness_m",w.path("thickness").asDouble(0.2));if(w.has("material"))wall.set("material",w.get("material"));}
  return mapper.treeToValue(top,Topology.class);
 }
 private ObjectNode position(JsonNode node){return mapper.createObjectNode().put("x_m",node.path("x").asDouble()).put("y_m",node.path("y").asDouble()).put("height_m",node.path("height").asDouble(1.5));}
 public void merge(ObjectNode root,Topology output){JsonNode tree=mapper.valueToTree(output);Map<String,JsonNode> users=new HashMap<>();for(var u:tree.path("ue_list"))users.put(u.path("ue_id").asText(),u);
  Map<String,String> fields=Map.ofEntries(Map.entry("serving_ru_id","servingRuId"),Map.entry("calculated_rsrp","calculatedRsrp"),Map.entry("calculated_sinr","calculatedSinr"),Map.entry("mcs_index","mcsIndex"),Map.entry("spectral_efficiency","spectralEfficiency"),Map.entry("handover_triggered","handoverTriggered"),Map.entry("handover_from_ru_id","handoverFromRuId"),Map.entry("handover_target_ru_id","handoverTargetRuId"),Map.entry("handover_rsrp_diff_db","handoverRsrpDiffDb"));
  for(var value:root.path("ues")){var ue=(ObjectNode)value;var calculated=users.get(ue.path("id").asText());if(calculated==null)continue;
   fields.forEach((api,key)->{if(calculated.has(api))ue.set(key,calculated.get(api));});for(String k:List.of("cqi","cell_measurements"))if(calculated.has(k))ue.set(k,calculated.get(k));
  }
  for(String key:List.of("propagation_model","propagation_comparison","propagation_details"))if(tree.has(key))root.set(key,tree.get(key));
 }
}
