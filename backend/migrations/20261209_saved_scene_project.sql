-- Optional MySQL migration when Hibernate ddl-auto is validate/none.
ALTER TABLE saved_scenes ADD COLUMN project_id BIGINT NULL;
