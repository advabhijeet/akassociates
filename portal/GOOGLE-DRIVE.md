# Google Drive integration — staging configuration only

Google Cloud project: chambers-of-ak-portal-staging. Drive, Picker and Calendar APIs enabled. The web OAuth client ID is a public identifier, not a credential. Registered origin: https://portal-staging.chambersofak.in. Callback: https://portal-staging.chambersofak.in/integrations/google/callback. Scope: drive.file only. No Google Calendar permission requested yet.

## Required before connection

- Verify External / Testing and add only the authorised firm administrator as test user. Testing-mode refresh tokens for Drive expire after seven days.
- Implement and test managed portal identity, active owner membership, staff MFA, server session, CSRF protection and audit logging first. Google Drive authorisation is separate from portal login.
- Implement owner-only OAuth initiation with single-use, expiring state bound to the owner session and PKCE. Verify the expected Google account using verified identity claims if additional identity scopes are required; never rely on login_hint alone. Validate callback and token exchange; encrypt refresh tokens at rest, exclude credentials and callback query strings from logs, support revocation and reconnect. Request offline access only as needed.
- Set GOOGLE_OAUTH_CLIENT_SECRET using Wrangler secret put after the staging Worker is provisioned. Never commit secrets, credential JSON, refresh tokens, or client data. Use a separate encryption key stored as a Worker secret.
- Keep GOOGLE_DRIVE_ENABLED false and routes disabled until the integration is reviewed and tested. Current Worker explicitly refuses integration requests. Staging must use synthetic documents in a dedicated test folder, not real chambers records. No folder or document permissions are changed by this configuration.
- Google Picker configuration (API key restricted to the staging origin and relevant APIs, Cloud project number) is deferred to the import module. drive.file does not automatically grant access to all descendants of an authorised folder. Explicitly authorise existing files. Do not widen scope without review.
- Provider abstraction must preserve document references and access controls across storage providers. Client downloads must verify active membership, document association and publication state; never publish unrestricted Drive URLs. Confirm Google's permitted use and production OAuth requirements before client release.

References:
- https://developers.google.com/workspace/drive/api/guides/api-specific-auth
- https://developers.google.com/identity/protocols/oauth2/web-server
- https://developers.google.com/identity/protocols/oauth2
