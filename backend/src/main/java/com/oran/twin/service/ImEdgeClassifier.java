package com.oran.twin.service;
import com.fasterxml.jackson.databind.JsonNode;
import java.util.*;
/** IM observation classification only; it does not modify scheduler or propagation. */
public final class ImEdgeClassifier {
 private ImEdgeClassifier(){}
 public record User(String ueId,String ruId,boolean eligible,Boolean edge,Double servingRsrp,String neighborRuId,Double neighborRsrp,Double differenceDb,String reason,Double dl,Double ul,Double sinr,Double sirDb,Double inrDb,Double snrDb,Double interferenceSinrDb,Double deltaSinrDb){}
 public static List<User> users(JsonNode root){
  Map<String,JsonNode> radios=new HashMap<>();for(var ru:root.path("rus"))radios.put(ru.path("id").asText(),ru);
  List<User> rows=new ArrayList<>();for(var ue:root.path("ues")){
   String id=ue.path("id").asText(),serving=ue.path("servingRuId").asText("");JsonNode measurement=null;
   for(var m:ue.path("cell_measurements"))if(m.path("ru_id").asText().equals(serving))measurement=m;
   JsonNode ru=radios.get(serving);
   Double rsrp=measurement==null?number(ue.path("calculatedRsrp")):number(measurement.path("rsrp_dbm"));
   Double dl=number(ue.path("dlThroughput")),ul=number(ue.path("ulThroughput")),sinr=number(ue.path("calculatedSinr"));
   if(sinr==null && measurement!=null)sinr=number(measurement.path("sinr_db"));
   boolean eligible=ue.path("active").asBoolean(true)&&ue.path("pmConnected").asBoolean(true)&&ru!=null&&ru.path("enabled").asBoolean(true)&&rsrp!=null;
   String neighborId=null;Double neighbor=null;double interferenceRatio=0;
   if(eligible)for(var m:ue.path("cell_measurements")){
    String other=m.path("ru_id").asText();JsonNode otherRu=radios.get(other);Double value=number(m.path("rsrp_dbm"));
    if(other.equals(serving)||otherRu==null||!otherRu.path("enabled").asBoolean(true)||value==null||!sameFrequency(ru,otherRu,root))continue;
    interferenceRatio+=Math.pow(10,(value-rsrp)/10);
    if(neighbor==null||value>neighbor){neighbor=value;neighborId=other;}
   }
   Double difference=neighbor==null?null:Math.abs(rsrp-neighbor);
   // Previous SIR-only condition retained for reference:
   // boolean edge=sir!=null&&sir<=12;
   // Observation uses full neighbor powers (no activity/PRB-overlap weighting), excluding noise from SIR.
   Double sir=interferenceRatio>0?-10*Math.log10(interferenceRatio):null;
   double scs=ru==null?30:ru.path("scs_khz").asDouble(root.path("scene").path("scs_khz").asDouble(30));
   double nf=root.path("scene").path("noise_figure_db").asDouble(7);
   Double snr=eligible&&Double.isFinite(scs)&&scs>0&&Double.isFinite(nf)
    ?rsrp-(-174+10*Math.log10(12*scs*1000)+nf):null;
   Double inr=sir!=null&&snr!=null?snr-sir:null;
   // SNR - SINR = 10 log10(1 + I/N), evaluated without subtracting clipped runtime SINR.
   Double loss=null;
   if(inr!=null)loss=(10/Math.log(10))*Math.log1p(Math.pow(10,inr/10));
   else if(snr!=null)loss=0.0;
   Double estimatedSinr=snr!=null&&loss!=null?snr-loss:null;
   boolean close=difference!=null&&difference<12, weak=rsrp!=null&&rsrp<=-80;
   boolean edge=(sir!=null&&sir<=12||close||weak)&&inr!=null&&inr>=0;
   List<String> triggers=new ArrayList<>();
   if(sir!=null&&sir<=12)triggers.add("SIR ≤ 12 dB");
   if(close)triggers.add("RSRP 差距 < 12 dB");
   if(weak)triggers.add("Serving ≤ −80 dBm");
   String reason=!eligible?(!ue.path("active").asBoolean(true)?"未啟用／已離場":"無有效 Serving 連線"):
    sir==null?"無有效同頻干擾鄰站":inr==null?"無有效雜訊設定":
    String.format(Locale.ROOT,"%s；INR %.2f dB%s",triggers.isEmpty()?"未符合 SIR／RSRP 條件":String.join("；",triggers),inr,edge?" ≥ 0 dB（Edge）":"（非 Edge）");
   rows.add(new User(id,serving,eligible,eligible?edge:null,rsrp,neighborId,neighbor,difference,reason,dl,ul,eligible?sinr:null,sir,inr,snr,estimatedSinr,loss));
  }return rows;
 }
 private static boolean sameFrequency(JsonNode a,JsonNode b,JsonNode root){try{
  String fallback=root.path("scene").path("freq").asText();return Math.abs(RadioFrequency.parseMhz(a.path("frequency").asText(fallback))-RadioFrequency.parseMhz(b.path("frequency").asText(fallback)))<.001;
 }catch(IllegalArgumentException ignored){return false;}}
 public static Double number(JsonNode value){return value.isNumber()&&Double.isFinite(value.doubleValue())?value.doubleValue():null;}
}
