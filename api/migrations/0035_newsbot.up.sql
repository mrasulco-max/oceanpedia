-- Berita otomatis Aurora AI: penanda artikel AI + sumber, catatan bahan berita, log jalan.

-- Artikel yang ditulis AI ditandai (admin & API publik) dan menyimpan sumbernya [{name, url}].
ALTER TABLE articles ADD COLUMN IF NOT EXISTS ai_generated boolean NOT NULL DEFAULT false;
ALTER TABLE articles ADD COLUMN IF NOT EXISTS sources jsonb NOT NULL DEFAULT '[]'::jsonb;
CREATE INDEX IF NOT EXISTS articles_ai_idx ON articles (published_at DESC) WHERE ai_generated;

-- Penulis khusus berita otomatis.
INSERT INTO authors (slug, name, title, bio, verified)
VALUES ('aurora-ai', 'Aurora AI', 'Redaksi otomatis OceanBird',
        'Berita yang disusun otomatis oleh Aurora AI dari sumber terpercaya (bank sentral, kantor berita, dan media keuangan) dan diperiksa otomatis terhadap sumbernya. Setiap artikel mencantumkan tautan sumber.',
        false)
ON CONFLICT (slug) DO NOTHING;

-- Satu baris per bahan berita yang pernah diproses (mencegah berita ganda dan menyimpan alasan penolakan).
CREATE TABLE IF NOT EXISTS newsbot_items (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_url   text NOT NULL UNIQUE,
  source_name  text NOT NULL,
  source_title text NOT NULL DEFAULT '',
  category     text NOT NULL,
  status       text NOT NULL CHECK (status IN ('published', 'review', 'rejected', 'duplicate', 'skipped')),
  reason       text NOT NULL DEFAULT '',
  article_id   uuid REFERENCES articles (id) ON DELETE SET NULL,
  model        text NOT NULL DEFAULT '',
  tokens_in    int NOT NULL DEFAULT 0,
  tokens_out   int NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS newsbot_items_created_idx ON newsbot_items (created_at DESC);
CREATE INDEX IF NOT EXISTS newsbot_items_pub_idx ON newsbot_items (category, created_at DESC) WHERE status IN ('published', 'review');

-- Log tiap kali penjadwal menjalankan bot (hanya jalan yang mencoba sesuatu).
CREATE TABLE IF NOT EXISTS newsbot_runs (
  id          bigserial PRIMARY KEY,
  started_at  timestamptz NOT NULL DEFAULT now(),
  duration_ms int NOT NULL DEFAULT 0,
  trigger     text NOT NULL DEFAULT 'cron',
  outcome     text NOT NULL,
  category    text NOT NULL DEFAULT '',
  detail      text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS newsbot_runs_started_idx ON newsbot_runs (started_at DESC);

INSERT INTO app_settings (key, value) VALUES
  ('newsbot', '{"enabled": false, "per_hour": 2, "categories": ["saham", "forex", "crypto", "komoditas", "ekonomi", "kebijakan"], "publish": "auto"}')
ON CONFLICT (key) DO NOTHING;

ALTER TABLE newsbot_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE newsbot_runs ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oceanpedia_api') THEN
    DROP POLICY IF EXISTS api_all ON newsbot_items;
    CREATE POLICY api_all ON newsbot_items FOR ALL TO oceanpedia_api USING (true) WITH CHECK (true);
    DROP POLICY IF EXISTS api_all ON newsbot_runs;
    CREATE POLICY api_all ON newsbot_runs FOR ALL TO oceanpedia_api USING (true) WITH CHECK (true);
  END IF;
END $$;
