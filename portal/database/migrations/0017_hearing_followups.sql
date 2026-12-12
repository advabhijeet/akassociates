-- HW-02B.1: additive, inactive schema for subsequent hearing actions.
-- No backfill, no change to existing status/disposition or publication fields.
-- Current state is source-specific, and its revision is independent of
-- hearings.revision (which also changes on publication).
CREATE UNIQUE INDEX idx_hearings_id_matter ON hearings(id,matter_id);

CREATE TABLE hearing_followup_history (
  audit_id TEXT PRIMARY KEY NOT NULL,
  source_hearing_id TEXT NOT NULL,
  matter_id TEXT NOT NULL,
  previous_revision_audit_id TEXT,
  audit_action TEXT NOT NULL CHECK(audit_action IN (
    'hearing.followup.update','hearing.followup.enrich',
    'hearing.followup.resolve','hearing.followup.correct',
    'hearing.followup.successor-revision')),
  resource_type TEXT NOT NULL DEFAULT 'hearing' CHECK(resource_type='hearing'),
  previous_snapshot TEXT CHECK(previous_snapshot IS NULL OR
    (typeof(previous_snapshot)='text' AND json_valid(previous_snapshot) AND json_type(previous_snapshot)='object')),
  resulting_snapshot TEXT NOT NULL CHECK(typeof(resulting_snapshot)='text' AND
    json_valid(resulting_snapshot) AND json_type(resulting_snapshot)='object'),
  actor_email TEXT NOT NULL CHECK(typeof(actor_email)='text' AND length(trim(actor_email)) BETWEEN 1 AND 320 AND length(actor_email)<=320),
  actor_name TEXT CHECK(actor_name IS NULL OR (typeof(actor_name)='text' AND length(actor_name)<=200)),
  reason TEXT CHECK(reason IS NULL OR (typeof(reason)='text' AND length(trim(reason)) BETWEEN 1 AND 500 AND length(reason)<=500)),
  UNIQUE(source_hearing_id,matter_id,audit_id),
  UNIQUE(source_hearing_id,matter_id,previous_revision_audit_id),
  FOREIGN KEY(source_hearing_id,matter_id) REFERENCES hearings(id,matter_id),
  FOREIGN KEY(source_hearing_id,matter_id,previous_revision_audit_id)
    REFERENCES hearing_followup_history(source_hearing_id,matter_id,audit_id),
  FOREIGN KEY(audit_id,audit_action,resource_type,source_hearing_id)
    REFERENCES audit_events(id,action,resource_type,resource_id),
  CHECK(previous_revision_audit_id IS NULL OR previous_revision_audit_id<>audit_id),
  CHECK((previous_revision_audit_id IS NULL AND previous_snapshot IS NULL AND
    (audit_action='hearing.followup.update' OR (audit_action='hearing.followup.enrich' AND reason IS NOT NULL)))
    OR (previous_revision_audit_id IS NOT NULL AND previous_snapshot IS NOT NULL AND reason IS NOT NULL AND
      audit_action IN ('hearing.followup.resolve','hearing.followup.correct','hearing.followup.successor-revision')))
);
CREATE UNIQUE INDEX idx_hearing_followup_root ON hearing_followup_history(source_hearing_id)
  WHERE previous_revision_audit_id IS NULL;

CREATE TABLE hearing_followups (
  source_hearing_id TEXT PRIMARY KEY NOT NULL,
  matter_id TEXT NOT NULL,
  revision_audit_id TEXT NOT NULL UNIQUE,
  reason_code TEXT CHECK(reason_code IS NULL OR reason_code IN (
    'court_not_sitting','presiding_officer_unavailable','bench_not_constituted',
    'cause_list_cancelled','administrative','other',
    'our_request','opposing_request','joint_request','court_direction','not_called')),
  next_kind TEXT NOT NULL CHECK(next_kind IN ('date_fixed','date_awaited','order_awaited','disposed')),
  successor_hearing_id TEXT,
  next_note TEXT CHECK(next_note IS NULL OR (typeof(next_note)='text' AND length(trim(next_note)) BETWEEN 1 AND 500 AND length(next_note)<=500)),
  same_day_confirmed INTEGER NOT NULL DEFAULT 0 CHECK(typeof(same_day_confirmed)='integer' AND same_day_confirmed IN (0,1)),
  earlier_date_reason TEXT CHECK(earlier_date_reason IS NULL OR (typeof(earlier_date_reason)='text' AND length(trim(earlier_date_reason)) BETWEEN 1 AND 500 AND length(earlier_date_reason)<=500)),
  FOREIGN KEY(source_hearing_id,matter_id) REFERENCES hearings(id,matter_id),
  FOREIGN KEY(successor_hearing_id,matter_id) REFERENCES hearings(id,matter_id),
  FOREIGN KEY(source_hearing_id,matter_id,revision_audit_id)
    REFERENCES hearing_followup_history(source_hearing_id,matter_id,audit_id),
  CHECK(successor_hearing_id IS NULL OR successor_hearing_id<>source_hearing_id),
  CHECK((next_kind='date_fixed' AND successor_hearing_id IS NOT NULL)
    OR (next_kind IN ('date_awaited','disposed') AND successor_hearing_id IS NULL)
    OR next_kind='order_awaited'),
  CHECK(successor_hearing_id IS NOT NULL OR (same_day_confirmed=0 AND earlier_date_reason IS NULL)),
  CHECK(same_day_confirmed=0 OR earlier_date_reason IS NULL)
);
CREATE UNIQUE INDEX idx_hearing_followup_successor ON hearing_followups(successor_hearing_id)
  WHERE successor_hearing_id IS NOT NULL;
CREATE INDEX idx_hearing_followup_matter_kind ON hearing_followups(matter_id,next_kind,source_hearing_id);

-- Cross-row invariants are enforced by the future canonical service in its
-- guarded transaction: eligible disposition/reason, chronology/confirmation,
-- acyclic graph, current pointer at chain tip, snapshot equality, append-only
-- history, scoped access, audit actor, and atomic publication invalidation.
-- The schema is inert until that service and compatible UI are activated.
