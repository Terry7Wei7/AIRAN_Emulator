package com.oran.twin.controller;
import com.fasterxml.jackson.databind.*;
import com.oran.twin.service.SimulationJobService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import java.util.*;
@RestController @RequestMapping("/api/simulation-jobs") @RequiredArgsConstructor
public class SimulationJobController {
 private final SimulationJobService jobs;
 @GetMapping public List<Map<String,Object>> list(){return jobs.list();}
 @GetMapping("/{id}") public Map<String,Object> status(@PathVariable Long id){return jobs.status(id,true);}
 @PostMapping("/{id}/start") public Map<String,Object> start(@PathVariable Long id,@RequestBody JsonNode request)throws Exception{return jobs.start(id,request);}
 @PostMapping("/{id}/stop") public Map<String,Object> stop(@PathVariable Long id){return jobs.stop(id);}
 @DeleteMapping("/{id}/ues") public Map<String,Object> clear(@PathVariable Long id)throws Exception{return jobs.clearUes(id);}
 @PatchMapping("/{id}/settings") public Map<String,Object> settings(@PathVariable Long id,@RequestBody JsonNode request){return jobs.settings(id,request);}
 @ExceptionHandler(org.springframework.web.server.ResponseStatusException.class)
 public org.springframework.http.ResponseEntity<Map<String,String>> invalid(org.springframework.web.server.ResponseStatusException error){return org.springframework.http.ResponseEntity.status(error.getStatusCode()).body(Map.of("message",error.getReason()==null?"操作失敗":error.getReason()));}
}
