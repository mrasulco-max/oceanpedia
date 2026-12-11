-- Reaksi/sentimen pembaca per aset pasar (Bullish / Netral / Bearish) di Detail Market.
CREATE TABLE IF NOT EXISTS market_reactions (
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  symbol     text NOT NULL CHECK (symbol ~ '^[A-Z0-9]{1,12}$'),
  kind       text NOT NULL CHECK (kind IN ('bullish', 'neutral', 'bearish')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, symbol)
);
CREATE INDEX IF NOT EXISTS market_reactions_symbol_idx ON market_reactions (symbol, kind);

ALTER TABLE market_reactions ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oceanpedia_api') THEN
    DROP POLICY IF EXISTS api_all ON market_reactions;
    CREATE POLICY api_all ON market_reactions FOR ALL TO oceanpedia_api USING (true) WITH CHECK (true);
  END IF;
END $$;
