package com.oran.twin.entity;
import jakarta.persistence.*;
import lombok.Data;
@Entity @Table(name="pm_simulation_run", indexes=@Index(name="idx_pm_run_scene",columnList="scene_id,started_at")) @Data
public class PmSimulationRun {
    @Id private String id;
    @Column(nullable=false) private Long sceneId;
    private Integer lastTick;
    private String status;
    @org.hibernate.annotations.JdbcTypeCode(org.hibernate.type.SqlTypes.TIMESTAMP_UTC)
    private java.time.Instant startedAt;
    @Column(columnDefinition="LONGTEXT") private String contextJson;
    @Column(columnDefinition="LONGTEXT") private String configJson;
}
