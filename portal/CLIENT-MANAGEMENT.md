# P03B — Client registration and management (implementation plan)

Status: P03B read-only increment implemented on feature branch; validation pending. Mutation increment not implemented or accepted.
Baseline: P03A merge b055cfc, independent Chambers of AK account. Do not deploy
to production or use real client information.

## Implemented first increment (P03B.1)
- Owner-only GET directory with name/code literal search, active/archived/all filter, stable sort and 25 records per page, plus owner-only client details.
- Associate scope unchanged; accounts/client roles denied; no POST mutation route or schema change. All new HTML is escaped, SQL values bound, no-store and fixed hash-only stylesheet retained. Same-origin GET form allowed only in owner directory.
- Search uses SQLite ASCII case folding and literal matching for non-ASCII text. Offset pagination is not a snapshot under concurrent changes. GET search terms can appear in browser history and provider request logs: synthetic use only; review privacy and move confidential search to a body-based flow before real client onboarding. Never put real names in staging search, logs or test fixtures.
- Added synthetic integration tests for search, pagination, invalid inputs, role isolation, expired sessions and rejected writes. Execute before any staging rollout; not yet passed at time of implementation.

## Initial scope
- Extend the existing Clients directory with owner-only create, detail, edit,
  archive and restore. Provide owner search, status filter and bounded pagination
  so the existing 25-row limit cannot hide archived or older records.
- Reuse the clients table and existing types: individual, company, partnership,
  institution, other. Start with display name, stable unique client code and type.
  Server assigns opaque ID and generates a stable unique code; retain TEST-001
  and all existing codes. Use database uniqueness and handle collisions safely;
  do not derive a code from COUNT(*) or MAX()+1 without atomic enforcement.
- Add no client invitation, credentials, representative provisioning, contact
  details, tax identifiers, case creation or billing in the first increment.
  Contact/address fields and client numbering conventions can be expanded after
  review. A client record is not a login account.
- Owner only: read active and archived details, create/edit/archive/restore.
  Associates retain the existing active assigned-matter-derived read-only scope;
  accounts and client roles cannot use office client management. No hard delete.
- Archive should not silently detach cases, memberships, invoices or documents.
  Initially refuse archive when active matters or active memberships exist;
  review any later policy for archived records and billing separately.

## Security and integrity
- Preserve P02 authentication and immutable staff Access identity checks on every
  route. Explicitly allowlist new GET/POST routes; unknown routes and methods
  fail closed. Authorization before query or mutation; never trust supplied role.
- All form posts require exact Origin plus unpredictable session-bound,
  action/object-bound CSRF validation. Native forms use same-origin referrer policy
  only where necessary. No state-changing GET, no external scripts or inline JS.
  Restrict content type, request size, field lengths, enum values; reject malformed
  or ambiguous fields and escape all rendered text. Use bound SQL parameters.
- Commit mutation and actor/resource audit event atomically using D1 batch;
  ensure conditional updates cannot produce phantom audit entries. Handle duplicate
  submissions and concurrent edits (idempotency and optimistic concurrency).
  Never log names, submitted values, cookies or credentials. Return generic
  authorization and service errors; keep no-store and strict CSP.
- Preserve the client-facing API and membership checks. No identity-provider
  or public-site change. Prefer existing schema; any needed migration must be
  additive, reviewed and tested on local/staging databases.

## Acceptance
- Test owner create/read/update/archive/restore, stable unique codes, invalid and
  duplicate input, concurrent edits, atomic audit rollback, no destructive delete,
  and blocked archive of related active matters/memberships.
- Test cross-role and cross-client denials, direct URL and forged POST, missing/
  foreign/null Origin, missing/invalid/replayed CSRF, expired/revoked sessions,
  mismatched Access identity, escaping, pagination boundaries and no cache.
- Verify npm test, npm audit, public deployment boundary, git diff --check,
  Wrangler dry run and GitHub CI. Use synthetic records only for live staging.
- P03A live associate/accounts identity tests, nonempty scoped data checks,
  independent MFA/negative Access evidence, responsive and logout regression,
  migrated-record reconciliation, DNSSEC validation, provider entitlement and
  legacy cleanup remain outstanding as recorded on PR #110. No real staff
  onboarding or client data until relevant security gates pass; no production
  activation without P06 acceptance.

Next milestone: P03C matter management; P04 integrated billing remains separate.
