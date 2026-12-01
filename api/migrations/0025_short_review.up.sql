-- Ocean Short: status review (editor mengajukan, admin menyetujui).
ALTER TABLE shorts DROP CONSTRAINT IF EXISTS shorts_status_check;
ALTER TABLE shorts ADD CONSTRAINT shorts_status_check CHECK (status IN ('draft', 'review', 'published', 'archived'));
