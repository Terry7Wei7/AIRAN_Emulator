-- Optional MySQL migration when spring.jpa.hibernate.ddl-auto is validate.
-- With the development setting ddl-auto=update, Hibernate creates these tables.
-- No change to existing simulation_state or saved_scenes records.
CREATE TABLE IF NOT EXISTS pm_simulation_run (
 id VARCHAR(255) PRIMARY KEY, scene_id BIGINT NOT NULL, last_tick INT,
 status VARCHAR(255), started_at DATETIME(6), context_json LONGTEXT, config_json LONGTEXT,
 INDEX idx_pm_run_scene(scene_id,started_at)
);
CREATE TABLE IF NOT EXISTS pm_tick_sample (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, run_id VARCHAR(255) NOT NULL,
 scene_id BIGINT NOT NULL, tick INT NOT NULL, duration_seconds DOUBLE NOT NULL,
 recorded_at DATETIME(6), cells_json LONGTEXT, runtime_json LONGTEXT,
 UNIQUE KEY uq_pm_run_tick(run_id,tick), INDEX idx_pm_sample_reader(scene_id,run_id,id)
);
CREATE TABLE IF NOT EXISTS pm_procedure_event (
 id BIGINT AUTO_INCREMENT PRIMARY KEY, run_id VARCHAR(255) NOT NULL, scene_id BIGINT,
 tick INT, ue_id VARCHAR(255), ru_id VARCHAR(255), target_ru_id VARCHAR(255),
 procedure_name VARCHAR(255), outcome VARCHAR(255), INDEX idx_pm_event_run(run_id,tick)
);
