# Active Documentation Index

Last reconciled: **6 December 2026**

Use this file to identify current instructions and project status. Older static-site and October status documents are historical where inconsistent with the Astro production workflow. The public website source is astro-migration; main is separate portal/legacy development.

## Status definitions (6 December 2026)

- **Production:** implemented in the public website; do not infer that Google has indexed every URL.
- **Active operations:** maintained or executed as ongoing website, publishing, legal-review or SEO work.
- **Awaiting external evidence:** needs Search Console, analytics, approval or browser evidence rather than an unverified code-level claim.
- **Conditional:** implement only after specified approval, account status or search-demand checkpoint.
- **Deferred / planned:** not currently authorised as a production feature; not a blocker for routine article publication.
- **Historical:** preserves an older plan or checkpoint but must not override current operational documentation.

The independently verified production release `7e68a5aaa485dd90e559a5861ffd5ce8fbf13003` contains **73** articles (51 legacy + 22 native), **73** RSS items and **110** canonical sitemap URLs. These are release totals, not Google indexed counts.

## Start here

| Document | Status | Purpose |
|---|---|---|
| `docs/PROJECT_ROADMAP.md` | Active | Current state, completed work and next phases |
| `docs/maintenance/ACTIVE_DOCUMENTATION_INDEX.md` | Active | Documentation inventory and status |
| `README.md` | Active | Repository operating overview |
| `CHANGELOG.md` | Active | Chronological implementation record |
| `docs/maintenance/README.md` | Active | Maintenance-folder map |

## Production theme and architecture

| Document | Status |
|---|---|
| `docs/maintenance/theme/THEME_SYSTEM.md` | Production |
| `docs/maintenance/theme/CITADEL_OF_KANG_THEME.md` | Production reference; standalone extraction deferred |
| `docs/maintenance/theme/CITADEL_PRODUCTION_MODULE_INVENTORY.md` | Production |
| `docs/maintenance/theme/CITADEL_V1_ROLLBACK.md` | Production rollback |
| `docs/maintenance/theme/CITADEL_GLOBAL_SHELL.md` | Production |
| `docs/maintenance/theme/CITADEL_MODULE_CONTRACTS.md` | Active standard |
| `docs/maintenance/theme/CITADEL_PUBLIC_CONFIG_SCHEMA.md` | Production configuration |
| `docs/maintenance/theme/CITADEL_LOCAL_VALIDATION.md` | Active validation |
| `docs/maintenance/theme/CITADEL_PRODUCTION_FINALIZATION_CHECKLIST.md` | Completed Phase 1 record |

## Production publishing and article standards

| Document | Status |
|---|---|
| `astro-site/migration/PUBLISHING.md` | Current production publishing authority |
| `astro-site/deployment/OPERATIONS.md` | Current deployment authority |
| `astro-site/deployment/MONITORING.md` | Current monitoring authority |
| `docs/maintenance/publishing/ARTICLE_PUBLISHING_WORKFLOW.md` | Legacy HTML reference; not native Astro instructions |
| `docs/maintenance/publishing/ARTICLE_HTML_TEMPLATE.md` | Legacy template |
| `docs/maintenance/publishing/ARTICLE_REUSABLE_MODULES.md` | Production reference |
| `docs/maintenance/publishing/CHAMBERS_ARTICLE_AND_SOCIAL_GUIDELINES.md` | Active standard |
| `docs/maintenance/operations/LEGAL_DOCUMENTATION_MAINTENANCE.md` | Active operations |
| `docs/maintenance/operations/SOCIAL_MEDIA_DISTRIBUTION_WORKFLOW.md` | Active operations |

## Production page/module documentation

| Document | Status |
|---|---|
| `docs/maintenance/modules/article-index.md` | Production |
| `docs/maintenance/modules/article-footer.md` | Production |
| `docs/maintenance/modules/navigation.md` | Production |
| `docs/maintenance/modules/enquiry-form.md` | Production |
| `docs/maintenance/templates/CITADEL_HOME_PAGE_TEMPLATE.md` | Production |
| `docs/maintenance/templates/CITADEL_PRACTICE_PAGE_TEMPLATE.md` | Production |
| `docs/maintenance/templates/CITADEL_CONTACT_PAGE_TEMPLATE.md` | Production |
| `docs/maintenance/templates/CITADEL_ENQUIRY_PAGE_TEMPLATE.md` | Production |
| `docs/maintenance/templates/CITADEL_GENERAL_CONTENT_PAGE_TEMPLATE.md` | Production |
| `docs/maintenance/templates/CITADEL_BLOG_PAGE_MODULE.md` | Production |

## Planned module/product documentation

| Document | Status |
|---|---|
| `docs/maintenance/modules/reading-time.md` | Planned; not wired into production |
| `docs/maintenance/modules/reading-progress.md` | Standalone extraction deferred; in-page behavior already present |
| `docs/maintenance/modules/article-comments.md` | Planned; backend and moderation required |
| `docs/maintenance/product/CITADEL_OF_KANG_THEME_MANAGER.md` | Deferred; no authenticated CMS |
| `docs/maintenance/product/CLIENT_PORTAL_ROADMAP.md` | Separate staging track; current implementation evidence on main in portal/ |

## Standards

- `docs/maintenance/standards/CITADEL_ACCESSIBILITY_CHECKLIST.md`
- `docs/maintenance/standards/CITADEL_MOBILE_COMPATIBILITY_RULE.md`
- `docs/maintenance/standards/CITADEL_ZERO_TOLERANCE_CODE_STANDARD.md`
- `docs/maintenance/standards/CHAMBERS_OF_AK_ZERO_TOLERANCE_WEBSITE_STANDARD.md`
- `docs/maintenance/standards/ONE_COMMAND_MANUAL_PATCH_STANDARD.md`

## Active SEO, content and platform operations

| Document | Status |
|---|---|
| `docs/planning/SEARCH_APPEARANCE_MSME_TOPICAL_AUTHORITY_ROADMAP.md` | Active supporting plan |
| `docs/planning/CONTENT_CALENDAR_AND_TOPIC_QUEUE.md` | Active content queue |
| `docs/seo/SEO_ROADMAP.txt` | Active search strategy |
| `docs/planning/CHAMBERS_OF_AK_PLATFORM_V2_ROADMAP.md` | Active product boundaries and proposed development |
| `docs/planning/LEGAL_MONITORING_AND_ORIGINAL_ARTICLE_WORKFLOW.md` | Active monitoring workflow |
| `docs/planning/LEGAL_MONITORING_OUTPUT_TEMPLATE.md` | Active template |
| `docs/planning/LEGAL_SOURCE_WATCHLIST.md` | Active source list |
| `docs/planning/ADSENSE_APPROVAL_AND_ARTICLE_ADS_PLAN.md` | Conditional; approval unverified |
| `docs/planning/TEAM_PAGE_AGENDA.md` | Waiting for approved team details |
| `docs/google/GOOGLE_SETUP.md` | Active operations |
| `docs/google/GOOGLE_BUSINESS_PROFILE_CHECKLIST.txt` | Active checklist |
| `docs/wiki/WORKFLOW.md` | Supporting workflow mirror |

## Historical and superseded planning

- `docs/planning/NEXT_WEBSITE_UPGRADE_AGENDA.md`: compatibility pointer to `docs/archive/historical-planning/NEXT_WEBSITE_UPGRADE_AGENDA_2026-05.md`.
- `docs/planning/SEO_GROWTH_AGENDA.md`: compatibility pointer to `docs/archive/historical-planning/SEO_GROWTH_AGENDA_2026-05.md`.
- `docs/maintenance/audits/PHASE_4A_BATCH6_PLAN.md`: compatibility pointer to `docs/archive/historical-planning/PHASE_4A_BATCH6_PLAN_2026-07.md`.

All three archived documents are **historical**, not current work queues. The original paths remain as short pointers to avoid breaking old references.
- `docs/codex/HANDOFF.md` is the single current Codex-only handoff after reconciliation; the May completion records under it remain historical.

Do not infer a live pause from old plans. The active publication and Google follow-up statuses appear in the master roadmap.

## Archive

Historical material is retained under:

```text
docs/archive/superseded-maintenance/
docs/archive/status-snapshots/
docs/archive/monitoring-snapshots/
docs/archive/historical-planning/
docs/theme-lab/
```

Archived documents are not current operating instructions and are excluded from active-document validation.
