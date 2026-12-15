package com.oran.twin.repository;

import com.oran.twin.entity.SavedScene;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface SavedSceneRepository extends JpaRepository<SavedScene, Long> {

    List<SavedScene> findAllByOrderBySavedAtDesc();

    interface SceneSummary {
        Long getId();
        String getName();
    }

    @org.springframework.data.jpa.repository.Query("""
        select s.id as id, s.name as name from SavedScene s
        where s.projectId = :projectId or (s.projectId is null and exists (
            select t.id from ProjectSimulationTask t where t.sceneId = s.id and t.projectId = :projectId
        ))
        order by s.savedAt desc
        """)
    List<SceneSummary> findProjectScenes(@org.springframework.data.repository.query.Param("projectId") Long projectId);

    Optional<SavedScene> findByName(String name);

    @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
    @org.springframework.data.jpa.repository.Query("select s from SavedScene s where s.id = :id")
    Optional<SavedScene> findByIdForUpdate(@org.springframework.data.repository.query.Param("id") Long id);
}
