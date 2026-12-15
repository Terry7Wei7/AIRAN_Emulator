package com.oran.twin.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class UeThroughputServiceTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private final UeThroughputService service = new UeThroughputService(mapper);
    private static final String RU = """
        "scene":{"bandwidth":"100 MHz","scs_khz":30,"mimo_dl":4,"mimo_ul":2,"tdd_pattern":"DDDSU"},
        "rus":[{"id":"RU1","frequency":"4850 MHz","bandwidth_mhz":100,"scs_khz":30}],
        "ues":
        """;
    private String ue(String id, int start, int width, double sinr, int demand) {
        return "{\"id\":\"" + id + "\",\"servingRuId\":\"RU1\",\"rbStart\":" + start + ",\"rbWidth\":" + width
                + ",\"calculatedSinr\":" + sinr + ",\"dl_demand\":" + demand + ",\"ul_demand\":" + demand + "}";
    }

    @Test void lowerSinrAndFewerPrbsReduceDeliveredTraffic() throws Exception {
        var data = mapper.readTree("{" + RU + "[" + ue("UE1",0,50,0,1000) + "," + ue("UE2",50,50,22,1000) + "]}");
        service.calculateAllocatedRuntime(data);
        double low = data.path("ues").get(0).path("dlThroughput").asDouble();
        double high = data.path("ues").get(1).path("dlThroughput").asDouble();
        assertTrue(low > 0 && low < high && high < 1000);
        double expected = 50 * 12 * 14 * 2000 * 0.6016 * 4 * 0.86 * (3.7428 / 5) / 1e6;
        assertEquals(Math.round(expected * 100) / 100.0, low);
        assertTrue(data.path("ues").get(0).path("ulThroughput").asDouble() < low);
    }

    @Test void sharedControlBlockIsNotCountedTwiceAndRbValuesRemainIntact() throws Exception {
        var data = mapper.readTree("{" + RU + "[" + ue("UE1",0,110,10,1000) + "," + ue("UE2",0,110,10,1000) + "]}");
        service.calculateAllocatedRuntime(data);
        var single = mapper.readTree("{" + RU + "[" + ue("UE3",0,110,10,1000) + "]}");
        service.calculateAllocatedRuntime(single);
        assertEquals(single.path("ues").get(0).path("dlThroughput").asDouble() / 2,
                data.path("ues").get(0).path("dlThroughput").asDouble(), 0.01);
        assertEquals(110, data.path("ues").get(0).path("rbWidth").asInt());
    }

    @Test void trafficIsCappedByDemandAndUnusableLinksDeliverZero() throws Exception {
        var data = mapper.readTree("{" + RU + "[" + ue("UE1",0,100,22,5) + "," + ue("UE2",100,100,-20,1000) + "]}");
        service.calculateAllocatedRuntime(data);
        assertEquals(5, data.path("ues").get(0).path("dlThroughput").asDouble());
        assertEquals(5, data.path("ues").get(0).path("ulThroughput").asDouble());
        assertEquals(0, data.path("ues").get(1).path("dlThroughput").asDouble());
    }
}
