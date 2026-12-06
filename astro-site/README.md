# Chambers of AK — Astro production

Live: https://chambersofak.in/ — Cloudflare Workers. Production source branch: astro-migration. Main retains legacy website files and separate portal development; it is not the Astro publishing target. Both public website Workers belong to the independent Chambers of AK Cloudflare account (`0a7afd23d15b4dd57a315e35331e510b`). Use the `chambers-of-ak` Wrangler profile and the explicit account-pinned configs; do not deploy to Rule and Ratio.

Node 22.23.4; run npm ci from astro-site/ before npm run dev, npm run build, npm run build:production. Normal build is NOINDEX; production build outputs dist-production. Never deploy dist as production.

Read the [Public Website and Development Guidebook](../docs/PROJECT_ROADMAP.md): Chapters 4–6 cover publishing, operations and monitoring. See [Recovery](deployment/RECOVERY.md) and the historical [Launch record](deployment/FINAL-MIGRATION-REPORT.md) for specialist evidence. Earlier AK-001–016 checkpoint files are historical, not current operating instructions.

Account separation instructions updated 4 December 2026. Changes require isolated candidate validation before promotion; keep main intact.
