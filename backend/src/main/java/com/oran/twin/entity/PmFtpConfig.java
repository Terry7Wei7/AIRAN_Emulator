package com.oran.twin.entity;

import jakarta.persistence.*;
import lombok.*;
import java.time.LocalDateTime;

@Entity
@Table(name = "pm_ftp_config")
@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PmFtpConfig {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String session;
    private String ftpip;
    private String ftpid;
    private String ftpkey;
    private String folderpath;
    private Integer pmint; // 秒數，例如 900
    private Integer fmint;
    private String metric;

    private LocalDateTime updatedAt;

    @PrePersist
    @PreUpdate
    public void onUpdate() {
        this.updatedAt = LocalDateTime.now();
    }
}