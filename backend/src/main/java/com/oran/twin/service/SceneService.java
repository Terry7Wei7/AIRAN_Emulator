package com.oran.twin.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.oran.twin.entity.SavedScene;
import com.oran.twin.repository.SavedSceneRepository;
import org.springframework.stereotype.Service;
import com.oran.twin.repository.SimulationProjectRepository;

import java.util.List;
import java.util.Map;

@Service
public class SceneService {

    // =========================================================
    // NR Cell Identity 設定
    // =========================================================

    // 目前 E2 Agent 固定使用 22-bit gNB ID
    private static final int GNB_ID_BITS = 22;

    // NCI = 36 bits，因此剩下 14 bits 給 Cell Local ID
    private static final int CELL_ID_BITS = 36 - GNB_ID_BITS;

    private final SavedSceneRepository repository;
    private final ObjectMapper objectMapper;
    private final SimulationProjectRepository projects;

    public SceneService(
            SavedSceneRepository repository,
            ObjectMapper objectMapper,
            SimulationProjectRepository projects
    ) {
        this.repository = repository;
        this.objectMapper = objectMapper;
        this.projects = projects;
    }


    // =========================================================
    // 新增場景
    // =========================================================
    public SavedScene saveScene(
            String name,
            String sceneJson,
            String rusJson,
            String uesJson,
            String wallsJson,
            Long projectId
    ) {

        if (name == null || name.trim().isEmpty()) {
            throw new IllegalArgumentException("場景名稱不可為空");
        }

        if (repository.findByName(name.trim()).isPresent()) {
            throw new IllegalArgumentException("場景名稱已存在：" + name);
        }

        SavedScene savedScene = new SavedScene();

        if (projectId != null) {
            if (!projects.existsById(projectId)) throw new IllegalArgumentException("所屬專案不存在");
            savedScene.setProjectId(projectId);
        }
        savedScene.setName(name.trim());
        savedScene.setSceneJson(sceneJson);

        // =====================================================
        // 儲存 DB 前，由 Backend 自動補 Cell ID / NCI
        // =====================================================
        String normalizedRusJson = assignCellIdentity(rusJson);

        savedScene.setRusJson(normalizedRusJson);
        savedScene.setUesJson(removeUeService(uesJson));
        savedScene.setWallsJson(wallsJson);

        return repository.save(savedScene);
    }


    // =========================================================
    // 更新場景
    // =========================================================
    public SavedScene updateScene(
            Long id,
            String name,
            String sceneJson,
            String rusJson,
            String uesJson,
            String wallsJson,
            Long projectId
    ) {

        SavedScene savedScene = repository.findById(id)
                .orElseThrow(() ->
                        new RuntimeException("找不到場景 id=" + id)
                );

        if (name == null || name.trim().isEmpty()) {
            throw new IllegalArgumentException("場景名稱不可為空");
        }

        // 如果改名，要避免跟別的場景撞名
        repository.findByName(name.trim()).ifPresent(existing -> {
            if (!existing.getId().equals(id)) {
                throw new IllegalArgumentException(
                        "場景名稱已存在：" + name
                );
            }
        });

        if (projectId != null) {
            if (!projects.existsById(projectId)) throw new IllegalArgumentException("所屬專案不存在");
            savedScene.setProjectId(projectId);
        }
        savedScene.setName(name.trim());
        savedScene.setSceneJson(sceneJson);

        // =====================================================
        // 更新 DB 前，同樣重新確認 Cell ID / NCI
        // =====================================================
        String normalizedRusJson = assignCellIdentity(rusJson);

        savedScene.setRusJson(normalizedRusJson);
        savedScene.setUesJson(removeUeService(uesJson));
        savedScene.setWallsJson(wallsJson);

        return repository.save(savedScene);
    }


    // =========================================================
    // 自動產生 Cell ID / NCI
    // =========================================================
    private String removeUeService(String uesJson) {
        if (uesJson == null || uesJson.isBlank()) return "[]";
        try {
            var rows = objectMapper.readTree(uesJson);
            if (!rows.isArray()) throw new IllegalArgumentException("UE JSON 必須為陣列");
            for (var ue : rows) {
                if (ue instanceof com.fasterxml.jackson.databind.node.ObjectNode row) {
                    row.remove("service_type");
                    row.remove("serviceType");
                }
            }
            return objectMapper.writeValueAsString(rows);
        } catch (Exception e) {
            throw new IllegalArgumentException("UE JSON 處理失敗", e);
        }
    }

    private String assignCellIdentity(String rusJson) {

        if (rusJson == null || rusJson.isBlank()) {
            return "[]";
        }

        try {

            List<Map<String, Object>> rus =
                    objectMapper.readValue(
                            rusJson,
                            new TypeReference<List<Map<String, Object>>>() {}
                    );

            for (Map<String, Object> ru : rus) {

                // =============================================
                // 1. 取得 RU ID
                // =============================================
                Object ruIdObj = ru.get("id");

                if (ruIdObj == null) {
                    throw new IllegalArgumentException(
                            "RU 缺少 id"
                    );
                }

                String ruId = ruIdObj.toString();


                // =============================================
                // 2. 取得 gNB ID
                // =============================================
                Object gnbIdObj = ru.get("gnb_id");

                if (gnbIdObj == null) {
                    throw new IllegalArgumentException(
                            ruId + " 缺少 gnb_id"
                    );
                }

                int gnbId = ((Number) gnbIdObj).intValue();


                // =============================================
                // 3. RU1 → Cell ID 1
                //    RU2 → Cell ID 2
                // =============================================
                int cellId = extractCellId(ruId);


                // =============================================
                // 4. NCI
                //
                // NCI = (gNB ID << 14) | Cell ID
                //
                // gNB 131 + Cell 1
                // = 131 * 16384 + 1
                // = 2146305
                // =============================================
                long nci =
                        ((long) gnbId << CELL_ID_BITS)
                                | cellId;


                // =============================================
                // 5. 寫回 RU JSON
                // =============================================
                ru.put("cell_id", cellId);
                ru.put("nci", nci);
                Object frequency = ru.get("frequency");
                if (frequency == null) frequency = ru.get("Frequency");
                if (frequency != null) {
                    ru.put("frequency", frequency.toString());
                    ru.put("arfcn", RadioFrequency.toArfcn(RadioFrequency.parseMhz(frequency.toString())));
                    ru.remove("Frequency");
                }
                if (ru.get("plmn") == null || ru.get("plmn").toString().isBlank()) ru.put("plmn", "99966");
            }

            return objectMapper.writeValueAsString(rus);

        } catch (Exception e) {

            throw new RuntimeException(
                    "產生 Cell ID / NCI 失敗: "
                            + e.getMessage(),
                    e
            );
        }
    }


    // =========================================================
    // RU ID → Cell Local ID
    //
    // RU1 → 1
    // RU2 → 2
    // RU10 → 10
    // =========================================================
    private int extractCellId(String ruId) {

        if (ruId == null || !ruId.matches("RU\\d+")) {
            throw new IllegalArgumentException(
                    "無效的 RU ID: " + ruId
            );
        }

        int cellId =
                Integer.parseInt(
                        ruId.substring(2)
                );

        // 22-bit gNB ID → Cell ID 14 bits
        // 0 ~ 16383
        if (cellId < 0 || cellId >= (1 << CELL_ID_BITS)) {
            throw new IllegalArgumentException(
                    "Cell ID 超出 14-bit 範圍: "
                            + cellId
            );
        }

        return cellId;
    }


    // =========================================================
    // 查詢全部場景
    // =========================================================
    public List<SavedScene> getAllScenes() {
        return repository.findAllByOrderBySavedAtDesc();
    }


    // =========================================================
    // 依名稱查詢
    // =========================================================
    public SavedScene getSceneByName(String name) {
        return repository.findByName(name).orElse(null);
    }


    // =========================================================
    // 依 ID 查詢
    // =========================================================
    public SavedScene getSceneById(Long id) {
        return repository.findById(id)
                .orElseThrow(() ->
                        new RuntimeException(
                                "找不到場景 id=" + id
                        )
                );
    }


    // =========================================================
    // 刪除場景
    // =========================================================
    public void deleteScene(Long id) {

        if (!repository.existsById(id)) {
            throw new RuntimeException(
                    "找不到場景 id=" + id
            );
        }

        repository.deleteById(id);
    }
}
