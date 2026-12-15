package com.oran.twin.auth;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import java.nio.file.*;
import java.nio.file.attribute.PosixFilePermissions;
/** First launch only. No public registration/setup endpoint and no default password. */
@Component @RequiredArgsConstructor
public class AdminBootstrap implements ApplicationRunner {
 private final AdminAccountRepository accounts; private final AdminAccounts service;
 @Value("${app.auth.bootstrap-username:admin}") private String username;
 @Value("${app.auth.bootstrap-password:}") private String password;
 @Value("${app.auth.bootstrap-password-file:${user.home}/terry/.airan-private/bootstrap-admin-password.txt}") private String passwordFile;
 @Override public void run(ApplicationArguments args) throws Exception {
  if(accounts.count()!=0) return;
  String initial=password;
  if(initial.isBlank()) {
   byte[] bytes=new byte[24];new java.security.SecureRandom().nextBytes(bytes);
   initial=java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
   Path path=Path.of(passwordFile);Files.createDirectories(path.getParent());
   // CREATE_NEW prevents overwriting any preexisting credential file.
   if(Files.exists(path)) initial=Files.readString(path).trim();
   else {
    try(var channel=Files.newByteChannel(path,java.util.EnumSet.of(StandardOpenOption.CREATE_NEW,StandardOpenOption.WRITE),PosixFilePermissions.asFileAttribute(PosixFilePermissions.fromString("rw-------")))) {
     channel.write(java.nio.ByteBuffer.wrap((initial+"\n").getBytes(java.nio.charset.StandardCharsets.UTF_8)));
    }
   }
   Files.setPosixFilePermissions(path,PosixFilePermissions.fromString("rw-------"));
   org.slf4j.LoggerFactory.getLogger(getClass()).info("Initial admin password file: {}",path);
  }
  service.create(username,initial);
 }
}
