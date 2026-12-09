-- P04.1B: additive billing profile identity and revision chain.
-- No seed data, tax calculation, invoice numbering or new route.
-- Match audit event identity, action and resource with a composite FK.
CREATE UNIQUE INDEX idx_audit_billing_resource
  ON audit_events(id,action,resource_type,resource_id);

CREATE TABLE billing_profile_versions (
  audit_id TEXT PRIMARY KEY NOT NULL,
  client_id TEXT NOT NULL REFERENCES clients(id),
  previous_version_id TEXT,
  audit_action TEXT NOT NULL CHECK(audit_action IN ('billing.profile.create','billing.profile.revise')),
  resource_type TEXT NOT NULL DEFAULT 'billing-profile' CHECK(resource_type='billing-profile'),
  billing_name TEXT NOT NULL CHECK(typeof(billing_name)='text' AND length(trim(billing_name)) BETWEEN 1 AND 200 AND length(billing_name)<=200),
  billing_address TEXT CHECK(billing_address IS NULL OR (typeof(billing_address)='text' AND length(trim(billing_address)) BETWEEN 1 AND 2000 AND length(billing_address)<=2000)),
  reason TEXT CHECK(reason IS NULL OR (typeof(reason)='text' AND length(trim(reason)) BETWEEN 1 AND 500 AND length(reason)<=500)),
  UNIQUE(client_id,audit_id),
  UNIQUE(client_id,previous_version_id),
  FOREIGN KEY(client_id,previous_version_id) REFERENCES billing_profile_versions(client_id,audit_id),
  FOREIGN KEY(audit_id,audit_action,resource_type,client_id) REFERENCES audit_events(id,action,resource_type,resource_id),
  CHECK(previous_version_id IS NULL OR previous_version_id<>audit_id),
  CHECK((previous_version_id IS NULL AND audit_action='billing.profile.create' AND reason IS NULL)
    OR (previous_version_id IS NOT NULL AND audit_action='billing.profile.revise' AND reason IS NOT NULL))
);
CREATE UNIQUE INDEX idx_billing_profile_root
  ON billing_profile_versions(client_id) WHERE previous_version_id IS NULL;

CREATE TABLE billing_profiles (
  client_id TEXT PRIMARY KEY NOT NULL REFERENCES clients(id),
  version_id TEXT NOT NULL UNIQUE,
  FOREIGN KEY(client_id,version_id) REFERENCES billing_profile_versions(client_id,audit_id)
);
