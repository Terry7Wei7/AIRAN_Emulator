package com.oran.twin.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.oran.twin.controller.E2AgentController;
import com.oran.twin.entity.SavedScene;
import org.junit.jupiter.api.Test;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class AgentDeploymentValidationTest {
    private GnbProvisioningEngineService service(String rus) {
        var scenes=mock(SceneService.class);
        var scene=new SavedScene();scene.setRusJson(rus);
        when(scenes.getSceneById(20L)).thenReturn(scene);
        // Exercise validation without constructing a Kubernetes client or invoking Helm.
        var service=mock(GnbProvisioningEngineService.class,CALLS_REAL_METHODS);
        ReflectionTestUtils.setField(service,"sceneService",scenes);
        ReflectionTestUtils.setField(service,"objectMapper",new ObjectMapper());
        return service;
    }
    @Test void emptySavedRusRemainAnActionableClientError() {
        for(String rus:new String[]{"[]","", "null"}) {
            var error=assertThrows(IllegalArgumentException.class,()->service(rus).deployE2AgentsFromScene(20L));
            assertTrue(error.getMessage().contains("儲存場景"));
        }
    }
    @Test void invalidRuIdentityIsNotWrappedAsAServerError() {
        var error=assertThrows(IllegalArgumentException.class,()->service("[{\"id\":\"RU1\",\"gnb_id\":510}]").deployE2AgentsFromScene(20L));
        assertTrue(error.getMessage().contains("pci"));
    }
    @Test void apiReturns400AndDoesNotDeployO1WhenSavedRusAreEmpty() throws Exception {
        var o1=mock(O1AgentProvisioningService.class);
        var mvc=MockMvcBuilders.standaloneSetup(new E2AgentController(service("[]"),o1)).build();
        mvc.perform(post("/api/e2-agent/deploy/20"))
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.message").value(org.hamcrest.Matchers.containsString("儲存場景")));
        verifyNoInteractions(o1);
    }
}
