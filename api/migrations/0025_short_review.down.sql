UPDATE shorts SET status = 'draft' WHERE status = 'review';
ALTER TABLE shorts DROP CONSTRAINT IF EXISTS shorts_status_check;
ALTER TABLE shorts ADD CONSTRAINT shorts_status_check CHECK (status IN ('draft', 'published', 'archived'));
