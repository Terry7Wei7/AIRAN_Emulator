package com.oran.twin.controller;
import com.oran.twin.dto.ScenarioConfig;
import com.oran.twin.entity.ScenarioTemplate;
import com.oran.twin.repository.ScenarioTemplateRepository;
import com.oran.twin.service.ScenarioGenerationService;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.HttpStatus;
import org.springframework.data.domain.Sort;
import java.util.*;

@RestController
@RequestMapping("/api/scenario-templates")
public class ScenarioTemplateController {
    private final ScenarioTemplateRepository repository;
    private final ScenarioGenerationService generator;
    private final ObjectMapper mapper;
    public ScenarioTemplateController(ScenarioTemplateRepository repository, ScenarioGenerationService generator, ObjectMapper mapper) {
        this.repository=repository; this.generator=generator; this.mapper=mapper;
    }
    public record Generate(@NotBlank @Size(max=4000) String prompt) {}
    public record Save(@NotBlank @Size(max=100) String name, @Size(max=4000) String description,
                       @NotNull @Valid ScenarioConfig config) {}
    @ExceptionHandler(org.springframework.web.server.ResponseStatusException.class)
    public org.springframework.http.ResponseEntity<?> providerError(org.springframework.web.server.ResponseStatusException error) {
        return org.springframework.http.ResponseEntity.status(error.getStatusCode())
            .body(Map.of("message",error.getReason() == null ? "AI 生成失敗" : error.getReason()));
    }
    @ExceptionHandler(org.springframework.web.bind.MethodArgumentNotValidException.class)
    public org.springframework.http.ResponseEntity<?> invalid(org.springframework.web.bind.MethodArgumentNotValidException error) {
        return org.springframework.http.ResponseEntity.badRequest().body(Map.of("message",
            "情境參數不合法，請檢查時間、UE 數量與路線；時間曲線須從 0 開始且依序遞增"));
    }
    @GetMapping public List<ScenarioTemplate> list() { return repository.findAll(Sort.by(Sort.Direction.DESC,"id")); }
    @GetMapping("/status") public Map<String,Boolean> status() { return Map.of("configured",generator.configured()); }
    @PostMapping("/generate") public ScenarioConfig generate(@Valid @RequestBody Generate request) { return generator.generate(request.prompt()); }
    @PostMapping @ResponseStatus(HttpStatus.CREATED)
    public ScenarioTemplate save(@Valid @RequestBody Save request) throws java.io.IOException {
        var row = new ScenarioTemplate(); row.setName(request.name().trim()); row.setDescription(request.description());
        row.setConfigJson(mapper.writeValueAsString(request.config())); return repository.save(row);
    }
    @DeleteMapping("/{id}") @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable Long id) { repository.deleteById(id); }
}
