# Staff onboarding — staging operator procedure

The portal stores local requests, not invitations delivered by email or
identity credentials. No provider management API is configured. Only
an authorized administrator with the provider dashboards may perform
external provisioning; never paste passwords, JWTs, authorization codes,
management tokens, or signed export URLs into chat, PRs or logs.

## Normal sequence

1. Owner creates a pending request from Staff > Staff onboarding,
   specifying name, canonical email and Associate or Accounts role.
   Owner/client roles are not offered. Record ID is not a login token.
2. Independently establish the person's identity and approved role.
   Verify the exact Auth0 tenant/application and the verified email and
   immutable subject from trusted provider evidence. Review MFA and
   provider login eligibility. Do not infer a subject from email.
3. Independently verify the exact Cloudflare Access team/application
   and immutable subject for this person, with matching verified email
   and an appropriately limited staff policy. Do not add a wildcard
   domain or bypass policy to accommodate a pending invitation.
4. In the independently verified staging D1 database, the administrator
   must provision the user and Access mapping together, using bound
   parameters and a reviewed transaction. User status must be invited,
   not active. Use a new opaque user ID, exact configured issuers,
   verified subjects, canonical email, requested role and display name.
   Verify the pending request is still current, reject duplicate email,
   issuer/subject or Access identity, and refuse existing unrelated
   users, sessions, assignments or memberships. No provider secrets
   are stored. Existing invited records may be reconciled if uniquely
   eligible. Operator provisioning itself remains an external manual
   step; there is no browser route accepting provider subjects.
5. Owner opens the pending request. A uniquely eligible invited record
   may be selected only after independently reviewing both identities.
   Attest and enter a non-secret verification reference. Link records.
   This links the request to the existing user ID, not an email-based
   identity binding. It does not change the user, mapping or status.
6. Open linked staff profile. Review status, name, role and mappings.
   Activate separately with reason. Current pending/cancelled requests
   block activation unless reconciled to the exact linked record.
   The staff member must obtain a fresh authenticated portal session
   and a valid Access JWT with the pre-provisioned immutable mapping.
7. Verify role-scoped access and denial of unrelated data using synthetic
   staff only. Assignment is a separate Owner action. Reconcile audit
   events, linked user ID, role/status and session counts.

## Cancellation and lifecycle

- Cancel a pending request with reason; it never activates or deletes
  a provider account. A cancelled request with a separately provisioned
  invited account remains blocked until a fresh request is reconciled.
- Linked requests are retained as history and cannot be reassigned or
  cancelled. Suspend a staff account to revoke portal access. Provider
  session logout, Access policy removal and Auth0 disablement are
  separate administrator operations. No automatic email is sent.
- Existing independently provisioned legacy staff without onboarding
  history retain the prior activation policy. Do not fabricate history.
- No automatic proof of external verification is provided by a local
  mapping or Owner attestation. Live provisioning and provider-level
  tests remain mandatory P03D.9 acceptance gates.

## Release boundary

This is a staged procedure, not authorization to provision a real user
or modify live provider policies. The exact operator commands, trusted
evidence collection and backup will be reviewed against the current
staging configuration during P03D.9. Do not execute ad hoc SQL or
deploy before the integrated candidate is accepted.
