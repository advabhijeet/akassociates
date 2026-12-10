# Office UI redesign — component standards and screen acceptance

Baseline: UI-01, PR #155, merged main add8110e795255d986a28e55568d90c676837a07. Backlog sources: PR #155 comments 7574335870 and 7574996144, Owner's direction to redesign each screen and defer minor cosmetic findings to consolidated phases.

## UI-02A: shared visual primitives (first implementation)
- Preserve the black/cream/gold brand, compact desktop navigation, mobile overlay drawer and existing responsive shell.
- Shared office-only CSS in src/office-ui.mjs: spacing scale, surface and control radius, heading hierarchy, input borders, minimum control heights, focus treatment, empty states and restrained status treatments. Include it in the existing stylesheet hash; do not introduce external assets or relax CSP.
- Status pills retain the existing label text; use fixed classes, escaped labels and a neutral fallback. Meaning must not depend on colour. Active is not a grant of permission; approved quotation is not acceptance, payment or delivery.
- Reuse known client type labels; do not change stored codes or expose hidden records.
- Currency display uses exact integer paise, two decimal places and Indian grouping. Keep canonical ungrouped numeric form inputs, arithmetic, storage and validation unchanged.
- Scope of this increment: office shell styles and initial directory presentation, not complete individual page redesigns. The client portal/authentication UI is a separate later phase.

## Screen-level implementation and acceptance inventory

| Screen or workflow | Phase | Required visual/usability result |
|---|---|---|
| Owner and Associate dashboards | UI-02C | Compact metrics, useful authorized quick actions, responsive upcoming hearings; replace explanatory placeholders where meaningful |
| Accounts dashboard | UI-02C | Authorized billing/fee/quotation summaries only; no fabricated receivables, invoices or cash balances |
| Clients directory (Owner / Associate) | UI-02B | Compact toolbar, correct counts, searchable/filterable list, desktop table and readable mobile records; no new access for Associate |
| Client detail, edit, registration, archive/restore | UI-02B / UI-03 | Clear identity and status, contextual actions, compact detail fields, consistent forms and validation; preserve archive safeguards |
| Matters directory and detail | UI-02B | Title and code readable, linked clients and assignments clear; preserve role-specific projections and matter status |
| Matter registration, edits, assignments, delegated edits and history | UI-03 | Organized fields, grouped related controls, clear edit/history distinction and confirmation; no role or state expansion |
| Hearings directory and detail | UI-02B | Compact date and status filters, readable mobile records, remove redundant headings, preserve matter links and scope |
| Scheduling, rescheduling, disposition, publication drafts and approvals | UI-03 | Clear state transitions, grouped forms and feedback; preserve Owner/Associate/Client confidentiality and publication boundary |
| Staff directory, profile, onboarding | UI-02B / UI-03 / UI-04 | Compact role/status filters, staff identity and profile clarity, usable invitation/verification/activation controls without conflating their distinct steps |
| Billing profiles directory and details | UI-02D | Remove repeated workspace navigation, readable profile metadata and registered status; preserve Accounts projection and Owner-only edits |
| Fee arrangements directory and detail/history | UI-02D | Correct amounts, visible selected version, understandable history labels/actions, responsive components and instalments; read-only snapshots remain immutable |
| Fee arrangement creation/revision/end | UI-03 | Consistent inputs, contextual fee basis and schedule fields, clear reasons/confirmations; retain canonical numeric input and validation |
| Quotations directory and detail/history | UI-02D | Distinguish current, retained approval, replacement and historical states; readable history and money; quotation identifiers depend on P04.3 numbering, not fabricated in UI-02 |
| Quotation creation/revision/approval/reopen/withdraw | UI-03 | Clear terms, versions, contextual actions and validation; no delivery/client acceptance features or new financial mutations |
| My account | UI-04 | Meaningful verified staff identity/designation, compact profile, session and access information; do not rewrite historical actor identity |
| Login, logout, session expiry and browser error pages | UI-04 | Branded, accessible HTML for browser flows where appropriate; preserve API response contracts and authentication/authorization security |
| Client portal dashboard, matter details, hearings and published updates | UI-04 / UI-05 | Separate client-facing visual hierarchy and responsive review; never expose internal notes, staff-only controls or financial metadata beyond existing permission |
| Every implemented route, all role variants | UI-05 | Integrated visual, responsive, keyboard, screen-reader semantics, consistency and usability audit, with explicit findings and evidence |

## Acceptance and deferral rules
1. Each phase has a bounded candidate, code review, CI, local regression, staging dry run, explicit staging deployment and representative live desktop/mobile acceptance. Preserve accepted baseline and rollback references. No automatic production portal deployment.
2. Review the actual individual screens, not just the shell. For each changed screen record route, role, viewport, permitted actions, empty/filter/pagination states where applicable, defects and disposition. At minimum verify desktop and narrow mobile; short-height drawer and keyboard behavior in UI-05.
3. Maintain scope and server-side permission enforcement, origin/session safeguards, output escaping, fixed CSP, form field contracts, pagination and audit/financial integrity. No schema changes in presentation phases unless separately specified and accepted.
4. Fix security, data-integrity, authorization, broken navigation and materially unusable controls before acceptance. Record other refinements in the appropriate subsequent phase; consolidate rather than repeatedly deploy isolated cosmetic changes.
5. Previously deferred UI-01 live checks: final drawer Escape/outside tap, desktop restoration and actual historical return-link navigation. Automated coverage and canonical destinations verified, but these interactions require integrated live acceptance.
6. Further backlog: mobile record cards versus accessible horizontal tables, compact filter toolbars, status labels, meaningful actor display names, quotation references and currency display, duplicate headings, useful role dashboards. Do not imply these are completed merely because a shared component exists.


## UI-02B.1 — Clients (Owner and Associate)
Accepted UI-02A baseline: PR #156, merge 946b01074ee40ea1b678d14aa569df2324482ca7. Scope: name-first desktop client table, narrow viewport cards (up to 850px), compact search with native status disclosure, Owner registration action, owner-only detail identity/status and Overview/Manage links, existing billing-profile link. Both directory representations use the identical role-filtered page of authorized rows; only one is displayed at each viewport; print retains the table. Owner name links open canonical details; Associates have no client-detail link, no registration or management actions and no new status projection. Native disclosure submits the original private POST q/status fields and retains applied filter on reload; no added scripts or storage. Query parsing on Owner detail alone accepts exactly one optional tab=overview or tab=manage; other unknown, duplicate or empty values fail closed. Canonical detail remains Overview, including after existing mutation redirects. Overview has no mutation forms and form-action none; Manage renders existing authorized edit/archive/restore forms with unchanged tokens, field contracts, state guards and audit behavior. No additional client-specific matter, audit, or financial data queries; future tabs require separately authorized projections. No schema or financial changes.

Acceptance: Owner and Associate desktop/mobile at 390×844 plus a narrow 320px and intermediate tablet viewport; name/code/type visibility, no page overflow, tab navigation/back, correct current tab, filter open/change/submit/clear and pagination, direct Manage role denial, archived restore vs active edit/archive controls. Long/multilingual names, empty search results and exact pagination are regression cases. Do not mutate real records in visual tests; use isolated synthetic testing for lifecycle. Full forms redesign remains UI-03.

Deferred Owner feedback from PR #156 (comments 7575511486, 7578916450, 7579052352, 7579102762, 7579569560): tabbed detail workspaces across modules; financial overview, contractual schedule visualization and later actual payment/receivable/expense analytics; derived paid/part-paid/upcoming/due/overdue status only after verified allocation ledger exists. No invented client/matter financial balances or records, or unsupported placeholder tabs. Preserve historical snapshot semantics, access boundaries, exact integer paise, and separate contractual schedules from invoices and actual receipts. Follow P04.4–P04.9 dependencies. Remaining UI-01/UI-02A live keyboard and cross-role checks carry into UI-05.


## UI-02B.2A — responsive matter directories and linked client matters
Base: accepted PR #157 merge 81f68e535a579e55ef4933ec8e96982f79dc7056; all three post-merge workflows passed.
- Owner and Associate matter directories reuse their existing authorized row projections, private POST search/status fields, pagination and ordering. Title-first desktop table and mobile/tablet cards preserve all projected metadata; Owner-only associated client count remains absent in Associate views.
- Replace the redundant native disclosure with a single labeled native status select in Clients and Matters for both roles. Preserve applied status, Clear, request validation and POST search privacy. No new scripts.
- Client detail page: escaped client name as H1, code/type/status summary, secondary navigation buttons, new Owner-only Matters tab. Related matters use an EXISTS predicate on matter_clients for the selected client, including active/closed/archived records with explicit status filter and bounded pagination; no unrelated clients, confidential notes, finances or mutation forms. Strictly allow matter_page and matter_status only on Matters tab; reject duplicate/invalid/unknown values. Canonical Overview and existing Manage form paths retained. Direct Associate, Accounts and Client access remains denied.
- Financials, non-litigation engagements and actual ledger-derived amounts remain later phases, not placeholders.
- Split UI-02B.2 into A (this candidate) and B (matter detail tabs and contextual actions). B will preserve existing assignment/client/history pagination, picker returns, hearing navigation, role-specific form tokens, audit history and lifecycle transitions. Existing matter detail remains unchanged in A rather than breaking canonical workflows before their targeted regression.
- Acceptance A: Owner/Associate desktop and mobile/tablet matter tables/cards, status/search/clear including no matching records, client-specific Matters links/filter/pagination and direct role denial; confirm escaped dynamic client H1, navigation controls, no horizontal page overflow and no unexpected mutation forms. Repeat simple Clients filter for both roles. No live record mutations needed. No schema changes.
