package com.oran.twin.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.oran.twin.service.SimulationRuntimeService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import java.util.List;
@RestController
@RequestMapping("/api/simulation-runtime")
//@CrossOrigin(originPatterns = "*", allowCredentials = "true")
@CrossOrigin(originPatterns = "*")
@RequiredArgsConstructor
public class SimulationRuntimeController {

    private final SimulationRuntimeService simulationRuntimeService;
    @GetMapping
    public ResponseEntity<List<JsonNode>> getAllLatest() {

        return ResponseEntity.ok(
                simulationRuntimeService.getAllLatest()
        );
    }
    @GetMapping("/{sceneId}")
    public ResponseEntity<JsonNode> getLatest(
            @PathVariable Long sceneId) {

        return ResponseEntity.ok(
                simulationRuntimeService.getLatest(sceneId)
        );
    }

    @GetMapping("/{sceneId}/ues")
    public ResponseEntity<JsonNode> getLatestUes(
            @PathVariable Long sceneId) {

        return ResponseEntity.ok(
                simulationRuntimeService.getLatestUes(sceneId)
        );
    }
}