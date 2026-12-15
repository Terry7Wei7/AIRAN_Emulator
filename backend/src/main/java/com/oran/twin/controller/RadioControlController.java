package com.oran.twin.controller;

import com.oran.twin.dto.DeployRequest;
import com.oran.twin.service.RadioControlConfigService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.ResponseEntity;
import java.util.Map;
import org.springframework.http.HttpStatus;

@RestController
@RequestMapping("/api/strategy/radio-control")
@RequiredArgsConstructor
public class RadioControlController {
    private final RadioControlConfigService config;
    @GetMapping("/targets/{sceneId}")
    public Object targets(@PathVariable Long sceneId) throws Exception {
        return config.targets(sceneId);
    }
    @PostMapping("/preview")
    public Object preview(@RequestBody DeployRequest request) throws Exception {
        return config.build(request.getSceneId(), request.getRadioControl(), request.getExpectedRunId());
    }
    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<?> invalid(IllegalArgumentException error) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("message", error.getMessage()));
    }
}

