-- Only needed if Hibernate ddl-auto is validate/none and this column is absent.
ALTER TABLE saved_scenes ADD COLUMN radio_control_json TEXT NULL;
