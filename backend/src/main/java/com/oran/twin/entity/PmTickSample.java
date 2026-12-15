package com.oran.twin.entity;
import jakarta.persistence.*;
import lombok.Data;
@Entity @Table(name="pm_tick_sample", uniqueConstraints=@UniqueConstraint(columnNames={"run_id","tick"}), indexes=@Index(name="idx_pm_sample_reader",columnList="scene_id,run_id,id")) @Data
public class PmTickSample {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @Column(name="run_id",nullable=false) private String runId;
    @Column(nullable=false) private Long sceneId;
    @Column(nullable=false) private Integer tick;
    private double durationSeconds;
    @org.hibernate.annotations.JdbcTypeCode(org.hibernate.type.SqlTypes.TIMESTAMP_UTC)
    private java.time.Instant recordedAt;
    @Column(columnDefinition="LONGTEXT") private String cellsJson;
    @Column(columnDefinition="LONGTEXT") private String runtimeJson;
}
