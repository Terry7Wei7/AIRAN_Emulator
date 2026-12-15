package com.oran.twin.digitaltwin;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.oran.twin.service.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
@RestController
@RequestMapping("/api/digital-twin")
public class TwinController {
 private final TwinMqttClient mqtt;private final SimulatorService simulator;private final ObjectMapper mapper;private final UeThroughputService throughput;private final TwinComparisonRepository comparisons;
 public TwinController(TwinMqttClient mqtt,SimulatorService simulator,ObjectMapper mapper,UeThroughputService throughput,TwinComparisonRepository comparisons){this.mqtt=mqtt;this.simulator=simulator;this.mapper=mapper;this.throughput=throughput;this.comparisons=comparisons;}
 @GetMapping("/state") public Object state(){return mqtt.status();}
 @PostMapping("/predict") public Object predict(@RequestBody ObjectNode request)throws Exception{
  if(!request.path("rus").isArray()||!request.path("ues").isArray()||request.path("rus").size()>64||request.path("ues").size()>512||request.path("walls").size()>1000)throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Invalid prediction scene size");
  try{
   var root=request.deepCopy();var adapter=new RuntimeTopologyAdapter(mapper);
   // Preserve externally selected serving cell and observed RB ranges; model predicts radio quality independently.
   var output=simulator.predictTopology(adapter.input(-1L,root));adapter.merge(root,output);
   for(int i=0;i<root.path("ues").size();i++){
    var u=(ObjectNode)root.path("ues").get(i);var original=request.path("ues").get(i);String serving=original.path("servingRuId").asText();
    u.put("servingRuId",serving);u.putNull("calculatedRsrp");u.putNull("calculatedSinr");
    for(var m:u.path("cell_measurements"))if(m.path("ru_id").asText().equals(serving)){u.set("calculatedRsrp",m.path("rsrp_dbm"));u.set("calculatedSinr",m.path("sinr_db"));}
    for(String key:java.util.List.of("rbStart","rbWidth","rbStartUl","rbWidthUl"))if(original.has(key))u.set(key,original.path(key));
   }
   throughput.calculateAllocatedRuntime(root);
   root.put("predictionModel","3gpp");root.put("predictionAssumptions","人工位置／牆面／無線設定＋回報 RB＋手動需求；不含未配對 UE 的資源競爭，估計吞吐量非實測");
   try{var row=new TwinComparison();row.createdAt=java.time.Instant.now();row.sceneId=request.path("sceneId").canConvertToLong()?request.path("sceneId").asLong():null;
    row.inputJson=request.toString();row.resultJson=root.toString();row.modelVersion="java-3gpp-twin-v1";comparisons.save(row);root.put("comparisonArchived",true);
   }catch(Exception e){root.put("comparisonArchived",false);}
   return root;
  }catch(IllegalArgumentException e){throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Prediction requires valid scene radio settings",e);}
 }
}
