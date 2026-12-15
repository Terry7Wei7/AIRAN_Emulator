-- Optional manual schema installation when Hibernate ddl-auto=update is disabled.
-- These archives are independent of simulation_state and simulated PM.
CREATE TABLE IF NOT EXISTS digital_twin_observation (
 id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
 received_at DATETIME(6) NOT NULL,
 topic VARCHAR(256) NOT NULL,
 retained BIT NOT NULL,
 payload_json LONGTEXT NOT NULL,
 INDEX idx_twin_received (received_at)
) DEFAULT CHARSET=utf8mb4;
CREATE TABLE IF NOT EXISTS digital_twin_comparison (
 id BIGINT NOT NULL AUTO_INCREMENT PRIMARY KEY,
 created_at DATETIME(6) NOT NULL,
 scene_id BIGINT NULL,
 input_json LONGTEXT NOT NULL,
 result_json LONGTEXT NOT NULL,
 model_version VARCHAR(255),
 INDEX idx_twin_comparison_time (created_at)
) DEFAULT CHARSET=utf8mb4;
