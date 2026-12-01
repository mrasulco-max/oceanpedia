-- Modal awal jurnal trading (saldo = opening + P/L posisi tertutup).
CREATE TABLE IF NOT EXISTS journal_balances (
  user_id         uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  currency        text NOT NULL DEFAULT 'IDR' CHECK (char_length(currency) BETWEEN 3 AND 5),
  opening_balance numeric(24, 8) NOT NULL DEFAULT 0,
  updated_at      timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE journal_balances ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oceanpedia_api') THEN
    DROP POLICY IF EXISTS api_all ON journal_balances;
    CREATE POLICY api_all ON journal_balances FOR ALL TO oceanpedia_api USING (true) WITH CHECK (true);
  END IF;
END $$;
