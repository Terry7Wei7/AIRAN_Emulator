package com.oran.twin.auth;
import com.fasterxml.jackson.databind.*;
import org.junit.jupiter.api.*;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.autoconfigure.EnableAutoConfiguration;
import org.springframework.boot.autoconfigure.domain.EntityScan;
import org.springframework.context.annotation.*;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.bind.annotation.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;
import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(classes=AuthIntegrationTest.Config.class,properties={"spring.config.location=optional:classpath:/auth-test.properties","spring.datasource.url=jdbc:h2:mem:auth;DB_CLOSE_DELAY=-1","spring.jpa.hibernate.ddl-auto=create-drop"})
@AutoConfigureMockMvc
class AuthIntegrationTest {
 @Configuration @EnableAutoConfiguration @EntityScan(basePackageClasses=AdminAccount.class) @EnableJpaRepositories(basePackageClasses=AdminAccountRepository.class)
 @Import({SecurityConfig.class,AdminAccounts.class,AuthController.class,Endpoints.class}) static class Config {}
 @RestController static class Endpoints {
  @PutMapping("/api/simulation-state/{id}") public Object im(){return java.util.Map.of("ok",true);}
  @PostMapping("/api/strategy/deploy") public Object deploy(){return java.util.Map.of("ok",true);}
 }
 @Autowired MockMvc mvc;@Autowired AdminAccountRepository accounts;@Autowired AdminAccounts service;@Autowired ObjectMapper mapper;
 @BeforeEach void seed(){accounts.deleteAll();service.create("admin","valid-password-123");}
 private record Browser(MockHttpSession session,String csrf){}
 private Browser browser()throws Exception {var response=mvc.perform(get("/api/auth/session")).andExpect(status().isOk()).andReturn();return new Browser((MockHttpSession)response.getRequest().getSession(),mapper.readTree(response.getResponse().getContentAsString()).path("csrfToken").asText());}
 private Browser login()throws Exception {var b=browser();String oldId=b.session().getId();mvc.perform(post("/api/auth/login").session(b.session()).header("X-CSRF-TOKEN",b.csrf()).contentType("application/json").content("{\"username\":\"admin\",\"password\":\"valid-password-123\"}")).andExpect(status().isOk());assertNotEquals(oldId,b.session().getId());return b;}
 @Test void protectedRoutesRequireLoginButImIsAnonymousAndMethodSpecific()throws Exception {
  mvc.perform(get("/api/auth/admins")).andExpect(status().isUnauthorized());
  mvc.perform(put("/api/simulation-state/18").contentType("application/json").content("{}")).andExpect(status().isOk());
  mvc.perform(post("/api/strategy/deploy")).andExpect(status().isForbidden());
  mvc.perform(get("/api/simulation-jobs")).andExpect(status().isUnauthorized());
  mvc.perform(get("/api/projects")).andExpect(status().isUnauthorized());
  var anonymous=browser();mvc.perform(post("/api/strategy/deploy").session(anonymous.session()).header("X-CSRF-TOKEN",anonymous.csrf())).andExpect(status().isUnauthorized());
  var r=new org.springframework.mock.web.MockHttpServletRequest("PUT","/api/simulation-state/18/ticks");assertFalse(ExternalApiAccess.isPublic(r));
  r=new org.springframework.mock.web.MockHttpServletRequest("PUT","/api/simulation-state/18/external");assertFalse(ExternalApiAccess.isPublic(r));
 }
 @Test void loginRotatesSessionAdminCreationUsesHashAndLogoutRevokesSession()throws Exception {
  var b=login();mvc.perform(get("/api/auth/admins").session(b.session())).andExpect(status().isOk()).andExpect(jsonPath("$[0].passwordHash").doesNotExist());
  mvc.perform(post("/api/auth/admins").session(b.session()).header("X-CSRF-TOKEN",b.csrf()).contentType("application/json").content("{\"username\":\"operator\",\"password\":\"another-password-123\"}")).andExpect(status().isOk());
  assertTrue(accounts.findByUsername("operator").orElseThrow().getPasswordHash().startsWith("$2"));
  mvc.perform(post("/api/auth/logout").session(b.session()).header("X-CSRF-TOKEN",b.csrf())).andExpect(status().isOk());
  mvc.perform(get("/api/auth/admins")).andExpect(status().isUnauthorized());
 }
 @Test void wrongPasswordCsrfAndDisabledSessionsAreRejectedAndLastAdminProtected()throws Exception {
  var b=browser();mvc.perform(post("/api/auth/login").session(b.session()).contentType("application/json").content("{\"username\":\"admin\",\"password\":\"wrong\"}")).andExpect(status().isForbidden());
  mvc.perform(post("/api/auth/login").session(b.session()).header("X-CSRF-TOKEN",b.csrf()).contentType("application/json").content("{\"username\":\"admin\",\"password\":\"wrong\"}")).andExpect(status().isUnauthorized());
  var admin=accounts.findByUsername("admin").orElseThrow();assertThrows(org.springframework.web.server.ResponseStatusException.class,()->service.update(admin.getId(),false,null));
  var logged=login();service.create("second","second-password-123");service.update(admin.getId(),false,null);
  mvc.perform(get("/api/auth/admins").session(logged.session())).andExpect(status().isUnauthorized());
 }
 @Test void passwordResetInvalidatesExistingLoginAndDisallowedOriginsCannotReadCsrf()throws Exception {
  var logged=login();var a=accounts.findByUsername("admin").orElseThrow();service.update(a.getId(),null,"new-password-123");
  mvc.perform(get("/api/auth/admins").session(logged.session())).andExpect(status().isUnauthorized());
  mvc.perform(get("/api/auth/session").header("Origin","https://untrusted.example")).andExpect(status().isForbidden());
 }
}
