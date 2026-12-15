package com.oran.twin.service;

import com.oran.twin.dto.Topology;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class UeHeightTest {
    @Test void heightChangesDistanceAndLegacyHeightIsPreserved() throws Exception {
        var simulator = new SimulatorService(mock(TopologyService.class), mock(GnbProvisioningEngineService.class),
                mock(RadioRbPolicyService.class), mock(UeThroughputService.class));
        var ru = new Topology.RadioUnitDTO();
        var ruPosition = new Topology.Position3D();
        ruPosition.setXM(0.0); ruPosition.setYM(0.0); ruPosition.setHeightM(10.0); ru.setPosition(ruPosition);
        var ue = new Topology.UserEquipmentDTO();
        var uePosition = new Topology.Position2D();
        uePosition.setXM(80.0); uePosition.setYM(0.0); ue.setPosition(uePosition);
        var method = SimulatorService.class.getDeclaredMethod("calculate3GppPathLoss", Topology.RadioUnitDTO.class, Topology.UserEquipmentDTO.class, double.class);
        method.setAccessible(true);
        double legacy = (double) method.invoke(simulator, ru, ue, 4.85);
        uePosition.setHeightM(1.5);
        assertEquals(legacy, (double) method.invoke(simulator, ru, ue, 4.85), 1e-9);
        uePosition.setHeightM(5.0);
        double expected = 35.3 * Math.log10(Math.hypot(80, 5)) + 22.4 + 21.3 * Math.log10(4.85) - 0.3 * 3.5;
        assertEquals(expected, (double) method.invoke(simulator, ru, ue, 4.85), 1e-9);
        uePosition.setHeightM(Double.NaN);
        assertEquals(legacy, (double) method.invoke(simulator, ru, ue, 4.85), 1e-9);
    }
}
