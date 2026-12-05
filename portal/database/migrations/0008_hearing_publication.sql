-- Explicit publication snapshots and approved client audiences.
-- Existing hearing publication fields remain intact; legacy publications
-- without an approved audience snapshot are not exposed to clients.
CREATE TABLE hearing_publications (
  audit_id TEXT PRIMARY KEY NOT NULL REFERENCES audit_events(id),
  hearing_id TEXT NOT NULL REFERENCES hearings(id),
  summary TEXT NOT NULL CHECK (length(trim(summary))>0),
  hearing_date TEXT NOT NULL,
  hearing_status TEXT NOT NULL CHECK (hearing_status IN ('scheduled','completed','cancelled'))
);
CREATE INDEX idx_hearing_publications_hearing ON hearing_publications(hearing_id,audit_id);
CREATE TABLE hearing_publication_clients (
  publication_id TEXT NOT NULL REFERENCES hearing_publications(audit_id),
  client_id TEXT NOT NULL REFERENCES clients(id),
  PRIMARY KEY(publication_id,client_id)
);
CREATE INDEX idx_hearing_publication_clients_client ON hearing_publication_clients(client_id,publication_id);
CREATE TABLE hearing_publication_withdrawals (
  audit_id TEXT PRIMARY KEY NOT NULL REFERENCES audit_events(id),
  hearing_id TEXT NOT NULL REFERENCES hearings(id),
  publication_id TEXT UNIQUE REFERENCES hearing_publications(audit_id),
  reason TEXT NOT NULL CHECK (length(trim(reason))>0)
);
CREATE INDEX idx_hearing_publication_withdrawals_hearing ON hearing_publication_withdrawals(hearing_id,audit_id);
