package com.oran.twin.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.oran.twin.dto.ScenarioConfig;
import jakarta.validation.Validation;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.*;
import org.springframework.web.server.ResponseStatusException;
import java.net.http.*;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ScenarioGenerationServiceTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private ValidatorFactory factory;
    private HttpClient client;
    private ScenarioGenerationService service;
    private static final String CONFIG = """
        {"duration":300,"speed":3,"mode":"random","a3Offset":3,"timeToTrigger":160,
        "dlDemand":25,"ulDemand":5,"timeline":[{"t":0,"count":10}],"routes":[]}
        """;
    @BeforeEach void setup() {
        factory = Validation.buildDefaultValidatorFactory();
        client = mock(HttpClient.class);
        service = new ScenarioGenerationService(mapper,factory.getValidator(),"https://api.openai.com/v1/responses","test-model","test-key",client);
    }
    @AfterEach void close() { factory.close(); }
    @SuppressWarnings("unchecked")
    private void response(String body, int status) throws Exception {
        HttpResponse<String> response = mock(HttpResponse.class);
        when(response.statusCode()).thenReturn(status); when(response.body()).thenReturn(body);
        when(client.send(any(HttpRequest.class), org.mockito.ArgumentMatchers.<HttpResponse.BodyHandler<String>>any())).thenReturn(response);
    }
    private String completed(String config) throws Exception {
        return mapper.writeValueAsString(Map.of("status","completed","output",List.of(Map.of("content",List.of(Map.of("type","output_text","text",config))))));
    }
    @Test void parsesStructuredOutputWithoutApplyingOrSaving() throws Exception {
        response(completed(CONFIG),200);
        assertEquals(25,service.generate("10 UE 串流").dlDemand());
        var request = org.mockito.ArgumentCaptor.forClass(HttpRequest.class);
        verify(client).send(request.capture(),org.mockito.ArgumentMatchers.<HttpResponse.BodyHandler<String>>any());
        assertEquals("Bearer test-key",request.getValue().headers().firstValue("Authorization").orElseThrow());
        assertTrue(request.getValue().timeout().isPresent());
    }
    @Test void vllmParsesChatCompletionWithoutUsingOpenAiKey() throws Exception {
        var vllm = new ScenarioGenerationService(mapper, factory.getValidator(),
            "https://api.openai.com/v1/responses", "openai-model", "openai-key", "vllm",
            "http://127.0.0.1:8000/v1/chat/completions", "llama-4-scout", "", client);
        response(mapper.writeValueAsString(Map.of("choices", List.of(
            Map.of("finish_reason", "stop", "message", Map.of("content", CONFIG))))), 200);

        assertTrue(vllm.configured());
        assertEquals(25, vllm.generate("10 UE 串流").dlDemand());
        var request = org.mockito.ArgumentCaptor.forClass(HttpRequest.class);
        verify(client).send(request.capture(), org.mockito.ArgumentMatchers.<HttpResponse.BodyHandler<String>>any());
        assertEquals("/v1/chat/completions", request.getValue().uri().getPath());
        assertTrue(request.getValue().headers().firstValue("Authorization").isEmpty());
    }

    @Test void vllmRejectsTruncatedChatCompletionEvenWhenContentIsValidJson() throws Exception {
        var vllm = new ScenarioGenerationService(mapper, factory.getValidator(),
            "", "", "", "vllm", "http://127.0.0.1:8000/v1/chat/completions",
            "llama-4-scout", "", client);
        response(mapper.writeValueAsString(Map.of("choices", List.of(
            Map.of("finish_reason", "length", "message", Map.of("content", CONFIG))))), 200);

        assertEquals(502, assertThrows(ResponseStatusException.class,
            () -> vllm.generate("10 UE 串流")).getStatusCode().value());
    }

    @Test void missingKeyDoesNotCallModel() {
        var noKey = new ScenarioGenerationService(mapper,factory.getValidator(),"https://api.openai.com/v1/responses","m","",client);
        assertFalse(noKey.configured());
        assertEquals(503,assertThrows(ResponseStatusException.class,() -> noKey.generate("test")).getStatusCode().value());
        verifyNoInteractions(client);
    }
    @Test void rejectsOutOfRangePopulationAndNonMonotonicTimeline() throws Exception {
        response(completed(CONFIG.replace("\"count\":10","\"count\":999")),200);
        assertThrows(ResponseStatusException.class,() -> service.generate("test"));
        var data = mapper.readTree(CONFIG);
        ((com.fasterxml.jackson.databind.node.ObjectNode)data).putArray("timeline").addObject().put("t",5).put("count",2);
        assertFalse(factory.getValidator().validate(mapper.treeToValue(data,ScenarioConfig.class)).isEmpty());
    }
    @Test void rejectsInvalidRouteAndRefusal() throws Exception {
        response(completed(CONFIG.replace("\"random\"","\"route\"")),200);
        assertThrows(ResponseStatusException.class,() -> service.generate("test"));
        response("{\"status\":\"completed\",\"output\":[{\"content\":[{\"type\":\"refusal\"}]}]}",200);
        assertThrows(ResponseStatusException.class,() -> service.generate("test"));
    }
    @Test void rejectsIncompleteMalformedAndFailedProviderResponses() throws Exception {
        response("{\"status\":\"incomplete\"}",200);
        assertThrows(ResponseStatusException.class,() -> service.generate("test"));
        response(completed("not JSON"),200);
        assertThrows(ResponseStatusException.class,() -> service.generate("test"));
        response("sensitive provider error",401);
        var error = assertThrows(ResponseStatusException.class,() -> service.generate("test"));
        assertFalse(error.getReason().contains("sensitive"));
    }
}
