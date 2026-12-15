package com.oran.twin.entity;

import jakarta.persistence.*;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.time.Instant;

@Entity
@Table(name = "strategy_record")
@Data
@NoArgsConstructor
public class StrategyRecord {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** radio-control / interference-management */
    @Column(nullable = false, length = 32)
    private String strategyKey;

    @Column(nullable = false, length = 128)
    private String strategyName;

    /** PENDING / DEPLOYING / DEPLOYED / FAILED / ROLLED_BACK */
    @Column(nullable = false, length = 16)
    private String status = "PENDING";

    /** 關聯的快照 */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "snapshot_id")
    private TelemetrySnapshot snapshot;

    /** 模擬評分 (0-100) */
    private Integer simScore;

    /** 下發時間 */
    private Instant deployedAt;

    /** 排程時間（非即時下發時） */
    private Instant scheduledAt;

    /** 下發後 PRB % */
    private Double afterPrbPct;

    /** 下發後干擾 UE 數 */
    private Integer afterInterferedCount;

    /** 執行日誌（JSON array string） */
    @Column(columnDefinition = "TEXT")
    private String deployLog;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();
}
