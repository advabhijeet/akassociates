-- Local onboarding requests are not credentials and cannot authorize a login.
CREATE TABLE staff_onboarding (
  id TEXT PRIMARY KEY NOT NULL,
  display_name TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('associate','accounts')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','cancelled','linked')),
  revision TEXT NOT NULL,
  user_id TEXT UNIQUE REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((status='linked' AND user_id IS NOT NULL) OR (status<>'linked' AND user_id IS NULL))
);
CREATE UNIQUE INDEX idx_staff_onboarding_pending_email ON staff_onboarding(email) WHERE status='pending';
CREATE INDEX idx_staff_onboarding_status ON staff_onboarding(status,created_at,id);
CREATE TABLE staff_onboarding_history (
  audit_id TEXT PRIMARY KEY NOT NULL REFERENCES audit_events(id),
  onboarding_id TEXT NOT NULL REFERENCES staff_onboarding(id),
  action TEXT NOT NULL CHECK (action IN ('request','cancel','link')),
  user_id TEXT REFERENCES users(id),
  reason TEXT,
  actor_email TEXT NOT NULL,
  CHECK ((action='link' AND user_id IS NOT NULL) OR (action<>'link' AND user_id IS NULL))
);
CREATE INDEX idx_staff_onboarding_history_request ON staff_onboarding_history(onboarding_id,audit_id);
