package com.oran.twin.entity;
import jakarta.persistence.*;
import lombok.Data;
@Entity @Table(name="im_comparison",indexes=@Index(name="idx_im_comparison_run",columnList="scene_id,run_id,created_at")) @Data
public class ImComparisonRecord {
 @Id @Column(length=36) private String id;
 private Long sceneId;
 private String runId;
 private String status="PENDING";
 private Long strategyRecordId;
 private int beforeTick;
 private Integer afterTick;
 private Integer endTick;
 private java.time.Instant createdAt=java.time.Instant.now();
 private java.time.Instant enabledAt;
 private java.time.Instant stoppedAt;
 @Column(columnDefinition="LONGTEXT",nullable=false) private String cohortJson;
}
