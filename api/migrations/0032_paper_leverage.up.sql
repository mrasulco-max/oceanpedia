-- Leverage paper trading (simulasi uang virtual): 1:1, 1:500, 1:800, 1:1000, 1:1500, 1:2000.
-- Model margin: kolom cash kini berarti saldo (balance) yang hanya berubah oleh P/L terealisasi;
-- margin terkunci per posisi = nilai posisi / leverage.
ALTER TABLE paper_accounts ADD COLUMN IF NOT EXISTS default_leverage integer NOT NULL DEFAULT 1;
ALTER TABLE paper_positions ADD COLUMN IF NOT EXISTS leverage integer NOT NULL DEFAULT 1;
ALTER TABLE paper_positions ADD COLUMN IF NOT EXISTS margin numeric(24, 8);
ALTER TABLE paper_orders ADD COLUMN IF NOT EXISTS leverage integer NOT NULL DEFAULT 1;
ALTER TABLE paper_orders ADD COLUMN IF NOT EXISTS reason text NOT NULL DEFAULT 'manual';

-- Posisi lama (dibeli tunai, kas sudah dipotong): jadikan 1:1 dengan margin = biaya, kembalikan biaya ke saldo.
UPDATE paper_accounts a SET cash = a.cash + s.cost
FROM (SELECT user_id, sum(quantity * avg_price) AS cost FROM paper_positions WHERE margin IS NULL GROUP BY user_id) s
WHERE a.user_id = s.user_id;
UPDATE paper_positions SET margin = quantity * avg_price WHERE margin IS NULL;
ALTER TABLE paper_positions ALTER COLUMN margin SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'paper_accounts_leverage_chk') THEN
    ALTER TABLE paper_accounts ADD CONSTRAINT paper_accounts_leverage_chk CHECK (default_leverage IN (1, 500, 800, 1000, 1500, 2000));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'paper_positions_leverage_chk') THEN
    ALTER TABLE paper_positions ADD CONSTRAINT paper_positions_leverage_chk CHECK (leverage IN (1, 500, 800, 1000, 1500, 2000));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'paper_positions_margin_chk') THEN
    ALTER TABLE paper_positions ADD CONSTRAINT paper_positions_margin_chk CHECK (margin >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'paper_orders_reason_chk') THEN
    ALTER TABLE paper_orders ADD CONSTRAINT paper_orders_reason_chk CHECK (reason IN ('manual', 'stop_out'));
  END IF;
END $$;
