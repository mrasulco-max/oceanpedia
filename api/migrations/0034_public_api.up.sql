-- API berita publik: kunci API per pengguna/bisnis dan penghitung pemakaian (batas per menit & per hari).
-- Kunci disimpan sebagai hash SHA-256; teks kunci hanya ditampilkan sekali saat dibuat.
CREATE TABLE IF NOT EXISTS api_keys (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid REFERENCES users (id) ON DELETE CASCADE,
  name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  company      text NOT NULL DEFAULT '' CHECK (char_length(company) <= 120),
  website      text NOT NULL DEFAULT '' CHECK (char_length(website) <= 200),
  prefix       text NOT NULL,
  key_hash     bytea NOT NULL UNIQUE,
  rate_limit   integer NOT NULL DEFAULT 60 CHECK (rate_limit BETWEEN 1 AND 6000),
  daily_quota  integer NOT NULL DEFAULT 10000 CHECK (daily_quota BETWEEN 1 AND 10000000),
  created_by   uuid REFERENCES users (id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at   timestamptz
);
CREATE INDEX IF NOT EXISTS api_keys_user_idx ON api_keys (user_id, created_at DESC);

-- kind: 'm' = per menit, 'd' = per hari (bucket = awal menit/hari, UTC).
CREATE TABLE IF NOT EXISTS api_key_usage (
  key_id uuid NOT NULL REFERENCES api_keys (id) ON DELETE CASCADE,
  kind   char(1) NOT NULL CHECK (kind IN ('m', 'd')),
  bucket timestamptz NOT NULL,
  count  integer NOT NULL DEFAULT 0,
  PRIMARY KEY (key_id, kind, bucket)
);
CREATE INDEX IF NOT EXISTS api_key_usage_bucket_idx ON api_key_usage (kind, bucket);

-- Polling & stream berita publik memakai urutan published_at naik.
CREATE INDEX IF NOT EXISTS articles_published_live_idx ON articles (published_at) WHERE status = 'published';

ALTER TABLE api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE api_key_usage ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oceanpedia_api') THEN
    DROP POLICY IF EXISTS api_all ON api_keys;
    CREATE POLICY api_all ON api_keys FOR ALL TO oceanpedia_api USING (true) WITH CHECK (true);
    DROP POLICY IF EXISTS api_all ON api_key_usage;
    CREATE POLICY api_all ON api_key_usage FOR ALL TO oceanpedia_api USING (true) WITH CHECK (true);
  END IF;
END $$;
