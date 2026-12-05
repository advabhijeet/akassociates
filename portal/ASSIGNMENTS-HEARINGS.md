# P03D — Staff assignments and hearing management

Base: accepted P03C merge a70a263. All three post-merge CI workflows passed.
Staging synthetic data only; no production activation.

P03D.1 backend and migration 0006 passed 49/49 tests and actual local D1 at 03857f0. Owner assignment/history interface passed 50/50 tests and actual local D1 at 059647b. P03D.2 associate detail passed 52/52 tests and actual local D1 at 8473ebd. P03D.3 hearing lifecycle backend passed 56/56 tests and actual local D1 after correcting a duplicate test variable on 49cd8f6. Hearing forms and scoped directory passed 58/58 tests and actual local D1 at 6be4490. P03D.4 publication backend and client-safe projection passed 62/62 tests and actual local D1 on b2932e5. Owner and client interfaces and HTTP routes passed 64/64 tests and actual local D1 on 0a91bde. Owner approved the P03D.5–P03D.9 extension; staff profile backend passed 69/69 tests and actual D1 on 1896c3b; Owner staff interface passed 71/71 tests and actual D1 at 8e84d1e; onboarding queue and reconciliation passed 73/73 tests and actual D1 on 10e2902; P03D.6 associate directory and historical reads passed CI on eb392f4 after two legacy closed-matter assertion corrections; delegated editing integrated, latest CI pending.

## Increments

1. Owner-only staff assignment/revocation. Reuse matter_assignments as the
   effective access relationship; retain immutable assignment history in an
   additive table linked to the existing audit event. Assign only active
   associates with an existing staff Access identity to active matters.
   Explicit revocation allowed on any matter status, including suspended
   associates; matter closure itself does not remove assignments. No account
   provisioning, role change or client membership creation.
2. Associate read-only matter detail restricted to current active assigned
   matters, checked in SQL on every request. Never render owner mutation
   forms, unassigned matters or unrelated clients. Owner remains firm-wide.
3. Hearing scheduling/history: civil dates in IST, bounded purpose and
   private notes; explicit revision/concurrency and cancellation design,
   no hard delete, no implicit case-stage change. Owner writes initially;
   review associate scheduling authority separately.
4. Client-facing summaries: distinct internal notes and approved summary,
   explicit owner publication/withdrawal, current membership and publication
   checks on every read. No implicit sharing or notification. Edits to
   published material require reviewed version/approval policy.

## P03D.1 transaction contract

Use the existing matter revision to invalidate stale forms across assignment,
metadata and lifecycle actions. Dedicated action/object/revision/target-bound
session token, exact Origin, bounded body, server-derived identity and fresh
database owner/session/Access recheck. The active assignment link, one audit
event and immutable target-specific history row must commit or roll back
together. An audit event identifies the matter and actor; history identifies
the assigned associate and assign/revoke action. Only the effective link
may be removed on explicit revocation; the history is never deleted by UI.
Pre-existing links, if any, remain valid and are not falsely backdated.
Do not expand access by using an email as an identity key.

## Gates

Test wrong roles, unassigned access, suspended/changed role targets,
duplicate/replay, stale forms, wrong target token, session revocation,
transaction rollback, closure/reopening and existing P03C regression.
Actual local D1 acceptance, local migration/dry run, backed-up remote
migration and synthetic live checks required before staging merge.
Non-owner live identity provisioning, MFA, full Access logout, provider
request-body logging, browser form history, production recovery and
privacy acceptance remain open. P03C live closed/archived filters and
multi-page picker deferred; automated coverage passed. No real data.


## P03D.1 owner interface

- Owner matter detail has current links, eligible active mapped associates,
  and history, each independently paginated at 25 rows. Use current staff
  email as the visible label (not as identity key); historical actor/target
  labels reflect current email, not a snapshot of email at the event.
- Target-bound individual POST forms; only assign on active matters, revoke
  on all statuses. Older owner/non-associate links remain visible for
  cleanup, not eligible for new assignment. No new account creation.
- New transaction integrity sentinel aborts the whole batch if a history
  insertion is silently ignored. Regression tests cover ignored inserts
  in SQLite and actual local D1. Authenticated HTTP test checks eligibility,
  stale lifecycle forms, origin/identity, history and associate denial.
- Pagination uses only opaque matter ID and numeric page parameters.
  History is ordered by UTC timestamp and opaque event ID, not a definitive
  sub-second causal sequence. No assignment/search data in request URLs.
- Owner-only staff labels are not exposed to other roles. No remote changes.


## P03D.2 scoped associate detail

- Active assigned matter list links to the existing matter detail URL.
  A separate associate renderer loads only metadata and active linked
  client summaries, with independent SQL scope on every detail query
  and a final scope check before rendering. Missing, closed, archived
  and unassigned records return the same 404 response. Accounts/client
  roles remain denied. Existing auth/session/Access checks run first.
- No owner mutation forms/tokens, staff identities, assignment history,
  private hearing notes or owner client-detail links. CSP form-action
  none, no-referrer and no-store. Linked clients paginated at 25 rows.
- Added two HTTP integration tests including actual owner assignment
  and revocation against an unchanged associate session, direct URL
  guesses, closed/archived records, HTML escaping, malformed pagination,
  wrong Access identity and restricted client metadata.
- Associate list retains existing first-25 limit; no expansion of list
  search or staff provisioning in this increment. Revocation blocks
  subsequent requests, not data already viewed. Live non-owner testing
  awaits synthetic staff provisioning and reviewed Access configuration.
- All three CI workflows passed on 8473ebd. No remote migration/deployment.


## P03D.3 hearing lifecycle engine

- Additive 0007 migration adds scheduled/completed/cancelled status,
  revision and cancellation reason to hearings; adds date/status history
  linked to audit events. Existing rows and publication fields preserved.
  Legacy rows default to scheduled, not inferred completed from past dates;
  reconcile these explicitly before production. No invented backdated history.
- Owner-only create, edit/reschedule, complete and cancel. Active parent
  matter required. Past dates permitted for recording historical hearings;
  dates restricted to real calendar dates from 1900 through 2099. Complete
  only on/after hearing date in IST. Edit only scheduled hearings. Completed
  and cancelled records terminal in this increment; correction policy
  deferred. Cancellation requires a reason. No permanent deletion.
- Optional purpose up to 200 characters, internal notes up to 2,000 and
  cancellation reason up to 500, subject to 16 KiB encoded body limit.
  Newlines supported in notes, control characters rejected. No notes copied
  to audit/history; history retains previous/resulting date and status,
  not full revisions of free text. No automatic case-stage changes.
- Dedicated 15-minute session/action/object/revision token; creation
  bound to current matter revision, other writes to hearing revision.
  Exact Origin and fresh transactional owner/session/Access guard.
  Hearing update, audit and history atomic, with integrity sentinel
  for silently ignored history writes. Published hearings cannot be
  modified by these actions. No client-summary or publication writes.
- Four engine tests and actual local D1 smoke extension for schema
  upgrade, legacy publication preservation, concurrent edits, replay,
  date history and rollback. All three workflows passed on 49cd8f6 after
  a test-only duplicate variable correction. No remote changes.


## P03D.3 hearing workspace integration

- Owner schedules from an active matter, opens hearing detail and edits
  or reschedules a scheduled unpublished hearing, records completion on
  or after its IST date, or cancels with required reason. Completed,
  cancelled, published and inactive-matter hearing lifecycle forms are
  suppressed. Explicit POST routes, same-origin form policy.
- Global and per-matter hearing directories have link-based filters:
  next seven days (default), all upcoming, past scheduled, completed,
  cancelled, all; 25 records per page. Next-seven-day dashboard counts
  and rows include only scheduled hearings on active matters.
- Owner hearing detail shows internal notes and cancellation reason,
  date/status audit history, and current publication state. List and
  dashboard omit private notes. Associates get assigned active matter
  hearing details (date, purpose, status) only, no internal notes,
  cancellation reasons, client drafts, audit history or forms. Scope
  applied in SQL, denied/missing records share 404. Account/client
  roles denied. No client-facing publication changes.
- Two HTTP tests cover actual generated forms, lifecycle, dashboard
  exclusion, filters and direct URL authorization. Latest CI pending.
  No production or remote changes. Correcting terminal records,
  full free-text history, and publication/withdrawal are deferred.


## P03D.4 approved hearing publication

- Migration 0008 adds immutable publication snapshots, explicit approved
  client-account audience links and withdrawal history. The existing
  hearing revision identifies the current published snapshot; lifecycle
  changes are blocked while published. Legacy publications without a
  reviewed audience are not exposed to clients and may be withdrawn
  for review without inventing a historical audience.
- Owner must supply a nonempty separate client summary (max 2,000
  characters), explicitly approve, and select 1–10 distinct active
  linked client accounts. All checked inside the transaction. Initially
  publication is allowed only on active matters. No automatic publication,
  copied notes, notifications or client membership changes.
- Withdrawal requires a reason (max 500 characters), allowed even on
  closed/archived matters. Clears publication flags, retains prior text
  internally and preserves the immutable approved snapshot and its
  audience. Republishing requires fresh approval and a new version.
  The old approval cannot be reused. No permanent deletion.
- Client projection includes only opaque hearing ID, matter code, approved
  date/status/summary snapshot and publication timestamp; no internal
  purpose, title, notes, cancellation reason, staff or other clients.
  Every read checks the approved audience, current matter association,
  active client account, active membership and active client user.
  Active parent matters only; closing hides updates, reopening restores
  access to still-published approved versions. Withdrawal removes access
  on subsequent requests even after reopening. Already viewed copies
  cannot be recalled. A newly linked client does not automatically gain
  access; representatives later granted active membership in an approved
  client account can see its still-published summaries.
- Dedicated publication HMAC domain and current owner/session/Access guard,
  optimistic revision, exact Origin and 16 KiB encoded form limit. Atomic
  hearing flags, audit, snapshot, audience and withdrawal history; integrity
  sentinel forces rollback if a history or audience insert is ignored.
- Four engine/projection tests plus actual local D1 acceptance extension
  passed on b2932e5; all three workflows successful, zero vulnerabilities.
  No remote migrations, deployment or real data.


## P03D.4 publication interface

- Owner hearing detail includes a separate blank client-facing summary,
  explicit unchecked account selection and required approval of summary,
  date, status and audience. A current published update shows the approved
  snapshot and intended accounts. Withdrawal requires a reason. Publication
  history retains prior versions and audiences, paginated at 25 events.
  Legacy publication remains hidden from clients and can be withdrawn.
- Owner-only POST /office/hearings/publish and /withdraw; standard session,
  Access identity and same-origin form rules. Client read-only workspace
  at /client and /client/hearings, detail at /client/hearings/detail.
  Corresponding /api/client/hearings and /detail return allowlisted JSON.
  Existing /api/client/session contract unchanged. Client page uses
  escaped HTML, hash-only CSS, no-store, no-referrer, noindex and no forms.
- Two additional authenticated integration tests cover actual generated
  forms, selected versus unselected accounts, legacy records, withdrawal,
  republication, revocation, client HTML/API and unauthorized roles.
  Expected 64 tests; exact-head CI pending. No remote deployment.
- Review register: P03D-REVIEW.md. Per Owner direction, revisit design
  limitations after all P03D items are implemented, before acceptance.


## P03D.5 staff profile and account-state backend

- Migration 0009 adds nullable display_name and optimistic staff_revision
  to users plus immutable audit-linked staff_profile_history snapshots.
  No changes to existing identities, roles, statuses or assignments.
- Owner can rename own profile or non-owner staff; cannot suspend,
  reactivate, rename another owner, promote to Owner or convert clients.
  Suspend active staff; activate invited/suspended staff only with
  existing nonempty verified Auth0 and staff Access identity mappings
  and no client memberships. No identity linking by email.
- Role changes between associate and accounts require suspended status,
  no matter assignments and no client memberships; remain suspended
  pending separate activation. All state/role transitions require
  reasons and delete existing portal sessions in the same transaction.
  Suspension preserves links; reactivation restores eligible assigned
  access after fresh login. Provider sessions and external Access
  policies are not changed.
- Target-bound HMAC, exact Origin, optimistic revision, fresh owner
  session and Access guard, audit and profile history snapshots including
  old/new names, roles/statuses and actor/target emails. Sentinel forces
  rollback on silently ignored history or session deletion.
- Login callback now guards session issuance against identity/account
  revision changes and current client membership within the batch.
  A suspension/reactivation race cannot reissue an old callback session.
- Four staff tests, one login issuance race test, actual local D1
  upgrade/rollback tests added. Expected 69 tests; latest CI pending.
- Staff directory, account management forms, assignment display names,
  pending onboarding/invitation records and independently verified
  external provisioning procedure remain next. No new live staff,
  external invitations, credentials or remote migrations/deployment.


## P03D.5 staff directory and profile interface

- Owner-only /office/staff and /office/staff/detail, private POST
  name/email search with role/status filters and 25-row pagination.
  Staff records exclude clients and never render identity subjects,
  provider credentials or session tokens. Display names are labels,
  not identity keys. Staff profile links appear on Owner assignment lists.
- Profile detail includes assigned matters and audit-linked account
  history, each independently paginated. Name updates, suspension,
  activation and restricted role changes use dedicated existing guarded
  POST actions. No owner-state changes; eligibility and dependencies
  checked in the backend. Suspension invalidates old sessions; activation
  requires fresh login. Provider sessions and Access policies unchanged.
- Two authenticated integration tests added for search/pagination,
  name escaping, assignment links, role denial and session revocation.
  Expected 71 tests, latest CI pending. Staff onboarding/invitation
  records and independently verified provisioning remain next.
- No external identity changes, invitations sent, remote migrations or
  deployment. Existing assignment audit labels remain current emails;
  profile history preserves historical name and email values.


## P03D.5 onboarding workflow

- Migration 0010 adds local pending/cancelled/linked requests and
  immutable audit-linked history. Request is not a credential, does
  not send email or create a user or provider mapping. Unique pending
  email and duplicate-account checks, no Owner/client invitations.
- Owner-only request, cancel and explicit link forms. Reconcile a
  uniquely eligible pre-provisioned invited staff record by exact ID,
  matching requested role, canonical email, configured issuers,
  nonempty immutable subjects, no memberships/assignments/sessions,
  and Owner's independent verification attestation and reference.
  Link does not activate or modify identity records. Dedicated HMAC
  domain, fresh transactional Owner guard, revision/replay protection
  and atomic history. Failed or ignored history writes roll back.
- Staff activation checks onboarding history: pending blocks, cancelled
  without linked exact account blocks. Fresh request can reconcile a
  matching uniquely eligible invited account. Existing legacy staff
  without onboarding history retain existing activation policy.
- Owner queue with status filters and pagination, separate detail,
  cancellation and history; no identity subjects or secrets displayed.
  Operator procedure in STAFF-ONBOARDING.md. No automated external
  provisioning or email delivery, and attestation is not proof of
  provider verification. Live synthetic identity setup and reviewed
  commands remain P03D.9 gates.
- Two authenticated tests and actual local D1 onboarding transaction
  tests added; expected 73 tests, latest CI pending. No remote migration,
  provider changes, invitations sent, or deployment.


## P03D.6 — Associate directories and historical reads

- Shared SQL scope requires current active associate identity mapping
  and assignment. Assigned active and closed matters are readable;
  archived and unrelated matters remain inaccessible. Historical hearing
  details follow the same scope, while upcoming/overdue hearing views
  and dashboard remain restricted to active matters.
- Private POST search of matter title/code/case/CNR/forum and active
  related client name/code, status filters active/closed/all and stable
  25-row pagination. No confidential terms in URLs. Matter directory
  defaults active; client directory defaults all eligible related active
  clients, including those linked solely through a closed matter.
  Dashboard active-client count links to the active filter.
- Client profiles, archived client records, registration, assignment,
  lifecycle writes and Owner-only staff controls remain inaccessible.
  Associate directory forms use same-origin CSP solely for private reads;
  matter and hearing details remain read-only in this increment.
- One new authenticated integration test covers 27-result pagination,
  closed history, archived exclusion, revoked assignment, strict query
  parameters, Origin and no writes. Prior tests updated only for the
  approved expanded read scope. Expected 74 tests; exact-head CI pending.
- Next: restricted assigned-active-matter metadata edits, atomic fresh
  assignment/session checks and audit history. No remote migration,
  provider changes or deployment.


## P03D.6 — Restricted delegated metadata edits

- Assigned active matters only: associates may edit case number, CNR,
  court/forum, jurisdiction and current stage. Existing bounds and
  CNR normalization retained; title, category, matter code, lifecycle,
  associations, assignments and publication remain protected. Closed
  matter details stay read-only. Separate POST route and HMAC domain.
- Migration 0011 adds audit-linked before/after snapshots of these
  five fields for delegated edits, including actor's display name
  and email at event. Owner matter detail shows paginated history.
  Owner's existing edit behavior and its audit records remain unchanged;
  this table is not a retrospective complete metadata history.
- Current active role, session, Access mapping and assignment checked
  inside write transaction; shared matter revision rejects stale forms
  across Owner and associate operations. Mutation, audit and history
  atomic with integrity sentinel. No automatic changes to hearings or
  client publication. CNR remains unverified recorded metadata.
- Two old assertions failed at fc273a2 because the fixtures retained
  an assignment on a closed matter; corrected to approved read policy
  at eb392f4, all three workflows passed. New HTTP and actual D1
  delegated edit coverage added; expected 75 tests, latest CI pending.
- No remote migration, deployment or provider changes. Next P03D.7
  after exact-head CI: enhanced hearing workflows, scoped associate
  writes, shared/private notes, corrections and revision history.


## P03D.7 — Enhanced hearing workflow engine (first increment)

- P03D.6 exact head 1edab8a passed 75/75 tests, all three workflows,
  actual local D1 and deployment boundary, zero vulnerabilities.
- Migration 0012 adds hearing time (IST), courtroom, bench, listing
  type, shared notes, outcome and disposition. Legacy internal_notes
  remain Owner-confidential; no existing private text copied to shared
  notes. Adjournment is a distinct disposition on a completed hearing,
  not a replacement for the original hearing record.
- New enhanced mutation engine supports schedule, revise/reschedule,
  outcome, adjournment, cancellation by Owner or currently assigned
  active associate. Terminal corrections require Owner and reason;
  preserve terminal status/disposition. Active parent matter required.
  Published hearings remain locked pending P03D.8. No automatic next
  date creation or publication changes.
- Dedicated HMAC namespace, exact Origin, current active session,
  immutable Access identity and current assignment transaction guard.
  Associate cannot submit Owner-confidential note fields. Complete
  prior/resulting lifecycle field snapshots, including confidential
  notes, are stored in audit-linked hearing_revision_history; these
  must never be selected into associate/client renderers. Existing
  legacy date/status history preserved without invented old snapshots.
- Shared and Owner-confidential notes up to 6,000 characters each,
  outcome 4,000, encoded request ceiling 64 KiB for enhanced workflow
  only. Combined multibyte fields may reach the encoded cap before
  individual text caps. Other private forms retain 16 KiB.
- Three additional engine tests and actual D1 migration, privacy,
  rollback, assignment and correction coverage. Expected 78 tests;
  exact-head CI pending. Enhanced engine not yet routed. Existing
  owner-only hearing routes remain unchanged until integrated cutover.
- Next: replace legacy HTTP lifecycle forms/routes with enhanced
  workflow, explicit field-level read boundaries, shared-note UI,
  Owner-only revision history and separate next-hearing scheduling
  in the outcome flow. No remote migration/deployment.


## P03D.7 — Enhanced hearing workspace integration

- Exact db5b6f4 passed 78/78 tests, all three workflows, actual D1
  enhanced hearing acceptance and deployment boundary; zero vulnerabilities.
- Enhanced forms replace legacy hearing lifecycle HTTP routes. Old
  Owner POSTs return 409 (refresh the form), other roles denied; old
  GETs return 405. This prevents bypassing the full revision history.
- Owner and currently assigned associates can schedule, revise,
  record as heard, adjourn or cancel unpublished hearings on active
  matters. Assigned closed matters remain read-only. Archived and
  unassigned matter reads remain denied. Associates see shared notes,
  outcome and listing details; old internal notes, cancellation
  reasons, publication text and complete confidential snapshots are
  never rendered to associates. Cancellation reason stays Owner-only
  after submission, preserving legacy confidentiality.
- Owner correction forms for completed/cancelled unpublished records,
  with mandatory reason, preserve terminal status and disposition.
  Confidential before/after history is paginated; legacy date/status
  history retained. No retroactive reconstruction.
- Completed hearing detail includes an inline next-hearing schedule
  form for an active matter, using fresh parent revision and scope.
  No notes or outcomes copied; explicit date entry, separate transaction
  and new hearing record. It is not an atomic outcome-and-next-date
  operation, does not enforce one successor, and does not automatically
  change matter stage. The user must review date and avoid duplicates.
- Hearing directory now includes time and adjournment label. Updated
  authenticated regression tests for enhanced routes, legacy denial,
  shared notes, next hearing and privacy. Expected 78 tests (existing
  HTTP tests extended); exact-head CI pending. No remote migrations,
  deployment, publication changes or real records.
- Next: validate the integrated candidate and address any defects;
  then P03D.8 client drafts, approval/context and publication invalidation.


## P03D.8 — Separate client draft engine (first increment)

- Enhanced hearing interface 50ed094 initially passed 75/78 tests.
  Three Owner hearing detail tests returned 503 due to a missing SELECT
  in the revision history query. Application fix 38ff96f passed all
  three workflows, 78/78 tests, actual local D1 and deployment boundary,
  zero vulnerabilities. No security assertion weakened.
- Migration 0013 adds immutable client-facing draft versions and current
  draft pointers, with actor name/email snapshots, expected hearing and
  matter revisions, explicit proposed case title, optional case number
  and forum, and summary. Adds nullable context columns and optional
  draft-version reference to approved publication snapshots. Existing
  approved publications remain unchanged; no implicit metadata disclosure.
- Owner and currently assigned active associates can save draft versions
  on active matters. Explicit client-safe title and summary required;
  no automatic copy from internal fields, no audience or approval fields,
  no hearing or publication changes. Draft can be prepared while an
  earlier publication remains visible. Draft text limit 4,000 characters;
  encoded draft form ceiling 64 KiB. Drafts are internal legal staff
  records, not client-approved content.
- Dedicated HMAC binds hearing ID and expected hearing/matter/current
  draft revisions. Current role, session, Access mapping and assignment
  guard checked inside write transaction. Audit, immutable version and
  current pointer atomic; stale form, replay, ignored-write rollback.
- Three new tests and actual D1 extension added; expected 81 tests,
  latest CI pending. Draft engine not yet routed. Existing publication
  and client projection behavior unchanged.
- Next: draft forms and review, Owner-only explicit approval of current
  draft/context, snapshot projection (including optional approved time),
  material-change invalidation and closed-matter client history. No
  remote migrations, deployment or notifications.


## P03D.8 — Draft preparation, explicit approval and client context

- Exact dd06298 passed 81/81 tests, all three workflows, actual local D1
  draft acceptance and deployment boundary; zero vulnerabilities.
- Owner and currently assigned associates can prepare and revise
  separate client-facing drafts on active matter hearing details.
  Existing drafts are labelled stale when hearing or matter revisions
  change. Closed/archived drafts are not editable. No automatic copying
  of internal notes or case metadata.
- Owner-only approval is a separate immutable saved-draft review with
  explicit unchecked audience selection, approval checkbox and HMAC
  bound to hearing, matter and draft revisions. No editable text or
  unreviewed context accepted in the approval POST. Save a revision
  first if changes are needed. Atomic hearing publication flags,
  audit, snapshot and audience links; current active matter, audience
  and Owner session/Access checked in transaction.
- Old direct publish HTTP route retired (Owner POST 409, non-Owner
  denied). Withdrawal route retained. A later unpublished draft never
  replaces the currently approved client view. Republish after withdrawal
  requires a fresh saved draft against the current hearing revision.
- Client HTML/API now include explicitly approved case title, case
  number, court/forum and hearing time from publication snapshots only.
  Existing snapshots without context remain visible by matter code;
  no retrospective copying. Legacy schema projection retained only
  for pre-0013 migration tests. Internal purpose, notes, actor and draft
  version ID excluded from client responses.
- Two additional tests, expanded authenticated HTTP tests and actual
  D1 approval rollback/context checks; expected 83 tests, exact-head
  CI pending. Material-change invalidation and closed-matter approved
  history remain next. Published lifecycle still locked until that
  increment; new approvals currently active matters only.
- No remote migrations, deployment, merge, real data or notifications.


## P03D.8 — Publication invalidation and closed-matter history

- Integrated 96c0c78 initially passed 81/83 tests; two new draft
  approval tests used a test adapter without the list-query all()
  method. Test adapter fix dad08fc passed 83/83 tests, all three
  workflows, actual D1 draft approval acceptance and deployment
  boundary; zero vulnerabilities. No authorization assertions weakened.
- Hearing lifecycle revisions on active matters no longer require
  manual withdrawal before editing. Any successful revision of a
  published hearing, including an internal-notes-only or unchanged
  resubmission, conservatively invalidates publication. Clear publication
  flags and atomically record a separate hearing.invalidate-publication
  audit event and withdrawal referencing the prior approved snapshot
  (nullable for unreviewed legacy publication). Preserve old approved
  text, audience and revision history internally. Failure of the
  withdrawal/history write rolls back the hearing change as well.
  Current session, role, Access mapping, assignment, matter status and
  expected hearing revision still checked. Owner-only terminal correction
  remains. Stale or rejected mutations never withdraw a publication.
- Hearing forms warn staff before revising published records. Owner
  publication history distinguishes automatic from manual withdrawals.
  Fresh draft saved against the new revision and explicit Owner
  approval of selected clients required; no automatic republishing.
  Internal-only matter metadata edits do not invalidate immutable
  approved case context; an independent change to that approved context
  requires draft review and publication approval. This is a conservative
  hearing-revision policy rather than field-level materiality detection.
- Current approved updates remain visible for active and closed matters
  to still-eligible client members; archived matters are hidden. Restoring
  an archived matter to closed restores still-published updates, not
  withdrawn ones. No new draft or approval on closed matters. Existing
  audience, membership and active-client/user guards remain. Older
  pre-0013 migration test projection retains its original active-only
  scope; runtime client projection uses the new policy.
- Two new engine tests, updated authenticated coverage and actual D1
  invalidation/rollback/reapproval and closed/archived checks. Expected
  85 tests; exact-head CI pending. No new migration beyond 0013.
- Next P03D.9 after validation: consolidated review reconciliation,
  IST timestamps, integrated security review, local migration upgrade
  and dry run, then remote backup/migration and synthetic staging
  identity and role acceptance. No remote changes or merge yet.
