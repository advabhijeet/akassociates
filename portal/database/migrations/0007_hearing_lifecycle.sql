-- Additive hearing lifecycle. Existing rows and publication fields preserved.
ALTER TABLE hearings ADD COLUMN status TEXT NOT NULL DEFAULT 'scheduled'
  CHECK (status IN ('scheduled','completed','cancelled'));
ALTER TABLE hearings ADD COLUMN revision TEXT NOT NULL DEFAULT 'initial';
ALTER TABLE hearings ADD COLUMN cancellation_reason TEXT;
CREATE TABLE hearing_history (
  audit_id TEXT PRIMARY KEY NOT NULL REFERENCES audit_events(id),
  hearing_id TEXT NOT NULL REFERENCES hearings(id),
  previous_date TEXT,
  previous_status TEXT CHECK (previous_status IN ('scheduled','completed','cancelled')),
  resulting_date TEXT NOT NULL,
  resulting_status TEXT NOT NULL CHECK (resulting_status IN ('scheduled','completed','cancelled')),
  CHECK ((previous_date IS NULL AND previous_status IS NULL) OR
         (previous_date IS NOT NULL AND previous_status IS NOT NULL))
);
CREATE INDEX idx_hearing_history_hearing ON hearing_history(hearing_id,audit_id);
CREATE INDEX idx_hearings_status_date ON hearings(status,hearing_date);
