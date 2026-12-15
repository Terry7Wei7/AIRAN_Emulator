package com.oran.twin.entity;
import jakarta.persistence.*;
import lombok.Data;
@Entity @Table(name="project_simulation_task",indexes={@Index(name="idx_project_task_project",columnList="project_id,started_at"),@Index(name="idx_project_task_status",columnList="status")}) @Data
public class ProjectSimulationTask {
 @Id @Column(length=36) private String id;
 @Column(nullable=false) private Long projectId;
 @Column(nullable=false) private Long sceneId;
 @Column(nullable=false) private String sceneName;
 @Column(nullable=false) private String status="STARTING";
 private int tick=-1;
 private int duration;
 private String runId;
 @Column(columnDefinition="TEXT") private String error="";
 @Column(nullable=false) private java.time.Instant startedAt=java.time.Instant.now();
 private java.time.Instant finishedAt;
 @com.fasterxml.jackson.annotation.JsonIgnore @Column(nullable=false,columnDefinition="LONGTEXT") private String snapshotJson;
}
