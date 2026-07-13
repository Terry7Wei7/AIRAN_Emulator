
package com.oran.twin.controller;

import com.oran.twin.entity.SavedScene;
import com.oran.twin.service.SceneService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
@RestController
@RequestMapping("/api/scenes")

@CrossOrigin(origins = "http://localhost:3000")
public class SceneController {

    private final SceneService sceneService;

    public SceneController(SceneService sceneService) {
        this.sceneService = sceneService;
    }

    @PostMapping("/save")
    public ResponseEntity<?> saveScene(@RequestBody Map<String, Object> request) {
        try {
            String name = (String) request.get("name");
            Object scene = request.get("scene");
            Object rus = request.get("rus");
            Object ues = request.get("ues");

            SavedScene saved = sceneService.saveScene(name, scene, rus, ues);

            return ResponseEntity.ok(Map.of(
                "success", true,
                "message", "場景儲存成功",
                "scene", saved
            ));
        } catch (Exception e) {
            return ResponseEntity.badRequest().body(Map.of(
                "success", false,
                "message", e.getMessage()
            ));
        }
    }

    @GetMapping
    public ResponseEntity<List<SavedScene>> getAllScenes() {
        return ResponseEntity.ok(sceneService.getAllScenes());
    }

    @GetMapping("/{name}")
    public ResponseEntity<SavedScene> getScene(@PathVariable String name) {
        SavedScene scene = sceneService.getSceneByName(name);
        return scene != null ? ResponseEntity.ok(scene) : ResponseEntity.notFound().build();
    }
}