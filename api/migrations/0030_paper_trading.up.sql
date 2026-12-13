-- Paper trading: simulasi beli/jual dengan uang virtual (USD). Tidak ada uang sungguhan,
-- tidak ada setoran, tidak terhubung ke broker. Saldo awal maksimal 100.000 USD.
CREATE TABLE IF NOT EXISTS paper_accounts (
  user_id          uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  starting_balance numeric(24, 8) NOT NULL DEFAULT 100000 CHECK (starting_balance >= 100 AND starting_balance <= 100000),
  cash             numeric(24, 8) NOT NULL DEFAULT 100000 CHECK (cash >= 0),
  created_at       timestamptz NOT NULL DEFAULT now(),
  reset_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS paper_positions (
  user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  symbol     text NOT NULL CHECK (symbol ~ '^[A-Z0-9]{1,12}$'),
  quantity   numeric(30, 10) NOT NULL CHECK (quantity > 0),
  avg_price  numeric(24, 10) NOT NULL CHECK (avg_price > 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, symbol)
);

CREATE TABLE IF NOT EXISTS paper_orders (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  symbol       text NOT NULL CHECK (symbol ~ '^[A-Z0-9]{1,12}$'),
  side         text NOT NULL CHECK (side IN ('buy', 'sell')),
  quantity     numeric(30, 10) NOT NULL CHECK (quantity > 0),
  price        numeric(24, 10) NOT NULL CHECK (price > 0),
  notional     numeric(24, 8) NOT NULL,
  realized_pnl numeric(24, 8),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS paper_orders_user_idx ON paper_orders (user_id, created_at DESC);

ALTER TABLE paper_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE paper_positions ENABLE ROW LEVEL SECURITY;
ALTER TABLE paper_orders ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oceanpedia_api') THEN
    DROP POLICY IF EXISTS api_all ON paper_accounts;
    CREATE POLICY api_all ON paper_accounts FOR ALL TO oceanpedia_api USING (true) WITH CHECK (true);
    DROP POLICY IF EXISTS api_all ON paper_positions;
    CREATE POLICY api_all ON paper_positions FOR ALL TO oceanpedia_api USING (true) WITH CHECK (true);
    DROP POLICY IF EXISTS api_all ON paper_orders;
    CREATE POLICY api_all ON paper_orders FOR ALL TO oceanpedia_api USING (true) WITH CHECK (true);
  END IF;
END $$;
