package com.oran.twin.repository;

import com.oran.twin.entity.SimulationState;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface SimulationStateRepository
        extends JpaRepository<SimulationState, Long> {

    Optional<SimulationState> findBySceneId(Long sceneId);
}