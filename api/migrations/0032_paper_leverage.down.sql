ALTER TABLE paper_orders DROP COLUMN IF EXISTS reason;
ALTER TABLE paper_orders DROP COLUMN IF EXISTS leverage;
ALTER TABLE paper_positions DROP COLUMN IF EXISTS margin;
ALTER TABLE paper_positions DROP COLUMN IF EXISTS leverage;
ALTER TABLE paper_accounts DROP COLUMN IF EXISTS default_leverage;
