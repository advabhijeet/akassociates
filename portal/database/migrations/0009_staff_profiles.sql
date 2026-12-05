-- Additive staff profile fields. No identity, role or status changes to existing users.
ALTER TABLE users ADD COLUMN display_name TEXT;
ALTER TABLE users ADD COLUMN staff_revision TEXT NOT NULL DEFAULT 'initial';
CREATE TABLE staff_profile_history (
  audit_id TEXT PRIMARY KEY NOT NULL REFERENCES audit_events(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  previous_name TEXT,
  resulting_name TEXT,
  previous_role TEXT NOT NULL CHECK (previous_role IN ('owner','associate','accounts')),
  resulting_role TEXT NOT NULL CHECK (resulting_role IN ('owner','associate','accounts')),
  previous_status TEXT NOT NULL CHECK (previous_status IN ('invited','active','suspended')),
  resulting_status TEXT NOT NULL CHECK (resulting_status IN ('invited','active','suspended')),
  target_email TEXT NOT NULL,
  actor_email TEXT NOT NULL,
  reason TEXT
);
CREATE INDEX idx_staff_history_user ON staff_profile_history(user_id,audit_id);
CREATE INDEX idx_users_staff_directory ON users(role,status,display_name,email);
