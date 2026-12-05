-- Preserve the permitted fields before and after each delegated case edit.
CREATE TABLE associate_matter_edit_history (
  audit_id TEXT PRIMARY KEY NOT NULL REFERENCES audit_events(id),
  matter_id TEXT NOT NULL REFERENCES matters(id),
  previous_case_number TEXT,
  resulting_case_number TEXT,
  previous_cnr_number TEXT,
  resulting_cnr_number TEXT,
  previous_forum TEXT,
  resulting_forum TEXT,
  previous_jurisdiction TEXT,
  resulting_jurisdiction TEXT,
  previous_stage TEXT,
  resulting_stage TEXT,
  actor_email TEXT NOT NULL,
  actor_name TEXT
);
CREATE INDEX idx_associate_matter_edits_matter ON associate_matter_edit_history(matter_id,audit_id);
