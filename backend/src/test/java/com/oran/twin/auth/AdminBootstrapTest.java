package com.oran.twin.auth;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.test.util.ReflectionTestUtils;
import java.nio.file.*;
import java.nio.file.attribute.PosixFilePermissions;
import static org.mockito.Mockito.*;
import static org.junit.jupiter.api.Assertions.*;
class AdminBootstrapTest {
 @TempDir Path temp;
 @Test void initialPasswordIsRandomPrivateAndExistingAccountsAreNeverReset()throws Exception {
  var accounts=mock(AdminAccountRepository.class);var service=mock(AdminAccounts.class);var seed=new AdminBootstrap(accounts,service);
  Path file=temp.resolve("initial-password.txt");ReflectionTestUtils.setField(seed,"username","admin");ReflectionTestUtils.setField(seed,"password","");ReflectionTestUtils.setField(seed,"passwordFile",file.toString());
  seed.run(null);String initial=Files.readString(file).trim();assertTrue(initial.length()>=24);assertEquals(PosixFilePermissions.fromString("rw-------"),Files.getPosixFilePermissions(file));verify(service).create("admin",initial);
  when(accounts.count()).thenReturn(1L);seed.run(null);verifyNoMoreInteractions(service);assertEquals(initial,Files.readString(file).trim());
  assertFalse(new AuthController.Login("admin","sensitive-value").toString().contains("sensitive-value"));
 }
}
