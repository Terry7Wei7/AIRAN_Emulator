package com.oran.twin.auth;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import org.springframework.context.annotation.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.authentication.*;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.AuthorizationFilter;
import org.springframework.security.web.csrf.*;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.cors.*;
import java.io.IOException;
import java.util.*;
@Configuration
public class SecurityConfig {
 @Bean PasswordEncoder passwordEncoder(){return new BCryptPasswordEncoder();}
 @Bean UserDetailsService adminDetails(AdminAccountRepository accounts) {
  return username -> accounts.findByUsername(username).map(a -> User.withUsername(a.getUsername()).password(a.getPasswordHash()).roles("ADMIN").disabled(!a.isEnabled()).build())
    .orElseThrow(()->new UsernameNotFoundException("Invalid account"));
 }
 @Bean AuthenticationManager authenticationManager(UserDetailsService details,PasswordEncoder encoder) {
  var provider=new org.springframework.security.authentication.dao.DaoAuthenticationProvider();provider.setUserDetailsService(details);provider.setPasswordEncoder(encoder);return new ProviderManager(provider);
 }
 @Bean SecurityFilterChain security(HttpSecurity http,AdminAccountRepository accounts,
   @Value("${app.auth.allowed-origins:http://localhost:3000,http://127.0.0.1:3000,http://140.96.102.38:3000,http://140.96.102.38:8080}") String origins) throws Exception {
  var cors=new CorsConfiguration();cors.setAllowedOriginPatterns(Arrays.asList(origins.split(",")));cors.setAllowCredentials(true);
  cors.setAllowedMethods(List.of("GET","POST","PUT","PATCH","DELETE","OPTIONS"));cors.setAllowedHeaders(List.of("*"));
  var source=new UrlBasedCorsConfigurationSource();source.registerCorsConfiguration("/**",cors);
  var csrfHandler=new CsrfTokenRequestAttributeHandler();
  http.cors(c->c.configurationSource(source))
   .csrf(c->c.csrfTokenRequestHandler(csrfHandler).ignoringRequestMatchers(ExternalApiAccess::isPublic, r->r.getRequestURI().startsWith("/ws/")))
   .authorizeHttpRequests(a->a.requestMatchers(ExternalApiAccess::isPublic).permitAll()
     .requestMatchers("/api/auth/session","/api/auth/login","/error").permitAll()
     .requestMatchers("/","/index.html","/favicon.ico","/logo.png","/static/**","/manifest.json","/robots.txt").permitAll()
     .anyRequest().hasRole("ADMIN"))
   .exceptionHandling(e->e.authenticationEntryPoint((r,s,x)->json(s,401,"請先登入"))
     .accessDeniedHandler((r,s,x)->json(s,403,"請重新取得登入狀態或 CSRF token")))
   .logout(l->l.logoutUrl("/api/auth/logout").invalidateHttpSession(true).deleteCookies("JSESSIONID")
     .logoutSuccessHandler((r,s,a)->{s.setContentType("application/json");s.getWriter().write("{\"ok\":true}");}))
   .requestCache(c->c.disable()).formLogin(c->c.disable()).httpBasic(c->c.disable());
  http.addFilterBefore(new OncePerRequestFilter(){
   @Override protected void doFilterInternal(HttpServletRequest request,HttpServletResponse response,FilterChain chain) throws ServletException,IOException {
    var auth=SecurityContextHolder.getContext().getAuthentication();var session=request.getSession(false);
    if(auth!=null && auth.isAuthenticated() && !"anonymousUser".equals(auth.getPrincipal())) {
     var account=accounts.findByUsername(auth.getName()).orElse(null);
     Object version=session==null?null:session.getAttribute("adminVersion");
     if(account==null || !account.isEnabled() || !(version instanceof Number n) || n.longValue()!=account.getSessionVersion()) {
      if(session!=null)session.invalidate();SecurityContextHolder.clearContext();json(response,401,"登入已失效，請重新登入");return;
     }
    }
    chain.doFilter(request,response);
   }
  },AuthorizationFilter.class);
  return http.build();
 }
 static void json(HttpServletResponse response,int status,String message)throws IOException {
  response.setStatus(status);response.setContentType("application/json;charset=UTF-8");response.getWriter().write("{\"message\":\""+message+"\"}");
 }
}
