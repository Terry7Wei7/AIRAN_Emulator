package com.oran.twin.repository;

import com.oran.twin.entity.StrategyRecord;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface StrategyRecordRepository extends JpaRepository<StrategyRecord, Long> {

    @Query("SELECT r FROM StrategyRecord r ORDER BY r.createdAt DESC LIMIT :limit")
    List<StrategyRecord> findTopNByOrderByCreatedAtDesc(@Param("limit") int limit);
}
