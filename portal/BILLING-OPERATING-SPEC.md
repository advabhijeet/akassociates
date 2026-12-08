# Billing operating specification — Owner requirements

Owner requirements received 2026-12-08. This is the controlling product
specification for P04 billing, read with the Stable v1 Accounts Contract
in REQUIREMENTS.md. These requirements (including the Owner's 2026-12-09 additions) extend earlier architecture;
they do not authorize a deployment, PR merge, real data migration,
provider activation or tax registration. Implementation details labelled
proposed require review at their respective gates.

## 1. Firm-wide financial-year numbering

One continuous bill serial sequence for Chambers of AK, across clients,
matters and case categories, reset to 001 on April 1 of each Indian FY.
Increment for each formally issued bill. Minimum three-digit serial
display proposed (001, 002, ..., 999, 1000); verify full legacy number
format, FY notation and overflow display before coding. Serial 001 in
different FYs is valid; full identity unique across FY and serial.
Drafts use opaque IDs, no serial consumed. Allocate next number
transactionally with issue audit and immutable invoice snapshot, never
COUNT(*) or MAX()+1. Retry/idempotency and concurrent issuance cannot
duplicate or consume extra numbers; cancelled numbers not reused.
For the current FY, reconcile legacy issued/cancelled numbers and
explicitly approve starting sequence; never reset mid-year or overwrite.
Proposed issue civil date determines FY; backdated/cross-FY issuance,
revision suffix/credit note rules and legacy series require confirmation.

## 2. Biller and billed-to identity

Biller fixed brand Chambers of AK; owner-configured, versioned legal
issuer name/address/contact/registration details when applicable.
Select registered client by name and UIN. Interpret UIN as internal
unique client code (existing clients.client_code) unless Owner specifies
another meaning. Do not confuse it with GST UIN, GSTIN, PAN or other
statutory identifiers. Active client and registered billing profile
required on issue under existing conservative policy; guide registration
if missing rather than invent details. One liable client per bill.
Issued version snapshots recipient/client code, billing name/address,
issuer identity, registration state, contact and payment instructions as
needed; later edits do not rewrite historical issued documents. No joint
liability inference. Keep confidential contact information out of
public routes and logs.

## 3. Case type and matter selection

Select case type from firm-managed categories; reuse existing matter
category data where possible, map/normalize without silently changing
legal records. Select matter from explicit associations for the selected
client; validate active eligible linked matter and category on server.
For matter-linked work, derive or validate case type against the selected
matter, do not allow conflicting type without approved correction.
Proposed explicit non-case/consultation option with nullable matter
for independent work, not a fabricated case record. Preserve historical
category and permitted matter identifier/description on issued snapshot.
Accounts picker projects only necessary client and matter identifiers
plus approved billing-facing type/description; no legal notes, hearings
or full legal directory. One optional linked matter per invoice initially;
multi-matter bills would require separate review.

## 4. Line items, amounts, discounts and configurable tax

Multiple invoice items with description, quantity, unit rate/amount,
line amount; optional link to exact fee arrangement version. Direct
manual invoice without a fee arrangement or quotation is supported.
Server independently calculates and validates every total; browser
preview not authority. INR integer paise; exact scaled quantities/rates,
bounded values, explicit rounding and discount/tax ordering approved
before implementation. Support fixed amount or percentage discounts
(proposed line-level or bill-level with clear scope, no double-count).
Keep original gross, discount, taxable/other base, tax breakdown,
rounding, net payable as separate snapshot fields. No negative total
or unapproved arbitrary tax amount. Distinguish reimbursement items
and professional fees; do not infer tax treatment. Tax controls
configurable but inactive until registration and applicable treatment
review. TDS is withholding/reconciliation, not a GST charge or cash
receipt. A bill must not become an invoice merely by filling a draft.

## 5. Issuance, delivery and client portal

Owner-only issuance remains approved; Accounts may prepare drafts.
On issue, atomically persist invoice/serial/version/audit and durable
delivery intent. Email to authorized registered client contact(s);
client portal publication of exact issued snapshot to explicit active
client memberships; optional message (SMS/WhatsApp or other approved
channel) only after provider, consent, confidentiality, cost and delivery
policy review. Do not use internal staff credentials or unverified
addresses. Delivery failures must not reverse issuance, consume another
serial or create another invoice. Proposed outbox/retry model: separate
email, message and portal states (pending/sent or released/failed),
idempotency by invoice version/channel/recipient, attempt metadata,
safe redacted errors, manual retry and no false sent claims. Attachment
versus authenticated portal link policy and recipient verification to
be reviewed; no public document URL or sensitive case details in SMS.
P04 prepares data and synthetic delivery adapter/tests; actual external
email/message sending and client publication are gated by explicit
approval and P06 security/release readiness. No live client delivery
or provider activation now. Prior approved legacy PDF format preserved.

## 6. Payment instructions

Owner-managed, versioned payment destinations: beneficiary name,
bank/account/IFSC, UPI ID, approved UPI QR code (static or exact amount
where supported after validation), optional payment reference guidance.
Select active verified destination, snapshot on issuance; never allow
client-supplied destination or silent modification of issued bill.
Account changes and settings are Owner-only audited; preview and verify
QR decodes to expected payee/destination and amount when applicable.
No actual bank details, UPI credentials or QR asset in GitHub or staging.
Payment instructions are not a payment gateway, bank feed or proof of
payment. Actual receipt recorded independently after verification.
No provider fees or integration assumed.

## 7. Client and firm accounts views

Internal per-client financial dashboard: billed, actual receipts,
gross outstanding, advances/unapplied credit, refunds/reversals,
approved adjustments/withholdings, net balance, invoice/receipt list
and FY/month ledger with opening/closing balance. Master firm dashboard:
same aggregated metrics with client/FY/date/status/case-type filters,
ageing based on approved due dates, collection and reconciliation
reports. Separate gross receivables from net client balances; never
count an allocation as a second receipt or infer cash from billed.
Ledger follows Stable v1; preserve partial payments, FIFO/specific
allocation and advance option. Client portal later shows own released
documents and approved balance/statement only, no internal allocation
notes, reports or other clients. Owner/Accounts permissions remain
unchanged; detailed audit Owner only.

## 8. Tax-filing and accounting records

Track each issued bill, all revisions/cancellations, actual receipts,
receipt date/mode/reference, refunds, reversals, allocations, approved
TDS/other adjustments, discounts, tax breakdown and audit history with
distinct civil transaction date and UTC recorded time. Provide FY and
month filters, exports for sales/invoice register, receipt register,
client ledgers, tax/withholding breakdown, outstanding/advance and
reconciliation reports. Proposed CSV and printable summaries, export
access controlled and audited; prevent spreadsheet formula injection
and exclude unrelated legal information. Preserve legacy numbering,
balances and archived PDFs; reconcile openings to avoid double-count.
Not an automatic tax return, full general ledger, tax determination
or replacement for a qualified accountant. Statutory retention,
return layouts and registration-specific reports require review.

## 9. GST and MSME/Udyam readiness

Owner-only versioned firm registration configuration with separate
optional GST and MSME/Udyam registration identity, effective dates,
registered legal name/address and verified status. Optional client tax
identity separate from client code. Store applicable tax treatment and
explicit rate/components, including no tax, exempt, reverse-charge or
forward-charge treatment where established by applicable review;
do not infer treatment from registration alone. Verify legal-services
tax obligations, eligibility for registration, place of supply,
document type, SAC, GST components, rounding, invoice/credit-note
requirements, TDS and effective-date transitions with qualified review
before enabling. Udyam registration is independent of GST; display
verified registration information only when applicable; no assumption
that registration creates legal entitlement to any particular remedy
or tax benefit. No retroactive GST charge or new registration number
on already issued snapshots. No tax/GST/MSME activation now.

## 10. Raised-by identity on billing documents (Owner addition 2026-12-09)

Every issued bill displays the actual authorized issuer's name and
designation, sourced from the verified active staff profile at issuance.
Snapshot both fields and internal actor ID atomically with the issued
invoice and audit; do not accept an arbitrary submitted issuer name or
infer professional designation from role. Require a verified nonblank
name/designation before issuance; guide Owner to complete own profile if
missing. Distinguish preparer from issuer when Accounts drafts and Owner
issues: retain preparer identity internally, display authorized issuer as
"Raised by" or approved legacy label. Optional public preparer label
requires review. Staff changes, suspension and later profile edits must
not alter issued historical identity snapshots. Existing Owner-only
issuance authority unchanged. No signature image or claim of digital
signature unless separately configured and verified.

## 11. Downloadable payment receipts and paid confirmation (Owner addition 2026-12-09)

When Chambers verifies actual payment, records it and clears the bill,
automatically prepare and deliver a downloadable payment receipt or
existing receipts with paid confirmation to the authorized registered
client email and secure client portal, once external delivery/release
is approved. Proposed default: one receipt for each actual verified
payment, including partial/advance payments, independent of how many
invoices it is allocated to. A final clearing payment produces its own
receipt and triggers a paid confirmation referencing the invoice and
relevant receipts; do not issue a second cash receipt for the entire
invoice if earlier partial receipts already exist. For a bill cleared
solely by advance allocation, credit, approved TDS or adjustment, send
paid/settled confirmation and applicable existing receipts, not a
fictitious new payment receipt. Distinguish paid from settled without
full cash collection. Client-facing disclosure limited to own invoice,
payments and released receipt references, not internal allocation notes.

Receipt snapshot includes unique receipt reference (separate numbering
policy to verify from legacy format before coding), Chambers identity,
client name/internal UIN, actual verified payment date and amount, mode,
safe transaction reference where appropriate, linked bill references
where known, recorded-by name/designation and authorized verification
actor where different. Actual payment date distinct from UTC posting
time. Record verification and receipt preparation intent atomically
with payment posting; final bill status derived from valid allocations,
approved adjustments and collectible residual, never an arbitrary
toggle or QR scan. Existing payment.record grant Owner/Accounts remains;
no new grants to issue invoices or approve refunds/reversals. Receipt
release authority and handling of different recorder/verifier identities
to be reviewed; no automatic production sending in P04.

Generate a private, versioned downloadable PDF; preserve prior receipt
and any refund/reversal/correction evidence. Durable receipt artifact
and delivery intent keyed by actual payment identity/version, channel
and authorized recipient; safe retries must not duplicate receipts,
cash entries, invoice serials or ledger movements. Paid-confirmation
delivery keyed by bill/version and settlement event; if later reopened
or reversed, do not silently overwrite prior documents or repeatedly
send without a new audited transition. Email attachment versus secure
authenticated link to review with confidentiality and recipient policy;
no public PDF URL. Portal shows own released receipts with download
control. Failed PDF generation/delivery remains retryable and separately
visible; cannot roll back a legitimate verified payment. P04.4 payment
identity and receipt intent, P04.5 clearance calculation, P04.7 receipt
PDF/outbox, P06 authorized delivery and client download. Confirm legacy
receipt format, numbering, signature and correction rules before
implementation. Test full, partial, advance, multi-invoice, TDS/credit
settlement, reversal, duplicate/retry and cross-client denial cases.

## Delivery sequence and gates

- P04.2 fee arrangements and optional quotations: supporting features,
  not mandatory prerequisites for bills.
- P04.3 invoice identity/sequence, matter/client selection, items,
  exact totals, discounts, issuer/payment instructions and draft/issue
  lifecycle; validate legacy template and current FY sequence first.
- P04.4 receipts/refunds/reversals; P04.5 allocations/advances;
  P04.6 monthly/FY ledgers; P04.7 historical PDF snapshots and
  private artifact/delivery workflow preparation; P04.8 individual
  and master dashboard plus accountant exports; P04.9 integrated staging.
- P06 explicit client publication and delivery authorization; evaluate
  email/message provider only when necessary, no paid service assumption.
- Acceptance: April 1 reset and concurrent issuance, legacy sequence
  continuity, direct invoice with no fee link, association validation,
  multiple items and exact totals/discounts, snapshot immutability,
  payment destination/QR correctness, idempotent outbox with failed
  channel retry, cross-client denial, partial receipt/advance and ledger
  reconciliation, tax-disabled and registration effective-date behavior,
  accountant export completeness. Synthetic staging only.

Open decisions before P04.3 implementation: actual legacy invoice/PDF
samples (redacted), full serial format and current FY latest issued or
cancelled number, due-date policy, approved quantity/discount/rounding
rules, tax treatment, verified firm/payment fields, case-category
normalization and non-case behavior. Before external delivery: provider,
authorized recipients, channel preferences and costs, privacy and release
gates. These details are not invented by this specification.
