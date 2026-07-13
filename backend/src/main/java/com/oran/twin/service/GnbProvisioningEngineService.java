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
public class GnbProvisioningEngineService {

    // 初始化 K8s Client
    private final KubernetesClient k8sClient = new KubernetesClientBuilder().build();
    private final ObjectMapper objectMapper = new ObjectMapper();
    /**
     * 支援直接傳入計算好的 Topology 物件進行 K8s 部署
     */
    public void deployTopology(Topology topology) {
        if (topology == null || topology.getRuList() == null) {
            return;
        }

        System.out.println("====== [K8s Engine] 開始從模擬結果部署基站，偵測到 " + topology.getRuList().size() + " 個 RU ======");

        for (RadioUnitDTO ru : topology.getRuList()) {
            if (ru.getRuId() == null) continue;
            
            String ruId = ru.getRuId().toLowerCase(); // 例如: "ru1"
            String namespaceName = "vgnb-" + ruId;    // 產生 "vgnb-ru1"

            System.out.println("\n-------------------------------------------");
            System.out.println("【核心任務】啟動 K8s 佈署租戶: " + namespaceName);

            // 步驟 ①：建立 Namespace
            createNamespace(namespaceName);

            // 步驟 ②：直接從 DTO 讀取參數並建立 ConfigMap
            createRuConfigMapFromDto(namespaceName, ru);

            // 步驟 ③：建立 4 個內部元件所需的 ClusterIP Service
            provisionInternalServices(namespaceName);

            // 🔥【新加入】步驟 ④：動態生成 4 大核心 Pod 元件 (Deployment)
            System.out.println("-> [開始] 動態生成 4 大核心 Pod 元件...");
            createDeployment(namespaceName, "e2-agent", "your-registry/oran-e2-agent:latest", 38412, true);
            createDeployment(namespaceName, "o1-pm-agent", "your-registry/oran-o1-agent:latest", 8080, true);
            createDeployment(namespaceName, "ai-model", "your-registry/oran-ai-model:latest", 5000, false);
            createDeployment(namespaceName, "database", "mysql:8.0", 3306, false); // 👈 修正為 database 以對應 Service Selector
           
            System.out.println("【成功】基站 " + namespaceName + " 基礎網路、配置與 Pod 全數就緒！");
        }
    }

    /**
     * Helper: 直接將 RadioUnitDTO 轉化為 K8s ConfigMap
     */
    private void createRuConfigMapFromDto(String nsName, RadioUnitDTO ru) {
        Map<String, String> configData = new HashMap<>();
        configData.put("RU_ID", ru.getRuId());
        configData.put("PCI", ru.getPci() != null ? String.valueOf(ru.getPci()) : "0");
        configData.put("PLMN", ru.getPlmn());
        configData.put("TX_POWER", ru.getTxPowerDbm() != null ? String.valueOf(ru.getTxPowerDbm()) : "23");
        configData.put("BANDWIDTH", ru.getBandwidthMhz() != null ? String.valueOf(ru.getBandwidthMhz()) : "100");
        configData.put("TDD_PATTERN", ru.getTddPattern());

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
            // 1. 解析 JSON 根節點
            JsonNode rootNode = objectMapper.readTree(jsonString);
            JsonNode ruList = rootNode.path("ru_list");

            System.out.println("====== 開始解析 Topology JSON，偵測到 " + ruList.size() + " 個 RU ======");

            // 2. 迭代每一個 RU 節點
            for (JsonNode ru : ruList) {
                String ruId = ru.path("ru_id").asText().toLowerCase(); // 例如: "ru1", "ru2", "ru3"
                String namespaceName = "vgnb-" + ruId;                 // 產生 "vgnb-ru1"

                System.out.println("\n-------------------------------------------");
                System.out.println("【核心任務】啟動部署基站租戶: " + namespaceName);

                // 步驟 ①：建立 Namespace
                createNamespace(namespaceName);

                // 步驟 ②：將該 RU 的 5G RF 參數轉化為 ConfigMap 注入
                createRuConfigMap(namespaceName, ru);

                // 步驟 ③：動態塞入 4 個內部元件所需的 ClusterIP Service
                provisionInternalServices(namespaceName);

                // 🔥【新加入】步驟 ④：動態生成 4 大核心 Pod 元件 (Deployment)
                System.out.println("-> [開始] 動態生成 4 大核心 Pod 元件...");
                createDeployment(namespaceName, "e2-agent", "your-registry/oran-e2-agent:latest", 38412, true);
                createDeployment(namespaceName, "o1-pm-agent", "your-registry/oran-o1-agent:latest", 8080, true);
                createDeployment(namespaceName, "ai-model", "your-registry/oran-ai-model:latest", 5000, false);
                createDeployment(namespaceName, "database", "mysql:8.0", 3306, false); // 👈 修正為 database 以對應 Service Selector
                
                System.out.println("【成功】基站 " + namespaceName + " 網路、配置與 Pod 初始化完成！");
            }

            System.out.println("\n====== 全數 RU 基礎設施 Provisioning 完成 ======");

        } catch (IOException e) {
            System.err.println("JSON 解析失敗，請檢查格式: " + e.getMessage());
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
     * 讀取 JSON 中的 RF 參數，塞入 ConfigMap (對應你架構圖的步驟2)
     */
    private void createRuConfigMap(String nsName, JsonNode ruNode) {
        Map<String, String> configData = new HashMap<>();
        configData.put("RU_ID", ruNode.path("ru_id").asText());
        configData.put("PCI", ruNode.path("pci").asText());
        configData.put("PLMN", ruNode.path("plmn").asText());
        configData.put("TX_POWER", ruNode.path("tx_power_dbm").asText());
        configData.put("BANDWIDTH", ruNode.path("bandwidth_mhz").asText());
        configData.put("TDD_PATTERN", ruNode.path("tdd_pattern").asText());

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
     * 一口氣塞入 4 個內部服務的 Port 對應 (對應你架構圖的步驟3)
     */
    private void provisionInternalServices(String nsName) {
        // 1. E2 Agent Service (SCTP 38412)
        createClusterIp(nsName, "e2-agent-service", "e2-agent", "SCTP", 38412, 38412);
        
        // 2. O1 PM Agent Service (TCP 8080)
        createClusterIp(nsName, "o1-pm-agent-service", "o1-pm-agent", "TCP", 8080, 8080);
        
        // 3. AI-RAN Model Service (TCP 5000 - 假設是 Python Flask/FastAPI 跑模型)
        createClusterIp(nsName, "ai-model-service", "ai-model", "TCP", 5000, 5000);
        
        // 4. Database Service (TCP 3306 - 假設用 MySQL/MariaDB)
        createClusterIp(nsName, "db-service", "database", "TCP", 3306, 3306);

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
                                .withValue("root123456")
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
                                .withValue("oran_password")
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