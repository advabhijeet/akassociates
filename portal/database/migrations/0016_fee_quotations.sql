-- P04.2E.1: optional quotation records. No invoice sequence, delivery,
-- automatic acceptance, tax or financial posting. Audit key from 0014.
CREATE TABLE fee_quotations (
  id TEXT PRIMARY KEY NOT NULL CHECK(typeof(id)='text' AND length(trim(id)) BETWEEN 1 AND 128 AND length(id)<=128),
  client_id TEXT NOT NULL REFERENCES clients(id),
  matter_id TEXT REFERENCES matters(id),
  UNIQUE(id,client_id)
);
CREATE INDEX idx_fee_quotation_client ON fee_quotations(client_id,id);
CREATE INDEX idx_fee_quotation_matter ON fee_quotations(matter_id,id);

CREATE TABLE fee_quotation_versions (
  audit_id TEXT PRIMARY KEY NOT NULL,
  quotation_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  previous_version_id TEXT,
  previous_status TEXT CHECK(previous_status IN ('draft','approved')),
  audit_action TEXT NOT NULL CHECK(audit_action IN ('billing.quote.create','billing.quote.revise','billing.quote.reopen','billing.quote.approve','billing.quote.withdraw')),
  resource_type TEXT NOT NULL DEFAULT 'fee-quotation' CHECK(resource_type='fee-quotation'),
  status TEXT NOT NULL CHECK(status IN ('draft','approved','withdrawn')),
  billing_profile_version_id TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR' CHECK(currency='INR'),
  proposed_on TEXT NOT NULL CHECK((typeof(proposed_on)='text' AND proposed_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND proposed_on BETWEEN '1900-01-01' AND '9998-12-31' AND date(proposed_on,'+0 days') IS proposed_on)),
  valid_until TEXT CHECK(valid_until IS NULL OR ((typeof(valid_until)='text' AND valid_until GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND valid_until BETWEEN '1900-01-01' AND '9998-12-31' AND date(valid_until,'+0 days') IS valid_until) AND valid_until>=proposed_on)),
  scope TEXT NOT NULL CHECK(typeof(scope)='text' AND length(trim(scope)) BETWEEN 1 AND 2000 AND length(scope)<=2000),
  payment_terms TEXT CHECK(payment_terms IS NULL OR (typeof(payment_terms)='text' AND length(trim(payment_terms)) BETWEEN 1 AND 1000 AND length(payment_terms)<=1000)),
  reason TEXT CHECK(reason IS NULL OR (typeof(reason)='text' AND length(trim(reason)) BETWEEN 1 AND 500 AND length(reason)<=500)),
  schedule_principal_paise INTEGER CHECK(schedule_principal_paise IS NULL OR (typeof(schedule_principal_paise)='integer' AND schedule_principal_paise BETWEEN 1 AND 9007199254740991)),
  UNIQUE(quotation_id,audit_id),
  UNIQUE(quotation_id,audit_id,status),
  UNIQUE(quotation_id,previous_version_id),
  FOREIGN KEY(quotation_id,client_id) REFERENCES fee_quotations(id,client_id),
  FOREIGN KEY(client_id,billing_profile_version_id) REFERENCES billing_profile_versions(client_id,audit_id),
  FOREIGN KEY(quotation_id,previous_version_id,previous_status) REFERENCES fee_quotation_versions(quotation_id,audit_id,status),
  FOREIGN KEY(audit_id,audit_action,resource_type,quotation_id) REFERENCES audit_events(id,action,resource_type,resource_id),
  CHECK((previous_version_id IS NULL AND previous_status IS NULL) OR
    (previous_version_id IS NOT NULL AND previous_status IS NOT NULL AND previous_version_id<>audit_id)),
  CHECK((audit_action='billing.quote.create' AND previous_version_id IS NULL AND status='draft' AND reason IS NULL)
    OR (audit_action='billing.quote.revise' AND previous_status='draft' AND status='draft' AND reason IS NOT NULL)
    OR (audit_action='billing.quote.reopen' AND previous_status='approved' AND status='draft' AND reason IS NOT NULL)
    OR (audit_action='billing.quote.approve' AND previous_status='draft' AND status='approved' AND reason IS NULL)
    OR (audit_action='billing.quote.withdraw' AND previous_status IN ('draft','approved') AND status='withdrawn' AND reason IS NOT NULL))
);
CREATE UNIQUE INDEX idx_fee_quotation_root ON fee_quotation_versions(quotation_id) WHERE previous_version_id IS NULL;

-- Latest recorded version and currently approved proposal are distinct.
-- During a replacement draft, prior approval is retained until new Owner
-- approval explicitly supersedes it or the whole quotation is withdrawn.
CREATE TABLE fee_quotation_current (
  quotation_id TEXT PRIMARY KEY NOT NULL REFERENCES fee_quotations(id),
  version_id TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK(status IN ('draft','approved','withdrawn')),
  approved_version_id TEXT UNIQUE,
  approved_status TEXT NOT NULL DEFAULT 'approved' CHECK(approved_status='approved'),
  FOREIGN KEY(quotation_id,version_id,status) REFERENCES fee_quotation_versions(quotation_id,audit_id,status),
  FOREIGN KEY(quotation_id,approved_version_id,approved_status) REFERENCES fee_quotation_versions(quotation_id,audit_id,status),
  CHECK((status='approved' AND approved_version_id IS NOT NULL AND approved_version_id=version_id)
    OR status='draft'
    OR (status='withdrawn' AND approved_version_id IS NULL))
);

CREATE TABLE fee_quotation_components (
  version_id TEXT NOT NULL REFERENCES fee_quotation_versions(audit_id),
  ordinal INTEGER NOT NULL CHECK(typeof(ordinal)='integer' AND ordinal BETWEEN 1 AND 50),
  basis TEXT NOT NULL CHECK(basis IN ('fixed','appearance','stage','retainer_monthly','hourly','consultation_fixed','consultation_rate')),
  label TEXT NOT NULL CHECK(typeof(label)='text' AND length(trim(label)) BETWEEN 1 AND 200 AND length(label)<=200),
  amount_paise INTEGER NOT NULL CHECK(typeof(amount_paise)='integer' AND amount_paise BETWEEN 1 AND 9007199254740991),
  PRIMARY KEY(version_id,ordinal)
);

CREATE TABLE fee_quotation_instalments (
  version_id TEXT NOT NULL REFERENCES fee_quotation_versions(audit_id),
  ordinal INTEGER NOT NULL CHECK(typeof(ordinal)='integer' AND ordinal BETWEEN 1 AND 60),
  due_on TEXT NOT NULL CHECK((typeof(due_on)='text' AND due_on GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND due_on BETWEEN '1900-01-01' AND '9998-12-31' AND date(due_on,'+0 days') IS due_on)),
  amount_paise INTEGER NOT NULL CHECK(typeof(amount_paise)='integer' AND amount_paise BETWEEN 1 AND 9007199254740991),
  PRIMARY KEY(version_id,ordinal)
);
-- Engine must enforce role, current profile/association, validity,
-- aggregate schedule, exact snapshot copy at approval/withdrawal,
-- prior-approved pointer continuity/supersession, atomic completeness,
-- immutability and replay protection. No quote-to-fee automatic link.
