package com.oran.twin.entity;

import jakarta.persistence.*;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;

/**
 * 每次上傳的 JSON 快照 — 對應 YYYYMMDD_HHMMSS.json
 * 原始 JSON 以 JSONB 儲存，解析後的 KPI 存在獨立欄位以利查詢
 */
@Entity
@Table(name = "telemetry_snapshot",
       indexes = {
           @Index(name = "idx_snapshot_ts", columnList = "snapshot_time"),
           @Index(name = "idx_snapshot_filename", columnList = "filename")
       })
@Data
@NoArgsConstructor
public class TelemetrySnapshot {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** 原始檔名，e.g. 20260320_103139.json */
    @Column(nullable = false, length = 64)
    private String filename;

    /** E2 layer timestamp（Unix epoch） */
    @Column(nullable = false)
    private Instant snapshotTime;

    /** 上傳時間 */
    @Column(nullable = false)
    private Instant uploadedAt = Instant.now();

    // ── 解析後 KPI（快速查詢用） ──────────────────────────

    /** 所有 gNB 的總功耗 W */
    private Double totalPowerW;

    /** 全系統 active UE 數 */
    private Integer totalUeCount;

    /** 干擾 UE 數 */
    private Integer interferedUeCount;

    /** 最高 PRB DL 使用率 % */
    private Double maxPrbDlPct;

    /** 最高 BLER DL % */
    private Double maxBlerDlPct;

    /** 觸發的告警數 */
    private Integer alertCount;

    /** 原始 JSON (JSONB in PostgreSQL, TEXT in H2) */
    @Column(columnDefinition = "TEXT", nullable = false)
    @JdbcTypeCode(SqlTypes.JSON)
    private String rawJson;

}
