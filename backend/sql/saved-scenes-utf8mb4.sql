-- Run against the database used by the backend, after backing up saved_scenes.
-- First inspect current encodings. UTF-8 HTTP/JDBC cannot fix a latin1 column.
USE oran_twin_shared;
SHOW FULL COLUMNS FROM saved_scenes;

-- Converts scene names and JSON text to support Chinese and supplementary Unicode.
-- Existing rows are preserved. Verify unique names remain unique under this collation.
ALTER TABLE saved_scenes
  CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

SHOW FULL COLUMNS FROM saved_scenes;
