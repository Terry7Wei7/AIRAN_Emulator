package com.oran.twin.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import io.fabric8.kubernetes.client.utils.Serialization;
import io.fabric8.kubernetes.api.model.apps.Deployment;
import java.nio.charset.StandardCharsets;
import java.util.List;
import static org.junit.jupiter.api.Assertions.*;

class O1AgentProvisioningServiceTest {
    private final ObjectMapper mapper = new ObjectMapper();

    @Test void groupsTwoRusIntoOneGnb() throws Exception {
        var groups = O1AgentProvisioningService.groupRus(mapper.readTree("""
          [{"id":"RU1","gnb_id":610},{"id":"RU2","gnb_id":610},{"id":"RU3","gnb_id":620}]
          """));
        assertEquals(2, groups.size());
        assertEquals(List.of("RU1", "RU2"), groups.get(610));
    }

    @Test void rejectsMissingGnb() throws Exception {
        var rus = mapper.readTree("[{\"id\":\"RU1\"}]");
        assertThrows(IllegalArgumentException.class, () -> O1AgentProvisioningService.groupRus(rus));
    }

    @Test void rendersValidDeploymentWithBothRus() throws Exception {
        var service = new O1AgentProvisioningService(null, mapper, true, "/pm/中文");
        String template = new ClassPathResource("00-vgnb-template.yaml").getContentAsString(StandardCharsets.UTF_8);
        String yaml = service.render(template, 19L, 610, List.of("RU1", "RU2"));
        assertFalse(yaml.contains("${"));
        Deployment deployment = Serialization.unmarshal(yaml, Deployment.class);
        assertEquals("gnb-610-o1agent", deployment.getMetadata().getName());
        var container = deployment.getSpec().getTemplate().getSpec().getContainers().get(0);
        String ruIds = container.getEnv().stream().filter(e -> e.getName().equals("RU_IDS")).findFirst().orElseThrow().getValue();
        assertEquals(List.of("RU1", "RU2"), mapper.readValue(ruIds, List.class));
        assertTrue(container.getEnvFrom().get(0).getSecretRef().getOptional());
    }
    @Test void addingNetconfPreservesExistingHttpPortAndIsIdempotent() {
        var service = new io.fabric8.kubernetes.api.model.ServiceBuilder().withNewSpec().withType("NodePort")
            .addNewPort().withName("http").withPort(8080).withNodePort(31201).endPort().endSpec().build();
        assertTrue(O1AgentProvisioningService.ensureNetconfPort(service));
        assertEquals(31201, service.getSpec().getPorts().get(0).getNodePort());
        assertEquals(830, service.getSpec().getPorts().get(1).getPort());
        assertFalse(O1AgentProvisioningService.ensureNetconfPort(service));
        assertEquals(2, service.getSpec().getPorts().size());
    }
}
