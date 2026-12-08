-- P04.2B: storage only, no fees seeded and no financial postings.
-- Association and active/current eligibility are checked by the future engine,
-- not a permanent FK to a mutable matter_clients association.
CREATE TABLE fee_arrangements (
  id TEXT PRIMARY KEY NOT NULL CHECK(typeof(id)='text' AND length(trim(id)) BETWEEN 1 AND 128 AND length(id)<=128),
  client_id TEXT NOT NULL REFERENCES clients(id),
  matter_id TEXT REFERENCES matters(id),
  UNIQUE(id,client_id)
);
CREATE INDEX idx_fee_arrangement_client ON fee_arrangements(client_id,id);
CREATE INDEX idx_fee_arrangement_matter ON fee_arrangements(matter_id,id);

CREATE TABLE fee_arrangement_versions (
  audit_id TEXT PRIMARY KEY NOT NULL,
  arrangement_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  previous_version_id TEXT,
  previous_status TEXT NOT NULL DEFAULT 'active' CHECK(previous_status='active'),
  audit_action TEXT NOT NULL CHECK(audit_action IN ('billing.fee.create','billing.fee.revise','billing.fee.end')),
  resource_type TEXT NOT NULL DEFAULT 'fee-arrangement' CHECK(resource_type='fee-arrangement'),
  status TEXT NOT NULL CHECK(status IN ('active','ended')),
  billing_profile_version_id TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR' CHECK(currency='INR'),
  agreed_on TEXT NOT NULL CHECK((typeof(agreed_on)='text' AND agreed_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND agreed_on BETWEEN '1900-01-01' AND '9998-12-31' AND date(agreed_on,'+0 days') IS agreed_on)),
  effective_start_on TEXT NOT NULL CHECK((typeof(effective_start_on)='text' AND effective_start_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND effective_start_on BETWEEN '1900-01-01' AND '9998-12-31' AND date(effective_start_on,'+0 days') IS effective_start_on)),
  effective_end_on TEXT CHECK(effective_end_on IS NULL OR ((typeof(effective_end_on)='text' AND effective_end_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND effective_end_on BETWEEN '1900-01-01' AND '9998-12-31' AND date(effective_end_on,'+0 days') IS effective_end_on) AND effective_end_on>=effective_start_on)),
  scope TEXT NOT NULL CHECK(typeof(scope)='text' AND length(trim(scope)) BETWEEN 1 AND 2000 AND length(scope)<=2000),
  agreement_basis TEXT NOT NULL CHECK(typeof(agreement_basis)='text' AND length(trim(agreement_basis)) BETWEEN 1 AND 1000 AND length(agreement_basis)<=1000),
  reason TEXT CHECK(reason IS NULL OR (typeof(reason)='text' AND length(trim(reason)) BETWEEN 1 AND 500 AND length(reason)<=500)),
  schedule_principal_paise INTEGER CHECK(schedule_principal_paise IS NULL OR (typeof(schedule_principal_paise)='integer' AND schedule_principal_paise BETWEEN 1 AND 9007199254740991)),
  UNIQUE(arrangement_id,audit_id),
  UNIQUE(arrangement_id,audit_id,status),
  UNIQUE(arrangement_id,previous_version_id),
  FOREIGN KEY(arrangement_id,client_id) REFERENCES fee_arrangements(id,client_id),
  FOREIGN KEY(client_id,billing_profile_version_id) REFERENCES billing_profile_versions(client_id,audit_id),
  FOREIGN KEY(arrangement_id,previous_version_id,previous_status) REFERENCES fee_arrangement_versions(arrangement_id,audit_id,status),
  FOREIGN KEY(audit_id,audit_action,resource_type,arrangement_id) REFERENCES audit_events(id,action,resource_type,resource_id),
  CHECK(previous_version_id IS NULL OR previous_version_id<>audit_id),
  CHECK((audit_action='billing.fee.create' AND previous_version_id IS NULL AND status='active' AND reason IS NULL)
    OR (audit_action='billing.fee.revise' AND previous_version_id IS NOT NULL AND status='active' AND reason IS NOT NULL)
    OR (audit_action='billing.fee.end' AND previous_version_id IS NOT NULL AND status='ended' AND reason IS NOT NULL AND effective_end_on IS NOT NULL))
);
CREATE UNIQUE INDEX idx_fee_arrangement_root ON fee_arrangement_versions(arrangement_id) WHERE previous_version_id IS NULL;

CREATE TABLE fee_arrangement_current (
  arrangement_id TEXT PRIMARY KEY NOT NULL REFERENCES fee_arrangements(id),
  version_id TEXT NOT NULL UNIQUE,
  FOREIGN KEY(arrangement_id,version_id) REFERENCES fee_arrangement_versions(arrangement_id,audit_id)
);

CREATE TABLE fee_arrangement_components (
  version_id TEXT NOT NULL REFERENCES fee_arrangement_versions(audit_id),
  ordinal INTEGER NOT NULL CHECK(typeof(ordinal)='integer' AND ordinal BETWEEN 1 AND 50),
  basis TEXT NOT NULL CHECK(basis IN ('fixed','appearance','stage','retainer_monthly','hourly','consultation_fixed','consultation_rate')),
  label TEXT NOT NULL CHECK(typeof(label)='text' AND length(trim(label)) BETWEEN 1 AND 200 AND length(label)<=200),
  amount_paise INTEGER NOT NULL CHECK(typeof(amount_paise)='integer' AND amount_paise BETWEEN 1 AND 9007199254740991),
  PRIMARY KEY(version_id,ordinal)
);

CREATE TABLE fee_arrangement_instalments (
  version_id TEXT NOT NULL REFERENCES fee_arrangement_versions(audit_id),
  ordinal INTEGER NOT NULL CHECK(typeof(ordinal)='integer' AND ordinal BETWEEN 1 AND 60),
  due_on TEXT NOT NULL CHECK((typeof(due_on)='text' AND due_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND due_on BETWEEN '1900-01-01' AND '9998-12-31' AND date(due_on,'+0 days') IS due_on)),
  amount_paise INTEGER NOT NULL CHECK(typeof(amount_paise)='integer' AND amount_paise BETWEEN 1 AND 9007199254740991),
  PRIMARY KEY(version_id,ordinal)
);
-- Cross-row schedule equality, contiguous ordinals, compatible component
-- bases, completeness, current-pointer advancement and authorization
-- are transaction-time engine invariants, not established by these FKs.
