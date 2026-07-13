package com.oran.twin.repository;

import com.oran.twin.entity.SavedScene;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface SavedSceneRepository extends JpaRepository<SavedScene, Long> {

    List<SavedScene> findAllByOrderBySavedAtDesc();

    Optional<SavedScene> findByName(String name);
}