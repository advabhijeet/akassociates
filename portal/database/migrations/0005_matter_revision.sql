-- Additive optimistic concurrency marker for existing and new matters.
ALTER TABLE matters ADD COLUMN revision TEXT NOT NULL DEFAULT 'initial';
