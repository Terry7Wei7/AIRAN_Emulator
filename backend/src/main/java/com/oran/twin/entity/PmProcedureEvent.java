package com.oran.twin.entity;
import jakarta.persistence.*;
import lombok.Data;
@Entity @Table(name="pm_procedure_event", indexes=@Index(name="idx_pm_event_run",columnList="run_id,tick")) @Data
public class PmProcedureEvent {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
    @Column(name="run_id",nullable=false) private String runId;
    private Long sceneId;
    private Integer tick;
    private String ueId;
    private String ruId;
    private String targetRuId;
    private String procedureName;
    private String outcome;
}
