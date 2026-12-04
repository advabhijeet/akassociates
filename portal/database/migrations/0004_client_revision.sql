-- P03B mutation concurrency marker. Existing IDs and codes remain unchanged.
-- Additive only; the existing synthetic records start at the initial revision.
ALTER TABLE clients ADD COLUMN revision TEXT NOT NULL DEFAULT 'initial';
