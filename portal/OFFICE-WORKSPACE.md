# P03A — Office dashboard and navigation

Read-only server-rendered workspace behind the existing staff Access JWT, immutable
mapping and active portal session. No change to identity provider configuration,
session security, client portal, public website, database schema or external assets.
No client registration, editing, billing, assignment mutation or document access yet.

Routes: /office, /office/clients, /office/matters, /office/hearings, /office/account.
The existing /api/office/session JSON contract is unchanged. Unknown paths remain
unavailable and all write methods remain rejected. No browser JavaScript. Static
stylesheet hash in CSP; all database values escaped as text. No user identifiers,
email, internal notes or credentials displayed. Read-only pages remain no-store.
All access checks run before rendering or queries.

Owner sees active firm-wide clients and matters. Associates see only active assigned
matters and active clients related to those matters; membership is not staff
authorization. Accounts users get a restricted home and account screen, not legal
directories or counts. These conservative permissions are initial defaults and
must be reviewed before real records are introduced. No information is inferred
from missing records. The active-only directories show up to 25 rows; dashboard
shows up to 8 hearings; hearing scope includes today plus six following days in IST.
Search, pagination, closed/archived views, record editing, audit events and new
role provisioning are deferred. Date values must be ISO YYYY-MM-DD. Counts and
lists are separate reads and may briefly differ during concurrent updates.

Validation: npm test, npm audit, public deployment boundary validator, Wrangler
dry run, and fresh staging login with owner. Check each navigation route, responsive
layout, true empty states, scoped synthetic record visibility, logout and API
contract. Automated tests use SQLite adapter and simulated identities; live
associate/accounts provider tests and real D1 read behaviour remain to be checked.
No new migration or secret. Deploy only to staging with the reviewed authentication
flags. Do not import actual client records. CodeQL aggregate from P02 remains
outstanding until independently verified; production security clearance is separate.
