package com.oran.twin.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.oran.twin.service.SimulationRuntimeService;

import com.oran.twin.entity.SimulationState;
import com.oran.twin.service.SimulationStateService;
import lombok.Data;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/simulation-state")
@CrossOrigin(originPatterns = "*", allowCredentials = "true")
@RequiredArgsConstructor
public class SimulationStateController {

    @org.springframework.beans.factory.annotation.Autowired(required=false)
    private com.oran.twin.service.SimulationJobService serverJobs;
    private void rejectActiveServerJob(Long sceneId) {
        if(serverJobs!=null && serverJobs.isActive(sceneId))throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT,"此場景由後端模擬任務管理，請使用 simulation-jobs 啟停接口");
    }
    private final SimulationStateService simulationStateService;
    private final com.oran.twin.service.PmJournalService pmJournal;
    private final com.oran.twin.service.ExternalSimulationStateService externalState;
    private final com.oran.twin.service.ImRbControlService imControl;

    @ExceptionHandler(org.springframework.web.server.ResponseStatusException.class)
    public ResponseEntity<java.util.Map<String, Object>> stateConflict(
            org.springframework.web.server.ResponseStatusException error) {
        return ResponseEntity.status(error.getStatusCode()).body(java.util.Map.of(
                "status", error.getStatusCode().value(),
                "message", error.getReason() == null ? "Simulation state request failed" : error.getReason()));
    }

    /** Explicit external snapshot updates do not advance or replay PM simulation ticks. */
    @PutMapping("/{sceneId}/external")
    public ResponseEntity<SimulationState> updateExternalState(
            @PathVariable Long sceneId, @RequestBody JsonNode request) throws Exception {
        if (!request.isObject()) throw new IllegalArgumentException("External runtime data must be a JSON object");
        JsonNode data = request.has("data") ? request.get("data") : request;
        return ResponseEntity.ok(externalState.update(sceneId, data));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<java.util.Map<String,String>> invalidRequest(IllegalArgumentException error) {
        return ResponseEntity.badRequest().body(java.util.Map.of("error",error.getMessage()));
    }

    @PostMapping("/{sceneId}/start")
    public ResponseEntity<java.util.Map<String, String>> startSimulation(@PathVariable Long sceneId, @RequestBody(required=false) JsonNode config) throws Exception {
        rejectActiveServerJob(sceneId);
        return ResponseEntity.ok(pmJournal.start(sceneId, config));
    }

    @PostMapping("/{sceneId}/runs/{runId}/end")
    public ResponseEntity<Void> end(@PathVariable Long sceneId,@PathVariable String runId) {
        rejectActiveServerJob(sceneId);
        pmJournal.end(sceneId,runId); return ResponseEntity.noContent().build();
    }

    @PutMapping("/{sceneId}")
    public ResponseEntity<SimulationState> controlRb(@PathVariable Long sceneId, @RequestBody JsonNode request) throws Exception {
        return ResponseEntity.ok(imControl.update(sceneId, request));
    }

    @PutMapping("/{sceneId}/ticks")
    public ResponseEntity<SimulationState> updateLatestState(
            @PathVariable Long sceneId,
            @RequestBody SimulationStateRequest request) {

        rejectActiveServerJob(sceneId);
        SimulationState result =
                simulationStateService.saveLatestState(
                        sceneId,
                        request.getTick(),
                        request.getData()
                );

        return ResponseEntity.ok(result);
    }

    @Data
    public static class SimulationStateRequest {

        private Integer tick;

        private Object data;
    }
}

