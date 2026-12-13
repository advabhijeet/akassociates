# P02E — staging authentication implementation (review required)

This is a disabled-by-default code change only, not a deployment or security certification.
The public repository must never contain secrets, real account subjects, email addresses
used to provision staff, OAuth codes, tokens, or actual case records.

## Design
- Regular Auth0 web application: authorization code + S256 PKCE + browser-bound one-time
  state + nonce. Token exchange uses server-held client secret (client_secret_post);
  confirm this application setting. ID token RS256 signature, exact issuer/audience,
  expiration, issuance age, nonce and verified email checked using jose.
- Active users are pre-provisioned in D1 using immutable issuer/subject, no automatic
  account linking or signup. Current role and email checked each request; clients must
  have an active membership in an active client record.
- Random opaque portal session stored as SHA-256 digest, one-hour absolute expiry,
  Secure/HttpOnly/host-only/SameSite=Lax cookie. No refresh token or provider access
  token stored. Logout POST checks exact Origin, deletes session and redirects to Auth0
  logout. Cloudflare Access has a separate session and must be signed out separately
  using its documented logout flow; do not imply portal logout clears Access.
- Office requests require a valid signed Access application JWT with correct issuer,
  audience, type, time and an explicitly registered Access subject for the same active
  Auth0 staff user. Never accept an email header or use email alone to link accounts.
  MFA enforcement depends on the Access application's actual saved configuration;
  a valid JWT by itself does not establish that an MFA challenge happened.
- All other routes are unavailable. No actual documents or billing data returned.
  Future mutating endpoints must require session, role, object scope, CSRF and audit
  controls. Do not expose staff functions through shared or client APIs.

## Review and local checks (Node >=22.13)
Run npm install --ignore-scripts in portal/, review the generated package-lock.json
and npm audit output; commit the lockfile on this feature branch before release.
Run npm test and the root deployment boundary validator. Tests use synthetic
identities, real signed test JWTs and an in-memory SQLite adapter; they do not prove
D1 behavior, provider interoperability or Cloudflare MFA enforcement.

Apply 0002 locally using Wrangler; inspect the new tables and test D1 DELETE RETURNING
and atomic batch behavior before applying remotely. Never target other databases.
Keep PORTAL_AUTH_ENABLED and PORTAL_STAFF_ACCESS_ENABLED false until approved for
staging testing; do not change the production configuration.
Only add AUTH0_CLIENT_SECRET via Wrangler secret put or local ignored .dev.vars.
Do not paste the secret into chat, git, PowerShell command arguments or a log.
No actual secret is in this change.

## Staging activation gates
1. Verify saved Access custom MFA policy, cookie security, app path coverage (including
   nested paths), permitted identity source, plan entitlement and absence of bypass.
   Verify Auth0 database-only connection, password configuration, verified email,
   RS256, authorization-code grant and token endpoint auth method; no social connection
   on this app. Verify rate limiting/abuse controls before exposing login.
2. Review lockfile and tests, apply migration to staging only, configure secret and
   custom staging domain only after authorization. Use synthetic accounts and data.
3. Provision D1 test users with actual verified Auth0 issuer/subject; never seed from
   a decoded unverified token. Provision staff_access_identities with actual Access
   issuer/subject from verified administrative evidence. No public enrollment endpoint.
   Confirm email match across identity providers; suspend/revoke sessions for removal.
4. Enable auth for isolated staging; enable staff gate only after Access configuration
   reviewed. Test actual OTP/independent MFA enrollment and challenge, deny unknown
   users, invalid tokens, wrong subjects, revoked users, stale sessions, role changes,
   unauthenticated routes, nested paths and alternate hostname bypass. Test sign-out
   and reauthentication. Keep workers.dev and preview_urls disabled.
5. Verify complete end-to-end behaviour, rate limits, revocation, operational logging
   and cleanup of expired attempts/sessions, backup, privacy and production review.
   No real client data, Google Drive connection or production activation in P02E.

Provider references:
- https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/
- https://developers.cloudflare.com/cloudflare-one/access-controls/policies/mfa-requirements/
- https://auth0.com/docs/get-started/authentication-and-authorization-flow/authorization-code-flow
- https://github.com/panva/jose

## Staging abuse controls and cleanup (P02E hardening)
- Separate Cloudflare rate-limit bindings for GET /login (10 per 60 seconds) and
  GET /auth/callback (20 per 60 seconds), using the Cloudflare connecting IP
  before any authentication DB or provider work. Shared IPs can affect legitimate
  users; counters are approximate and location-local, not a global guarantee.
  Missing/failed limiter or missing client IP returns 503; excess returns 429
  with Retry-After. No IP is persisted in application DB or application logs.
  Confirm namespace IDs 80426001 and 80426002 do not collide with other account
  bindings; verify availability and runtime behaviour before enabling auth.
  No other Worker forwarding or untrusted ingress permitted.
- Atomic INSERT SELECT with a staging-wide cap of 500 outstanding login attempts;
  saturation returns 429. Expired attempts and sessions are deleted in batches
  of at most 500 per table; a 15-minute cron cleans both without requiring
  enabled authentication. Existing expiry enforcement remains independent.
  No new migration. Check scheduled handler, cap and actual limiter behaviour
  using local Wrangler and isolated staging before activating. A distributed
  attack can still exhaust Workers/D1 quotas or deny access; the Auth0 hosted
  login is independently protected by Auth0, not by these Worker limits.
- No user creation or automatic account linking endpoint. Initial owner
  provisioning is an explicit operator action: create an invite-only staging
  Auth0 database account, independently confirm verified email and immutable
  Auth0 user_id in the dashboard, and identify the same person's Access issuer
  and immutable subject via verified Access administrative evidence or a
  locally signature-verified application JWT. Never copy a bearer token to chat
  or a third-party decoder, never commit identity data. If the Access subject
  cannot be independently established, do not grant staff access. The operator
  inserts an active owner in users and the matching staff_access_identities row
  using private parameterized statements in one transaction, then tests both
  valid and mismatched identities. No actual provisioning is performed by this
  change; a verified local operator procedure is still required before activation.
- Verify deployment plan and quota impact (including other Workers on the same
  account), cron execution and retention; no paid upgrade authorised.
- Reference: https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/

## Temporary callback diagnosis
The staging callback can emit fixed diagnostic labels only when the text runtime
variable PORTAL_AUTH_DIAGNOSTICS is exactly "true". Default is off. Public error
responses, cookie attributes and validation rules remain unchanged. Labels identify
invalid state/code/cookie, unmatched attempt, exchange failure, ID token rejection,
user/role rejection, or session creation/write failure. Do not log exception text,
headers, request URL, identifiers, codes, tokens or cookie values. Platform request
metadata may independently contain sensitive callback URLs: never share raw tail
events or enable persistent invocation logging for this diagnostic. Disable the
flag after testing. Deploy only after local tests and explicit staging deployment
review; retain the existing staging domain, runtime flags, secret, bindings and cron.

## Token exchange runtime compatibility
Use redirect:"manual" and reject all non-success HTTP statuses, including redirects,
rather than relying on runtime-specific redirect:"error" support. Form parameters
are explicitly serialized. The opt-in diagnostic flag also reports fixed transport,
HTTP category and response parsing labels; never logs response bodies or exception
messages. The exchange tests use a simulated fetch, so live interoperability must
still be verified. No redirect is followed and no code exchange is retried.

## Database-backed authentication throttling (migration 0003)
Live tests did not observe 429 from the location-local binding; retain it as the
first layer. After an edge-admitted request, D1 atomically consumes a 60-second
window on the primary for the endpoint globally (login 60, callback 120), then for
a keyed IP fingerprint (login 10, callback 20). A rejected UPSERT returns no row.
Windows start with the first admitted request, not a sliding window; bursts around
reset boundaries remain possible. Per-IP limits apply only to a stable connecting
IP; global limits bound rotating addresses but can temporarily deny legitimate
requests during attack. These are conservative staging thresholds, not production
capacity sizing. Shared NAT users can share limits.
Generate a separate random 32-byte base64url PORTAL_RATE_LIMIT_KEY with a secure
local generator and upload directly as a Worker secret. No raw IP is stored in D1;
the HMAC fingerprint is pseudonymous, not anonymous. No secret or fingerprint
should be logged or copied into the repository. Missing key, database failure or
edge limiter failure denies login/callback with 503; existing sessions retain
their ordinary authorization checks. Cron deletes up to 4000 rate rows whose
window began at least 120 seconds ago, in addition to existing cleanup; verify
actual scheduling and retention. Apply 0003 locally, test against local D1 and
review before applying the additive migration to remote staging. Add the key before
deploying the new version. No changes to production or real client data.
Each edge-admitted request can incur up to two D1 counter writes even when denied
by the per-IP limit; a denial at the global limit does not create new IP rows.
Monitor D1 quotas and storage; rate limiting cannot guarantee availability or
prevent exhaustion of free-tier request quotas. Never bypass limiting on failure.
References:
- https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/
- https://developers.cloudflare.com/d1/worker-api/prepared-statements/

## Browser logout
GET /logout serves a static confirmation page with no mutation, no script, no
identity information and no external assets. POST /logout retains exact Origin
validation and deletes the current session and any current browser-bound pending
attempt in a D1 batch; cookies are cleared before redirecting to the fixed Auth0
v2 logout URL. Its returnTo is the already allowlisted portal root with a fixed
signed_out=1 query (Auth0 v2 does not include query parameters in allowlist
matching). That page is informational only and proves neither authentication
nor logout. The HTML form CSP permits the same-origin POST and the fixed trusted
Auth0 logout destination for browser redirect compatibility; the JSON API CSP is
unchanged. Verify the actual browser flow before merging.
Cloudflare Access logout is a separate explicit link, not automatic: Access
revokes the user's sessions across applications in the shared organisation, which
may include Rule & Ratio. Cloudflare documents a short revocation propagation
delay. No Access policy or team-wide configuration is changed by this code.
Test the portal logout first (API returns 401 even if Access remains valid),
then explicitly test the Access logout in an isolated browser, verify that
office access requires authentication again, and regression-test other affected
applications. Do not expose secrets or copy bearer tokens.
References:
- https://developers.cloudflare.com/cloudflare-one/access-controls/access-settings/session-management/
- https://support.auth0.com/center/s/article/Error-invalid-request-The-post-logout-redirect-uri-querystring-parameter-XXX-is-not-defined-as-a-valid-URL-in-Allowed-Logout-URLs

### Native form referrer policy
GET /logout uses Referrer-Policy: same-origin specifically on the confirmation
page, because no-referrer can serialize Origin as null on native form POSTs.
Exact Origin validation is unchanged; null, missing and foreign origins remain
denied. Cross-origin referrers remain suppressed. All other responses retain
no-referrer. Unit assertions cover headers and rejection; repeat real browser
submission to verify the fix. See https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Referrer-Policy#effect_on_the_origin_header .

## Staging deployment reconciliation (2026-12-02)
The already attached staging custom domain is declared in wrangler.jsonc.
The committed authentication, staff Access, Drive and diagnostics flags remain
false. Only the explicitly reviewed staging deployment command enables auth:
```powershell
npx.cmd wrangler deploy --keep-vars --var PORTAL_AUTH_ENABLED:true --var PORTAL_STAFF_ACCESS_ENABLED:true --var PORTAL_AUTH_DIAGNOSTICS:false --var GOOGLE_DRIVE_ENABLED:false
```
Deploy from portal/ only, after tests and the public deployment boundary validator.
Confirm the sole intended custom domain, disabled workers.dev/previews, required
secrets (names only), staging D1 binding, no pending migrations, cron and actual
Access policy in the dashboard; abort any unexpected DNS/route changes. A plain
deploy is not the approved activation command. Do not overwrite production settings.
The configuration declaration itself requires a dry run and verified deployment.
Observed staging results before reconciliation: 23 automated tests passed before
the final logout referrer fix; local D1 concurrent login/callback counter tests
passed; live aggregated counters showed two IP fingerprints with maxima 10 and
20; verified client and staff login, membership revocation/restoration, staff
email OTP and independent MFA, portal and Access sign-out, and Rule & Ratio
owner login following shared Access changes. Diagnostics disabled by explicit
deployment. These are staging observations, not a production security audit.
Outstanding: final local/CI verification, actual declared route reconciliation,
provider free-tier entitlement after trial, negative Access policy log evidence,
production privacy/backup/restore/object authorization and operational monitoring.
Existing public-site Cloudflare build failures were observed on both the PR head
and its main base; investigate separately, without modifying public deployment
configuration in the authentication PR or treating those failures as harmless.

### Final staging verification and public-site build isolation (2026-12-03)
Final local validation at 9f156c8: 23/23 tests, npm audit reported zero known
vulnerabilities, deployment boundary checked 92 public HTML files with zero
errors, dry run passed. Staging version 72ffb65d-02aa-4ab6-ad4d-b45fa3841d23
deployed with the declared custom domain and 15-minute cron. Unauthenticated
smoke checks: health 200, login 303, logout 200, office and office session API
302, client session API 401, Google integration 302. Diagnostics off; Drive
disabled. Migrations 0001–0003 applied; two required secrets registered.
The three unrelated Cloudflare Git builds failed because their astro-site
root does not exist on main or the portal branch. The operator disabled
automatic non-production branch builds in chambers-of-ak-production and
chambers-of-ak-url-preview, and set akassociates Pages preview branches to None.
All three retain astro-migration as their automatic production branch. Saved
settings were inspected; existing failed records are historical. This commit
tests whether future unrelated Git pushes no longer launch Astro builds.
Do not retry the old builds or change the Astro production deployment commands
to solve a portal branch failure. No public-site files changed.
CI verification and merge remain pending. Provider entitlement after trial,
production readiness and independently verified negative Access policy logs
remain separate gates. No actual client records or production activation.

## Independent Cloudflare account reconciliation (2026-12-03)

The Chambers of AK portal now uses its independent Cloudflare account,
separate from Rule and Ratio.

- Cloudflare profile: chambers-of-ak
- Account ID: 0a7afd23d15b4dd57a315e35331e510b
- Worker: ak-chambers-portal-staging
- Database: ak-chambers-db-staging
- Database ID: 534a3882-67af-49be-b4f7-c607edf64d46
- Access organisation: chambersofak.cloudflareaccess.com
- Custom domain: portal-staging.chambersofak.in

The permanent wrangler.jsonc explicitly binds the independent account,
database, Access organisation and application audience.

Authentication, staff Access, diagnostics and Google Drive remain
disabled by default in the committed configuration. The authentication-only staging activation command above is historical. For HW-02C and later, follow [the maintenance and recovery runbook](HW-02C-MAINTENANCE-RECOVERY.md); explicitly review maintenance and hearing V2 flags before any deployment. No deployment is authorized by this documentation.

Verified: independent account ownership, Worker inventory, remote
database schema, no pending migrations, required secret names,
configuration diff and Wrangler dry run.

The earlier shared-account infrastructure references are historical
and must not be used for new deployments.

Final live authentication verification, DNS and SSL verification,
data reconciliation and legacy resource cleanup remain outstanding.
No production portal activation is authorised.

### Office sidebar display preference (UI-01)

Authenticated office HTML permits one fixed, SHA-256 hash-authorized script in addition to its fixed stylesheet. It reads and writes only the local browser preference key `ak-office-sidebar-collapsed-v1` with `0` or `1`, restores the checkbox on page load and pageshow, and tolerates unavailable storage. The preference is per browser/origin, not per account. It contains no identity, tokens, client data or authorization state, makes no network requests, and does not affect route permission checks. No unsafe-inline, unsafe-eval, external script sources or inline event handlers are enabled. Logout and client pages remain script-free. Native navigation and manual toggle still work without storage or script execution; cross-page persistence is then unavailable. Regression tests pin the exact script and CSP hash, exercise the boolean preference and storage failure, and continue to reject any other injected script markup.

The same fixed script also manages the transient mobile navigation drawer: it resets on page entry and breakpoint changes, prevents interaction with the background while open, constrains keyboard Tab navigation to visible drawer controls, supports Escape, and returns focus to the toggle when closed. The mobile state is not stored and is independent of desktop preference. CSS provides the sliding panel, backdrop and reduced-motion fallback. Native checkbox labels and links remain operable without JavaScript; modal focus isolation and Escape handling require the authorized script. Route permissions are unchanged, with a single shared navigation tree for desktop and mobile.
