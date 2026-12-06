# Production operations — AK-017

## Deployment configuration (account separation, 4 December 2026)
Repository advabhijeet/akassociates, branch astro-migration. The main branch retains legacy website files and is also used for separate portal development; do not publish the Astro site from main. Last independently verified live release (6 December 2026): 7e68a5aaa485dd90e559a5861ffd5ce8fbf13003; Worker version 1c8fe042-f1e0-4580-a9bc-f2391b0a1ce4; independent live audit 47670709826. Public release marker remains this SHA until a new deployment is verified.

| Setting | Production | Staging |
|---|---|---|
| Worker | chambers-of-ak-production | chambers-of-ak-url-preview |
| Root | astro-site | astro-site |
| Node | 22.23.4 | 22.23.4 |
| Build | npm run build:production | npm run build:worker-preview |
| Deploy (approved release only) | npx wrangler deploy --config wrangler.production.jsonc --profile chambers-of-ak | npx wrangler deploy --config wrangler.jsonc --profile chambers-of-ak |
| Assets | dist-production | dist |
| Account | Chambers of AK (`0a7afd23d15b4dd57a315e35331e510b`) | Same independent account |
| Domain | chambersofak.in and www | Current preview workers.dev hostname in the independent account dashboard |
| Indexing | canonical indexable HTML | noindex, robots disallow, no live enquiry or analytics |

Production workers.dev and preview URLs are disabled. Exact .html route handling; WWW redirects to apex. The former Rule and Ratio Workers and their build token were removed. Git integration on the replacement Workers has not been established; do not assume a Git push deploys either Worker. Candidate branches do not attach domains. GitHub's default branch remains main; the Astro publishing source remains astro-migration. For current production instructions, select astro-migration (or the operations candidate during review) and open astro-site/README.md. Keep secrets in the correct independent service settings; never commit secret keys or private enquiry data.

Before any deployment, verify the active Wrangler OAuth profile with `npx wrangler whoami` (it uses the currently active profile; confirm the output reports `chambers-of-ak`), inspect the target account in the dashboard, and check the explicit account_id in the selected config. Stop if any credential or environment override targets another account. Do not recreate deleted Workers in Rule and Ratio. Run dry-run validation separately; a dry run is not a release.

## Release procedure
1. Start a candidate branch from current production HEAD. Record the current deployed release manifest and commit before changes. Keep scope small; verify legal text and privacy changes with the owner.
2. From astro-site: npm ci; npm run build:production; node scripts/test-production.mjs; node scripts/test-markdown.mjs; node scripts/test-security-headers.mjs; node scripts/test-emailjs.mjs. For browser tests install Playwright using existing CI instructions. Run publishing smoke test separately; it cleans dist and must never be deployed.
3. Check candidate CI on the exact candidate SHA. The current push triggers in astro-migration.yml and production-candidate.yml target astro-migration; ak-016-ai-readiness.yml targets only named branches. Arbitrary candidate branches do not automatically receive these checks. Before promotion, use an isolated, explicitly enabled candidate workflow or run the equivalent checks locally on the exact SHA and preserve evidence. Do not push to production merely to trigger CI. Manual workflow dispatch may require the workflow to be present on the default branch; do not merge into main just to enable it. Promote only the exact validated commit via fast-forward with expected old SHA. No force push. If no verified Git integration exists, deploy the exact validated release manually using the approved production command above, only after owner approval. Confirm Cloudflare deployment and exact live release marker; GitHub build success alone does not prove deployment.
4. Update the pinned release in .github/workflows/audit-live-production.yml on ak-live-audit; run independent audit and inspect result. Its expected release is built separately; old baseline URLs must remain. New article URLs allowed; additional non-article route types or intentional removals require explicit audit scope revision. A cached manifest mismatch is a real failed release gate; investigate and rerun only after correction or cache stabilisation.
5. Verify changed UI on actual device. For form changes use one synthetic owner-approved test and check mailbox. For analytics check allow/decline, cross-page persistence, withdrawal and network; no raw enquiry fields in events. No automatic external test sends.
6. Notify search engines only for approved substantive additions/updates/removals after live verification (see publishing). Keep pre/post manifests and CI evidence. Documentation-only changes need no IndexNow submission. The production-candidate workflow's indexnow-production.mjs --initial invocation is a dry run (no --send), not a repeat initial submission.

## Documentation-only releases
A documentation candidate is not itself a live application release. Keep it on a separate branch for review and exact-output comparison; never advance the pinned live audit merely because documentation was committed. Compare full canonical URL/hash maps and production assets, allowing only the expected release identifier change. No deployment is needed just to review a documentation PR.
If Git integration is restored in the independent account, a documentation-only promotion to astro-migration may trigger a build/deploy; prepare-production.mjs records the checked-out Git SHA in release-manifest.json even if HTML content hashes are identical. Before promotion compare the exact candidate's output to the current baseline, retain old manifest and deployment version, and apply the release procedure. After deployment verify the new manifest and rerun the pinned independent live audit. Do not mistake a documentation-only commit for a new article or automatically send IndexNow notifications. Keep the candidate branch separate until validation and owner review are complete.

## Infrastructure
Cloudflare Free, DNSSEC active, TLS minimum 1.2, TLS 1.3 and Always Use HTTPS enabled; HSTS max-age=2592000, no includeSubDomains/preload; nosniff, strict-origin-when-cross-origin, DENY, restricted permissions and baseline CSP. Strict script/connect/style CSP deferred; evaluate in report-only first. RUM disabled because it injected a beacon outside consent and changed HTML checksums. Keep Bot Fight Mode and AI Labyrinth disabled unless measured abuse warrants review; no custom/rate rules currently. Free default protections remain active. No paid upgrade required for current scope.

Robots Content-Signal search=yes, ai-input=yes, ai-train=no is advisory; no training crawler block promised. Markdown served only on eligible canonical URLs when requested via Accept; HTML remains default. Keep canonical links, Vary: Accept, and no-store for Markdown. No API catalog or agent auth needed.

## Integrations
GTM container GTM-5GMHQTJJ, GA4 G-DCP7MK6V0V. Preserve consent and six named events; no analytics before opt-in. EmailJS direct browser template with server-validated reCAPTCHA v2, explicit send, no private data retention setting (owner confirmed). Site key public; secret configured in EmailJS only. CAPTCHA loads after preparing message; copying available without solving. SPF v=spf1 -all, DMARC p=reject, Google MX preserved. No domain sender currently. Before future domain mail, configure provider-authorized SPF and DKIM before sending.

Historical checkpoint docs are not instructions to recreate staging or cut over DNS again.
