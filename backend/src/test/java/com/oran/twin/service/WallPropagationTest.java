package com.oran.twin.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.oran.twin.dto.Topology;
import com.oran.twin.dto.Topology.WallDTO;
import org.junit.jupiter.api.Test;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class WallPropagationTest {
    private WallDTO wall(double x1, double y1, double x2, double y2) {
        var wall = new WallDTO(); wall.setX1M(x1); wall.setY1M(y1); wall.setX2M(x2); wall.setY2M(y2); return wall;
    }
    @Test void countsCrossingsAndIgnoresOffPathWallsAndEndpointTouches() {
        assertEquals(0, WallPropagation.calculate(0, 0, 10, 0, null).count());
        assertEquals(0, WallPropagation.calculate(0, 0, 10, 0, List.of(wall(5, 1, 5, 5), wall(0, -1, 0, 1), wall(10, -1, 10, 1))).count());
        var result = WallPropagation.calculate(0, 0, 10, 0, List.of(wall(3, -1, 3, 1), wall(7, -1, 7, 1)));
        assertEquals(2, result.count()); assertEquals(20, result.lossDb());
    }
    @Test void joinedWallsCountOnceAndInvalidOrCollinearWallsAreIgnored() {
        assertEquals(1, WallPropagation.calculate(0, 0, 10, 0, List.of(
                wall(5, -1, 5, 0), wall(5, 0, 5, 1), wall(5, -1, 5, 1),
                wall(0, 0, 10, 0), wall(3, 0, 3, 0), new WallDTO())).count());
    }
    private Topology simulate(String walls) throws Exception { return simulate(walls, false, false); }
    private Topology simulate(String walls, boolean disabled, boolean backup) throws Exception { return simulate(walls, disabled, backup, true); }
    private Topology simulate(String walls, boolean disabled, boolean backup, boolean active) throws Exception {
        var mapper = new ObjectMapper();
        var input = mapper.readValue("""
            {"meta":{"carrier":{"frequency":"4850 MHz","bandwidth":"100 MHz","scs_khz":30},"tx_power_dbm":30},
            "ru_list":[{"ru_id":"RU1","position":{"x_m":0,"y_m":0,"height_m":10},"tx_power_dbm":30,"frequency":"4850 MHz"}],
            "ue_list":[{"ue_id":"UE1","position":{"x_m":80,"y_m":0},"traffic":{"dl_demand_mbps":100,"ul_demand_mbps":20}}],
            "topology":{"walls":WALLS}}
            """.replace("WALLS", walls), Topology.class);
        input.getUeList().get(0).setActive(active);
        input.getRuList().get(0).setEnabled(!disabled);
        input.getUeList().get(0).setServingRuId("RU1");
        if (backup) {
            var second = mapper.convertValue(input.getRuList().get(0), Topology.RadioUnitDTO.class);
            second.setRuId("RU2"); second.setEnabled(true); second.getPosition().setXM(160.0);
            input.getRuList().add(second);
        }
        var simulator = new SimulatorService(mock(TopologyService.class), mock(GnbProvisioningEngineService.class),
                mock(RadioRbPolicyService.class), new UeThroughputService(mapper));
        return simulator.runSimulation(input);
    }
    @Test void wallActuallyChangesSimulatorRsrpSinrAndLinkAdaptation() throws Exception {
        var open = simulate("[]").getUeList().get(0);
        var blocked = simulate("[{\"x1_m\":40,\"y1_m\":-20,\"x2_m\":40,\"y2_m\":20}]").getUeList().get(0);
        var openCell = open.getCellMeasurements().get(0);
        var blockedCell = blocked.getCellMeasurements().get(0);
        assertEquals(10, blockedCell.getPathLossDb() - openCell.getPathLossDb(), 1e-9);
        assertEquals(10, open.getCalculatedRsrp() - blocked.getCalculatedRsrp(), 1e-9);
        assertEquals(10, open.getCalculatedSinr() - blocked.getCalculatedSinr(), 1e-9);
        assertEquals(1, blockedCell.getWallCount());
        assertEquals(10, blockedCell.getWallLossDb());
        assertTrue(blocked.getCqi() < open.getCqi());
    }
    @Test void disabledRuIsExcludedAndAllOffDisconnectsUe() throws Exception {
        var allOff = simulate("[]", true, false).getUeList().get(0);
        assertNull(allOff.getServingRuId());
        assertNull(allOff.getCalculatedRsrp()); assertNull(allOff.getCalculatedSinr());
        assertTrue(allOff.getCellMeasurements().isEmpty());
        assertEquals(0, allOff.getDlThroughput()); assertEquals(0, allOff.getUlThroughput());
        assertEquals(0, allOff.getRbWidth());
        var moved = simulate("[]", true, true).getUeList().get(0);
        assertEquals("RU2", moved.getServingRuId());
        assertEquals(1, moved.getCellMeasurements().size());
        assertEquals("RU2", moved.getCellMeasurements().get(0).getRuId());
        assertTrue(moved.getDlThroughput() > 0);
    }

    @Test void inactiveUeDoesNotReceiveServiceOrAllocateRb() throws Exception {
        var ue = simulate("[]", false, true, false).getUeList().get(0);
        assertNull(ue.getServingRuId());
        assertTrue(ue.getCellMeasurements().isEmpty());
        assertEquals(0, ue.getRbWidth());
        assertEquals(0, ue.getDlThroughput());
        assertEquals(0, ue.getUlThroughput());
    }

    @Test void sumsMaterialLossAndDeduplicatesUsingMaximumAtSharedCrossing() {
        var concrete = wall(3, -1, 3, 1); concrete.setMaterial("concrete");
        var light = wall(7, -1, 7, 1); light.setMaterial("calcium_silicate");
        var result = WallPropagation.calculate(0, 0, 10, 0, List.of(concrete, light));
        assertEquals(2, result.count()); assertEquals(39, result.lossDb());
        light.setX1M(3.0); light.setX2M(3.0);
        assertEquals(30, WallPropagation.calculate(0, 0, 10, 0, List.of(light, concrete)).lossDb());
        assertEquals(30, WallPropagation.calculate(0, 0, 10, 0, List.of(concrete, light)).lossDb());
    }
    @Test void simulatorAppliesConcrete30AndCalciumSilicate9DbToRsrp() throws Exception {
        var open = simulate("[]").getUeList().get(0);
        for (String material : List.of("concrete", "calcium_silicate")) {
            var blocked = simulate("[{\"x1_m\":40,\"y1_m\":-20,\"x2_m\":40,\"y2_m\":20,\"material\":\"" + material + "\"}]").getUeList().get(0);
            double expected = material.equals("concrete") ? 30 : 9;
            assertEquals(expected, open.getCalculatedRsrp() - blocked.getCalculatedRsrp(), 1e-9);
            assertEquals(expected, blocked.getCellMeasurements().get(0).getWallLossDb());
        }
    }

}
