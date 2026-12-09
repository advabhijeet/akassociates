# AK Chambers Portal — Staging foundation and authentication

Status: staging authentication deployed and exercised with synthetic client data; no live client case records or Google Drive authorization. Staging D1 migrations 0001–0003 applied locally and remotely. Public website files are not modified by the portal. This directory is excluded from GitHub Pages by the root Jekyll config and the deployment boundary validator. Because the repository is public, source code is public even when excluded from Pages.

## Architecture

One repository; independently deployed Cloudflare Worker; D1 for relational records; private Google Drive for authorised documents; R2 deferred. Staging host: portal-staging.chambersofak.in, with /office and /client namespaces. Production host is not deployed. The staging custom domain is declared in Wrangler; workers.dev and preview URLs remain disabled. No route provides private records. The health endpoint returns only a generic service status. No hardcoded user, password, token, real case data or secret.

## Local workspace layout (9 December 2026)

The owner consolidated the shared Git repository and linked worktrees under `D:\Codex\Chambers-of-AK`. The primary repository is `portal`, the application subdirectory is `portal\portal`, and the separate public Astro worktree is `website\astro-site`. Database exports and recovery evidence are kept under `backups` and `archive`; they are not application assets and must not be committed, deployed or deleted without separate clearance. Existing untracked Wrangler configuration and state were preserved. Git worktree repair and the original commit checks passed after relocation.

The primary portal checkout was verified on the historical `feature/ak-portal-office-workspace` at `9247c3a`; this is a local-path record, not confirmation that it contains the latest portal release candidate. Before any portal development, staging or migration operation, verify the exact branch, commit, working-tree status, dedicated rehearsal worktree and independent Cloudflare account against the current portal milestone documents. Use a dedicated worktree for each separately authorised rehearsal under the consolidated project root when practical. Do not switch or overwrite a dirty checkout or infer deployment readiness from this note. Public website publication remains exclusively on `astro-migration`. This path-only reconciliation does not authorise portal code changes, database migrations, deployment or real-client data.

## Local verification

From the repository root, run:

    cd portal
    npm install --ignore-scripts
    npm test
    cd ..
    node tools/validate-deployment-boundary.js

From portal/, with Wrangler installed and an authenticated Cloudflare account, run wrangler dev for local-only health testing. Do not deploy the Worker or create custom domains until the staging identity provider and environment bindings have been configured. Use synthetic data only.

## Current development steps

1. Staging D1 is provisioned and bound as DB; the staging Worker is deployed. Google Drive authorisation remains pending. Separate production resources and credentials.
2. Select and configure managed OIDC identity provider with invitation-only accounts, verified email, MFA for staff, server-held sessions, CSRF protection and safe password recovery. Match immutable issuer/subject pairs; never trust a role supplied by the browser.
3. Add API middleware deriving authenticated principals from verified sessions and active database memberships; load matter assignments and client associations from D1 for each request. The pure policy helpers are not authentication.
4. Initial schema applied to the dedicated staging database. Test foreign keys and cross-client denial using synthetic fixtures.
5. Implement client/matter forms and authenticated office/client views. Only release deliberately approved hearing summaries and documents. Establish audit logging and revocation before onboarding.
6. Add billing based on Stable v1 accounting behavior, then documents, expenses, calendar and migration.

## Release gates

Verify public site build excludes portal/ including SQL and config files (and excludes secrets from git entirely). Confirm Cloudflare public website deployment settings separately if not using GitHub Pages. No production data before access-control integration tests, backup/restore tests, document authorization tests and legal privacy review. Do not import real records into previews, logs, tests, or this repository.

## Staging D1 setup

The staging database binding is DB. From portal/, apply and inspect the migration locally first:

    npx wrangler d1 migrations list ak-chambers-db-staging --local
    npx wrangler d1 migrations apply ak-chambers-db-staging --local
    npx wrangler d1 execute ak-chambers-db-staging --local --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;"

After verifying the local schema, explicitly apply to the newly provisioned staging database:

    npx wrangler d1 migrations list ak-chambers-db-staging --remote
    npx wrangler d1 migrations apply ak-chambers-db-staging --remote
    npx wrangler d1 execute ak-chambers-db-staging --remote --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;"

Never target Rule & Ratio or a production database. No real client records in staging. Database IDs are resource identifiers, not credentials; Cloudflare credentials must remain outside this public repository. Local development remains local.

See [AUTHENTICATION.md](AUTHENTICATION.md) for P02E setup, gates and test requirements. Authentication and staff Access are disabled by default in source; use the explicit reviewed staging deployment command in AUTHENTICATION.md. The staging custom domain already exists; no production domain or Worker is configured.

## P03A office workspace
The authenticated /office route renders the staff dashboard. /api/office/session retains its JSON contract. See [OFFICE-WORKSPACE.md](OFFICE-WORKSPACE.md) for scope and staging gates.

## P03B client management (candidate)
Owner directory, detail, registration, editing, archive and restore are implemented on the feature branch, pending local D1 migration and live synthetic staging acceptance. Remote staging remains on P03A until explicitly deployed. See [CLIENT-MANAGEMENT.md](CLIENT-MANAGEMENT.md) for scope, security and release gates.
