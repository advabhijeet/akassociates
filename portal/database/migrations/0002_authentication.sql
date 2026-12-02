-- Staging authentication: no credentials, users or enrolments are seeded.
CREATE TABLE auth_attempts (
  state_hash TEXT PRIMARY KEY NOT NULL,
  browser_hash TEXT NOT NULL,
  nonce TEXT NOT NULL,
  verifier TEXT NOT NULL,
  area TEXT NOT NULL CHECK (area IN ('office','client')),
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_auth_attempt_expiry ON auth_attempts(expires_at);

CREATE TABLE portal_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner','associate','accounts','client')),
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_portal_session_expiry ON portal_sessions(expires_at);
CREATE INDEX idx_portal_session_user ON portal_sessions(user_id);

-- Explicitly provisioned by an administrator after independent identity verification.
-- Never link staff to Access identities by email alone or by self-registration.
CREATE TABLE staff_access_identities (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id),
  issuer TEXT NOT NULL,
  subject TEXT NOT NULL,
  UNIQUE (issuer,subject)
);
