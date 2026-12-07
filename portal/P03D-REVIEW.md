# P03D consolidated design and limitations review

The Owner directed on 2026-12-05 that the accumulated decisions and
limitations be reviewed after implementation of all P03D items.
The Owner accepted the proposed P03D extension by directing us to proceed.
The following implementation plan records the reviewed direction, not a
waiver of security gates or blanket authorization to change live identities.
No real data yet.

| ID | Current implementation / limitation | Review decision needed |
| --- | --- | --- |
| R01 | Owner-only assignment and revocation; active mapped associates only; explicit revocation on any matter status | Confirm staff authority and delegation model |
| R02 | Staff identified by current account email, not advocate name; no staff provisioning UI; historical labels reflect current email | Staff directory, display names, invitations, onboarding/suspension and historical attribution |
| R03 | Associate scope limited to assigned active matters; related active clients summarized; no owner client-detail access; closed/archived inaccessible | Confirm access to historical cases and permitted client details |
| R04 | Associate matter/client directories show first 25; Owner directories/pickers and hearing directories are paginated | Add scoped search and pagination for growing associate workloads |
| R05 | Only Owner may schedule/edit/complete/cancel hearings; associates see date/purpose/status but no internal notes, cancellation reason or audit | Decide which hearing operations and notes assigned advocates need; preserve role and matter scope |
| R06 | Civil dates only, 1900–2099, IST; past dates allowed; completion not before date | Need time, court room/bench, listing type, next date, reminders and conflict checks? |
| R07 | Completed/cancelled hearings terminal; active parent matter required for lifecycle changes; no correction flow | Controlled corrections, adjournments, outcomes and future scheduling workflow |
| R08 | Hearing history captures dates/status, not prior versions of purpose/notes; cancellation reason stored in record | Decide free-text revision history and retention policy |
| R09 | Legacy hearings default scheduled; no fabricated backdated history | Reconcile any actual legacy data before production |
| R10 | Publication is separate from lifecycle; selected 1–10 active linked client accounts, approval per version, no automatic copy of notes | Confirm approval workflow, multi-client confidentiality, preview, summary length and limits |
| R11 | Client sees only matter code and approved date/status/summary/timestamp; no matter title/purpose | Decide safe client-facing labels and case context without exposing internal metadata |
| R12 | Publication locks hearing lifecycle, including scheduled dates; withdrawal before corrections; withdrawal reason required; old version retained | Decide revision/correction and reapproval workflow; whether scheduled updates should be allowed |
| R13 | Publication active matters only; closing hides still-published updates, reopening restores access; withdrawal works on any status | Confirm closed/archived client history policy and whether reopening should require fresh approval |
| R14 | New linked accounts do not inherit publications; newly authorized representatives of an approved account do | Confirm client-account versus individual representative audience model and membership revocation policy |
| R15 | No notifications, automatic publishing, email reminders, client acknowledgement or delivery receipts | Decide subsequent communication features |
| R16 | History ordered by UTC timestamp/opaque ID, not definitive sub-second order; withdrawal cannot recall previously viewed/copied information | Confirm display timezone, audit requirements and retention |
| R17 | Client workspace minimal approved updates only; billing/documents/account onboarding later | Confirm navigation, branding, client experience and phase boundaries |
| R18 | Initial encoded body limit 16 KiB, notes/summary 2,000 chars, purpose 200, reasons 500; ten associated clients | Confirm practical language, length, scale limits |
| R19 | Legacy publication without approved audience remains hidden; withdrawal and reapproval required | Confirm legacy handling; no implicit disclosure |
| R20 | No real non-owner live identity verification, MFA/full Access logout, request-body logging/privacy, browser history review, provider entitlement or production recovery acceptance | Mandatory security/operational gates, not routine UX deferrals |

## Acceptance sequence

1. Verify all four increments and exact-head CI. Inspect the integrated
   implementation for regressions, including prior P03C and public boundary.
2. Review R01–R20 with the Owner; record approved changes and intentional
   phase deferrals. Distinguish functional preferences from security gates.
3. Local migration upgrade and dry run; verified remote backup before
   migrations 0006, 0007, 0008; staging deployment from exact candidate.
4. Synthetic owner, associate and client end-to-end testing, including
   negative scope, publication and withdrawal; audit/database reconciliation.
   Provision synthetic identities through reviewed provider/Access setup.
5. Merge only after documented acceptance; production remains gated.

No external notifications, real client data, production activation,
Drive enablement or permission broadening by this register.


## Agreed extension (2026-12-05)

- P03D.5: Owner staff directory, display names, account status and
  onboarding/invitations with explicit provider identity verification.
  Owner-only assignment/revocation retained. No automatic email-based
  identity binding, self-registration or external account changes.
- P03D.6: assigned active/closed matter reads, archived Owner-only,
  scoped associate search/pagination and restricted case metadata edits.
  No associate client association, ownership or matter lifecycle writes.
- P03D.7: assigned associate hearing operations and shared internal notes,
  distinct Owner-only notes, optional court/time/listing information,
  outcomes/adjournment/next date, controlled terminal corrections and
  full internal revision history.
- P03D.8: associate client-summary drafts, Owner approval, explicitly
  approved case context, material hearing changes invalidate publication,
  closed client history retained, archived hidden. Account-based audiences
  and legacy review remain. Increase bounded text capacity for legal notes
  and Indian languages; ten-client initial limit remains.
- P03D.9: IST display timestamps (UTC storage), consolidated regression,
  security review, identity provisioning and synthetic staging acceptance.
- P05 hearing reminders; P06 client notifications and complete client
  experience. No automatic disclosure or retrospective fabricated history.

P03D.5 starts with profile/account-state management. Identity provisioning
must remain independently verified; pending onboarding records are not
login credentials. Detailed role transitions and invitation lifecycle
will be tested before exposing controls. No live provider actions or
permission changes merely by creating this branch.


## P03D.9 reconciliation — 2026-12-05

Exact 8faeead passed 85/85 tests; timestamp implementation 62c4084
passed 86/86 tests, all three workflows, actual local D1 and deployment
boundary, with zero reported dependency vulnerabilities (Portal run
47516259505). Human-facing audit instants use IST; storage, ordering,
JSON API timestamps and hearing civil dates/times are unchanged.
This is implementation/CI evidence, not live acceptance.

| ID | Current disposition | Remaining decision or acceptance |
| --- | --- | --- |
| R01 | Owner-only assignment/revocation and target-specific history | Verify live revocation and reassignment denial |
| R02 | Named staff directory, lifecycle, request/link/activate onboarding and profile snapshots | External verified identities; legacy assignment labels remain current account labels |
| R03 | Assigned active/closed reads, restricted linked client summaries; archived/unassigned denied | Live role and direct-object denial |
| R04 | Scoped private POST search and pagination | Synthetic usability and browser-history checks |
| R05 | Assigned advocate active hearing operations, shared notes/outcomes; Owner-confidential fields/history protected | Live scope and privacy tests |
| R06 | Optional time, courtroom, bench, listing type and separate next-hearing scheduling | Reminders P05; no conflict detection or unique successor |
| R07 | Outcome/adjournment/cancellation and reasoned Owner-only terminal correction | No automatic stage change; test separate next-date workflow |
| R08 | Enhanced before/after history; legacy date/status history preserved | Retention/deletion policy before production |
| R09 | Legacy scheduled default; no invented history | Inspect staging and reconcile any actual legacy data before production |
| R10 | Separate draft, exact-version Owner approval, explicit selection of 1–10 eligible accounts and immutable snapshot | Live audience, stale form and withdrawal tests |
| R11 | Explicit approved title, number, forum and time; legacy null context retained | Client negative disclosure tests |
| R12 | Every successful hearing revision withdraws publication atomically; fresh draft and approval required | Notes-only/no-op invalidation is broader than material-change rule; independent matter edits leave approved snapshot intact; Owner review |
| R13 | Active/closed approved history visible; archived hidden; restoration returns still-published updates; new approval active-only | Live lifecycle tests |
| R14 | Account-based audience, current membership/link/user checks, no inheritance for new client accounts | Live representative grant/revoke; previously viewed content cannot be recalled |
| R15 | No automatic publishing, notifications, delivery receipts or acknowledgement | Reminders P05; notifications/client experience P06 |
| R16 | UTC storage/API; IST display; timestamp/opaque-ID ordering | Retention and evidentiary policy; no definitive sub-second ordering |
| R17 | Minimal approved client workspace | Billing P04; full client experience P06; document access separately gated |
| R18 | Shared and confidential notes each 6000 chars, outcome and draft summary each 4000; enhanced hearing/draft body 64 KiB, other private forms 16 KiB, ten-client limit | Combined encoded multilingual fields can hit body ceiling |
| R19 | Legacy publication without approved audience invisible; withdrawal and reviewed approval | No retrospective inference of audience/context |
| R20 | Automated role/scope, transaction, rollback and deployment-boundary evidence | Mandatory live identity/MFA/logout/privacy/entitlement/backup and production recovery gates open |

### Remaining acceptance gates

- Review intentional differences, especially R12, deferrals and retention.
  This reconciliation does not constitute new Owner approval.
- Integrated route/query/mutation review, operator dry run and remote
  schema inventory; local D1 CI already covers additive upgrades/rollback.
- Verify exact staging Worker/database, deployed version, provider/Access
  configuration and account. Source defaults disable authentication and
  staff Access; do not deploy using unreviewed defaults.
- Capture and verify protected staging backup/recovery point before applying
  only pending migrations 0006–0013. Verify inventory, schema, foreign keys,
  row counts and prior synthetic data. Stop if unexpected migrations or
  real records appear. Do not expose backup contents in this repository.
- Deploy exact validated candidate to staging only. Review MFA, Auth0 and
  Access logout, request logging, no-store/browser history and provider
  entitlements. No wildcard or bypass policy.
- Exercise synthetic Owner, assigned/unassigned Associate, Accounts,
  approved/unapproved Client representatives, expired/revoked sessions,
  stale forms, direct URLs, lifecycle, publication invalidation and
  reapproval; reconcile audit/database evidence.
- Keep PR #122 draft until documented acceptance. No production, real
  client data, Google Drive, live provider changes or merge by this register.


## P03D.9.3 integrated source review — 2026-12-05

Baseline 335e8d0 passed all three workflows. Reviewed authentication
and identity verification, staff/client routes, role and assignment
scopes, form parsing, mutation session/Access/revision guards, explicit
approval/audience projection, hearing invalidation and security headers.
No role broadening or changes to provider configuration.

Identified a rollback gap: the enhanced hearing workflow integrity
sentinel checked detailed revision history but not the parallel
date/status history. An ignored date/status history INSERT could
commit the hearing change before the handler detected the bad count.
485aa16 adds the missing in-transaction requirement and regression
checks for schedule and published-hearing correction, including
preservation of the previously visible publication on rollback.
All three workflows passed at 485aa16; portal run 47516649582
reported 86/86 tests, zero vulnerabilities, actual local D1 and public
deployment boundary success. No new migration.

Remaining limitations: this is a targeted source and automated review,
not an independent penetration test. In-flight reads authorized before
revocation are not a transactional snapshot; browser history and provider
session/logout behavior require live tests. The rollback fault model
covers tested write failures; arbitrary privileged database changes or
triggers are not an application authorization boundary. Existing legacy
client/matter mutations handle failing audit statements atomically but
do not independently assert audit insertion within the batch if it is
silently suppressed; include this resilience hardening in the remaining
pre-deployment audit. Provider MFA, entitlements, request logging,
verified backup/recovery, exact migration inventory, dry run and
synthetic role acceptance remain mandatory. No remote changes or merge.


## P03D.9.4 legacy audit hardening and staging preparation

7c33793 passed all three workflows. c03aa6a adds an independent
transaction-integrity guard to client and matter mutations. A missing
expected audit row (actor, action, resource type and ID) after a successful
revision causes the resource table's NOT NULL constraint to abort the
batch. This deliberately uses a different table from audit_events so the
check is not defeated by the same ignored audit INSERT. Existing guarded
write, replay, eligibility and association checks remain unchanged.
Extended SQLite and actual local D1 regression checks cover ignored
audit writes during client creation/archival, matter creation,
add-only client association and matter closure. Exact c03aa6a passed
all three workflows, 86/86 tests, actual local D1 and deployment boundary,
zero reported dependency vulnerabilities (portal run 47516930037).
No new migrations; 0006–0013 remain the expected pending remote set,
subject to actual inventory verification.

### Operator gate A — local-only candidate rehearsal

Use a clean detached worktree at the exact code candidate c03aa6a
(full SHA c03aa6a9588755c3717f8eea514f8e3c6c69cb8c).
Confirm origin is advabhijeet/akassociates before fetching. Preserve
any existing local changes and use a new worktree path; do not switch
or reset an existing workspace. Use Node 22.23.4 and Wrangler 4.171.0,
matching CI. From the candidate portal directory:

    npm ci --ignore-scripts
    npm test
    npm audit --audit-level=high
    npx --yes --package=wrangler@4.171.0 wrangler d1 migrations list ak-chambers-db-staging --local
    npx --yes --package=wrangler@4.171.0 wrangler d1 migrations apply ak-chambers-db-staging --local
    npx --yes --package=wrangler@4.171.0 wrangler d1 migrations list ak-chambers-db-staging --local
    npx --yes --package=wrangler@4.171.0 wrangler d1 execute ak-chambers-db-staging --local --command "PRAGMA foreign_key_check;"
    npx --yes --package=wrangler@4.171.0 wrangler deploy --dry-run --keep-vars --var PORTAL_AUTH_ENABLED:true --var PORTAL_STAFF_ACCESS_ENABLED:true --var PORTAL_AUTH_DIAGNOSTICS:false --var GOOGLE_DRIVE_ENABLED:false

Run node tools/validate-deployment-boundary.js from the worktree root.
Stop on any nonzero exit or unexpected account/binding/config warning.
The local D1 must be isolated in the new worktree. Do not remove
--local or --dry-run. CI already exercised incremental upgrades from
0001 through 0013 with synthetic pre-existing records; this operator
step checks the actual Wrangler configuration and fresh migration path.
The dry run is not evidence of remote binding health or provider policies.

### Operator gate B — remote read-only inventory and backup (not started)

Verify staging account, Worker, database ID and current deployed
version against wrangler.jsonc, not against Rule & Ratio resources.
Check actual remote migration inventory and schema before proposing
any write; expect 0001–0005 applied and 0006–0013 pending, but stop if
the inventory differs. Inventory synthetic row counts, foreign keys,
database restore point and current Worker configuration. Take and
verify a protected backup outside the public repository and establish
a recovery procedure before applying migrations. Do not share backup
contents, provider secrets or session identifiers. Remote migration
and deployment are separate gated actions after review of evidence.

### Operator gate C — live synthetic acceptance (not started)

Verify Auth0 and Access configuration, exact immutable identities,
MFA, logout, entitlement and no bypass before creating synthetic
accounts. Exercise Owner, assigned/unassigned Associate, Accounts and
approved/unapproved Client roles; negative access, stale requests,
revocation, publication withdrawal, closed/archive/restore and audit
reconciliation. Check provider logs, browser history and privacy.
Keep PR draft until live acceptance, with production separately gated.
No remote actions, dry-run execution, merge or real records performed
by this documentation change.


## G.11 — Consolidated synthetic staging acceptance (2026-12-07)

### Evidence scope and disposition

The tested application candidate is `59c81d32f2f40476d11a10ea53efa0bac2b6d9d8`, deployed only to
the Chambers staging Worker, version
`8e5a8eaf-5d3b-4733-b9ab-ea9e7787d76e` (2026-12-05 12:37 UTC,
100% traffic confirmed 2026-12-07). The operator reported a clean detached
worktree, no pending migrations, 27 tables including platform/system
tables, and zero foreign-key violations. Wrangler 4.171.0 and Node
22.23.4 were pinned. No production deployment or real client data.
The prior gate headings marked "not started" are historical; this section
records subsequent evidence. Raw screenshots, email addresses, provider
subjects, tokens, secrets and backup contents are deliberately excluded.

| Gate | Observed outcome |
| --- | --- |
| A | Exact candidate local rehearsal: 86/86 tests, dependency audit zero reported vulnerabilities, local migrations 0001–0013, dry run, deployment boundary. Protected staging export and recovery bookmark recorded by operator; local restore rehearsal succeeded; no live remote restore. Pending remote 0006–0013 applied; none pending; exact staging version deployed with reviewed flags. |
| B | Owner client/matter operations, audit and restricted access tested. |
| C | Synthetic associate request, separately verified identities, link/activation, assignment/revocation and restricted matter edits tested. |
| D | Schedule/revise, shared versus confidential notes, adjournment, cancellation, separate next hearing and Owner correction tested. |
| E | Draft and Owner approval, selected audience, negative cross-client visibility, revision invalidation, reapproval and manual withdrawal tested. |
| F | Accounts onboarding, restricted directories/details and APIs, suspension/session removal and reactivation tested. 10/11 live checks; prohibited POST probes did not leave browser because of CSP. |
| G.1–G.4 | Accounts cross-area denial; independent Associate B onboarding; unassigned isolation; concurrent assignment and revocation with A remaining assigned. |
| G.5 | Scoped search and stale matter/hearing forms after revocation; client perimeter exclusion; supplemental local forbidden POST matrix 109/109 (39 Accounts, 39 Client, 30 Associate, 1 Owner), no changes across 11 checked tables. Browser CSP blocked live Accounts POST; no network request; not equivalent to a server-side live 403. Client Access exclusion reviewed; actual OTP non-delivery cause not independently established. Exact HTTP status of stale browser forms not captured. |
| G.6 | Active/closed client publication visibility; archive hides; restore closed and reopen restore existing approved snapshot without republishing; associate closed workspace read-only; unassigned denial. |
| G.7 | Historical heard outcome retained date, separate next-hearing form, terminal associate restriction; Owner correction preserved status/date and reason. |
| G.8 | Client, Associate A and Owner portal logout, browser rejection and zero corresponding sessions; independent Associate B remained authenticated. Credential replay not independently exercised live. |
| G.9 | Cloudflare logout redirected protected API to Access; fresh email OTP + authenticator challenge confirmed by operator; Auth0 password reauthentication and correct Associate dashboard. Reviewed application-specific MFA, exact protected destinations and allow policies, global settings and provider plans. |
| G.10 | Read-only final identity, assignment, hearing, publication, audit, migration and Worker reconciliation. All expected counts and foreign keys matched. |
| G.11 | This report and permanent test-only regression addition; exact new-head CI still required. |
| H | Owner approval and merge pending; production independently gated. |

### Final staging reconciliation

Six active synthetic users: one Owner, two Associates, one Accounts,
two Clients. Four staff Access mappings; one effective assignment to
Associate A, zero to B or Accounts; two distinct active client memberships,
one each. Three linked onboarding requests. All portal session counts
zero at final inspection (elapsed time consistent with expiry/cleanup;
cause of every removal not independently established). One active test
matter with two linked clients; nine assignment history events (five
assignments and four revocations). Four hearings: one scheduled, one
completed/adjourned, one completed/heard, one cancelled. Twelve hearing
lifecycle entries and twelve detailed revision entries, including two
reasoned Owner terminal corrections; three approved publication snapshots,
two withdrawals (one automatic invalidation, one manual), one still
published and one approved client account only. Approved and unapproved
client memberships are separate. Fifty-nine audit events across 29 action
types: 46 Owner and 13 Associate A; zero Associate B, Accounts or Client
mutations; 22 matter, 20 hearing, 6 client, 6 onboarding and 5 staff
events. These are application mutation audit records, not proof of
logging every rejected request. Database queries reported no writes;
foreign-key check empty. Operator confirmed original deployed version,
clean candidate and no migrations pending.

### Provider and production observations

Cloudflare Zero Trust Free, 4/50 seats used, USD 0/month; application
session duration 8 hours, application-specific MFA enabled with
authenticator, biometric and security-key options; exact custom MFA
duration was not readable from browser inspection. Global MFA default
off (application override verified), global identity-provider MFA override
off. Auth0 team Free, USD 0/month, 25,000 external active users, 1,000 M2M
tokens; dashboard comparison lists one tenant and zero enrolled MFA factors
on Free. Trial banner reported 17 days remaining on 2026-12-07. Auth0
tenant MFA policy Never; all factors disabled. Staff MFA is enforced
at Cloudflare, not independently at Auth0; clients use Auth0 password
authentication plus application authorization. No paid upgrade or
provider setting change performed. Verify post-trial authentication and
all required features, resolve separate production identity environment
within entitlement, separate infrastructure administrators from client
identities, assess stronger client authentication before sensitive
document/financial access. Free-plan pricing and entitlement observations
are point-in-time, not guarantees. No claim of free production hosting.

### Open gates and limitations

- Preserve security constraints and approved scope in R01–R20. R12
  invalidates on every successful hearing revision, even notes-only/no-op,
  not just material changes. Independent matter edits preserve the approved
  snapshot; archived visibility and restoration behavior tested. Owner
  decision on intentional differences and retention still required.
- Local supplemental matrix uses synthetic authenticated sessions, valid
  simulated Access identity and same-origin minimal form bodies; role
  checks precede form parsing. It is not a live perimeter test or a
  comprehensive valid-form authorization proof. Existing detailed tests
  cover guarded mutations. Live Accounts POST gap and credential replay
  remain; no weakening CSP or exporting real tokens to exercise them.
- Client representative membership grant/revoke and live closed-hearing
  forbidden POST not independently exercised as full live cases; local
  coverage and live scope/lifecycle evidence are distinct.
- No independent penetration test, exhaustive browser-history/privacy
  inspection, live disaster recovery, definitive sub-second audit
  ordering, or proof of immediate termination of already in-flight reads.
  Provider session invalidation tested in selected browser profiles only.
  Temporary provisioning tokens revoked via provider UI, not replayed.
  Retention/recovery and post-trial checks remain production gates.
- No production deployment, real-client onboarding, Drive enablement,
  role widening or merge authorized by this record. Application source
  remains the tested candidate; a subsequent docs/tests-only commit
  does not constitute a new live deployment. CI must pass at its exact
  head before Owner approval.

### Deferred UI refinement register (19 items)

All are pending; register preserves original identifiers, including
overlapping proposals. Labels are consolidated descriptions, not new
implementation approvals. UI-004/UI-014 overlap; UI-005/UI-001/UI-019
and UI-008/UI-013/UI-019 also overlap. Deduplicate during design review,
not by silently removing identifiers. Preserve privacy, non-enumeration,
same-origin protections and authorization.

| ID | Refinement |
| --- | --- |
| UI-001 | Styled error messages instead of raw JSON or unstyled errors. |
| UI-002 | Improve conflict messages without exposing private records or authorization details. |
| UI-003 | Correct return navigation, including onboarding-specific back destination. |
| UI-004 | Handle extraneous tracking parameters safely. |
| UI-005 | Branded access-denied pages without revealing restricted resources. |
| UI-006 | Fixed viewport-height sidebar, independently scrollable/collapsible where appropriate. |
| UI-007 | Indian date format and 12-hour AM/PM time display; retain canonical storage. |
| UI-008 | Session expiry handling and safe recovery, no automatic replay of unsaved mutations. |
| UI-009 | Branded portal root/login entry and logout/session recovery rather than raw JSON. |
| UI-010 | Opt-in Remember me / trusted device; duration and revocation subject to security and entitlement review. |
| UI-011 | Simplify authentication friction without bypassing either required layer. |
| UI-012 | Session expiry warning and safe reauthentication. |
| UI-013 | Remember authorized destination after login; prevent open redirects and stale action replay. |
| UI-014 | Recognized tracking query parameter handling and clean-link copying; retain strict validation of security-sensitive fields. |
| UI-015 | Verified authenticated name/email in My Account; Owner display name currently unset. |
| UI-016 | Reduce excessive workspace scrolling; compact sections, tabs, collapsible history, responsive fixed navigation and server-side confidentiality. |
| UI-017 | Proposed mandatory matter lifecycle reasons and confirmation, with audit actor/time/previous/resulting status; requires Owner decision. |
| UI-018 | Branded responsive Client Portal dashboard, approved publication cards; future case/document/invoice/payment/account features separately authorized. |
| UI-019 | Branded role-appropriate sign-out/login pages; avoid presenting staff-only Cloudflare logout instructions to clients. |

Office usability preference: an eight-hour workday session and optional
trusted-device convenience were proposed, not implemented; current portal
session is one hour absolute. No UI change or session extension is included
in the acceptance commit.
