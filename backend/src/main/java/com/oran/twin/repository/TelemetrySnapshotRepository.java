// ── TelemetrySnapshotRepository ──────────────────────────────
package com.oran.twin.repository;

import com.oran.twin.entity.TelemetrySnapshot;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface TelemetrySnapshotRepository extends JpaRepository<TelemetrySnapshot, Long> {

    Optional<TelemetrySnapshot> findTopByOrderBySnapshotTimeDesc();

    @Query("SELECT s FROM TelemetrySnapshot s ORDER BY s.snapshotTime DESC LIMIT :limit")
    List<TelemetrySnapshot> findTopNByOrderBySnapshotTimeDesc(@Param("limit") int limit);
}
