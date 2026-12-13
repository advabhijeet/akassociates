# HW-02C.1 — Staging maintenance and recovery runbook (candidate)

Code-only change. No live configuration, deployment, database migration, restore,
paid upgrade, production or feature activation is authorized by this document.
Use synthetic staging data only. Keep all private backup files, identifiers of
actual users, provider credentials, signed export URLs and session material out
of Git, CI artifacts, screenshots and chat.

## Maintenance contract

The committed PORTAL_MAINTENANCE_MODE string defaults to "false". An absent
flag preserves existing local behavior; any supplied value except the exact
string "false" closes the application (including malformed values).
Explicitly set the string "true" or "false" on every reviewed deployment.
When closed, every non-health request (all methods, including login, callbacks,
logout, office, client, API, integrations and unknown routes) receives a
generic JSON 503, no-store, noindex and Retry-After: 300. No redirect, session
cookie or identity details are issued. The five-minute retry hint is not a
promise of reopening. Cloudflare Access still applies at the edge and may
return its own login/denial before the Worker is reached.
GET /health remains the existing generic liveness response; other methods on
that path retain 405. It proves neither readiness nor deployed commit.
The scheduled handler returns before touching D1 during maintenance. Cleanup
resumes when disabled; expiry enforcement on normal requests remains unchanged.
No changes to auth, scopes, CSRF, session validity, data schema or public site.
Logout is unavailable during maintenance, so closing the gate does not revoke
sessions. Operator revocation and recovery reconciliation are separate steps.

## Preflight and evidence

1. Review exact accepted commit and CI (unit tests, actual local D1 smoke,
   browser tests, dependency audit and public-site boundary). Pin Wrangler
   4.171.0; do not silently upgrade. Verify current CLI help before use.
2. Confirm dedicated Chambers account, sole staging Worker and database
   using committed wrangler.jsonc and live inventory. Verify routes, both
   secret names (never values), Access audience and team, rate-limit bindings,
   cron, runtime flags and active deployment version. Record private evidence.
   Do not target any other environment. No preview or workers.dev ingress.
3. Compare migration ledger, schema and foreign-key check against accepted
   migrations; expected pre-migration ledger ends at 0016, only 0017 pending.
   Partial application, extra changes, or integrity failure means stop.
4. Review prior local recovery rehearsal: raw SQL export imported after
   creating tables/indexes first and ordering dependent inserts; encode text
   literals as CAST(X'...' AS TEXT), preserve BLOB/numeric/NULL types, write
   SQL bytes without newline normalization. Verify original SHA-256, full
   typed row multisets, prior ledger rows, sequences and foreign-key checks.
   Local native D1 migration 0017 preserved 227 non-ledger rows in the
   preliminary synthetic snapshot, advanced the ledger and created both
   empty follow-up tables and four indexes. The first import had a dependency
   error, and an intermediate reconstruction changed multiline billing text.
   Never accept merely matching counts or silently normalize stored values.
   Preserve the original export, corrected recovery scripts and evidence
   privately. Local rehearsal is not proof of remote restore.
5. Confirm staff Access allowlists and independent MFA with actual positive
   and negative login tests; test staff must remain staging-only. Owner
   email OTP + authenticator + Auth0 login was observed. Complete remaining
   role tests, MFA duration and post-trial entitlement; client auth/security
   remains a separate gate. No production data.

## Authorized release sequence (separate operator approval required)

A. Compatibility/maintenance deployment: review a dry run from portal/ at
   the accepted commit. Reconcile every live binding and variable, including
   secrets by name only. Preserve existing auth=true, staff=true, diagnostics=false,
   Drive=false, explicitly set V2=false and maintenance=true for the approved
   maintenance deployment. Never use a bare deploy or assume --keep-vars
   selects the correct flag values. Require 100% single compatible version,
   no version override, alternate ingress, service binding or split traffic
   reaching an old writer. Verify saved version variables and routes.
   No migration at this step. The earlier authentication-only deployment
   command in AUTHENTICATION.md is historical, not the HW-02C procedure.

B. Quiesce: maintenance blocks newly dispatched fetches and scheduled
   handlers only. It is not a distributed lock or transaction barrier;
   earlier invocations, retries, cron work, direct D1/console/API access,
   other Workers, scripts or automation can still write. Notify users,
   stop external writers and jobs, verify no legacy version can serve or
   execute, account for deployment propagation and allow all in-flight
   request/scheduled work to finish. Inspect available invocation evidence
   and database write metrics without logging request contents or tokens.
   Confirm a stable schema, ledger and data baseline using read-only checks.
   A stable count or quiet interval is corroboration, not proof; no fixed
   sleep or single health response suffices. Abort if writer inventory,
   draining or effective maintenance cannot be verified. Check /health
   200, guarded office/client routes and mutations 503 once through Access,
   and scheduled cleanup suspension; edge auth denial is not Worker proof.

C. Final recovery baseline: only after quiescence and separate permission
   for the export, capture a fresh D1 Time Travel bookmark, timestamp, plan
   retention, active version/config and full SQL export. Export can block
   database requests. Keep encrypted/restricted copies outside the repo,
   hash raw bytes, verify exact content recovery in a fresh local D1
   instance with a distinct database ID, schema/ledger/sequences and foreign
   keys, rehearse migration locally. Verify the baseline remained stable
   through export; recapture if any writes occurred. Do not reuse an old
   bookmark as the final baseline. Never share a presigned export URL.

D. Migration: only after explicit approval, apply 0017 to the one verified
   remote staging DB using the accepted migration file and pinned Wrangler;
   keep maintenance=true and V2=false. Confirm ledger through 0017, both
   empty follow-up tables, four indexes, no foreign-key violations and
   unchanged pre-existing business data. Compare against the quiesced
   snapshot, excluding the intentional new ledger row and platform metadata.
   If anything differs, keep maintenance closed and investigate, do not retry
   blindly or drop tables. Reconcile full values, not merely row counts.

E. Compatibility acceptance: separately approve reopening maintenance=false
   with V2=false, retaining auth/staff settings and all security boundaries;
   verify saved configuration and one serving version. Test legacy reads,
   authentication, role/assignment restrictions, existing published client
   views, and approved synthetic operations. Record resulting changes.
   Activation of V2 is a separate gate, not implicit in reopening.
   Test V2 owner, associate, accounts and client boundaries using synthetic
   records only, with rollback rehearsal and accepted business scenarios.
   No production deployment follows automatically.

## Failure handling and recovery

- On any uncertainty, close maintenance on a known compatible version;
  verify all writers quiesced again. Do not revert to a version without
  the maintenance guard as the means of keeping the portal closed.
- A Worker version rollback changes code/config, not database contents.
  Never restore pre-HW02 code after either follow-up table has records.
  Disabling V2 after records exist does not transform the schema back to
  legacy: compatibility guards intentionally deny affected hearing routes.
  Keep compatible code and maintenance until recovery is approved.
- Prefer non-destructive diagnosis and compatible forward fixes. Never
  delete follow-up rows, rewrite migration ledger or drop tables as an
  automated rollback. A whole-D1 Time Travel restore replaces later state,
  including unrelated business/audit records and authentication revocations.
  Inventory and preserve post-baseline legitimate writes (private export and
  bookmark if feasible); assess losses and reconcile with operator approval.
- Remote disaster recovery is not yet rehearsed. Prefer a separately
  authorized isolated remote recovery target for platform verification.
  No destructive restore to the active DB without explicit authorization
  of target, bookmark, expected losses and reconciliation plan.
- Keep the guard active across recovery. Verify schema, full typed data,
  ledger, sequences, foreign keys and expected invariants before reopening.
  Reconcile users, memberships, assignments, staff Access identities,
  suspensions and revocations against authoritative records; invalidate
  restored portal sessions and pending auth attempts by an approved,
  audited procedure before allowing sign-in. Verify external IdP/Access
  sessions and revoke as appropriate. Never assume a database restore
  restores provider state or that logout clears both providers.
- Require explicit operator sign-off to reopen, with a compatible version,
  V2=false unless separately authorized, security retests and monitored
  synthetic acceptance. Preserve incident chronology and private evidence.

## Evidence / outstanding gates

This PR tests dispatch and scheduled cleanup, including local D1 behavior.
It does not establish remote writer quiescence, live deployment propagation,
remote Time Travel recovery, current plan entitlement or full security
acceptance. These require separate authorized evidence. No migration file
or production/public deployment configuration is changed.

Provider references:
- https://developers.cloudflare.com/d1/reference/time-travel/
- https://developers.cloudflare.com/d1/best-practices/import-export-data/
- https://developers.cloudflare.com/workers/versions-and-deployments/gradual-deployments/
- https://developers.cloudflare.com/workers/versions-and-deployments/version-overrides/
