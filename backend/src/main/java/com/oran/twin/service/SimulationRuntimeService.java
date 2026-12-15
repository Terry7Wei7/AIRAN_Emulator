package com.oran.twin.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.oran.twin.entity.SimulationState;
import com.oran.twin.repository.SimulationStateRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.List;

import com.fasterxml.jackson.databind.node.ObjectNode;


@Service
@RequiredArgsConstructor
public class SimulationRuntimeService {

    private final SimulationStateRepository simulationStateRepository;
    private final ObjectMapper objectMapper;
    @Transactional(readOnly = true)
    public JsonNode getLatestUes(Long sceneId) {

        JsonNode root = getLatest(sceneId);

        return root.path("ues");
    }
    @Transactional(readOnly = true)
    public JsonNode getLatest(Long sceneId) {

        SimulationState state =
                simulationStateRepository
                        .findBySceneId(sceneId)
                        .orElseThrow(() ->
                                new RuntimeException(
                                        "Scene " + sceneId +
                                        " 尚無 Simulation Runtime Data"
                                )
                        );

        try {

            JsonNode root =
                    objectMapper.readTree(
                            state.getSimulationJson()
                    );

            return root;

        } catch (Exception e) {

            throw new RuntimeException(
                    "Simulation JSON 解析失敗",
                    e
            );
        }
    }
    public List<JsonNode> getAllLatest() {
        return simulationStateRepository.findAll()
                .stream()
                .map(state -> {
                        try {
                        JsonNode data =
                                objectMapper.readTree(
                                        state.getSimulationJson()
                                );
                        ObjectNode result =
                                objectMapper.createObjectNode();
                        result.put(
                                "sceneId",
                                state.getSceneId()
                        );
                        result.put(
                                "tick",
                                state.getTick()
                        );
                        if (state.getUpdatedAt() != null) {
                                result.put(
                                        "updatedAt",
                                        state.getUpdatedAt().toString()
                                );
                        }
                        result.set(
                                "data",
                                data
                        );
                        return (JsonNode) result;
                        } catch (Exception e) {
                        throw new RuntimeException(
                                "Failed to parse simulation state, sceneId="
                                        + state.getSceneId(),
                                e
                        );
                        }
                })
                .toList();
        }
    //public List<JsonNode> getAllLatest() {

        //return simulationStateRepository.findAll()
                //.stream()
                //.map(state -> {
                        //try {
                        //return objectMapper.readTree(
                                //state.getSimulationJson()
                        //);
                        //} catch (Exception e) {
                        //throw new RuntimeException(
                                //"Failed to parse simulation state, sceneId="
                                        //+ state.getSceneId(),
                                //e
                        //);
                        //}
                //})
                //.toList();
        //}
}