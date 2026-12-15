package com.oran.twin.controller;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.oran.twin.repository.ScenarioTemplateRepository;
import com.oran.twin.service.ScenarioGenerationService;
import org.junit.jupiter.api.*;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.http.MediaType;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class ScenarioTemplateControllerTest {
    private ScenarioTemplateRepository repository;
    private MockMvc mvc;
    @BeforeEach void setup() {
        repository=mock(ScenarioTemplateRepository.class);
        var generator=mock(ScenarioGenerationService.class);
        mvc=MockMvcBuilders.standaloneSetup(new ScenarioTemplateController(repository,generator,new ObjectMapper())).build();
    }
    @Test void chineseTemplateIsSavedAndReturned() throws Exception {
        when(repository.save(any())).thenAnswer(call -> call.getArgument(0));
        mvc.perform(post("/api/scenario-templates").contentType(MediaType.APPLICATION_JSON).content("""
          {"name":"情境 A","description":"尖峰串流","config":{
          "duration":300,"speed":3,"mode":"random","a3Offset":3,"timeToTrigger":160,
          "dlDemand":25,"ulDemand":5,"timeline":[{"t":0,"count":10}],"routes":[]}}
          """)).andExpect(status().isCreated()).andExpect(jsonPath("$.name").value("情境 A"));
    }
    @Test void rejectsInvalidConfigurationBeforeSaving() throws Exception {
        mvc.perform(post("/api/scenario-templates").contentType(MediaType.APPLICATION_JSON).content("""
          {"name":"A","config":{"duration":-1,"speed":3,"mode":"route","a3Offset":3,"timeToTrigger":160,
          "dlDemand":25,"ulDemand":5,"timeline":[{"t":0,"count":999}],"routes":[]}}
          """)).andExpect(status().isBadRequest());
        verifyNoInteractions(repository);
    }
    @Test void deletesOnlySelectedTemplate() throws Exception {
        mvc.perform(delete("/api/scenario-templates/7")).andExpect(status().isNoContent());
        verify(repository).deleteById(7L);
    }
}
