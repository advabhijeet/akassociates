# AK Chambers Portal — Staging foundation and authentication

Status: development only; no live client data or authentication provider connected; staging D1 resource provisioned, schema applied locally and remotely. Existing public website remains unchanged. This directory is excluded from GitHub Pages by the root Jekyll config and the deployment boundary validator. Because the repository is public, source code is public even when excluded from Pages.

## Architecture

One repository; independently deployed Cloudflare Worker; D1 for relational records; private Google Drive for authorised documents; R2 deferred. Proposed host: portal.chambersofak.in, with /office and /client namespaces. No public route, workers.dev endpoint, or preview URL is enabled in this initial configuration. No route provides private records. The health endpoint returns only a generic service status. No hardcoded user, password, token, real case data or secret.

## Local verification

From the repository root, run:

    cd portal
    npm install --ignore-scripts
    npm test
    cd ..
    node tools/validate-deployment-boundary.js

From portal/, with Wrangler installed and an authenticated Cloudflare account, run wrangler dev for local-only health testing. Do not deploy the Worker or create custom domains until the staging identity provider and environment bindings have been configured. Use synthetic data only.

## Current development steps

1. Staging D1 is provisioned and bound as DB; Worker deployment and Google Drive authorisation remain pending. Separate production resources and credentials.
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

See [AUTHENTICATION.md](AUTHENTICATION.md) for P02E setup, gates and test requirements. Authentication and staff Access are disabled by default. No custom domain or Worker deployment is created by this change.
