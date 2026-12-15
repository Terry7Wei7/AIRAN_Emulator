package com.oran.twin.service;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.oran.twin.dto.ScenarioConfig;
import jakarta.validation.Validator;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;

@Service
public class ScenarioGenerationService {
    private final ObjectMapper mapper;
    private final Validator validator;
    private final String endpoint, model, key;
    private final HttpClient client;
    private final boolean vllm;
    @org.springframework.beans.factory.annotation.Autowired
    public ScenarioGenerationService(ObjectMapper mapper, Validator validator,
            @Value("${scenario.ai.endpoint:https://api.openai.com/v1/responses}") String endpoint,
            @Value("${scenario.ai.model:gpt-4o-mini}") String model,
            @Value("${scenario.ai.api-key:${OPENAI_API_KEY:}}") String key,
            @Value("${scenario.ai.provider:openai}") String provider,
            @Value("${scenario.ai.vllm-endpoint:}") String vllmEndpoint,
            @Value("${scenario.ai.vllm-model:llama-4-scout}") String vllmModel,
            @Value("${scenario.ai.vllm-api-key:}") String vllmKey) {
        this(mapper, validator, endpoint, model, key, provider, vllmEndpoint, vllmModel, vllmKey,
            HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build());
    }
    ScenarioGenerationService(ObjectMapper mapper, Validator validator, String endpoint, String model, String key, HttpClient client) {
        this(mapper, validator, endpoint, model, key, "openai", "", "", "", client);
    }

    ScenarioGenerationService(ObjectMapper mapper, Validator validator,
            String endpoint, String model, String key, String provider, String vllmEndpoint,
            String vllmModel, String vllmKey, HttpClient client) {
        if (!Set.of("openai", "vllm").contains(provider)) {
            throw new IllegalArgumentException("scenario.ai.provider must be openai or vllm");
        }
        this.vllm = "vllm".equals(provider);
        this.mapper = mapper;
        this.validator = validator;
        this.endpoint = vllm ? vllmEndpoint : endpoint;
        this.model = vllm ? vllmModel : model;
        this.key = vllm ? vllmKey : key;
        this.client = client;
    }

    public boolean configured() {
        return !endpoint.isBlank() && !model.isBlank() && (vllm || !key.isBlank());
    }
    public ScenarioConfig generate(String prompt) {
        if (!configured()) throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE,
            "尚未設定 AI 模型；仍可儲存目前設定為範本");
        try {
            String system = """
                Generate a RAN emulator simulation scenario from the user's description. Return only JSON:
                {"duration":300,"speed":3,"mode":"random","a3Offset":3,"timeToTrigger":160,
                 "dlDemand":100,"ulDemand":20,"timeline":[{"t":0,"count":10}],"routes":[]}
                duration integer seconds 1..86400; speed km/h 0..500; mode random|static|route;
                a3Offset dB 0..30; timeToTrigger integer ms 0..10000; demands Mbps 0..10000 per UE.
                timeline: 1..100 slots, integer t, strictly increasing from 0 to <=duration; count 0..512.
                routes: max 20 entries {"name":"路線A","points":[{"x":0.1,"y":0.2},{"x":0.9,"y":0.8}]}.
                All points normalized 0..1, 2..200 points per route. For route mode at least one route;
                first route is the global default, others saved for manual UE assignment. random uses
                existing RU zones; total population follows timeline. static uses the existing fixed anchor.
                This config controls automatic UEs; individual manual UE behavior is preserved.
                Do not invent RU IDs, radio parameters, walls or network provisioning. Use reasonable defaults
                for unspecified fields. No executable code or explanations. Output only the JSON config.
                """;
            JsonNode schema;
            try (var stream = new org.springframework.core.io.ClassPathResource("scenario-schema.json").getInputStream()) {
                schema = mapper.readTree(stream);
            }
            var format = Map.of("name", "ran_scenario", "strict", true, "schema", schema);
            var body = vllm
                ? Map.of("model", model, "max_completion_tokens", 5000, "temperature", 0,
                    "messages", List.of(Map.of("role", "system", "content", system),
                        Map.of("role", "user", "content", prompt)),
                    "response_format", Map.of("type", "json_schema", "json_schema", format))
                : Map.of("model", model, "store", false, "max_output_tokens", 5000,
                    "instructions", system, "input", prompt,
                    "text", Map.of("format", Map.of("type", "json_schema", "name", "ran_scenario",
                        "strict", true, "schema", schema)));
            var request = HttpRequest.newBuilder(URI.create(endpoint)).timeout(Duration.ofSeconds(90))
                .header("Content-Type","application/json");
            if (!key.isBlank()) request.header("Authorization","Bearer " + key);

            var response = client.send(request.POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body))).build(),
                HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300)
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,"AI 服務回應 HTTP " + response.statusCode());
            var result = mapper.readTree(response.body());
            String content = vllm ? chatContent(result) : responsesContent(result);
            ScenarioConfig config = mapper.readValue(content,ScenarioConfig.class);
            if (!validator.validate(config).isEmpty())
                throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,"AI 產生的參數不合法，請調整描述後重試");
            return config;
        } catch (ResponseStatusException e) { throw e; }
        catch (InterruptedException e) { Thread.currentThread().interrupt(); throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,"AI 請求已中斷"); }
        catch (Exception e) { throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,"AI 生成失敗或回傳格式不正確，請稍後重試"); }
    }
    private static String chatContent(JsonNode result) {
        var choice = result.path("choices").path(0);
        var message = choice.path("message");
        if (!"stop".equals(choice.path("finish_reason").asText())
                || message.hasNonNull("refusal") || !message.path("content").isTextual()) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "AI 回應未完成或無法生成情境，請調整描述後重試");
        }
        return message.path("content").asText();
    }

    private static String responsesContent(JsonNode result) {
        if (!"completed".equals(result.path("status").asText()))
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,"AI 回應未完成，請縮短描述或重試");
        String content = "";
        for (var output : result.path("output")) {
            for (var part : output.path("content")) {
                if ("refusal".equals(part.path("type").asText()))
                    throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,"AI 無法依此描述生成情境，請修改描述");
                if ("output_text".equals(part.path("type").asText())) content += part.path("text").asText();
            }
        }
        return content;
    }
}
