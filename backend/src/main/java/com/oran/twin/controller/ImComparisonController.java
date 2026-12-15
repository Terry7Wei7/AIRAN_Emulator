package com.oran.twin.controller;
import com.oran.twin.service.ImComparisonService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import java.util.*;
@RestController @RequestMapping("/api/im-comparison") @RequiredArgsConstructor
public class ImComparisonController {
 private final ImComparisonService service;
 @GetMapping("/{sceneId}") public Map<String,Object> view(@PathVariable Long sceneId,@RequestParam(defaultValue="all")String target,@RequestParam(defaultValue="dl")String direction){return service.view(sceneId,target,direction);}
 @ExceptionHandler(org.springframework.web.server.ResponseStatusException.class) public org.springframework.http.ResponseEntity<Map<String,String>> invalid(org.springframework.web.server.ResponseStatusException e){return org.springframework.http.ResponseEntity.status(e.getStatusCode()).body(Map.of("message",e.getReason()==null?"無法取得比較資料":e.getReason()));}
}
