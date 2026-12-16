-- Paper trading (simulasi uang virtual): stop loss, take profit, TP parsial, order entry (limit/stop),
-- dan tutup posisi. Level dievaluasi server setiap akun dimuat atau order dikirim (tanpa job latar).
ALTER TABLE paper_positions ADD COLUMN IF NOT EXISTS stop_loss numeric(24, 10);
ALTER TABLE paper_positions ADD COLUMN IF NOT EXISTS take_profit numeric(24, 10);
ALTER TABLE paper_positions ADD COLUMN IF NOT EXISTS tp_partial_price numeric(24, 10);
ALTER TABLE paper_positions ADD COLUMN IF NOT EXISTS tp_partial_pct numeric(5, 2);

-- Order entry tertunda (beli): limit = terisi saat harga turun ke/bawah entry, stop = saat naik ke/atas entry.
CREATE TABLE IF NOT EXISTS paper_pending (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  symbol           text NOT NULL CHECK (symbol ~ '^[A-Z0-9]{1,12}$'),
  kind             text NOT NULL CHECK (kind IN ('limit', 'stop')),
  quantity         numeric(30, 10) NOT NULL CHECK (quantity > 0),
  entry_price      numeric(24, 10) NOT NULL CHECK (entry_price > 0),
  leverage         integer NOT NULL DEFAULT 1 CHECK (leverage IN (1, 500, 800, 1000, 1500, 2000)),
  stop_loss        numeric(24, 10) CHECK (stop_loss > 0),
  take_profit      numeric(24, 10) CHECK (take_profit > 0),
  tp_partial_price numeric(24, 10) CHECK (tp_partial_price > 0),
  tp_partial_pct   numeric(5, 2) CHECK (tp_partial_pct >= 1 AND tp_partial_pct <= 99),
  status           text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'filled', 'cancelled', 'rejected')),
  note             text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS paper_pending_user_idx ON paper_pending (user_id, status, created_at DESC);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'paper_positions_sl_chk') THEN
    ALTER TABLE paper_positions ADD CONSTRAINT paper_positions_sl_chk CHECK (stop_loss IS NULL OR stop_loss > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'paper_positions_tp_chk') THEN
    ALTER TABLE paper_positions ADD CONSTRAINT paper_positions_tp_chk CHECK (take_profit IS NULL OR take_profit > 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'paper_positions_tpp_chk') THEN
    ALTER TABLE paper_positions ADD CONSTRAINT paper_positions_tpp_chk CHECK (
      (tp_partial_price IS NULL AND tp_partial_pct IS NULL)
      OR (tp_partial_price > 0 AND tp_partial_pct >= 1 AND tp_partial_pct <= 99));
  END IF;
  ALTER TABLE paper_orders DROP CONSTRAINT IF EXISTS paper_orders_reason_chk;
  ALTER TABLE paper_orders ADD CONSTRAINT paper_orders_reason_chk
    CHECK (reason IN ('manual', 'stop_out', 'close', 'entry', 'stop_loss', 'take_profit', 'tp_partial'));
END $$;

ALTER TABLE paper_pending ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'oceanpedia_api') THEN
    DROP POLICY IF EXISTS api_all ON paper_pending;
    CREATE POLICY api_all ON paper_pending FOR ALL TO oceanpedia_api USING (true) WITH CHECK (true);
  END IF;
END $$;
