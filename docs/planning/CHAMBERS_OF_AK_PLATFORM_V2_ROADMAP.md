# Chambers of AK Platform v2 Roadmap

Reconciled 6 December 2026. The May static-to-dynamic migration proposal is superseded by the deployed Astro/Cloudflare public site. Do not migrate a stable public website merely to add backend functions.

## Three independent layers

| Layer | Status | Boundary |
|---|---|---|
| Public website | Live Astro static output via Cloudflare Worker, astro-migration | Public articles/resources only; exact release and stable canonical URLs |
| Editorial Studio / CMS | Proposed, not implemented or approved for production | Authenticated owner/staff workflows; public-content storage only; explicit release authorization |
| Secure chambers portal | Separate staging development on main, portal/ | Worker/D1, managed OIDC, private storage authorization; no real client data or production onboarding |

Portal repository snapshot `a70a2639a5083438cd3d785ac2d01b721e98c35a` on main: P03C matter-management PR #119 merged. Portal documents record staging authentication and P03B client management, and P03C matter directory, creation/edit, lifecycle, add-only client association and private search/picker work. Latest live P03C acceptance, remote migration and deployment are not independently established by this reconciliation; check portal/MATTER-MANAGEMENT.md and exact staging evidence. P03D assignments/hearings/publication and P04 billing remain subsequent portal-specific milestones; private Drive authorization and production security gates remain separate. Do not infer staging or production release from merged code.

## Editorial Studio proposal

Start with a secure prototype: visual rich-text editing that round-trips to native Markdown; draft/revision management; references and statutory citations; artwork upload and 1200x675/640x360 optimisation; SEO and internal-link suggestions; preview; legal approval; exact candidate validation; explicit deployment authorization; live audit and search status. Preserve existing public URLs and author/date metadata. Evaluate Git-backed versus database-backed authoring before selecting architecture. Do not share secrets or private matter data with public content. Keep current manual publishing available as a fallback.

Potential enhancements: scheduled publications (approved workflow only), content review reminders, source/citation management and publishing analytics. Server-side search only when justified; enforce data partitioning and authorization. Public comments deferred pending confidentiality, moderation, spam and professional-responsibility review.

## Portal direction

Continue separately from public website: staff, clients, matters, assignments/hearings, explicitly approved client-facing updates, billing/expenses, private document access, calendar, communication and reporting. Follow the portal-specific sequence in main; this document is not authority to modify or deploy the portal. Require server-side authorization by matter, least privilege, MFA, secure sessions, audit logs, revocation, no indexing, backup/restore, privacy/retention review and production acceptance before real data. No public static admin page or frontend-only passwords.

## Release dependencies

Public site: Astro build and existing operations. CMS: owner-approved architecture and security review, then isolated prototype, test content, staged approval workflow and integration tests. Portal: independent staging, synthetic tests and explicit migration/production approval. No automatic cross-branch deployment. No paid services or actual client onboarding without approval.

Proposed planning horizon: CMS architecture March 2027 and implementation April–June only if approved and capacity permits. Not a deadline. Refer to docs/PROJECT_ROADMAP.md for prioritization.
