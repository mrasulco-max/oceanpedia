DROP TABLE IF EXISTS newsbot_runs;
DROP TABLE IF EXISTS newsbot_items;
DELETE FROM app_settings WHERE key IN ('newsbot', 'newsbot_cron', 'newsbot_lock');
DROP INDEX IF EXISTS articles_ai_idx;
ALTER TABLE articles DROP COLUMN IF EXISTS sources;
ALTER TABLE articles DROP COLUMN IF EXISTS ai_generated;
