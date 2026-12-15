package com.oran.twin.controller;

import com.oran.twin.service.GnbProvisioningEngineService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;


import com.oran.twin.dto.*;
import com.oran.twin.service.StrategyService;
import com.oran.twin.service.TelemetryService;
import com.oran.twin.service.SceneService;


import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import com.oran.twin.dto.Topology;
import com.oran.twin.service.SimulatorService;
import org.springframework.beans.factory.annotation.Autowired;

import java.util.List;
import java.util.Map;
@RestController
@RequestMapping("/api/e2-agent")
@CrossOrigin(
        originPatterns = "*",
        allowCredentials = "true"
)
@RequiredArgsConstructor
public class E2AgentController {

    private final GnbProvisioningEngineService
            provisioningService;


    private final com.oran.twin.service.O1AgentProvisioningService o1ProvisioningService;

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, String>> invalidTopology(IllegalArgumentException error) {
        return ResponseEntity.badRequest().body(Map.of("message", error.getMessage()));
    }

    @PostMapping("/deploy/{sceneId}")
    public ResponseEntity<String> deployE2Agent(
            @PathVariable Long sceneId
    ) {

        provisioningService
                .deployE2AgentsFromScene(sceneId);
        o1ProvisioningService.deployFromScene(sceneId);

        return ResponseEntity.ok(
                "E2 部署完成，O1 部署流程已處理（詳見後端日誌），sceneId="
                        + sceneId
        );
    }
}
