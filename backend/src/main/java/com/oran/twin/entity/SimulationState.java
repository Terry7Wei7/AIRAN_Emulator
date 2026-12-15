package com.oran.twin.entity;

import jakarta.persistence.*;
import lombok.Data;

import java.time.LocalDateTime;

@Entity
@Table(
    name = "simulation_state",
    uniqueConstraints = {
        @UniqueConstraint(columnNames = "scene_id")
    }
)
@Data
public class SimulationState {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "scene_id", nullable = false, unique = true)
    private Long sceneId;

    @Column(name = "tick", nullable = false)
    private Integer tick;

    @Column(name = "simulation_json", columnDefinition = "LONGTEXT")
    private String simulationJson;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}