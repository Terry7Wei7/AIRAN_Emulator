package com.oran.twin.controller;

import com.oran.twin.entity.SavedScene;
import com.oran.twin.service.SceneService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/scenes")
@CrossOrigin(originPatterns = "*", allowCredentials = "true")
public class SceneController {

    private final SceneService sceneService;

    public SceneController(SceneService sceneService) {
        this.sceneService = sceneService;
    }

    private Long projectId(Map<String, Object> request) {
        Object value = request.get("projectId");
        return value == null ? null : Long.valueOf(value.toString());
    }

    // =========================================================
    // 新增場景
    // POST /api/scenes/save
    // =========================================================
    @PostMapping("/save")
    public ResponseEntity<?> saveScene(
            @RequestBody Map<String, Object> request
    ) {
        try {

            String name =
                    (String) request.get("name");

            String sceneJson =
                    (String) request.get("sceneJson");

            String rusJson =
                    (String) request.get("rusJson");

            String uesJson =
                    (String) request.get("uesJson");

            String wallsJson =
                    (String) request.get("wallsJson");

            SavedScene saved =
                    sceneService.saveScene(
                            name,
                            sceneJson,
                            rusJson,
                            uesJson,
                            wallsJson,
                            projectId(request)
                    );

            return ResponseEntity.ok(
                    Map.of(
                            "success", true,
                            "message", "場景儲存成功",
                            "scene", saved
                    )
            );

        } catch (Exception e) {

            return ResponseEntity
                    .badRequest()
                    .body(
                            Map.of(
                                    "success", false,
                                    "message", e.getMessage()
                            )
                    );
        }
    }

    // =========================================================
    // 查詢全部場景
    // GET /api/scenes
    // =========================================================
    @GetMapping
    public ResponseEntity<List<SavedScene>> getAllScenes() {
        return ResponseEntity.ok(
                sceneService.getAllScenes()
        );
    }

    // =========================================================
    // 依名稱查詢
    // GET /api/scenes/name/{name}
    // =========================================================
    @GetMapping("/name/{name}")
    public ResponseEntity<SavedScene> getSceneByName(
            @PathVariable String name
    ) {

        SavedScene scene =
                sceneService.getSceneByName(name);

        return scene != null
                ? ResponseEntity.ok(scene)
                : ResponseEntity.notFound().build();
    }

    // =========================================================
    // 依 ID 查詢
    // GET /api/scenes/{id}
    // =========================================================
    @GetMapping("/{id}")
    public ResponseEntity<SavedScene> getSceneById(
            @PathVariable Long id
    ) {

        try {

            SavedScene scene =
                    sceneService.getSceneById(id);

            return ResponseEntity.ok(scene);

        } catch (Exception e) {

            return ResponseEntity
                    .notFound()
                    .build();
        }
    }

    // =========================================================
    // 更新場景
    // PUT /api/scenes/{id}
    // =========================================================
    @PutMapping("/{id}")
    public ResponseEntity<?> updateScene(
            @PathVariable Long id,
            @RequestBody Map<String, Object> request
    ) {
        try {

            String name =
                    (String) request.get("name");

            String sceneJson =
                    (String) request.get("sceneJson");

            String rusJson =
                    (String) request.get("rusJson");

            String uesJson =
                    (String) request.get("uesJson");

            String wallsJson =
                    (String) request.get("wallsJson");

            SavedScene updated =
                    sceneService.updateScene(
                            id,
                            name,
                            sceneJson,
                            rusJson,
                            uesJson,
                            wallsJson,
                            projectId(request)
                    );

            return ResponseEntity.ok(
                    Map.of(
                            "success", true,
                            "message", "場景更新成功",
                            "scene", updated
                    )
            );

        } catch (Exception e) {

            return ResponseEntity
                    .badRequest()
                    .body(
                            Map.of(
                                    "success", false,
                                    "message", e.getMessage()
                            )
                    );
        }
    }

    // =========================================================
    // 刪除場景
    // DELETE /api/scenes/{id}
    // =========================================================
    @DeleteMapping("/{id}")
    public ResponseEntity<?> deleteScene(
            @PathVariable Long id
    ) {

        try {

            sceneService.deleteScene(id);

            return ResponseEntity.ok(
                    Map.of(
                            "success", true,
                            "message", "場景刪除成功"
                    )
            );

        } catch (Exception e) {

            return ResponseEntity
                    .badRequest()
                    .body(
                            Map.of(
                                    "success", false,
                                    "message", e.getMessage()
                            )
                    );
        }
    }
}