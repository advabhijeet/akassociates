# Chambers of AK — Master Roadmap

Last reconciled: **6 December 2026 (IST)**. Public production release: `7e68a5aaa485dd90e559a5861ffd5ce8fbf13003` (IPR-008). This is the active project roadmap; historical plans are not production instructions.

## Product boundaries and current state

| Track | Status | Source of truth |
|---|---|---|
| Public website | Production; Astro static build on Cloudflare Worker | `astro-migration`, `astro-site/` |
| Citadel visual system | Production design; maintain responsive, accessible UI | Astro components and shared assets |
| Editorial workflow | Active native Markdown publishing, owner approval, exact-candidate CI, manual Cloudflare release | `astro-site/migration/PUBLISHING.md` |
| Search and analytics | Technical validation implemented; actual index coverage, field CWV and conversion reporting require fresh evidence | `astro-site/deployment/MONITORING.md` |
| Authenticated editorial CMS | Proposed; no approved implementation | Separate protected management layer |
| Secure chambers portal | Separate staging development, not a live client product | `main`, `portal/`; portal-specific documentation and gates |
| Standalone Citadel theme | Deferred | Historical theme-lab records |

Never publish the Astro site from main or merge unrelated portal changes into the website. Public repository source and assets must not contain confidential client records, credentials or private documents. Keep Cloudflare accounts and environments separate.

## Verified public baseline

| Metric | Value |
|---|---:|
| Static routes | 116 |
| Indexable canonical pages / sitemap URLs | 110 |
| Published articles / RSS items | 73 |
| Legacy article sources | 51 |
| Native published Markdown articles | 22 |
| MSME hub articles | 31 |
| IPR articles (excluding practice hub) | 7 |
| Negotiated Markdown representations | 75 |
| Link checks | 5550 |
| Local image checks | 1029 |
| JSON-LD entries | 247 |
| Blocking SEO errors | 0 |

IPR-008 Trademark Renewal and Restoration: PR #133, exact independent Linux/Windows validation [47660390954](https://github.com/advabhijeet/akassociates/actions/runs/47660390954), post-promotion CI 47669301495/47669301511/47669301542, Worker version `1c8fe042-f1e0-4580-a9bc-f2391b0a1ce4`, successful [live audit 47670709826](https://github.com/advabhijeet/akassociates/actions/runs/47670709826). Owner supplied Search Console live-test and indexing-request confirmation on 6 December; actual Google indexing unverified. The legal-tools JSON-LD applicability warning remains non-blocking. IPR-008 explicitly qualifies full R. Booma Rani judgment, appellate status, PDF visual verification and authenticated TM-R interface limitations.

## Execution priorities

1. Reconcile documentation before further editorial work. Maintain an exact release record, including the separate live SHA.
2. Audit MSME ODR/Samadhaan and state-specific filing instructions; verify official transition dates and MSMED Amendment Act 2026 commencement, rules and judgments before edits. Preserve established canonical URLs; maintain 31-article cluster and expand only for distinct intent.
3. Evaluate IPR-009 trademark infringement and passing off, then rectification, assignment/licensing, industrial designs and other IPR topics. Research and owner approval remain mandatory.
4. Obtain fresh Search Console and Bing/GA4 evidence; address indexing, query gaps, low CTR and legal-content decay. Preserve Patna/Bihar positioning and accurate jurisdictional scope; MSME remains the primary visibility priority.
5. Expand arbitration, NI Act, commercial recovery, property/RERA, consumer and SARFAESI coverage using the topic queue. Avoid redundant articles and thin location pages.
6. Audit current calculators and resources before proposing new tools. Possible extensions: trademark renewal/fee estimator, limitation and interest tools, document checklists and official legal-resource directory. Require statutory assumptions, boundary tests and appropriate disclaimers.
7. Evaluate authorised editorial CMS and controlled deployment automation without replacing the stable Astro public architecture. Preserve legal approval, preview, exact-commit validation, production authorization, live audit and rollback.
8. Continue secure portal work independently according to portal-specific milestones and explicit staging/production gates.

## Proposed planning horizons (not deadlines or approved release commitments)

| Period | Focus |
|---|---|
| December 2026 | MSME legal-content review, IPR enforcement, fresh search evidence |
| January 2027 | Arbitration/NI Act and selective content refresh |
| February 2027 | Legal tools, checklists, practice-page quality |
| March 2027 | CMS/controlled automation architecture |
| April–June 2027 | Approved CMS implementation and operational integrations, subject to security and capacity |

Directional article milestones: 100 then 200 total, selective MSME expansion toward 50+, IPR toward 15 then 25+. No quotas; quality and search intent take precedence. Actual indexing, rankings, conversion or revenue outcomes are not guaranteed. See the monitoring plan for the separate evidence-based search targets.

## Standing requirements

- Use official legal sources and disclose material verification limits. No invented citations, outcome promises, misleading specialization/location claims or solicitation. No embedded promotional article enquiry CTAs; retain the shared informational disclaimer.
- Keep canonical URLs, primary-source links, accessibility, consent, metadata, RSS, sitemap, structured data, and negotiated Markdown correct. Do not hand-edit generated output.
- Preserve original publication dates, change modified dates for substantive revisions only, and use unbranded editorial artwork without official-affiliation implications.
- No paid services, ads, public comments, new service pages, team profiles, portal production data or automatic deployment without applicable owner approval.
- Document-only commits also change generated release markers if deployed; compare HTML hashes and use the normal release gate before any production promotion. Do not send IndexNow for documentation-only changes.
- Check current portal evidence in main, not this branch's old portal notes; never infer live acceptance from merged code.

## Historical completed work (pre-Astro)

### Phase 0 — Initial repository and documentation organization

Completed in May 2026. Older maintenance plans were moved to the superseded archive and an active documentation index was created.

### Phase 1 — Citadel Production Finalization v1

Completed. Production modules, responsive behavior, light and dark mode, Global Shell, article modules, Insights modules and enquiry modules were reconciled and smoke-tested.

### Phase 2 — Thumbnail Frame Consistency v1

Completed. Article and card frames use a consistent 16:9 treatment and approved artwork remains visible without destructive cropping.

### Phase 3 — Article Structure Audit v1

Completed as a repeatable audit tool. Historic hardcoded batch labels inside the audit tool still require cleanup during a later tooling refinement.

### Phase 4/4.5 — Article and SEO stabilization

Substantially completed:

- article metadata and social images normalized;
- registry, sitemap and RSS brought into parity;
- static non-JavaScript Insights links generated;
- sitewide SEO validator added;
- Article 1–5 publishing run completed;
- structured-data image parity added;
- service-page schema validation repaired.

One known article-structure item remains: the promoter-reply RERA article needs a formal References / Sources section.

### Repository Cleanup Batch 1 — Deployment Boundary and Validator Integrity

Completed on 13 July 2026.

- internal documents, previews and tools removed from the public Pages artifact;
- custom 404 page added;
- service-schema validator defect fixed;
- sitewide SEO validation added to CI;
- two legacy `BlogPosting.image` mismatches corrected.

### Repository Cleanup Batch 2 — Documentation Consolidation

Completed on 13 July 2026.

- active documentation entry points and roadmap reconciled;
- stale documentation paths repaired;
- completed status and monitoring notes archived;
- theme documentation separated into production and theme-lab status;
- documentation validation added to CI.

### Repository Cleanup Batch 3 — Asset and Performance Cleanup

Completed on 13 July 2026.

- 25 active 1200 × 675 article-thumbnail PNG files converted to optimized JPEG derivatives;
- active thumbnail payload reduced from approximately 32.99 MB to 4.89 MB;
- original source images backed up locally before repository deletion;
- verified unreferenced image variants removed;
- byte-identical duplicate favicon removed;
- static and dynamic card thumbnails changed from CSS backgrounds to native lazy image elements;
- duplicate Homepage registry renderer removed;
- shared public CSS and JavaScript cache keys normalized;
- Global Shell clock reduced from per-second to per-minute updates;
- public-asset validation added to CI.

### Repository Cleanup Batch 4 — Service-Page Consolidation

Completed on 13 July 2026.

- consolidated three overlapping Bihar service pages into stronger Patna-and-Bihar canonical pages;
- preserved the former URLs as noindex redirect stubs;
- removed redirect sources from the sitemap and public internal-link graph;
- changed visible internal SEO labels to user-facing legal labels;
- differentiated Delhi NCR cheque-bounce preparation from Patna and Bihar;
- differentiated Noida/UP RERA and Gurugram/HRERA pages using authority-specific portal and record checks;
- added service-page consolidation validation to CI.

### Repository Cleanup Batch 5 — Citadel Theme Restart

Completed on 13 July 2026.

- tagged the pre-restart production baseline as `chambers-citadel-v1`;
- created public-safe configuration and a machine-readable production module manifest;
- split the public JavaScript bootstrap into config, core, Insights and loader runtimes;
- centralized feature-module paths, IDs and versions;
- migrated Global Shell and enquiry integration values into public configuration;
- moved 18 dormant or duplicate files outside the public asset tree;
- retained the previous Chambers theme as a documented rollback fallback;
- resumed neutral standalone extraction work under `docs/theme-lab/standalone-extraction/`;
- added Citadel runtime validation to GitHub Actions.


The October 48-article/83-URL snapshot and GitHub Pages operating instructions are historical. The former controlled Article 6–10 batch was not a publication ceiling. Current operations are in astro-site.
