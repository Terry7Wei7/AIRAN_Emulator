package com.oran.twin.repository;
import com.oran.twin.entity.ImComparisonRecord;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.*;
public interface ImComparisonRepository extends JpaRepository<ImComparisonRecord,String> {
 Optional<ImComparisonRecord> findFirstBySceneIdAndRunIdAndStatusInOrderByCreatedAtDesc(Long sceneId,String runId,Collection<String> statuses);
 List<ImComparisonRecord> findByStatus(String status);
}
