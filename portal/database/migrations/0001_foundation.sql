-- Initial schema; staging first. No seed credentials or real data.
PRAGMA foreign_keys = ON;

CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner','associate','accounts','client')),
  status TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','active','suspended')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (issuer, subject)
);

CREATE TABLE clients (
  id TEXT PRIMARY KEY NOT NULL,
  client_code TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  client_type TEXT NOT NULL CHECK (client_type IN ('individual','company','partnership','institution','other')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE client_memberships (
  client_id TEXT NOT NULL REFERENCES clients(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  PRIMARY KEY (client_id,user_id)
);

CREATE TABLE matters (
  id TEXT PRIMARY KEY NOT NULL,
  matter_code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  case_number TEXT,
  cnr_number TEXT,
  forum TEXT,
  jurisdiction TEXT,
  category TEXT,
  stage TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','closed','archived')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE matter_clients (
  matter_id TEXT NOT NULL REFERENCES matters(id),
  client_id TEXT NOT NULL REFERENCES clients(id),
  PRIMARY KEY (matter_id,client_id)
);

CREATE TABLE matter_assignments (
  matter_id TEXT NOT NULL REFERENCES matters(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  PRIMARY KEY (matter_id,user_id)
);

CREATE TABLE hearings (
  id TEXT PRIMARY KEY NOT NULL,
  matter_id TEXT NOT NULL REFERENCES matters(id),
  hearing_date TEXT NOT NULL,
  purpose TEXT,
  internal_notes TEXT,
  client_summary TEXT,
  published_at TEXT,
  published_by TEXT REFERENCES users(id),
  CHECK ((published_at IS NULL AND published_by IS NULL) OR
         (published_at IS NOT NULL AND published_by IS NOT NULL AND client_summary IS NOT NULL))
);

CREATE TABLE audit_events (
  id TEXT PRIMARY KEY NOT NULL,
  actor_id TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_memberships_user ON client_memberships(user_id,status);
CREATE INDEX idx_matter_clients_client ON matter_clients(client_id);
CREATE INDEX idx_matter_assignments_user ON matter_assignments(user_id);
CREATE INDEX idx_hearings_matter_date ON hearings(matter_id,hearing_date);
CREATE INDEX idx_audit_resource ON audit_events(resource_type,resource_id,created_at);
