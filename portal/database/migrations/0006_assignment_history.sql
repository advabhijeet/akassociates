-- P03D additive assignment history. Existing effective links are unchanged.
CREATE TABLE matter_assignment_history (
  audit_id TEXT PRIMARY KEY NOT NULL REFERENCES audit_events(id),
  matter_id TEXT NOT NULL REFERENCES matters(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL CHECK (action IN ('assign','revoke'))
);
CREATE INDEX idx_assignment_history_matter ON matter_assignment_history(matter_id,audit_id);
CREATE INDEX idx_assignment_history_user ON matter_assignment_history(user_id,audit_id);
