# Chambers of AK Website

Public legal-information website: https://chambersofak.in. Repository `advabhijeet/akassociates`.

## Current operating position — 6 December 2026

- Public publishing source: `astro-migration`, Astro application in `astro-site/`.
- Live hosting: dedicated Cloudflare Worker `chambers-of-ak-production` (manual authorised deployment).
- Independently verified live release: `7e68a5aaa485dd90e559a5861ffd5ce8fbf13003` (IPR-008).
- Verified release totals: 73 articles, 110 canonical URLs, 75 Markdown representations, 31 MSME and 7 IPR articles. Not Google indexed totals.
- Default `main` contains legacy website files and separately developed secure portal. Do not publish the Astro public site from main.
- Never commit credentials, private case files, real client data or confidential enquiry information to this public repository.

## Authoritative documentation

- [Master roadmap](docs/PROJECT_ROADMAP.md)
- [Active documentation index](docs/maintenance/ACTIVE_DOCUMENTATION_INDEX.md)
- [Content queue](docs/planning/CONTENT_CALENDAR_AND_TOPIC_QUEUE.md)
- [Astro application instructions](astro-site/README.md)
- [Article publishing](astro-site/migration/PUBLISHING.md)
- [Production operations](astro-site/deployment/OPERATIONS.md)
- [Monitoring](astro-site/deployment/MONITORING.md)
- [Recovery](astro-site/deployment/RECOVERY.md)
- [Changelog](CHANGELOG.md)

## Release process

Branch from astro-migration. New articles use native Markdown in astro-site/src/content/articles/ and approved JPEG assets; 51 legacy articles retain their original HTML/registry source. Build with Node 22.23.4, npm ci and npm run build:production; follow the exact-candidate validation and manual Cloudflare deployment gates. Do not hand-edit dist or dist-production. Preserve canonical URLs, metadata, RSS, sitemap and Markdown negotiation. Independent live audit and browser verification precede targeted indexing requests. Do not infer actual indexing or field CWV from CI.

The existing Citadel visual design, accessible navigation, responsive layouts, article reading structure and enquiry/consent integrations remain maintained. Editorial CMS, standalone theme extraction, new ads and public comments remain conditional/planned. Portal development and staging gates are separate on main, under portal/; no production client data is authorised by this website roadmap.

Historical GitHub Pages/Jekyll instructions apply only to the legacy workflow, not the live Astro site. See Git history and archived documents for earlier snapshots.
