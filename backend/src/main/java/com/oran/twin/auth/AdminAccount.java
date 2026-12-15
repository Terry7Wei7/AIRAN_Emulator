package com.oran.twin.auth;
import jakarta.persistence.*;
import lombok.Data;
import com.fasterxml.jackson.annotation.JsonIgnore;
@Entity @Table(name="admin_account") @Data
public class AdminAccount {
 @Id @GeneratedValue(strategy=GenerationType.IDENTITY) private Long id;
 @Column(nullable=false,unique=true,length=64) private String username;
 @JsonIgnore @Column(nullable=false) private String passwordHash;
 @Column(nullable=false) private boolean enabled=true;
 @Column(nullable=false) private long sessionVersion=0;
 private java.time.Instant createdAt=java.time.Instant.now();
}
