# P03D — Staff assignments and hearing management

Base: accepted P03C merge a70a263. All three post-merge CI workflows passed.
Staging synthetic data only; no production activation.

P03D.1 backend and migration 0006 passed 49/49 tests and actual local D1 at 03857f0. Owner assignment/history interface passed 50/50 tests and actual local D1 at 059647b. P03D.2 associate detail passed 52/52 tests and actual local D1 at 8473ebd. P03D.3 hearing lifecycle backend passed 56/56 tests and actual local D1 after correcting a duplicate test variable on 49cd8f6. Hearing forms and scoped directory integrated; latest CI pending.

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
