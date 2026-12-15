package com.oran.twin.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.oran.twin.dto.Topology;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import static org.junit.jupiter.api.Assertions.*;

class SionnaClientTest {
    final ObjectMapper mapper = new ObjectMapper();
    @Test void httpTransportHandlesHealthAndRealLinkContract() throws Exception {
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/health", exchange -> {
            byte[] data = "{\"ready\":true}".getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, data.length); exchange.getResponseBody().write(data); exchange.close();
        });
        server.createContext("/propagate", exchange -> {
            var input = mapper.readTree(exchange.getRequestBody());
            byte[] data = ("測試".equals(input.path("scene_name").asText()) ?
                "{\"engine\":\"sionna-rt\",\"links\":[{\"ue_id\":\"UE1\",\"ru_id\":\"RU1\",\"channel_gain_db\":-72.2,\"path_count\":1}]}" : "{}").getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(200, data.length); exchange.getResponseBody().write(data); exchange.close();
        });
        server.start();
        try {
            var client = new SionnaClient(mapper, "http://127.0.0.1:" + server.getAddress().getPort(), 2);
            assertTrue(client.health().path("ready").asBoolean());
            var topology = new Topology(); topology.setSceneName("測試");
            assertEquals(-72.2, client.propagate(topology).links().get(new SimulatorService.LinkKey("UE1", "RU1")).channelGainDb());
            topology.setSceneName("bad");
            assertThrows(ResponseStatusException.class, () -> client.propagate(topology));
        } finally { server.stop(0); }
    }
    @Test void rejectsMalformedAndDuplicateLinkRecords() throws Exception {
        assertThrows(IllegalArgumentException.class, () -> SionnaClient.decode(mapper.readTree("{}")));
        assertThrows(IllegalArgumentException.class, () -> SionnaClient.decode(mapper.readTree("{\"engine\":\"sionna-rt\",\"links\":[{\"ue_id\":\"UE1\",\"ru_id\":\"RU1\",\"path_count\":1}]}")));
    }
}
