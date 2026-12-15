package com.oran.twin.repository;

import com.oran.twin.entity.PmFtpConfig;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface PmFtpConfigRepository extends JpaRepository<PmFtpConfig, Long> {
}