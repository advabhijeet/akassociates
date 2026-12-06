# Chambers of AK — Public Website

Live website: https://chambersofak.in

**[Public Website and Development Guidebook](docs/PROJECT_ROADMAP.md)** — the authoritative reference for the roadmap, content queue, publishing, technical operations, search visibility, monitoring, CMS and public/portal boundaries.

Public website source: `astro-migration`; Astro application: `astro-site/`; hosting: authorised manual Cloudflare Worker deployment. The default `main` branch retains legacy code and the separately developed secure portal. Never deploy the Astro site from main or commit secrets or confidential client data to this public repository.

[Changelog](CHANGELOG.md) · [Specialist recovery runbook](astro-site/deployment/RECOVERY.md)

Read the guidebook before undertaking changes. Repository documentation commits do not themselves change the live website.
