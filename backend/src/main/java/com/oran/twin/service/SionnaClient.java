package com.oran.twin.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.oran.twin.dto.Topology;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;

@Service
public class SionnaClient {
    private final ObjectMapper mapper;
    private final String url;
    private final Duration timeout;
    private final HttpClient client = HttpClient.newBuilder().version(HttpClient.Version.HTTP_1_1).connectTimeout(Duration.ofSeconds(3)).build();
    public SionnaClient(ObjectMapper mapper, @Value("${sionna.url:http://127.0.0.1:8091}") String url,
                        @Value("${sionna.timeout-seconds:90}") long timeoutSeconds) {
        this.mapper = mapper; this.url = url.replaceAll("/+$", ""); this.timeout = Duration.ofSeconds(timeoutSeconds);
    }
    public record Result(Map<SimulatorService.LinkKey, SimulatorService.RtLink> links, JsonNode details) {}
    public Result propagate(Topology topology) {
        try {
            var request = HttpRequest.newBuilder(URI.create(url + "/propagate")).timeout(timeout)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(topology))).build();
            var response = client.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) throw new IllegalStateException("Sionna HTTP " + response.statusCode());
            var root = mapper.readTree(response.body());
            return decode(root);
        } catch (InterruptedException error) {
            Thread.currentThread().interrupt(); throw unavailable(error);
        } catch (Exception error) { throw unavailable(error); }
    }
    static Result decode(JsonNode root) {
        if (!"sionna-rt".equals(root.path("engine").asText()) || !root.path("links").isArray())
            throw new IllegalArgumentException("Invalid Sionna response");
        var links = new HashMap<SimulatorService.LinkKey, SimulatorService.RtLink>();
        for (var row : root.path("links")) {
            var gain = row.get("channel_gain_db");
            if (gain == null || !gain.isNumber() || !Double.isFinite(gain.asDouble())
                    || row.path("ue_id").asText().isBlank() || row.path("ru_id").asText().isBlank()
                    || !row.path("path_count").isIntegralNumber() || row.path("path_count").asInt() < 0)
                throw new IllegalArgumentException("Invalid Sionna link");
            var key = new SimulatorService.LinkKey(row.path("ue_id").asText(), row.path("ru_id").asText());
            if (links.put(key, new SimulatorService.RtLink(gain.asDouble(), row.path("path_count").asInt())) != null)
                throw new IllegalArgumentException("Duplicate Sionna link");
        }
        var details = root.deepCopy(); ((com.fasterxml.jackson.databind.node.ObjectNode) details).remove("links");
        return new Result(links, details);
    }
    public JsonNode coverage(Topology topology, double cellSize, double height, Map<String, Number> radio) {
        try {
            var body = mapper.createObjectNode(); body.set("topology", mapper.valueToTree(topology));
            body.put("cell_size_m", cellSize); body.put("sample_height_m", height); body.set("radio", mapper.valueToTree(radio));
            var response = client.send(HttpRequest.newBuilder(URI.create(url + "/coverage")).timeout(timeout)
                    .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body))).build(), HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() == 429) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Sionna 忙碌中，請稍後更新熱力圖。");
            if (response.statusCode() != 200) throw new IllegalStateException("Sionna coverage HTTP " + response.statusCode());
            var result = mapper.readTree(response.body());
            int columns = result.path("columns").asInt(), rows = result.path("rows").asInt();
            if (!"sionna-rt".equals(result.path("engine").asText()) || columns <= 0 || rows <= 0 || (long)columns * rows > 1024)
                throw new IllegalArgumentException("Invalid coverage response");
            for (var metric : List.of("rsrp_dbm", "sinr_db")) {
                var values = result.path(metric);
                if (!values.isArray() || values.size() != columns * rows) throw new IllegalArgumentException("Invalid coverage grid");
                for (var value : values) if (!value.isNull() && (!value.isNumber() || !Double.isFinite(value.asDouble()))) throw new IllegalArgumentException("Invalid coverage values");
            }
            return result;
        } catch (InterruptedException e) { Thread.currentThread().interrupt(); throw unavailable(e); }
          catch (ResponseStatusException e) { throw e; }
          catch (Exception e) { throw unavailable(e); }
    }

    public JsonNode inspect(Topology topology, String ueId, Map<String, Number> radio) {
        try {
            var body = mapper.createObjectNode(); body.set("topology", mapper.valueToTree(topology));
            body.put("ue_id", ueId); body.set("radio", mapper.valueToTree(radio));
            var response = client.send(HttpRequest.newBuilder(URI.create(url + "/inspect")).timeout(timeout)
                .header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body))).build(), HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() == 429) throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Sionna 忙碌中，請稍後更新 UE 分析。");
            if (response.statusCode() != 200) throw new IllegalStateException("Sionna inspect HTTP " + response.statusCode());
            var result = mapper.readTree(response.body());
            if (!"sionna-rt".equals(result.path("engine").asText()) || !ueId.equals(result.path("ue_id").asText())
                || !result.path("paths").isArray() || result.path("paths").size() > 512 || !result.path("analysis").isObject())
                throw new IllegalArgumentException("Invalid UE inspection response");
            for (var path : result.path("paths")) {
                if (!path.path("points").isArray() || path.path("points").size() < 2 || path.path("points").size() > 8)
                    throw new IllegalArgumentException("Invalid ray geometry");
                for (var point : path.path("points")) {
                    if (!point.isArray() || point.size() != 3) throw new IllegalArgumentException("Invalid ray vertex");
                    for (var value : point) if (!value.isNumber() || !Double.isFinite(value.asDouble())) throw new IllegalArgumentException("Invalid ray coordinate");
                }
            }
            return result;
        } catch (InterruptedException e) { Thread.currentThread().interrupt(); throw unavailable(e); }
          catch (ResponseStatusException e) { throw e; }
          catch (Exception e) { throw unavailable(e); }
    }

    public JsonNode health() {
        try {
            var response = client.send(HttpRequest.newBuilder(URI.create(url + "/health")).timeout(Duration.ofSeconds(3)).GET().build(), HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) throw new IllegalStateException("Sionna not ready");
            return mapper.readTree(response.body());
        } catch (InterruptedException e) { Thread.currentThread().interrupt(); throw unavailable(e); }
          catch (Exception e) { throw unavailable(e); }
    }
    private ResponseStatusException unavailable(Exception cause) {
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Sionna RT 無法完成計算，請檢查 Python 服務與逾時設定；未切換為 3GPP。", cause);
    }
}
