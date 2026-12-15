package com.oran.twin.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class DemandSchedulerTest {
    private final ObjectMapper mapper = new ObjectMapper();
    private final UeThroughputService scheduler = new UeThroughputService(mapper);
    private ObjectNode root() throws Exception {
        return (ObjectNode) mapper.readTree("""
            {"scene":{"bandwidth":"100 MHz","scs_khz":30,"mimo_dl":4,"mimo_ul":2,"tdd_pattern":"DDDSU"},
            "rus":[{"id":"RU1","frequency":"4850 MHz","bandwidth_mhz":100,"scs_khz":30}],"ues":[]}
            """);
    }
    private ObjectNode add(ObjectNode root, String id, double sinr, double dl, double ul) {
        var row = mapper.createObjectNode();
        row.put("id", id); row.put("servingRuId", "RU1"); row.put("calculatedSinr", sinr);
        row.put("dl_demand", dl); row.put("ul_demand", ul);
        ((com.fasterxml.jackson.databind.node.ArrayNode) root.path("ues")).add(row);
        return row;
    }
    @Test void allocatesOnlyDemandAndKeepsDlUlIndependent() throws Exception {
        var root = root();
        var a = add(root, "UE1", 10, 10, 1);
        var b = add(root, "UE2", 10, 20, 0);
        scheduler.applyRuntime(root);
        assertEquals(a.path("requiredPrbsDl").asInt(), a.path("rbWidth").asInt());
        assertEquals(b.path("requiredPrbsDl").asInt(), b.path("rbWidth").asInt());
        assertEquals(0, a.path("rbStart").asInt());
        assertEquals(a.path("rbWidth").asInt(), b.path("rbStart").asInt());
        assertTrue(a.path("rbWidth").asInt() + b.path("rbWidth").asInt() < 273);
        assertEquals(10, a.path("dlThroughput").asDouble());
        assertEquals(0, b.path("rbWidthUl").asInt());
        assertFalse(a.path("rbCongested").asBoolean());
    }
    @Test void overloadUsesProportionalWidthsAndNeverExceedsCellCapacity() throws Exception {
        var root = root();
        var a = add(root, "UE1", 10, 1000, 1000);
        var b = add(root, "UE2", 10, 2000, 2000);
        scheduler.applyRuntime(root);
        assertEquals(273, a.path("rbWidth").asInt() + b.path("rbWidth").asInt());
        assertEquals(273, a.path("rbWidthUl").asInt() + b.path("rbWidthUl").asInt());
        assertEquals(91, a.path("rbWidth").asInt());
        assertEquals(182, b.path("rbWidth").asInt());
        assertTrue(a.path("rbCongested").asBoolean());
    }
    @Test void sharedXappBlocksAreReservedOnceBeforeOtherUsersAreAllocated() throws Exception {
        var root = root();
        var reservations = root.putArray("radio_control_reservations");
        reservations.addObject().put("ruId", "RU1").put("rbStart", 0).put("rbWidth", 110);
        reservations.addObject().put("ruId", "RU1").put("rbStart", 0).put("rbWidth", 110);
        reservations.addObject().put("ruId", "RU1").put("rbStart", 110).put("rbWidth", 97);
        for (int i = 1; i <= 3; i++) {
            var ue = add(root, "UE" + i, 10, 1000, 1000);
            ue.put("rbControlled", true);
            ue.put("rbStart", i == 3 ? 110 : 0); ue.put("rbWidth", i == 3 ? 97 : 110);
            ue.put("rbStartUl", i == 3 ? 110 : 0); ue.put("rbWidthUl", i == 3 ? 97 : 110);
        }
        var extra = add(root, "UE4", 10, 1000, 1000);
        scheduler.applyRuntime(root);
        assertEquals(207, extra.path("rbStart").asInt());
        assertEquals(66, extra.path("rbWidth").asInt());
        assertEquals(110, root.path("ues").get(0).path("rbWidth").asInt());
        assertEquals(97, root.path("ues").get(2).path("rbWidth").asInt());
    }
    @Test void reservationsRemainWhenControlledUeIsAbsentAndZeroDemandGetsNoPrbs() throws Exception {
        var root = root();
        root.putArray("radio_control_reservations").addObject().put("ruId", "RU1").put("rbStart", 0).put("rbWidth", 207);
        var active = add(root, "UE4", 10, 1000, 1000);
        var idle = add(root, "UE5", 10, 0, 0);
        var unusable = add(root, "UE6", -20, 1000, 1000);
        scheduler.applyRuntime(root);
        assertEquals(207, active.path("rbStart").asInt());
        assertEquals(66, active.path("rbWidth").asInt());
        assertEquals(0, idle.path("rbWidth").asInt());
        assertEquals(0, unusable.path("rbWidth").asInt());
        assertEquals(0, unusable.path("dlThroughput").asDouble());
    }
    @Test void smallerBandwidthUsesItsOwnPrbBudgetAndAvoidsFragmentedReservations() throws Exception {
        var root = root();
        ((ObjectNode) root.path("rus").get(0)).put("bandwidth_mhz", 20);
        root.putArray("radio_control_reservations").addObject().put("ruId", "RU1").put("rbStart", 20).put("rbWidth", 10);
        var ue = add(root, "UE1", 10, 1000, 1000);
        scheduler.applyRuntime(root);
        int start = ue.path("rbStart").asInt(), width = ue.path("rbWidth").asInt();
        assertTrue(start + width <= 51);
        assertTrue(start >= 30 || start + width <= 20);
        assertEquals(21, width);
        assertTrue(ue.path("rbCongested").asBoolean());
    }
    @Test void runtimeInactiveUeWithStaleServingAndDemandIsNotScheduled() throws Exception {
        var data = root();
        var waiting = add(data, "UE1", 20, 100, 20); waiting.put("active", false);
        var live = add(data, "UE2", 20, 100, 20); live.put("active", true);
        scheduler.applyRuntime(data);
        assertEquals(0, waiting.path("rbWidth").asInt());
        assertEquals(0, waiting.path("dlThroughput").asDouble());
        assertTrue(live.path("dlThroughput").asDouble() > 0);
    }

}
