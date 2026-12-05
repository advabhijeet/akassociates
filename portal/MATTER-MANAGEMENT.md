# P03C — Case and matter management

Status: P03C.1 passed 36/36 tests on 1893506; P03C.2 backend passed 39/39 and local D1 at a2033b2; authenticated create/edit forms passed CI on 0f96cfb; lifecycle and add-only association passed 44/44 tests and local D1 on 69e8326; private search and paginated picker implemented; corrected two test-fixture errors from d07c4fd, latest CI pending. Synthetic-data staging only. Base: P03B merge 3d23eba.
No production deployment, real client records, or new provider identities.

## P03B baseline

PR #116 merged after successful 33-test CI, local D1 transaction smoke,
verified backup, additive migration 0004 and remote reconciliation. Staging
Worker version 0c4caec1-000b-4b3b-9ae7-13e63c9e52e7 serves the validated
application. Live owner registration, search, edit, archive, restore, audit
attribution (six events) and Auth0 logout passed. Archived directory filter
passed automated coverage; live demonstration deferred. Full Access logout,
live non-owner identity tests, MFA and production privacy gates remain open.
No extra deployment was performed by the merge.

## P03C.1 implementation

- Owner GET /office/matters supports active (default), closed, archived and all
  statuses, stable sorting and 25 records per page. Includes linked client count.
- Owner GET /office/matters/detail?id=... shows existing case metadata and
  all linked clients including historical archived clients, separately paginated
  at 25 records per page. Links to existing owner-only client detail pages.
- Only the status and page number are accepted on the directory. Search terms
  intentionally not accepted in GET parameters; confidential body-based search
  remains a later increment. Offset pagination is not a transactional snapshot.
- Associates retain their original active assigned read-only list, without
  new detail or expanded status access. Accounts/client roles denied; all
  matter POST methods remain rejected. No new migration or application writes.
- Added three integration tests covering status filters, bounded pagination,
  metadata/HTML escaping, linked-client history, invalid/duplicate parameters,
  owner-only authorization, missing/expired sessions, mismatched Access and
  forbidden POST requests. All three passed in CI on 1893506.

## P03C.2 backend implementation

- Migration 0005 adds the opaque matter revision column. No remote migration.
- Matter creation requires 1–10 distinct existing active client IDs, with
  transactional eligibility check; all requested associations and one audit
  event are inserted in the same D1 batch. Failed or incomplete link writes
  abort the transaction. Code generation uses a UUID-derived MAT- prefix.
- Active matter metadata edits preserve codes and all associations, reject
  stale revisions, and record one audit event. No association changes on
  edit yet; add-only changes require a separate reviewed operation.
- Separate matter-domain CSRF tokens, exact Origin, current session/Access
  recheck, bounded 32 KiB body, required title and optional metadata; CNR
  if supplied must be 16 ASCII alphanumeric characters, uppercased.
- Backend tests and local D1 runtime extension cover multi-client registration,
  replay, concurrent edit, link/audit rollback, archived client rejection
  and existing P03B archival guard. All passed at a2033b2, including actual
  local D1 transaction smoke and all three CI workflows.

## P03C.2 authenticated form integration

- Owner GET /office/matters/new offers a native form with required title,
  optional case metadata, and one to ten active-client checkboxes. Existing
  active matter details offer metadata edit. Closed/archived details remain
  read-only. Explicit POST create/edit routes require matching staff Access,
  active portal session, owner role, exact Origin and matter-domain token.
- Initial client picker renders up to 200 active clients. If none exist, it
  directs the owner to Clients; if more than 200 exist, it explicitly blocks
  registration rather than silently omit choices. A private scalable picker
  is required before production; no confidential search in URL.
- Successful POST redirects to details. Invalid/conflicting submissions
  return generic no-store errors; no input or token logging. Forms use
  same-origin referrer policy and CSP form-action self only where necessary.
- Added two authenticated integration tests, covering multi-client creation,
  metadata edits, preserved links/code, replay, denied roles, missing
  sessions, archived client rejection, escaped rendering and picker limits.
  Latest CI pending at recording. No remote schema or Worker change.

## P03C.3 lifecycle and add-only associations

- Explicit owner-only POST close, reopen, archive, restore and add-clients.
  State transitions are active -> closed -> archived, archived -> closed,
  and closed -> active. Restoration is not reopening; reopened matters
  require at least one associated client and every associated client active.
- Add-only client association on active matters; existing links never removed.
  Transaction checks all selected clients active, not already linked, and
  total associations at most ten. Revision advances, each link and one
  audit event commit together; incomplete-link audit constraint aborts batch.
  No automatic membership, staff assignment or publication.
- UI lists eligible unlinked clients up to 200, with explicit capacity and
  no silent truncation. Larger directory picker and private search remain
  outstanding. Closed and archived metadata is read-only, with only valid
  lifecycle forms. Same-origin CSP/referrer policy enabled for those forms.
- Updated two older CSP tests that expected closed detail pages to have no
  forms; added authenticated lifecycle/association coverage, backend rollback
  and capacity tests, and extended actual local D1 smoke for lifecycle,
  incomplete link, failed audit and cross-module client archival guards.
  CI must pass before staging. No remote migration or deployment.

## P03C.4 private search and scalable picker

- Owner-only read POST /office/clients/search and /office/matters/search.
  Exact Origin, authenticated staff session and Access mapping, bounded
  form body and allowlisted fields; bound literal matching and pagination.
  GET directory permits status/page only, no search terms. Client legacy GET
  search is deliberately rejected; existing tests migrated to POST.
- Matter search covers title, code, case number, CNR and forum. Client
  search covers name/code. No search query stored by the app or placed in
  a redirect or link. No-store HTML, escaped values and same-origin form
  policy. Browser resubmission/form history and infrastructure body logging
  still require production review. SQLite case folding remains ASCII.
- Owner POST /office/matters/pick-clients supports 25 results per page,
  literal name/code search and retained selections across pages, with
  separate review and final signed mutation form. No database writes until
  submission of the final create/add-client form. Large directories no
  longer block registration. Small directories retain the quick selector.
  Selection is stateless and revalidated on each step, then transactionally
  on final write. Max ten total links; clear all or restart to change
  retained selections. No confidential terms/selected IDs in URLs.
- Tests added for private search and cross-page picker flow; updated prior
  search and large-directory expectations. Await latest CI, local migration
  and dry run before remote changes.

## Final validation preparation

- Initial private-search/picker CI on d07c4fd passed 44/46. The search
  assertion expected TEST-001 rather than the fixture's actual TEST code.
  The picker test collapsed repeated hidden client_id fields into an object,
  then appended duplicate IDs; the engine correctly rejected the request.
  Corrected both tests to assert the actual fixture and submit the actual
  repeated hidden fields. Added explicit associate denial checks for all
  three private read endpoints. No application security check weakened.
- After exact-head CI passes, validate locally from the independent portal
  worktree and profile. Apply 0005 only to local D1, inspect revision and
  foreign keys, and dry-run the reviewed staging Worker config with explicit
  auth/staff true and diagnostics/Drive false. No remote writes in this step.
- Verify remote migration list and back up staging D1 separately before
  approved remote migration/deployment; preserve client and audit records.
  Keep the public site and Rule & Ratio account untouched.

## Scope and sequence

1. P03C.1: owner directory and details, active/closed/archived/all filters,
   bounded pagination, matter code, title, case number, CNR, forum,
   jurisdiction, category, current stage and linked client summary.
   Associate scope stays active assigned matters only. Accounts/client roles
   denied. Avoid confidential search terms in URLs; design body-based search
   before any real data (also revisit P03B GET search).
2. P03C.2: create and edit matter; server assigns stable opaque ID and unique
   MAT-prefixed code. Require at least one existing active client at creation.
   Allow multiple client associations. Keep case number and CNR optional
   (pre-litigation, advisory, arbitration and unregistered matters). CNR when
   supplied is normalized uppercase ASCII, 16 alphanumeric characters; no
   claim of eCourts verification. Case numbers are text, not globally unique.
   Optional case metadata is bounded text, escaped on output. No hard delete.
3. P03C.3: close, reopen and archive with explicit allowed transitions.
   Initially active -> closed -> archived; closed -> active; archived ->
   closed. Preserve linked clients, hearing history, assignments and codes.
   Reopen requires all linked clients active. Do not silently detach clients
   or change case stage on closure. Archived matters read-only until restored.
4. P03C.4: actual D1 runtime, authenticated HTTP forms and live synthetic
   staging acceptance. Separate P03D staff assignments, hearings and
   publication; P04 billing/financial records unchanged.

## Data and authorization

Existing tables: matters, matter_clients, matter_assignments, hearings,
clients, audit_events. Reuse relationships and existing status values. Add
only an opaque revision column in a reviewed additive migration if needed;
preserve existing matter codes and rows. No unique case-number assumption
across courts; consider duplicate CNR warning, do not impose uniqueness
without reviewing connected proceedings. Initial numbering convention is a
proposal, not final client-facing numbering.

Owner only for writes and firm-wide read. Associates retain existing read-only
active assigned scope; details (if introduced) independently enforce that
scope in SQL. Accounts and client-facing API cannot read internal matter
metadata. Link changes must not automatically create client memberships or
publish information; future publication is explicit. No invitations,
documents, billing or assignment management in this milestone.

## Transaction and security design

- Verify portal session plus immutable Access mapping on each request.
  Explicit method/path allowlist. Owner-only mutation, exact Origin,
  15-minute session/action/object/revision-bound CSRF. Separate token domain
  for matters. Recheck current session, role and Access identity in writes.
- Validate body size, fields, enum transitions, duplicate client IDs and
  selected client count (initial limit 10 per matter; review if needed).
  Bind every input. No query-parameter mutation, hard delete, raw error,
  real data, secrets, inline scripts or external assets.
- Atomically create matter and associations and audit event. An operation
  must either persist all expected links and exactly one audit event or
  roll back entirely. Enforce active client dependency checks transactionally
  so client archival cannot race matter creation/reopening.
- Review link removal separately: do not detach a historical or published
  association by default; initial increment may add clients only. Preserve
  audit history. Optimistic revisions reject stale forms; unique operation
  audit ID prevents replay. Test failed link insertion and forced audit
  failure rollback in actual local D1, not just SQLite adapter.
- Preserve existing P03B behavior, strict no-store, hash-only CSS and
  same-origin native form policy. Keep deployment target independent account
  and source auth/Drive flags unchanged.

## Acceptance

Test multi-client registration, optional identifiers, validation, duplicate
submissions, stale revisions, conflicting client archival/reopen, invalid
status transitions, audit actor/resource attribution, rollback, escaped UI,
scope isolation and unchanged client management. Run dedicated portal CI,
npm audit, public deployment boundary, Wrangler dry run, actual local D1
tests, backup and reviewed migration, then synthetic live browser tests.
Do not merge merely on generic site CI. No actual data before production
security, search privacy, backup/restore and role acceptance are complete.
