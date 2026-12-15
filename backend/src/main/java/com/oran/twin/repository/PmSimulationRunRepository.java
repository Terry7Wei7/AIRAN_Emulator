package com.oran.twin.repository;
import com.oran.twin.entity.PmSimulationRun;
import org.springframework.data.jpa.repository.JpaRepository;
public interface PmSimulationRunRepository extends JpaRepository<PmSimulationRun,String> { java.util.List<PmSimulationRun> findByStatus(String status); java.util.Optional<PmSimulationRun> findFirstBySceneIdOrderByStartedAtDesc(Long sceneId); }
