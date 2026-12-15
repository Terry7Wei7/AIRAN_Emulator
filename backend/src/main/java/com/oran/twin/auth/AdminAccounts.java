package com.oran.twin.auth;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import java.util.*;
@Service @RequiredArgsConstructor
public class AdminAccounts {
 private final AdminAccountRepository accounts; private final PasswordEncoder encoder;
 public Map<String,Object> view(AdminAccount a) { return Map.of("id",a.getId(),"username",a.getUsername(),"enabled",a.isEnabled(),"role","ADMIN"); }
 public List<Map<String,Object>> list() { return accounts.findAll().stream().map(this::view).toList(); }
 @Transactional public synchronized Map<String,Object> create(String username,String password) {
  if(username==null || !username.matches("[A-Za-z0-9_.-]{3,64}")) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"帳號需為 3–64 個英數字、底線、點或減號");
  validatePassword(password);
  if(accounts.findByUsername(username).isPresent()) throw new ResponseStatusException(HttpStatus.CONFLICT,"帳號已存在");
  var a=new AdminAccount();a.setUsername(username);a.setPasswordHash(encoder.encode(password));return view(accounts.save(a));
 }
 @Transactional public synchronized Map<String,Object> update(Long id,Boolean enabled,String password) {
  var locked=accounts.lockAll();
  var a=locked.stream().filter(row->row.getId().equals(id)).findFirst().orElseThrow(()->new ResponseStatusException(HttpStatus.NOT_FOUND,"帳號不存在"));
  if(password!=null) {validatePassword(password);a.setPasswordHash(encoder.encode(password));a.setSessionVersion(a.getSessionVersion()+1);}
  if(enabled!=null && enabled!=a.isEnabled()) {
   if(!enabled && locked.stream().filter(AdminAccount::isEnabled).count()<=1) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"必須保留至少一個啟用的管理員");
   a.setEnabled(enabled);a.setSessionVersion(a.getSessionVersion()+1);
  }
  return view(accounts.save(a));
 }
 private void validatePassword(String password) {
  if(password==null || password.length()<10 || password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length>72)
   throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"密碼至少 10 個字元，且 UTF-8 長度不得超過 72 bytes");
 }
}
