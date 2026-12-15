package com.oran.twin.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.oran.twin.dto.Topology;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;

@Service
public class PropagationSimulationService {
    private final SimulatorService simulator;
    private final SionnaClient sionna;
    private final TopologyService topologyService;
    private final ObjectMapper mapper;
    public PropagationSimulationService(SimulatorService simulator, SionnaClient sionna, TopologyService topologyService, ObjectMapper mapper) {
        this.simulator = simulator; this.sionna = sionna; this.topologyService = topologyService; this.mapper = mapper;
    }
    public Topology simulate(Topology input) {
        String mode = input.getPropagationModel() == null ? "3gpp" : input.getPropagationModel();
        if (!Set.of("3gpp", "sionna", "compare").contains(mode))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid propagation_model");
        input.setPropagationComparison(null); input.setPropagationDetails(null);
        if (mode.equals("3gpp")) {
            input.setPropagationModel("3gpp"); return simulator.runSimulation(input);
        }
        // Trace before either model mutates serving state or publishes topology.
        var rt = sionna.propagate(input);
        Topology primary;
        if (mode.equals("compare")) {
            var javaInput = mapper.convertValue(input, Topology.class);
            var rtInput = mapper.convertValue(input, Topology.class);
            var javaResult = simulator.runSimulation(javaInput, null, false);
            var rtResult = simulator.runSimulation(rtInput, rt.links(), false);
            primary = javaResult; // Java remains the published operational state in comparison mode.
            primary.setPropagationComparison(comparison(javaResult, rtResult));
        } else {
            primary = simulator.runSimulation(input, rt.links(), false);
        }
        primary.setPropagationModel(mode);
        primary.setPropagationDetails(rt.details());
        topologyService.setCurrentTopology(primary);
        return primary;
    }
    private ObjectNode comparison(Topology javaResult, Topology rtResult) {
        var result = mapper.createObjectNode(); result.put("primary_model", "3gpp");
        var rows = result.putArray("ues");
        for (var javaUe : javaResult.getUeList() == null ? List.<Topology.UserEquipmentDTO>of() : javaResult.getUeList()) {
            var rtUe = rtResult.getUeList().stream().filter(ue -> Objects.equals(ue.getUeId(), javaUe.getUeId())).findFirst().orElseThrow();
            var row = rows.addObject(); row.put("ue_id", javaUe.getUeId());
            row.set("3gpp", mapper.valueToTree(javaUe)); row.set("sionna", mapper.valueToTree(rtUe));
        }
        return result;
    }
}
