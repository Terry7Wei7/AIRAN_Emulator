package com.oran.twin.service;
import com.oran.twin.dto.*;
import com.oran.twin.dto.Topology.*;
import org.springframework.stereotype.Service;
import io.fabric8.kubernetes.api.model.*;
import io.fabric8.kubernetes.client.KubernetesClient;
import io.fabric8.kubernetes.client.KubernetesClientBuilder;
import java.util.Collections;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.util.HashMap;
import java.util.Map;
import io.fabric8.kubernetes.api.model.apps.Deployment;
import io.fabric8.kubernetes.api.model.apps.DeploymentBuilder;

import com.fasterxml.jackson.core.type.TypeReference;
import com.oran.twin.dto.E2RuConfig;
import com.oran.twin.entity.SavedScene;
import java.util.LinkedHashMap;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.util.ArrayList;

import java.util.List;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import lombok.RequiredArgsConstructor;
/**
 * 通用動態部署方法 (自動建立 Deployment 與對應的 Pod)
 *
 * @param namespace   目標命名空間 (如 vgnb-ru1)
 * @param name        元件名稱 (如 e2-agent)
 * @param image       Docker 映像檔路徑
 * @param port        Container 要開啟的 Port
 * @param injectRfConfig 是否要注入 5G RF ConfigMap 參數
 */

@Service
@RequiredArgsConstructor // 💡 自動生成建構子注入

public class GnbProvisioningEngineService {
    //@Autowired
    //private JdbcTemplate jdbcTemplate; // 💡 注入 Spring JDBC 工具
    private final JdbcTemplate jdbcTemplate; // 💡 改為 private final，不需 @Autowired
    // 初始化 K8s Client
    private final KubernetesClient k8sClient = new KubernetesClientBuilder().build();
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final SceneService sceneService;
    //private final ObjectMapper objectMapper;
    // 中央共享資料庫之 K8s 內部 DNS 域名與設定
    private static final String CENTRAL_DB_HOST = "central-db.shared-infra.svc.cluster.local";
    private static final String CENTRAL_DB_PORT = "3306";
    private static final String CENTRAL_DB_NAME = "oran_twin_shared";
    private static final String CENTRAL_DB_USER = "oran_user";
    private static final String CENTRAL_DB_PASS = System.getenv().getOrDefault("DB_PASSWORD", "");

    /**
     * Helper: 轉義並清理 K8s 資源名稱 (僅允許小寫英數字與連字號 '-')
     */
    private String sanitizeK8sName(String input, String defaultValue) {
        if (input == null || input.trim().isEmpty()) {
            return defaultValue;
        }
        String sanitized = input.toLowerCase().replaceAll("[^a-z0-9-]", "");
        return sanitized.isEmpty() ? defaultValue : sanitized;
    }
    /**
     * 支援直接傳入計算好的 Topology 物件進行 K8s 部署
     */
    public void deployTopology(Topology topology) {
        if (topology == null || topology.getRuList() == null) {
            return;
        }

        // 💡 取得場景名稱 (優先取頂層 scene_name，若無則抓 meta 內的 scene_name)
        String rawSceneName = topology.getSceneName();
        if (rawSceneName == null && topology.getMeta() != null) {
            rawSceneName = topology.getMeta().getSceneName();
        }
        String sceneName = sanitizeK8sName(rawSceneName, "default");
        System.out.println("====== [K8s Engine] 開始從模擬結果部署基站 (場景: " + sceneName + ")，偵測到 " + topology.getRuList().size() + " 個 RU ======");
        //System.out.println("====== [K8s Engine] 開始從模擬結果部署基站，偵測到 " + topology.getRuList().size() + " 個 RU ======");

        for (RadioUnitDTO ru : topology.getRuList()) {
            if (ru.getRuId() == null) continue;
            
            String ruId = ru.getRuId().toLowerCase(); // 例如: "ru1"
            String namespaceName = "vgnb-" + sceneName + "-" + ruId;
            //String namespaceName = "vgnb-" + ruId; // 這裡不要用 sceneId
            //String namespaceName = "vgnb-" + sceneId + "-" + ruId; // 例如: vgnb-scenarioA-ru1

            System.out.println("\n-------------------------------------------");
            System.out.println("【核心任務】啟動 K8s 佈署租戶: " + namespaceName);

            // 步驟 ①：建立 Namespace
            createNamespace(namespaceName);

            // 步驟 ②：直接從 DTO 讀取參數並建立 ConfigMap
            createRuConfigMapFromDto(namespaceName, sceneName, ru);

            // 步驟 ③：建立 4 個內部元件所需的 ClusterIP Service
            provisionInternalServices(namespaceName);

            // 🔥【新加入】步驟 ④：動態生成 4 大核心 Pod 元件 (Deployment)
            System.out.println("-> [開始] 動態生成 4 大核心 Pod 元件...");
            //createDeployment(namespaceName, "e2-agent", "airan-backend:v1", 36421, true); 
            //createE2AgentConfigMap(namespaceName, ru);
            //createE2AgentDeployment(namespaceName);
            createDeployment(namespaceName, "o1-pm-agent", "airan-backend:v1", 8080, true);
            ////createDeployment(namespaceName, "ai-model", "airan-backend:v1", 8000, false);
            //createDeployment(namespaceName, "database", "postgres:15", 5432, false);
            //createDeployment(namespaceName, "e2-agent", "your-registry/oran-e2-agent:latest", 38412, true);
            //createDeployment(namespaceName, "o1-pm-agent", "your-registry/oran-o1-agent:latest", 8080, true);
            //createDeployment(namespaceName, "ai-model", "your-registry/oran-ai-model:latest", 5000, false);
            ////createDeployment(namespaceName, "database", "mysql:8.0", 3306, false); // 👈 修正為 database 以對應 Service Selector
           
            System.out.println("【成功】基站 " + namespaceName + " 基礎網路、配置與 Pod 全數就緒！");
        }
    }
    /**
     * 將 RU 設定檔與 Raw JSON 存入 DB (Upsert 模式)
     */
    private void saveRuTopologyToDb(String sceneName, String ruId, RadioUnitDTO ru, Topology fullTopology) {
        try {
            String rawJsonString = objectMapper.writeValueAsString(fullTopology);

            String sql = "INSERT INTO scene_topology " +
                    "(scene_name, ru_id, pci, plmn, tx_power_dbm, bandwidth_mhz, tdd_pattern, raw_json) " +
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?) " +
                    "ON DUPLICATE KEY UPDATE " +
                    "pci = VALUES(pci), plmn = VALUES(plmn), tx_power_dbm = VALUES(tx_power_dbm), " +
                    "bandwidth_mhz = VALUES(bandwidth_mhz), tdd_pattern = VALUES(tdd_pattern), raw_json = VALUES(raw_json)";

            jdbcTemplate.update(sql,
                    sceneName,
                    ru.getRuId(),
                    ru.getPci(),
                    ru.getPlmn(),
                    ru.getTxPowerDbm(),
                    ru.getBandwidthMhz(),
                    ru.getTddPattern(),
                    rawJsonString
            );
            System.out.println("-> [DB] RU 拓撲配置已成功存入資料庫: " + sceneName + " / " + ruId);
        } catch (Exception e) {
            System.err.println("-> [DB Error] 儲存拓撲至 DB 失敗: " + e.getMessage());
        }
    }
    /**
     * Helper: 直接將 RadioUnitDTO 轉化為 K8s ConfigMap
     */
    private void createRuConfigMapFromDto(String nsName, String sceneName, RadioUnitDTO ru) {
        Map<String, String> configData = new HashMap<>();
        configData.put("SCENE_NAME", sceneName);
        configData.put("RU_ID", ru.getRuId());
        configData.put("PCI", ru.getPci() != null ? String.valueOf(ru.getPci()) : "0");
        configData.put("PLMN", ru.getPlmn());
        configData.put("FREQUENCY", ru.getFrequency() == null ? "4850 MHz" : ru.getFrequency());
        configData.put("TX_POWER", ru.getTxPowerDbm() != null ? String.valueOf(ru.getTxPowerDbm()) : "23");
        configData.put("BANDWIDTH", ru.getBandwidthMhz() != null ? String.valueOf(ru.getBandwidthMhz()) : "100");
        configData.put("TDD_PATTERN", ru.getTddPattern());

        // 💡 注入中央共享資料庫連線資訊
        configData.put("DB_HOST", CENTRAL_DB_HOST);
        configData.put("DB_PORT", CENTRAL_DB_PORT);
        configData.put("DB_NAME", CENTRAL_DB_NAME);
        configData.put("DB_USER", CENTRAL_DB_USER);
        configData.put("DB_PASS", CENTRAL_DB_PASS);

        ConfigMap configMap = new ConfigMapBuilder()
                .withNewMetadata()
                    .withName("ru-rf-config") // 容器內程式固定讀取這個名字
                    .withNamespace(nsName)
                .endMetadata()
                .withData(configData)
                .build();

        k8sClient.configMaps().inNamespace(nsName).resource(configMap).createOrReplace();
        System.out.println("-> [OK] ConfigMap 'ru-rf-config' 注入完成。 (PCI=" + configData.get("PCI") + ")");
    }
    /**
     * 核心進入點：輸入拓撲 JSON 字串，自動動態部署所有基站元件
     */
    public void deployTopologyFromJson(String jsonString) {

        try {

            Topology topology =
                objectMapper.readValue(
                    jsonString,
                    Topology.class
                );

            deployTopology(topology);

        } catch (IOException e) {

            System.err.println(
                "JSON 解析失敗，請檢查格式: "
                + e.getMessage()
            );
        }
    }

    /**
     * 建立專屬 Namespace
     */
    private void createNamespace(String nsName) {
        Namespace ns = new NamespaceBuilder()
                .withNewMetadata()
                    .withName(nsName)
                    .addToLabels("type", "v-gnb")
                .endMetadata()
                .build();
        k8sClient.namespaces().resource(ns).createOrReplace();
        System.out.println("-> [OK] Namespace '" + nsName + "' 已長好。");
    }

    /**
     * 建立專屬 E2 Agent ConfigMap
     */
    private void createE2AgentConfigMap(
            String namespace,
            Integer gnbId,
            List<E2RuConfig> rus
    ) {

        if (gnbId == null) {
            throw new IllegalArgumentException(
                    "gNB ID 不可為 null"
            );
        }

        if (rus == null || rus.isEmpty()) {
            throw new IllegalArgumentException(
                    "gNB " + gnbId + " 沒有 Cell"
            );
        }


        // =========================================================
        // PLMN
        // =========================================================

        String plmn = rus.stream()
                .map(E2RuConfig::getPlmn)
                .filter(p -> p != null && !p.isBlank())
                .findFirst()
                .orElse("99966");


        // 目前 E2 Agent config 需要 MCC / MNC
        // 你的測試環境先固定
        String mcc = "999";
        String mnc = "66";


        // =========================================================
        // config.yaml
        // =========================================================

        StringBuilder config = new StringBuilder();

        config.append("ric:\n");
        config.append("  ip: \"140.96.102.168\"\n");
        config.append("  port: 36422\n");

        config.append("\n");

        config.append("gnb:\n");
        config.append("  id: ").append(gnbId).append("\n");
        config.append("  bits: 22\n");
        config.append("  mcc: ").append(mcc).append("\n");
        config.append("  mnc: ").append(mnc).append("\n");
        config.append("  type: \"gnb\"\n");
        config.append("  du_id: 0\n");
        config.append("  cu_up_id: 0\n");

        config.append("\n");

        config.append("served_cells:\n");


        // =========================================================
        // DB RU → served_cells
        // =========================================================

        for (E2RuConfig ru : rus) {

            if (ru.getNci() == null) {
                throw new IllegalArgumentException(
                        ru.getId() + " 缺少 NCI"
                );
            }

            if (ru.getPci() == null) {
                throw new IllegalArgumentException(
                        ru.getId() + " 缺少 PCI"
                );
            }

            config.append("  - nci: ")
                    .append(ru.getNci())
                    .append("\n");

            config.append("    pci: ")
                    .append(ru.getPci())
                    .append("\n");
        }


        config.append("\n");

        config.append("agent:\n");
        config.append("  retry_seconds: 5\n");
        config.append("  log_level: 4\n");


        String configYaml = config.toString();


        // Debug 非常重要
        System.out.println(
                "===== E2 Agent Config ====="
        );

        System.out.println(configYaml);

        System.out.println(
                "==========================="
        );


        // =========================================================
        // 建 ConfigMap
        // =========================================================

        ConfigMap configMap =
                new ConfigMapBuilder()
                        .withNewMetadata()
                            .withName("e2agent-config")
                            .withNamespace(namespace)
                        .endMetadata()
                        .addToData(
                                "config.yaml",
                                configYaml
                        )
                        .build();


        k8sClient
                .configMaps()
                .inNamespace(namespace)
                .resource(configMap)
                .serverSideApply();
    }
    
    public void deployE2AgentsFromScene(Long sceneId) {

        // =========================================================
        // 1. 從 DB 取得場景
        // =========================================================
        SavedScene savedScene =
                sceneService.getSceneById(sceneId);

        if (savedScene.getRusJson() == null ||
                savedScene.getRusJson().isBlank()) {

            throw new IllegalArgumentException(
                    "場景尚未儲存 RU 資料，請先在畫布放置 RU 並儲存場景後再開始模擬，sceneId=" + sceneId
            );
        }

        try {

            // =====================================================
            // 2. rusJson → Java Object
            // =====================================================
            List<E2RuConfig> rus =
                    objectMapper.readValue(
                            savedScene.getRusJson(),
                            new TypeReference<List<E2RuConfig>>() {}
                    );

            if (rus == null || rus.isEmpty()) {
                throw new IllegalArgumentException(
                        "場景尚未儲存 RU 資料，請先在畫布放置 RU 並儲存場景後再開始模擬，sceneId=" + sceneId
                );
            }


            // =====================================================
            // 3. 驗證資料
            // =====================================================
            for (E2RuConfig ru : rus) {

                // ================================
                // 1. gNB ID 必須存在
                // ================================
                if (ru.getGnbId() == null) {
                    throw new IllegalArgumentException(
                            ru.getId() + " 缺少 gnb_id"
                    );
                }

                // ================================
                // 2. PCI 必須存在
                // ================================
                if (ru.getPci() == null) {
                    throw new IllegalArgumentException(
                            ru.getId() + " 缺少 pci"
                    );
                }

                // ================================
                // 3. Cell ID
                // DB 沒有 → 從 RU ID 產生
                // RU1 → 1
                // RU2 → 2
                // ================================
                if (ru.getCellId() == null) {

                    String ruId = ru.getId();

                    if (ruId == null || !ruId.matches("RU\\d+")) {
                        throw new IllegalArgumentException(
                                "無法從 RU ID 產生 Cell ID: " + ruId
                        );
                    }

                    int cellId =
                            Integer.parseInt(
                                    ruId.substring(2)
                            );

                    ru.setCellId(cellId);
                }

                // ================================
                // 4. NCI
                //
                // NCI = (gNB ID << 14) | Cell ID
                //
                // gNB ID = 22 bits
                // Cell ID = 14 bits
                // ================================
                if (ru.getNci() == null) {

                    long nci =
                            ((long) ru.getGnbId() << 14)
                                    | ru.getCellId();

                    ru.setNci(nci);
                }

                // ================================
                // Debug
                // ================================
                System.out.println(
                        "[E2] "
                                + ru.getId()
                                + " | gNB=" + ru.getGnbId()
                                + " | CellID=" + ru.getCellId()
                                + " | NCI=" + ru.getNci()
                                + " | PCI=" + ru.getPci()
                );
            }


            // =====================================================
            // 4. 按照 gNB ID 分組
            //
            // RU1 gNB=131
            // RU2 gNB=131
            // RU3 gNB=132
            //
            // →
            //
            // 131 = [RU1, RU2]
            // 132 = [RU3]
            // =====================================================
            Map<Integer, List<E2RuConfig>> groupedByGnb =
                    rus.stream()
                            .collect(
                                    Collectors.groupingBy(
                                            E2RuConfig::getGnbId,
                                            LinkedHashMap::new,
                                            Collectors.toList()
                                    )
                            );


            // =====================================================
            // 5. 每一個 gNB 建立一個 E2 Agent
            // =====================================================
            for (Map.Entry<Integer, List<E2RuConfig>> entry
                    : groupedByGnb.entrySet()) {

                Integer gnbId = entry.getKey();
                List<E2RuConfig> gnbRus = entry.getValue();

                System.out.println(
                        "[E2] 準備部署 gNB=" + gnbId
                        + ", Cell 數量=" + gnbRus.size()
                );

                deployE2AgentByHelm(
                        gnbId,
                        gnbRus
                );
            }

        } catch (IllegalArgumentException e) {
            // Invalid saved topology is a client error, before any Helm deployment.
            throw e;
        } catch (Exception e) {

            throw new RuntimeException(
                    "E2 Agent 動態部署失敗，sceneId="
                            + sceneId
                            + ": "
                            + e.getMessage(),
                    e
            );
        }
    }

    private void deployE2AgentByHelm(
            Integer gnbId,
            List<E2RuConfig> rus) {

        try {

            String releaseName = "gnb-" + gnbId;

            // ==============================
            // 1. 動態產生 servedCells
            // ==============================
            List<Map<String, Object>> servedCells =
                    new ArrayList<>();

            for (E2RuConfig ru : rus) {

                Map<String, Object> cell =
                        new LinkedHashMap<>();

                cell.put("nci", ru.getNci());
                cell.put("pci", ru.getPci());

                servedCells.add(cell);

                System.out.println(
                        "[E2] gNB=" + gnbId
                        + " NCI=" + ru.getNci()
                        + " PCI=" + ru.getPci()
                );
            }

            String servedCellsJson =
                    objectMapper.writeValueAsString(
                            servedCells
                    );

            // ==============================
            // 2. 組 Helm command
            // ==============================
            String helmCommand =
                    "helm upgrade --install gnb-" + gnbId +
                    " /home/k200/shen/e2agent_test/helm/ran-e2agent" +
                    " -n ranemu" +
                    " --create-namespace" +
                    " --set gnb.type=gnb" +
                    " --set gnb.id=" + gnbId +
                    " --set ric.ip=140.96.102.193" +
                    " --set ric.port=32222" +
                    " --set-json 'servedCells=" +
                    servedCellsJson +
                    "'";

            System.out.println(
                    "[E2] Helm command: " +
                    helmCommand
            );
            //List<String> command =
                    //new ArrayList<>();

            //command.add("helm");

            // topology 改變時可以直接 upgrade
            //command.add("upgrade");
            //command.add("--install");

            //command.add(releaseName);

            //command.add(
                    //"/home/k200/shen/e2agent_test/helm/ran-e2agent"
            //);

            //command.add("-n");
            //command.add("ranemu");

            //command.add("--create-namespace");

            //command.add("--set");
            //command.add("gnb.type=gnb");

            //command.add("--set");
            //command.add("gnb.id=" + gnbId);

            //command.add("--set");
            //command.add("ric.ip=140.96.102.193");

            //command.add("--set");
            //command.add("ric.port=32222");

            //command.add("--set-json");
            //command.add(
                    //"'servedCells=" + servedCellsJson + "'"
            //);

            //System.out.println(
                    //"[E2] Helm command: "
                    //+ String.join(" ", command)
            //);

            // ==============================
            // 3. 執行 Helm
            // ==============================
            ProcessBuilder processBuilder =
                    new ProcessBuilder(
                                "/bin/bash",
                                "-c",
                                helmCommand
                        );
                    //new ProcessBuilder(command);

            processBuilder.redirectErrorStream(true);

            Process process =
                    processBuilder.start();

            try (BufferedReader reader =
                        new BufferedReader(
                                new InputStreamReader(
                                        process.getInputStream()
                                )
                        )) {

                String line;

                while ((line = reader.readLine()) != null) {
                    System.out.println(
                            "[HELM] " + line
                    );
                }
            }

            int exitCode =
                    process.waitFor();

            if (exitCode != 0) {

                throw new RuntimeException(
                        "Helm deployment failed"
                        + ", gNB=" + gnbId
                        + ", exitCode=" + exitCode
                );
            }

            System.out.println(
                    "[E2] gNB "
                    + gnbId
                    + " E2 Agent 部署成功"
            );

        } catch (Exception e) {

            throw new RuntimeException(
                    "E2 Agent Helm 部署失敗"
                    + ", gNB=" + gnbId,
                    e
            );
        }
    }




    private void deploySingleE2Agent(
            SavedScene savedScene,
            Integer gnbId,
            List<E2RuConfig> rus
    ) {

        // namespace 名稱不能有空白、大寫、特殊符號
        String safeSceneName =
                savedScene.getName()
                        .toLowerCase()
                        .replaceAll("[^a-z0-9-]", "-");

        String namespace =
                "gnb-" + gnbId + "-" + safeSceneName;


        System.out.println(
                "======================================"
        );

        System.out.println(
                "Deploy E2 Agent"
        );

        System.out.println(
                "Scene = " + savedScene.getName()
        );

        System.out.println(
                "gNB ID = " + gnbId
        );

        System.out.println(
                "Cells = " + rus.size()
        );

        System.out.println(
                "Namespace = " + namespace
        );

        System.out.println(
                "======================================"
        );


        // 建 namespace
        createNamespace(namespace);


        // 動態產生 config.yaml
        createE2AgentConfigMap(
                namespace,
                gnbId,
                rus
        );


        // 建 E2 Agent Deployment
        createE2AgentDeployment(
                namespace
        );
    }
    /**
     * 讀取 JSON 中的 RF 參數，塞入 ConfigMap (對應你架構圖的步驟2)
     */
    private void createRuConfigMap(String nsName, String sceneName, JsonNode ruNode) {
        Map<String, String> configData = new HashMap<>();
        configData.put("SCENE_NAME", sceneName);
        configData.put("RU_ID", ruNode.path("ru_id").asText());
        configData.put("PCI", ruNode.path("pci").asText());
        configData.put("PLMN", ruNode.path("plmn").asText());
        configData.put("FREQUENCY", ruNode.path("frequency").asText(ruNode.path("Frequency").asText("4850 MHz")));
        configData.put("TX_POWER", ruNode.path("tx_power_dbm").asText());
        configData.put("BANDWIDTH", ruNode.path("bandwidth_mhz").asText());
        configData.put("TDD_PATTERN", ruNode.path("tdd_pattern").asText());
        // 💡 注入中央共享資料庫連線資訊
        configData.put("DB_HOST", CENTRAL_DB_HOST);
        configData.put("DB_PORT", CENTRAL_DB_PORT);
        configData.put("DB_NAME", CENTRAL_DB_NAME);
        configData.put("DB_USER", CENTRAL_DB_USER);
        configData.put("DB_PASS", CENTRAL_DB_PASS);
        ConfigMap configMap = new ConfigMapBuilder()
                .withNewMetadata()
                    .withName("ru-rf-config") // 固定的 ConfigMap 名字，方便 Pod 內部寫死讀取
                    .withNamespace(nsName)
                .endMetadata()
                .withData(configData)
                .build();

        k8sClient.configMaps().inNamespace(nsName).resource(configMap).createOrReplace();
        System.out.println("-> [OK] ConfigMap 'ru-rf-config' 參數注入成功。 (PCI=" + configData.get("PCI") + ")");
    }
    /**
     * 通用 Deployment 會把 ConfigMap 變成 environment variables
     * ConfigMap
     *    ↓
     * Volume
     *    ↓
     * /etc/ran-e2agent/config.yaml
     */
    private void createE2AgentDeployment(String namespace) {

        Deployment deployment = new DeploymentBuilder()
                .withNewMetadata()
                    .withName("e2-agent")
                    .withNamespace(namespace)
                .endMetadata()

                .withNewSpec()
                    .withReplicas(1)

                    .withNewSelector()
                        .addToMatchLabels("app", "e2-agent")
                    .endSelector()

                    .withNewTemplate()

                        .withNewMetadata()
                            .addToLabels("app", "e2-agent")
                        .endMetadata()

                        .withNewSpec()

                            .addNewContainer()
                                .withName("e2agent")
                                .withImage("itri/e2agent:1.0.0")
                                .withImagePullPolicy("IfNotPresent")

                                .addNewVolumeMount()
                                    .withName("e2-config")
                                    .withMountPath("/etc/ran-e2agent")
                                    .withReadOnly(true)
                                .endVolumeMount()

                                .withNewResources()
                                    .addToRequests(
                                        "cpu",
                                        new Quantity("100m")
                                    )
                                    .addToRequests(
                                        "memory",
                                        new Quantity("64Mi")
                                    )
                                    .addToLimits(
                                        "cpu",
                                        new Quantity("500m")
                                    )
                                    .addToLimits(
                                        "memory",
                                        new Quantity("256Mi")
                                    )
                                .endResources()

                            .endContainer()

                            .addNewVolume()
                                .withName("e2-config")
                                .withNewConfigMap()
                                    .withName("e2-agent-config")
                                .endConfigMap()
                            .endVolume()

                        .endSpec()
                    .endTemplate()
                .endSpec()
                .build();

        k8sClient.apps()
                .deployments()
                .inNamespace(namespace)
                .resource(deployment)
                .createOrReplace();

        System.out.println(
            "-> [E2] E2 Agent Deployment 建立完成: " + namespace
        );
    }
    /**
     * 一口氣塞入 4 個內部服務的 Port 對應 (對應你架構圖的步驟3)
     */
    private void provisionInternalServices(String nsName) {
        // 1. E2 Agent Service (SCTP 38412)
        //createClusterIp(nsName, "e2-agent-service", "e2-agent", "SCTP", 38412, 38412);
        
        // 2. O1 PM Agent Service (TCP 8080)
        createClusterIp(nsName, "o1-pm-agent-service", "o1-pm-agent", "TCP", 8080, 8080);
        
        // 3. AI-RAN Model Service (TCP 5000 - 假設是 Python Flask/FastAPI 跑模型)
        ////createClusterIp(nsName, "ai-model-service", "ai-model", "TCP", 5000, 5000);
        
        // 4. Database Service (TCP 3306 - 假設用 MySQL/MariaDB)
        ////createClusterIp(nsName, "db-service", "database", "TCP", 3306, 3306);

        System.out.println("-> [OK] 4 個元件的內部 ClusterIP Service 全數宣告完畢。");
    }


    /**
     * 封裝：產生 ClusterIP 的通用小工具
     */
    private void createClusterIp(String ns, String svcName, String podLabel, String protocol, int port, int targetPort) {
        io.fabric8.kubernetes.api.model.Service svc = new ServiceBuilder()
                .withNewMetadata()
                    .withName(svcName)
                    .withNamespace(ns)
                .endMetadata()
                .withNewSpec()
                    .withType("ClusterIP")
                    .addNewPort()
                        .withName("port-" + port)
                        .withProtocol(protocol)
                        .withPort(port)
                        .withTargetPort(new IntOrString(targetPort))
                    .endPort()
                    .withSelector(Collections.singletonMap("app", podLabel)) // 綁定未來對應的 Pod label
                .endSpec()
                .build();
        k8sClient.services().inNamespace(ns).resource(svc).createOrReplace();
    }

    private void createDeployment(String namespace, String name, String image, int port, boolean injectRfConfig) {
        
        // 1. 初始化頂層的 DeploymentBuilder
        DeploymentBuilder deploymentBuilder = new DeploymentBuilder()
            .withNewMetadata()
                .withName(name + "-deploy")
                .withNamespace(namespace)
            .endMetadata()
            .withNewSpec()
                .withReplicas(1)
                .withNewSelector()
                    .addToMatchLabels("app", name)
                .endSelector()
                .withNewTemplate()
                    .withNewMetadata()
                        .addToLabels("app", name)
                    .endMetadata()
                    .withNewSpec()
                        .addNewContainer()
                            .withName(name)
                            .withImage(image)
                            .withImagePullPolicy("IfNotPresent") // 👈 【關鍵新增】：告訴 K8s 優先用本地 Image
                            .addNewPort()
                                .withContainerPort(port)
                            .endPort()          // 結束 Port 設定
                        .endContainer()      // 👈 【修正】結束 Container 設定，回到 PodSpec
                    .endSpec()               // 👈 【修正】結束 PodSpec，回到 PodTemplateSpec
                .endTemplate()           // 👈 【修正】結束 PodTemplateSpec，回到 DeploymentSpec
            .endSpec();                  // 👈 【修正】結束 DeploymentSpec，回到頂層 DeploymentBuilder

        // 2. 動態注入 ConfigMap 環境變數
        if (injectRfConfig) {
            deploymentBuilder.editSpec()
                .editTemplate()
                    .editSpec()
                        .editFirstContainer()
                            .addNewEnvFrom()
                                .withNewConfigMapRef()
                                    .withName("ru-rf-config")
                                .endConfigMapRef()
                            .endEnvFrom()
                        .endContainer()      // 👈 結束編輯 Container
                    .endSpec()               // 👈 結束編輯 PodSpec
                .endTemplate()           // 👈 結束編輯 PodTemplateSpec
            .endSpec();                  // 👈 結束編輯 DeploymentSpec
        }
        if (name.equals("database")) {
            deploymentBuilder.editSpec()
                .editTemplate()
                    .editSpec()
                        .editFirstContainer()
                            .addNewEnv()
                                .withName("MYSQL_ROOT_PASSWORD")
                                .withValue(System.getenv().getOrDefault("DB_ROOT_PASSWORD", CENTRAL_DB_PASS))
                            .endEnv()
                            .addNewEnv()
                                .withName("MYSQL_DATABASE")
                                .withValue("oran_twin")
                            .endEnv()
                            .addNewEnv()
                                .withName("MYSQL_USER")
                                .withValue("oran_user")
                            .endEnv()
                            .addNewEnv()
                                .withName("MYSQL_PASSWORD")
                                .withValue(CENTRAL_DB_PASS)
                            .endEnv()
                        .endContainer()
                    .endSpec()
                .endTemplate()
            .endSpec();
        }
        // 3. 建立實體物件
        Deployment deployment = deploymentBuilder.build();

        // 4. 呼叫 K8s API 部署到叢集中
        // 💡 請注意：如果你的類別中 KubernetesClient 叫做 kubernetesClient，請把下面的 client. 改成 kubernetesClient.
        k8sClient.apps().deployments().inNamespace(namespace).resource(deployment).createOrReplace();
        
        System.out.println("-> [OK] Pod 部署控制器 '" + name + "-deploy' 已成功啟動。");
    }
}
