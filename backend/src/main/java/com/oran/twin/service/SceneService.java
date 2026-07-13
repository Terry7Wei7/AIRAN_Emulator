
package com.oran.twin.service;

import com.oran.twin.entity.SavedScene;
import com.oran.twin.repository.SavedSceneRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Service;

import java.util.List;

@Service
public class SceneService {

    private final SavedSceneRepository repository;
    private final ObjectMapper objectMapper = new ObjectMapper();

    public SceneService(SavedSceneRepository repository) {
        this.repository = repository;
    }

    public SavedScene saveScene(String name, Object scene, Object rus, Object ues) throws Exception {
        // 先檢查是否已存在同名場景
        repository.findByName(name).ifPresent(existing -> {
            repository.delete(existing);
        });

        SavedScene savedScene = new SavedScene();
        savedScene.setName(name);
        savedScene.setSceneJson(objectMapper.writeValueAsString(scene));
        savedScene.setRusJson(objectMapper.writeValueAsString(rus));
        savedScene.setUesJson(objectMapper.writeValueAsString(ues));

        return repository.save(savedScene);
    }

    public List<SavedScene> getAllScenes() {
        return repository.findAllByOrderBySavedAtDesc();
    }

    public SavedScene getSceneByName(String name) {
        return repository.findByName(name).orElse(null);
    }
}