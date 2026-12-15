package com.oran.twin.controller;
import com.oran.twin.service.*;
import com.oran.twin.entity.SimulationProject;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import java.util.*;
@RestController @RequestMapping("/api/projects") @RequiredArgsConstructor
public class ProjectController {
 private final ProjectTaskService projects;private final SimulationJobService jobs;
 public record NewProject(String name){}
 @GetMapping public List<Map<String,Object>> list(){return projects.listProjects();}
 @PostMapping public SimulationProject create(@RequestBody NewProject request){return projects.createProject(request.name());}
 @GetMapping("/{id}/monitor") public Map<String,Object> monitor(@PathVariable Long id){return projects.monitor(id);}
 @PostMapping("/{id}/tasks/{taskId}/stop") public Map<String,Object> stop(@PathVariable Long id,@PathVariable String taskId){var task=projects.requireTask(id,taskId);if(ProjectTaskService.active(task.getStatus()))jobs.stopTask(task.getSceneId(),taskId);return projects.monitor(id);}
 @DeleteMapping("/{id}/tasks/{taskId}") public Map<String,Object> remove(@PathVariable Long id,@PathVariable String taskId){projects.remove(id,taskId);return projects.monitor(id);}
 @ExceptionHandler(org.springframework.dao.DataIntegrityViolationException.class)
 public org.springframework.http.ResponseEntity<Map<String,String>> duplicate(){return org.springframework.http.ResponseEntity.status(409).body(Map.of("message","專案名稱已存在"));}
 @ExceptionHandler(org.springframework.web.server.ResponseStatusException.class)
 public org.springframework.http.ResponseEntity<Map<String,String>> invalid(org.springframework.web.server.ResponseStatusException error){return org.springframework.http.ResponseEntity.status(error.getStatusCode()).body(Map.of("message",error.getReason()==null?"操作失敗":error.getReason()));}
}
