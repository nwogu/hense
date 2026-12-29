-- Only after the rollback window and all legacy readers have been retired.
BEGIN;
ALTER TABLE posts DROP COLUMN IF EXISTS preview;
DROP TABLE IF EXISTS previews, guest_reads;
ALTER TABLE sources DROP COLUMN IF EXISTS observed_at, DROP COLUMN IF EXISTS priority,
 DROP COLUMN IF EXISTS retry_at, DROP COLUMN IF EXISTS failures;
COMMIT;
