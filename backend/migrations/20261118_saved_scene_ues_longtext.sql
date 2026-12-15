-- Preserve existing scene data while allowing large UE measurement/PM payloads.
-- Re-running this widening migration is safe. No records are removed or rewritten.
ALTER TABLE saved_scenes MODIFY COLUMN ues_json LONGTEXT NULL;
