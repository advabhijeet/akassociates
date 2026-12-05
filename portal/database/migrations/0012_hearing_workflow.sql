-- Preserve legacy internal_notes as Owner-confidential. Never copy into shared notes.
ALTER TABLE hearings ADD COLUMN shared_notes TEXT;
ALTER TABLE hearings ADD COLUMN hearing_time TEXT;
ALTER TABLE hearings ADD COLUMN courtroom TEXT;
ALTER TABLE hearings ADD COLUMN bench TEXT;
ALTER TABLE hearings ADD COLUMN listing_type TEXT;
ALTER TABLE hearings ADD COLUMN outcome TEXT;
ALTER TABLE hearings ADD COLUMN disposition TEXT CHECK (disposition IN ('heard','adjourned'));
CREATE TABLE hearing_revision_history (
  audit_id TEXT PRIMARY KEY NOT NULL REFERENCES hearing_history(audit_id),
  hearing_id TEXT NOT NULL REFERENCES hearings(id),
  previous_snapshot TEXT CHECK (previous_snapshot IS NULL OR json_valid(previous_snapshot)),
  resulting_snapshot TEXT NOT NULL CHECK (json_valid(resulting_snapshot)),
  actor_email TEXT NOT NULL,
  actor_name TEXT,
  reason TEXT
);
CREATE INDEX idx_hearing_revision_history_hearing ON hearing_revision_history(hearing_id,audit_id);
