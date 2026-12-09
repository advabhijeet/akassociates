# Portal requirements — baseline

## Scope
Office: clients, matters, hearings, deadlines, assigned staff, documents, billing, expenses, reporting. Client: invitation-only access to own approved updates, hearing details, issued quotations/invoices, actual receipts, FY statements, shared documents. An organisation can have multiple representatives; clients and matters have many-to-many relations. No access based on guessable IDs or front-end visibility.

## Accounts contract (Stable v1)
Preserve invoice numbering by Indian financial year; separate draft/issued/revised/cancelled states. Never delete issued records. Revisions preserve previous PDF and internal reason. Cancellation excludes outstanding but retains history. Record actual receipts/refunds/reversals independently from internal allocations. Allocation options: FIFO oldest first, specific invoice, hold as advance. Statement shows actual payment once, not allocation split. Financial year April–March; monthly opening, actual transactions, monthly net movement and closing carry-forward; negative closing balance represents credit. Historical PDFs archived by version. Keep allocations, internal notes and consolidated reports private. Reconcile legacy opening balances and invoice/receipt totals before migration.

Use integer paise, explicit rounding and currency, unique financial-year invoice sequences, atomic D1 batch writes and idempotency constraints. Validate all inputs server-side. No tax assumptions: confirm invoice/receipt format and GST/TDS treatment before implementation. Preserve current branding and quotation/invoice layouts.

## Security requirements
Managed OIDC with verified accounts, staff MFA, active memberships, least privilege, short-lived server sessions, CSRF, rate limits and audit trails. Never trust client role/identity or object ID alone. Private Google Drive via a provider abstraction (R2 deferred); every read/upload requires scope check and explicit document registration. No public links or buckets, sensitive cache, secrets or client data in GitHub. Keep office and client response schemas separate, redact internal notes, use explicit publishing. Separate staging and production resources. Review applicable privacy and professional duties and confirm backup recovery.

## Milestones
P01 foundation and deployment exclusion (this change).
P02 staging identity integration, invitations and session enforcement.
P03 client/matter CRUD, assignments, hearing history, approved client updates.
P04 invoice/quotation, receipts, allocations, FY statements, reconciliation.
P05 expenses, document management, calendar/deadlines and reporting.
P06 client experience, migration, backup restoration and production acceptance.

## Acceptance criteria
Foundation: existing public deployment boundary enforced; no authenticated routes available until authentication integrated; synthetic tests only.
Identity: anonymous/expired/revoked sessions denied; cross-client and cross-role access denied on all APIs; verified identity and membership checked.
Billing: revision/cancellation retained, concurrent invoice numbering safe, receipt retries idempotent, allocations deterministic, ledger reconciles with historical samples; one actual receipt shown once.
Documents: private uploads/downloads, approval before client release, no cross-client access.
Production: independent staging verification, backup/restore demonstrated, no actual client data in public or test systems.

## Owner billing requirements — 2026-12-08

One firm-wide financial-year invoice serial sequence starting at 001
on April 1; continue reconciled legacy sequence in current FY. Select
registered client name/internal UIN and eligible case type/matter;
multiple line items with exact totals and configurable discounts/tax.
Issue as Chambers of AK with verified payment instructions (bank, UPI,
QR). Support delivery to authorized registered email and own client
portal, optional messaging subject to provider/release approval. Per-client
and firm-wide dashboards, ledger and FY accountant exports; preserve
all issued and actual receipt history. Future GST and MSME/Udyam
registration readiness without enabling unreviewed tax treatment.
Fee arrangement/quotation optional. Detailed scope and unresolved rules:
[BILLING-OPERATING-SPEC.md](BILLING-OPERATING-SPEC.md). Existing security,
financial, staging and P06 publication gates remain in force.

Owner additions (2026-12-09): issued bills show the authorized issuer's
verified name and designation, preserved in historical snapshots. On
verified payment and bill clearance, deliver downloadable receipt(s)
and paid confirmation to authorized client contacts and portal, subject
to existing delivery/release gates. One actual payment recorded once;
no duplicate receipt or fictitious cash movement on allocation or
non-cash settlement. See operating specification sections 10–11.
