package com.oran.twin.repository;
import com.oran.twin.entity.PmTickSample;
import org.springframework.data.jpa.repository.JpaRepository;
public interface PmTickSampleRepository extends JpaRepository<PmTickSample,Long> { java.util.Optional<PmTickSample> findByRunIdAndTick(String runId, Integer tick);
 java.util.List<PmTickSample> findByRunIdAndTickLessThanEqualOrderByTickDesc(String runId,Integer tick,org.springframework.data.domain.Pageable page);
 java.util.List<PmTickSample> findByRunIdAndTickGreaterThanAndTickLessThanEqualOrderByTickAsc(String runId,Integer start,Integer end,org.springframework.data.domain.Pageable page);
 java.util.List<PmTickSample> findByRunIdOrderByTickAsc(String runId); }
