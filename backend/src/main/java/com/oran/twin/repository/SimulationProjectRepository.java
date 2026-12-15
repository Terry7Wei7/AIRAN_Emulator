package com.oran.twin.repository;
import com.oran.twin.entity.SimulationProject;
import org.springframework.data.jpa.repository.JpaRepository;
public interface SimulationProjectRepository extends JpaRepository<SimulationProject,Long> {
 boolean existsByName(String name);
 java.util.List<SimulationProject> findAllByOrderByCreatedAtDesc();
}
