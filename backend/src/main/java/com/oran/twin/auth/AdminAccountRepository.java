package com.oran.twin.auth;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;
public interface AdminAccountRepository extends JpaRepository<AdminAccount,Long> {
 Optional<AdminAccount> findByUsername(String username);
 long countByEnabledTrue();
 @org.springframework.data.jpa.repository.Lock(jakarta.persistence.LockModeType.PESSIMISTIC_WRITE)
 @org.springframework.data.jpa.repository.Query("select a from AdminAccount a order by a.id")
 java.util.List<AdminAccount> lockAll();
}
