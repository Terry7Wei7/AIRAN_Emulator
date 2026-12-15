package com.oran.twin.auth;
import jakarta.servlet.http.*;
import lombok.RequiredArgsConstructor;
import org.springframework.security.authentication.*;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import java.security.Principal;
import java.util.*;
@RestController @RequestMapping("/api/auth") @RequiredArgsConstructor
public class AuthController {
 private final AuthenticationManager manager;private final AdminAccountRepository accounts;private final AdminAccounts service;
 public record Login(String username,String password) { @Override public String toString(){return "Login[credentials=REDACTED]";} }
 public record NewAdmin(String username,String password) { @Override public String toString(){return "NewAdmin[credentials=REDACTED]";} }
 public record UpdateAdmin(Boolean enabled,String password) { @Override public String toString(){return "UpdateAdmin[credentials=REDACTED]";} }
 @ExceptionHandler(ResponseStatusException.class) public org.springframework.http.ResponseEntity<Map<String,Object>> invalid(ResponseStatusException error){return org.springframework.http.ResponseEntity.status(error.getStatusCode()).body(Map.of("message",error.getReason()==null?"操作失敗":error.getReason()));}
 @GetMapping("/session") public Map<String,Object> session(Principal principal,CsrfToken csrf) {
  var response=new LinkedHashMap<String,Object>();response.put("csrfToken",csrf.getToken());response.put("csrfHeader",csrf.getHeaderName());
  response.put("user",principal==null?null:accounts.findByUsername(principal.getName()).map(service::view).orElse(null));return response;
 }
 @PostMapping("/login") public Map<String,Object> login(@RequestBody Login input,HttpServletRequest request,HttpServletResponse response) {
  if(input.username()==null || input.password()==null || input.password().length()>256) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"帳號或密碼錯誤");
  try {
   var auth=manager.authenticate(UsernamePasswordAuthenticationToken.unauthenticated(input.username(),input.password()));
   request.getSession(true);request.changeSessionId();
   var context=SecurityContextHolder.createEmptyContext();context.setAuthentication(auth);SecurityContextHolder.setContext(context);
   new HttpSessionSecurityContextRepository().saveContext(context,request,response);
   var a=accounts.findByUsername(auth.getName()).orElseThrow();request.getSession().setAttribute("adminVersion",a.getSessionVersion());
   return service.view(a);
  } catch(org.springframework.security.core.AuthenticationException ex) {throw new ResponseStatusException(HttpStatus.UNAUTHORIZED,"帳號或密碼錯誤");}
 }
 @GetMapping("/admins") public List<Map<String,Object>> list() {return service.list();}
 @PostMapping("/admins") public Map<String,Object> create(@RequestBody NewAdmin input) {return service.create(input.username(),input.password());}
 @PatchMapping("/admins/{id}") public Map<String,Object> update(@PathVariable Long id,@RequestBody UpdateAdmin input) {return service.update(id,input.enabled(),input.password());}
}
