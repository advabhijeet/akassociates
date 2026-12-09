# P04 — Billing and Accounts Management

Status: Owner approved P04 architecture on 2026-12-08: Owner-only invoice
issuance, configurable tax handling (not activated before review), legacy
document formats. Base P03D merge e982d37d6466f680220bc680d8d7b6d1603bfaee. Staging-only development.
This document extends the Stable v1 Accounts Contract in REQUIREMENTS.md;
it does not replace that contract or grant production approval.

## Roadmap

1. P04.1 financial architecture, permission policy, exact-money/date primitives,
   then additive schema in reviewed increments.
2. P04.2 engagement fee arrangements and optional quotations.
3. P04.3 invoice drafts, issuance, revision, cancellation and numbering.
4. P04.4 actual receipts, refunds and reversals.
5. P04.5 allocations, advance balances, outstanding invoices.
6. P04.6 monthly and Indian financial-year client statements.
7. P04.7 legacy-format PDFs and immutable historical document versions.
8. P04.8 dashboard, reconciliation, detailed financial audit.
9. P04.9 integrated local and synthetic staging acceptance.

P05 retains full expense/reimbursement workflow, document management and
calendar/reminders. P04 can represent approved reimbursable invoice line
items. P06 remains the client financial publication and production gate.
No payment gateway, bank integration, automatic demand, automatic tax
filing, general ledger, or outcome-contingent fee engine in P04.

## Permission contract

All future billing routes must explicitly authenticate the existing staff
portal session and matching immutable Access identity and enforce the
specific financial action before reading or writing records. A fresh
transaction-time authorization and revision check is required on writes.
The existing broad canManageBilling helper is eligibility only, not an
operation authorization. The new pure billing-policy module is likewise
not authentication; supply only verified server-derived active principals.
Do not infer billing authority from assigned legal matters, supplied IDs,
client membership or UI visibility.

| Financial action | Owner | Accounts | Associate / Client in P04 |
| --- | --- | --- | --- |
| Financial dashboard, billing identifiers, ledgers, invoice/receipt views | Yes | Yes | No |
| Fee arrangements and billing profile maintenance | Yes | No (read only) | No |
| Quotation and invoice drafts | Yes | Yes | No |
| Approve quotation; issue/revise/cancel invoice | Yes | No | No |
| Record actual receipt; allocate or hold as advance | Yes | Yes | No |
| Approve refunds/reversals and adjustments | Yes | No | No |
| Financial settings, numbering, tax settings | Yes | No | No |
| Consolidated reports / financial audit | Yes | Reports only; detailed audit Owner-only initially | No |

Accounts billing picker exposes only approved billing identifiers and
necessary billing details, not legal notes, hearings, staff assignment
history, full matter directories or client credentials. No changes to
existing legal permissions. Later P06 reads must be account-membership
scoped and limited to expressly issued/released snapshots; no internal
allocations, notes or firm reports. Client access remains disabled in P04.

## Accounting invariants and schema design (proposed, not yet migrated)

- Reuse clients, matters, matter_clients and users; each invoice has one
  liable client; matter link optional for independent work. Where linked,
  validate explicit client-matter association at creation/issuance.
  Never infer equal shares from multiple clients in one matter. Closure or
  archival must not erase or silently settle existing financial records.
  New charges on archived records require separate review; collection of
  existing dues and approved corrections must remain possible.
- Billing profiles: one client, bounded address and optional tax fields,
  revision and actor audit. Snapshot issued recipient/issuer details so
  later profile changes never alter historical documents.
- Fee arrangements: client, optional matter, fixed/appearance/stage/
  retainer/hourly/instalment/consultation terms, effective dates and
  explicit amounts; no automatic invoice or receipt. Quotes optional;
  draft and approval/version history independent of invoice.
- Invoice identity: client, optional matter, permanent FY sequence on
  issuance only; drafts have opaque IDs. Separate immutable issued/revised
  versions, line items and tax/rounding breakdown. Cancellation retained.
  Numbering scoped by approved series and FY, unique DB constraints;
  allocate transactionally, never COUNT(*) or MAX()+1. Legacy number
  pattern, revision suffix, sequence starting points, cross-FY correction
  rules and existing document samples must be confirmed before coding
  sequence allocation. Do not reuse cancelled numbers or delete issued rows.
- Payment identity: an actual receipt recorded once, dated, positive
  amount, currency, mode/reference and idempotent operation identity.
  Refund/reversal references original transaction, with reason, limits
  and Owner approval. No silent edits to posted amounts. Do not assume
  a bank reference alone globally unique. A repeated submission must not
  create another payment. TDS/adjustment is not cash received.
- Allocations: distinct links/events against invoice and receipt, same
  client and currency, amount positive, transactional caps; allocation
  does not create a ledger cash movement. FIFO by agreed deterministic
  issue-date/number/ID tie-break, specific invoice, or advance. Excess
  is held as advance unless operator expressly selects another allocation
  rule. Any revision/cancellation that affects allocations must reconcile
  in the same transaction, preserving before/after history. Never allocate
  more than available payment or collectible invoice. Define refund
  allocation release and cross-period treatment before implementation.
- Ledger: derive posted financial events, not mutable duplicated balance.
  Debit invoice/approved debit movement; credit actual receipt once and
  separately typed approved credit events. Refund/reversal has explicit
  sign and reference; adjustments cannot masquerade as receipts.
  Each month opens at prior close; fiscal year April 1–March 31; negative
  closing is client credit. Store effective civil date separately from UTC
  audit time. Backdated entries, cross-FY adjustments and historical
  restatement/version policy must be approved before posting.
- Outstanding = sum of collectible invoice residuals; advances = unapplied
  eligible payment credits. Net client balance is separate and can be
  negative; never equate gross receivables with net balance when advances
  exist. Dashboard distinguishes billed, collected, refunds, adjustments,
  gross overdue and advances. Ageing based on approved due-date policy.
- All monetary columns integer paise, INR explicit initially. Enforce
  SQLite integer storage/type and range checks and application safe-integer
  bounds; validate aggregates and overflow. Positive posted amount, signed
  net movement; never binary float currency math. Pure helper accepts
  canonical decimal rupee input at most two fractional digits and rejects
  rounding, coercion and overflow; use explicit exact arithmetic for
  sums. Rate/quantity, discount and GST rounding order requires approved
  rules before implementation; do not silently round inputs.
- Tax fields configurable but inactive: no inferred GST rate, reverse
  charge, exemption, registration, TDS rate or tax invoice/credit-note
  compliance. Review actual practice, registration and legacy templates
  before any calculation or statutory document. No current tax advice or
  legal conclusion in this architecture.
- Versioned PDF metadata, immutable content digest and private storage
  through approved provider abstraction. Do not generate public document
  URLs, store actual documents in GitHub or issue PDFs without verified
  legacy template. Snapshot and artifact publication require recoverable,
  idempotent workflow; external storage not part of D1 transaction.
- Financial audit event and detailed history must commit with every
  successful mutation, with actor, action, resource, reason when relevant,
  old/new revision and financial facts. Enforce transaction completeness
  independently of audit insert; validate forced rollback on actual local
  D1. No sensitive submitted values in logs. No destructive issued-record
  deletion. Legacy data imported only through separately reconciled,
  approved migration; opening balances must not double-count historical
  invoices and payments.

## P04.1 first increment

Implement isolated pure billing permission and INR/FY primitives plus
synthetic unit tests. No HTTP routes, UI, runtime wiring, schema migration,
external PDF provider, payment/number posting, tax calculation, credentials,
new dependencies, public site edits or remote deployment. This is a
foundational increment, not a complete billing engine. Additive table
migrations follow the verified field/legacy requirements; migrations must
preserve P03D and keep the prior 109 forbidden POST probes intact.
Explicit action inventory and denial tests are required as each new
billing endpoint is introduced. Existing financial eligibility helper
remains unchanged for compatibility; never use it alone for writes.

## Acceptance and outstanding gates

- Exact-head CI, dependency audit, actual local D1 tests, public deployment
  boundary, local migration/rollback and dry run before reviewed remote
  backup and synthetic staging deployment. Validate no role widening
  outside the billing namespace, no cross-client read or mutation,
  transaction-time revoked-session/Access checks, replay and stale forms,
  sequence concurrency, rounding/overflow, cancellation and allocation
  reconciliation, no silent audit loss, financial-year boundary and
  historical PDF versions. Reconcile against redacted/synthetic examples.
- Verify legacy quotation, invoice, receipt and statement formats, number
  series, revision rules, sample reconciliations, tax treatment and
  refund/adjustment workflow before implementing those specific features.
  Owner-only fee/profile maintenance and detailed audit are conservative
  initial decisions; review if delegation is needed.
- P03D refinement register and all security limitations remain open.
  No real client data, production activation, paid provider upgrade,
  Google Drive enablement or merge merely by approving this plan.


## P04.1B — additive billing profile storage

P04.1A exact 50f049e passed all three CI workflows, 91/91 tests, zero
reported vulnerabilities, existing local D1 smoke and public boundary
(run 47975148207). Migration 0014 adds billing_profiles (current version
pointer) and billing_profile_versions (one root and linear prior-version
links per client), plus an index enabling a composite FK to the matching
audit event ID, action, resource type and client ID. Historical snapshots
contain bounded billing name, optional address and mandatory revision
reason; no tax identifiers or inferred tax settings yet. Client profile
data is not auto-populated from existing clients; current pointers and
version links cannot cross accounts. Client archive preserves profiles.
Schema preserves prior data and does not by itself enforce immutable
history against arbitrary privileged SQL, current-pointer advancement,
or completeness of a successful application mutation. Future mutation
engine must atomically recheck live identity, active client eligibility
for creation, expected current revision, matched actor, affected rows
and audit/version/pointer completeness; do not rely on FK alone.
Additive upgrade, matching audit, field constraints, cross-client
reference rejection, root/fork rejection, historical retention and
failed-batch rollback are exercised in synthetic SQLite and actual
local D1 tests. No billing endpoints, tax functionality, number
allocation or external documents. Migration is committed only; do not
apply remotely until reviewed staging gate. Exact-head CI pending.


## P04.1C — billing profile mutation engine (backend first)

Exact 5c47b37 passed all three workflows, 94/94 tests, zero reported
vulnerabilities and actual local D1 0014 upgrade/rollback (portal run
47976600524). New isolated engine accepts only create/revise operations
from a verified active Owner, with exact path, Origin, bounded UTF-8
form, explicit field whitelist, session/action/client/revision-bound
15-minute HMAC token and operation UUID. It rechecks active client,
session, role, immutable Access mapping and prior version inside D1
batch. Audit, version and current pointer commit together; independent
client-table integrity sentinel aborts suppressed version/pointer writes;
suppressed audit produces no writes. Replay, concurrent stale revision,
cross-client token, archive, revocation, malformed input and forced
rollback are tested. Archived clients keep existing profiles; restore
before new profile/revision. Name/address snapshots and reason only;
tax fields remain deferred. No routes, UI, new migration or deployment
in this increment; workspace read/form integration follows after CI.
Privileged SQL tampering is outside application authorization; this is
not an independent security audit. Exact new-head CI pending.


## P04.1D — authenticated billing profile workspace

Exact d141fce passed 98/98 tests, all three CI workflows, zero reported
vulnerabilities, actual local D1 mutation/rollback and public boundary
(portal run 47999300098). Introduce GET /office/billing and
/office/billing/profiles/detail, private read POST /office/billing/search,
and Owner-only POST /office/billing/profiles/create and /revise. All
retain the existing staff session and Access mapping; billing operation
checks precede queries and forms. Owner and Accounts may search billing
identifiers and current billing names; active/archived/all filters and
25-row pagination. Directory includes clients without billing profiles,
which are never created automatically. Owner-only version history with
25-row pagination and revision reasons; Accounts sees only current
billing name/address and necessary client identifiers, no history,
legal records, forms for mutation, tax fields or financial balances.
Accounts search is a read-only POST; no expansion of legal permissions.
Archived clients remain readable; edits require restoration. Confidential
search uses body, not URL; opaque client IDs in details, no-store,
escaped HTML, hash-only CSS, same-origin form policy only on form pages.
Unknown/duplicate parameters rejected. Audit actor label is current
display name, not historical identity snapshot; timestamp/ID sorting
does not establish sub-second order. Existing P03D authorization matrix
unchanged; new authenticated tests cover billing roles, search,
pagination, profile lifecycle and privacy. No new migration, external
provider or deployment. Exact-head CI pending, then local rehearsal and
separately approved staging migration/deployment of 0014.

## P04.1E — qualified staging acceptance and P04.2A

Owner accepted P04.1 on 2026-12-08 subject to the limitations recorded in
[P04.1-ACCEPTANCE.md](P04.1-ACCEPTANCE.md). Accepted deployed runtime is
d61a58b509c2a81a9ddc2b06375694d2228021fa; 101/101 tests, three CI workflows,
0014 staging migration, role acceptance (qualified) and 30 final read
queries passed. P04.2A proposed business rules are documented in
[P04.2-FEE-ARRANGEMENTS.md](P04.2-FEE-ARRANGEMENTS.md). This is documentation
only; no new runtime changes, migrations, PR merge, production deployment
or Drive activation. P04.2B requires review of proposed schema rules.

## Owner billing operating specification (2026-12-08)

The Owner specified firm-wide FY serial reset to 001, registered client
name/UIN and case selection, multiple bill items/discounts/configurable
tax, issuance delivery to registered email and client portal with
optional messaging, payment instructions, client and firm dashboards,
accountant records, and future GST/MSME readiness. See
[BILLING-OPERATING-SPEC.md](BILLING-OPERATING-SPEC.md) for the detailed
requirements and review gates. Fee arrangements and quotations are
optional, not prerequisites for issuing bills. Existing P04.1 acceptance
and P04.2B schema remain unchanged; 0015 exact 0b7874a passed all three
workflows, 105/105 tests, zero reported vulnerabilities and local D1
acceptance (portal run 48127300122). No remote migration or delivery
activation. New implementation must respect the operating specification.

## Owner additions — issuer attribution and payment receipt (2026-12-09)

Each issued bill snapshots the authorized issuer's verified staff name
and designation, separate from draft preparer and immutable audit ID.
On verified payment record a unique actual receipt; when a bill clears,
prepare downloadable receipt delivery/paid confirmation without
recognizing cash twice for partial payments, advances or adjustments.
See BILLING-OPERATING-SPEC.md sections 10–11 for lifecycle, privacy,
receipt numbering and P04/P06 delivery gates. No runtime changes.
