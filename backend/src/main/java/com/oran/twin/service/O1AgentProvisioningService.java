package com.oran.twin.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.fabric8.kubernetes.api.model.NamespaceBuilder;
import io.fabric8.kubernetes.api.model.SecretBuilder;
import io.fabric8.kubernetes.api.model.ServiceBuilder;
import io.fabric8.kubernetes.api.model.ServicePortBuilder;
import java.util.Base64;
import java.util.UUID;
import io.fabric8.kubernetes.client.KubernetesClient;
import io.fabric8.kubernetes.client.KubernetesClientBuilder;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.ArrayList;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

@Service
public class O1AgentProvisioningService {
    private static final Logger log = LoggerFactory.getLogger(O1AgentProvisioningService.class);
    private final SceneService scenes;
    private final ObjectMapper mapper;
    private final boolean enabled;
    private final String directory;

    public O1AgentProvisioningService(SceneService scenes, ObjectMapper mapper,
            @Value("${o1.agent.enabled:true}") boolean enabled,
            @Value("${o1.agent.ftp-directory:/pm}") String directory) {
        this.scenes = scenes;
        this.mapper = mapper;
        this.enabled = enabled;
        this.directory = directory;
    }

    public void deployFromScene(Long sceneId) {
        if (!enabled) {
            log.warn("[O1] Deployment skipped: o1.agent.enabled=false; set O1_AGENT_ENABLED=true");
            return;
        }
        log.info("[O1] Starting deployment for scene={}", sceneId);
        try {
            JsonNode rus = mapper.readTree(scenes.getSceneById(sceneId).getRusJson());
            if (!rus.isArray()) throw new IllegalArgumentException("Scene RU data must be an array");
            String template = new ClassPathResource("00-vgnb-template.yaml")
                    .getContentAsString(StandardCharsets.UTF_8);
            try (KubernetesClient client = new KubernetesClientBuilder().build()) {
                if (client.namespaces().withName("ranemu").get() == null)
                    client.namespaces().resource(new NamespaceBuilder().withNewMetadata()
                            .withName("ranemu").endMetadata().build()).create();
                var secret = client.secrets().inNamespace("ranemu").withName("o1-agent-credentials").get();
                if (secret == null) secret = new SecretBuilder().withNewMetadata()
                        .withName("o1-agent-credentials").withNamespace("ranemu").endMetadata().build();
                Map<String, String> secretData = new LinkedHashMap<>(secret.getData() == null ? Map.of() : secret.getData());
                secretData.putIfAbsent("MGMT_USER", Base64.getEncoder().encodeToString("o1admin".getBytes(StandardCharsets.UTF_8)));
                secretData.putIfAbsent("MGMT_PASSWORD", Base64.getEncoder().encodeToString(UUID.randomUUID().toString().getBytes(StandardCharsets.UTF_8)));
                secret.setData(secretData);
                client.secrets().inNamespace("ranemu").resource(secret).createOrReplace();
                for (String key : List.of("DB_USER", "DB_PASSWORD", "PM_SFTP_USER", "PM_SFTP_PASSWORD")) {
                    if (secret == null || secret.getData() == null || !secret.getData().containsKey(key))
                        log.warn("[O1] Missing Secret key {}: Pod will wait for configuration; restart it after updating Secret", key);
                }
                Map<Integer, List<String>> groups = groupRus(rus);
                for (var group : groups.entrySet()) {
                    int gnbId = group.getKey();
                    String name = "gnb-" + gnbId + "-o1agent";
                    log.info("[O1] Preparing gNB={}, scene={}, RUs={}", gnbId, sceneId, group.getValue());
                    String hostKeyName = name + "-ssh-hostkey";
                    if (client.secrets().inNamespace("ranemu").withName(hostKeyName).get() == null) {
                        var generator = java.security.KeyPairGenerator.getInstance("RSA");
                        generator.initialize(2048);
                        String pem = "-----BEGIN PRIVATE KEY-----\n" + Base64.getMimeEncoder(64, new byte[]{'\n'})
                            .encodeToString(generator.generateKeyPair().getPrivate().getEncoded()) + "\n-----END PRIVATE KEY-----\n";
                        client.secrets().inNamespace("ranemu").resource(new SecretBuilder().withNewMetadata()
                            .withName(hostKeyName).withNamespace("ranemu").endMetadata()
                            .addToData("private.pem", Base64.getEncoder().encodeToString(pem.getBytes(StandardCharsets.UTF_8))).build()).create();
                    }
                    String claimName = name + "-pm-data";
                    if (client.persistentVolumeClaims().inNamespace("ranemu").withName(claimName).get() == null)
                        client.persistentVolumeClaims().inNamespace("ranemu").resource(new io.fabric8.kubernetes.api.model.PersistentVolumeClaimBuilder()
                            .withNewMetadata().withName(claimName).withNamespace("ranemu").endMetadata()
                            .withNewSpec().withAccessModes("ReadWriteOnce").withNewResources()
                            .addToRequests("storage",new io.fabric8.kubernetes.api.model.Quantity("1Gi"))
                            .endResources().endSpec().build()).create();
                    String yaml = render(template, sceneId, gnbId, group.getValue());
                    var service = client.services().inNamespace("ranemu").withName(name).get();
                    if (service == null) {
                        service = client.services().inNamespace("ranemu").resource(new ServiceBuilder()
                            .withNewMetadata().withName(name).withNamespace("ranemu")
                            .addToLabels("app", "o1-pm-agent").addToLabels("gnb-id", Integer.toString(gnbId)).endMetadata()
                            .withNewSpec().withType("NodePort").addToSelector("agent", name)
                            .addNewPort().withName("http").withPort(8080).withNewTargetPort(8080).endPort()
                            .endSpec().build()).create();
                    }
                    if (ensureNetconfPort(service))
                        service = client.services().inNamespace("ranemu").resource(service).update();
                    var deployment = client.load(new java.io.ByteArrayInputStream(yaml.getBytes(StandardCharsets.UTF_8)))
                            .items().get(0);
                    var dep = (io.fabric8.kubernetes.api.model.apps.Deployment) deployment;
                    client.apps().deployments().inNamespace("ranemu").resource(dep).createOrReplace();
                    for (var port : service.getSpec().getPorts())
                        log.info("[O1] {} gNB={} endpoint=140.96.102.38:{} (requires host gateway)",
                                port.getName(), gnbId, port.getNodePort());
                }
            }
        } catch (Exception e) {
            log.error("[O1] Deployment failed for scene={}", sceneId, e);
            throw new IllegalStateException("O1 agent deployment failed for scene " + sceneId, e);
        }
    }

    static boolean ensureNetconfPort(io.fabric8.kubernetes.api.model.Service service) {
        if (service.getSpec().getPorts().stream().anyMatch(port -> "netconf".equals(port.getName()))) return false;
        service.getSpec().getPorts().add(new ServicePortBuilder().withName("netconf").withPort(830)
                .withNewTargetPort(830).build());
        return true;
    }

    static Map<Integer, List<String>> groupRus(JsonNode rus) {
        Map<Integer, List<String>> groups = new LinkedHashMap<>();
        for (JsonNode ru : rus) {
            JsonNode id = ru.hasNonNull("gnb_id") ? ru.get("gnb_id") : ru.get("gnbId");
            String ruId = ru.path("id").asText("");
            if (id == null || !id.canConvertToInt() || id.asInt() < 0 || id.asInt() >= (1 << 22) || ruId.isBlank())
                throw new IllegalArgumentException("RU must have id and numeric gnb_id: " + ruId);
            groups.computeIfAbsent(id.asInt(), ignored -> new ArrayList<>()).add(ruId);
        }
        return groups;
    }

    String render(String template, Long sceneId, int gnbId, List<String> ruIds) throws java.io.IOException {
        return template.replace("${AGENT_NAME}", "gnb-" + gnbId + "-o1agent")
                .replace("${SCENE_ID}", sceneId.toString())
                .replace("${GNB_ID}", Integer.toString(gnbId))
                .replace("${FTP_DIRECTORY}", mapper.writeValueAsString(directory))
                .replace("${RU_IDS}", mapper.writeValueAsString(mapper.writeValueAsString(ruIds)));
    }
}
