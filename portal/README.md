# AK Chambers Portal — Phase 1 foundation

Status: development only; no live client data, authentication provider or cloud resources connected. Existing public website remains unchanged. This directory is excluded from GitHub Pages by the root Jekyll config and the deployment boundary validator. Because the repository is public, source code is public even when excluded from Pages.

## Architecture

One repository; independently deployed Cloudflare Worker; D1 for relational records; private R2 for documents in a later phase. Proposed host: portal.chambersofak.in, with /office and /client namespaces. No public route, workers.dev endpoint, or preview URL is enabled in this initial configuration. No route provides private records. The health endpoint returns only a generic service status. No hardcoded user, password, token, real case data or secret.

## Local verification

From the repository root, run:

    node --test portal/tests/*.test.mjs
    node tools/validate-deployment-boundary.js

From portal/, with Wrangler installed and an authenticated Cloudflare account, run wrangler dev for local-only health testing. Do not deploy the Worker or create custom domains until the staging identity provider and environment bindings have been configured. Use synthetic data only.

## Phase 1 next steps

1. Establish staging Worker, D1 and private R2 resources in the existing Cloudflare account. Separate production resources and credentials.
2. Select and configure managed OIDC identity provider with invitation-only accounts, verified email, MFA for staff, server-held sessions, CSRF protection and safe password recovery. Match immutable issuer/subject pairs; never trust a role supplied by the browser.
3. Add API middleware deriving authenticated principals from verified sessions and active database memberships; load matter assignments and client associations from D1 for each request. The pure policy helpers are not authentication.
4. Apply the SQL migration only to a new staging D1 database. Test schema, foreign keys and cross-client denial using synthetic fixtures.
5. Implement client/matter forms and authenticated office/client views. Only release deliberately approved hearing summaries and documents. Establish audit logging and revocation before onboarding.
6. Add billing based on Stable v1 accounting behavior, then documents, expenses, calendar and migration.

## Release gates

Verify public site build excludes portal/ including SQL and config files (and excludes secrets from git entirely). Confirm Cloudflare public website deployment settings separately if not using GitHub Pages. No production data before access-control integration tests, backup/restore tests, document authorization tests and legal privacy review. Do not import real records into previews, logs, tests, or this repository.
