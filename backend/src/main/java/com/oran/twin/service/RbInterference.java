package com.oran.twin.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.*;

/** DL estimate: occupied PRB union avoids counting a shared block repeatedly. */
final class RbInterference {
    private RbInterference() {}
    static void recalculate(JsonNode root, boolean api) {
        JsonNode users=root.path(api?"ue_list":"ues"), defaults=root.path(api?"meta":"scene");
        Map<String,JsonNode> radios=new HashMap<>(); Map<String,BitSet> occupied=new HashMap<>();
        String servingKey=api?"serving_ru_id":"servingRuId";
        String startKey=api?"rb_start":"rbStart", widthKey=api?"rb_width":"rbWidth";
        for(var ru:root.path(api?"ru_list":"rus")) {
            String id=ru.path(api?"ru_id":"id").asText();radios.put(id,ru);occupied.put(id,new BitSet());
        }
        for(var ue:users) {
            String id=ue.path(servingKey).asText();JsonNode ru=radios.get(id);
            if(ru==null || !ru.path("enabled").asBoolean(true) || !ue.path("active").asBoolean(true) || !ue.path("pmConnected").asBoolean(true)) continue;
            int start=ue.path(startKey).asInt(),width=ue.path(widthKey).asInt();
            if(start>=0 && width>0 && (long)start+width<=10000) occupied.get(id).set(start,start+width);
        }
        for(var ue:users) {
            String serving=ue.path(servingKey).asText();JsonNode ru=radios.get(serving);
            if(ru==null || !(ue instanceof ObjectNode row)) continue;
            int start=ue.path(startKey).asInt(),width=ue.path(widthKey).asInt();
            if(width<=0) continue;
            JsonNode measurements=ue.path("cell_measurements"), signal=null;
            for(var m:measurements) if(serving.equals(m.path("ru_id").asText())) signal=m;
            if(signal==null || !signal.path("rsrp_dbm").isNumber()) continue;
            double scs=ru.path("scs_khz").asDouble(defaults.path("scs_khz").asDouble(30));
            double denominator=Math.pow(10,(-174+10*Math.log10(12*scs*1000)+7)/10);
            for(var m:measurements) {
                String other=m.path("ru_id").asText();JsonNode interferer=radios.get(other);
                if(other.equals(serving) || interferer==null || !interferer.path("enabled").asBoolean(true) || !m.path("rsrp_dbm").isNumber()) continue;
                if(Math.abs(frequency(ru,defaults)-frequency(interferer,defaults))>0.001) continue;
                // Different numerologies conservatively retain full interference.
                double overlap=interferer.path("scs_khz").asDouble(scs)==scs
                    ? occupied.get(other).get(start,start+width).cardinality()/(double)width : 1;
                denominator+=Math.pow(10,m.path("rsrp_dbm").asDouble()/10)*0.5*overlap;
            }
            double sinr=Math.max(-20,Math.min(35,10*Math.log10(Math.pow(10,signal.path("rsrp_dbm").asDouble()/10)/denominator)-2));
            row.put(api?"calculated_sinr":"calculatedSinr",sinr);
            if(signal instanceof ObjectNode measurement) measurement.put("sinr_db",sinr);
            var link=LinkAdaptation.fromSinr(sinr);row.put("cqi",link.cqi());
            if(link.mcsIndex()==null) row.putNull(api?"mcs_index":"mcsIndex");
            else row.put(api?"mcs_index":"mcsIndex",link.mcsIndex());
            row.put(api?"spectral_efficiency":"spectralEfficiency",link.spectralEfficiency());
        }
    }
    private static double frequency(JsonNode ru,JsonNode defaults) {
        return RadioFrequency.parseMhz(ru.path("frequency").asText(ru.path("Frequency").asText(defaults.path("freq").asText("4850 MHz"))));
    }
}
