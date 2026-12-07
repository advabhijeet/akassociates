-- Client drafts are separate from the approved publication projection.
-- Existing publications remain unchanged and have no implicit case context.
CREATE TABLE hearing_client_draft_versions (
  audit_id TEXT PRIMARY KEY NOT NULL REFERENCES audit_events(id),
  hearing_id TEXT NOT NULL REFERENCES hearings(id),
  hearing_revision TEXT NOT NULL,
  matter_revision TEXT NOT NULL,
  summary TEXT NOT NULL CHECK(length(trim(summary))>0),
  case_title TEXT NOT NULL CHECK(length(trim(case_title))>0),
  case_number TEXT,
  forum TEXT,
  actor_email TEXT NOT NULL,
  actor_name TEXT
);
CREATE INDEX idx_hearing_client_draft_versions_hearing ON hearing_client_draft_versions(hearing_id,audit_id);
CREATE TABLE hearing_client_drafts (
  hearing_id TEXT PRIMARY KEY NOT NULL REFERENCES hearings(id),
  version_id TEXT NOT NULL UNIQUE REFERENCES hearing_client_draft_versions(audit_id)
);
ALTER TABLE hearing_publications ADD COLUMN case_title TEXT;
ALTER TABLE hearing_publications ADD COLUMN case_number TEXT;
ALTER TABLE hearing_publications ADD COLUMN forum TEXT;
ALTER TABLE hearing_publications ADD COLUMN hearing_time TEXT;
ALTER TABLE hearing_publications ADD COLUMN draft_version_id TEXT REFERENCES hearing_client_draft_versions(audit_id);
