-- Riwayat percakapan Aurora AI per pengguna (dipakai sidebar Aurora AI desktop).
-- messages: larik JSON pesan {role, content, chart?, links?, charts?, sources?}; gambar unggahan tidak disimpan.
CREATE TABLE IF NOT EXISTS ai_conversations (
  id         uuid PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  title      text NOT NULL DEFAULT 'Percakapan baru' CHECK (char_length(title) BETWEEN 1 AND 120),
  messages   jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(messages) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ai_conversations_user_idx ON ai_conversations (user_id, updated_at DESC);

ALTER TABLE ai_conversations ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oceanpedia_api') THEN
    DROP POLICY IF EXISTS api_all ON ai_conversations;
    CREATE POLICY api_all ON ai_conversations FOR ALL TO oceanpedia_api USING (true) WITH CHECK (true);
  END IF;
END $$;
