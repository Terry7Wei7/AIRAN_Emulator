package com.oran.twin.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.oran.twin.entity.SavedScene;
import com.oran.twin.entity.SimulationState;
import com.oran.twin.repository.SavedSceneRepository;
import com.oran.twin.repository.SimulationStateRepository;

import lombok.RequiredArgsConstructor;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;

@Service
@RequiredArgsConstructor
public class SimulationStateService {

    private final SimulationStateRepository simulationStateRepository;
    private final SavedSceneRepository savedSceneRepository;
    private final ObjectMapper objectMapper;
    private final RadioRbPolicyService rbPolicy;
    private final UeThroughputService ueThroughput;
    private final PmJournalService pmJournal;


    @Transactional
    public SimulationState saveLatestState(
            Long sceneId,
            Integer tick,
            Object data) {

        try {

            SavedScene savedScene = savedSceneRepository.findByIdForUpdate(sceneId)
                    .orElseThrow(() -> new IllegalArgumentException("SavedScene not found: " + sceneId));
            JsonNode dataNode = objectMapper.valueToTree(data);
            com.oran.twin.entity.PmSimulationRun pmRun = null;
            ObjectNode pmContext = null;
            java.util.List<PmLifecycleEngine.Event> pmEvents = java.util.List.of();
            String runId = dataNode.path("pm_run_id").asText("");
            if (!runId.isEmpty()) {
                pmRun = pmJournal.requireRun(sceneId,runId);
                var replay = pmJournal.replay(runId,tick);
                if(replay.isPresent()) {
                    SimulationState previous=new SimulationState(); previous.setSceneId(sceneId);previous.setTick(tick);
                    previous.setSimulationJson(replay.get().getRuntimeJson()); previous.setUpdatedAt(java.time.LocalDateTime.ofInstant(replay.get().getRecordedAt(),java.time.ZoneId.systemDefault()));
                    return previous;
                }
                pmContext=pmJournal.context(pmRun);
                pmEvents=pmJournal.advance(pmRun,(ObjectNode)dataNode,pmContext,tick);
            }
            rbPolicy.applyRuntime(dataNode, savedScene);
            JsonNode rusNode = dataNode == null ? null : dataNode.get("rus");
            if (rusNode != null && rusNode.isArray()) {
                for (JsonNode ru : rusNode) {
                    if (!(ru instanceof ObjectNode row)) continue;
                    JsonNode frequency = row.hasNonNull("frequency") ? row.get("frequency") : row.get("Frequency");
                    if (frequency != null && frequency.isTextual()) {
                        row.put("frequency", frequency.asText());
                        row.put("arfcn", RadioFrequency.toArfcn(RadioFrequency.parseMhz(frequency.asText())));
                        row.remove("Frequency");
                    }
                }
            }
            JsonNode uesNode = dataNode == null ? null : dataNode.get("ues");
            if (uesNode != null && uesNode.isArray()) {
                for (JsonNode ue : uesNode) {
                    if (!(ue instanceof ObjectNode row)) continue;
                    row.remove("service_type");
                    row.remove("serviceType");
                    JsonNode sinr = row.hasNonNull("calculatedSinr")
                            ? row.get("calculatedSinr") : row.get("calculated_sinr");
                    LinkAdaptation.Result link = LinkAdaptation.fromSinr(
                            sinr != null && sinr.isNumber() ? sinr.doubleValue() : null);
                    row.put("cqi", link.cqi());
                    if (link.mcsIndex() == null) row.putNull("mcsIndex");
                    else row.put("mcsIndex", link.mcsIndex());
                    row.put("spectralEfficiency", link.spectralEfficiency());
                    // Runtime JSON uses camelCase; remove stale snake_case copies.
                    row.remove("mcs_index");
                    row.remove("spectral_efficiency");
                }
            }

            if(pmRun!=null) PmTrafficEngine.prepare((ObjectNode)dataNode,pmContext,tick,pmRun.getLastTick());
            ueThroughput.applyRuntime(dataNode);
            if(pmRun!=null) {
                ObjectNode traffic=PmTrafficEngine.finish((ObjectNode)dataNode,pmContext,pmJournal.configuration(pmRun),tick,pmRun.getLastTick());
                pmJournal.record(pmRun,(ObjectNode)dataNode,pmContext,pmEvents,tick,traffic);
            }

            // =====================================================
            // 1. 更新 simulation_state
            // =====================================================

            SimulationState state =
                    simulationStateRepository
                            .findBySceneId(sceneId)
                            .orElseGet(SimulationState::new);

            state.setSceneId(sceneId);
            state.setTick(tick);

            String simulationJson =
                    objectMapper.writeValueAsString(dataNode);

            state.setSimulationJson(simulationJson);
            state.setUpdatedAt(LocalDateTime.now());

            SimulationState savedState =
                    simulationStateRepository.save(state);


            // =====================================================
            // 2. 從 Runtime Data 取出 UE List
            // =====================================================



            // =====================================================
            // 3. 同步更新 saved_scenes.ues_json
            // =====================================================

            if (uesNode != null && uesNode.isArray()) {

                String uesJson =
                        objectMapper.writeValueAsString(uesNode);

                savedScene.setUesJson(uesJson);

                savedSceneRepository.save(savedScene);

                System.out.println(
                        "[SimulationState] Scene "
                                + sceneId
                                + " UE List synchronized to saved_scenes"
                );
            }

            return savedState;

        } catch (org.springframework.web.server.ResponseStatusException e) {
            throw e;
        } catch (Exception e) {

            throw new RuntimeException(
                    "Failed to save simulation state, sceneId="
                            + sceneId,
                    e
            );
        }
    }
}
