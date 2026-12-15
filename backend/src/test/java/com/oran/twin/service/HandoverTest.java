package com.oran.twin.service;

import com.oran.twin.dto.Topology.*;
import java.util.List;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class HandoverTest {
    private CellMeasurementDTO cell(String id, double rsrp) {
        var m = new CellMeasurementDTO(); m.setRuId(id); m.setRsrpDbm(rsrp); return m;
    }
    @Test void initialAssociationIsNotHandover() {
        var ue = new UserEquipmentDTO();
        assertEquals("RU1", SimulatorService.selectServingCell(ue,
                List.of(cell("RU1", -60), cell("RU2", -70)), 3).getRuId());
        assertNotEquals(Boolean.TRUE, ue.getHandoverTriggered());
    }
    @Test void thresholdAndLatestEventSurviveFollowingTick() {
        var ue = new UserEquipmentDTO(); ue.setServingRuId("RU2");
        assertEquals("RU2", SimulatorService.selectServingCell(ue,
                List.of(cell("RU1", -67.1), cell("RU2", -70)), 3).getRuId());
        assertNotEquals(Boolean.TRUE, ue.getHandoverTriggered());
        assertEquals("RU1", SimulatorService.selectServingCell(ue,
                List.of(cell("RU1", -66.8), cell("RU2", -70)), 3).getRuId());
        assertTrue(ue.getHandoverTriggered());
        assertEquals("RU2", ue.getHandoverFromRuId());
        assertEquals("RU1", ue.getHandoverTargetRuId());
        assertEquals(3.2, ue.getHandoverRsrpDiffDb(), 1e-9);
        ue.setServingRuId("RU1");
        SimulatorService.selectServingCell(ue,
                List.of(cell("RU1", -65), cell("RU2", -70)), 3);
        assertTrue(ue.getHandoverTriggered());
        assertEquals(3.2, ue.getHandoverRsrpDiffDb(), 1e-9);
    }
}
