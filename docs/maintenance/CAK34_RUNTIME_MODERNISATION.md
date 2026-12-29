# CAK-34 — Runtime and Dependency Modernisation

**Final documentation candidate for owner acceptance only — no integration or implementation authority.** Historical accepted scope, 29 December 2026; no new qualification or runtime execution.

Authenticated revision `618ec0ca91e9df9c7aad1e0e7fb317714bf04d1c`, tree `a730209581d17d328a09f965c2bcd2a2cab95619`; CAK-33 production remains `c48698234a48c0780f3a7c27227c03426fbe7102`, tree `5955181a252ae44506ef6c88bfbf261453332ce4`. Batch I branch `editorial/cak05-batch-i-legal-reconciliation` protected at `af4263cd5cd39c63bd247d8329530292d3613af5`. R06.1 branch `maintenance/cak34-runtime-modernisation` isolated at the authenticated revision; 13 worktrees recorded preserved in the accepted local receipt. No fresh local inspection performed here.

## Milestones and controlled deferral

CAK-34-Development is at 45% (accepted provisional milestone), with implementation suspended under controlled deferral; it is not closed or security-cleared. R01–R05 are accepted at 100% for their respective inventory, administrative, assessment and design scopes. R04.1–R04.3, R05.1–R05.8 and T09 are each accepted at 100% within those scopes. R06.1 isolation is accepted at 100%; R06.2-A provenance assessment disposition accepted with residual blockers, R06.2-B metadata assessment accepted, R06.2-C and R06.2-D closed at 100% for assessment only. R06.2 runtime implementation is suspended; R06.3–R06.7, R07 and R08 are not commenced. No new aggregate R06 percentage is assigned. Five P1 findings remain open; weekly targeted P1 maintenance reviews and monthly routine maintenance reviews are retained. No review is authority to acquire, extract, execute, install or implement a runtime. No exact security-qualified pair has been accepted.

The owner authorised controlled resumption of the remaining website roadmap starting with CAK-05 Batch I baseline authentication, then Batch J scope and allocation only. The prior CAK-34-first rule remains historical; CAK-34 is deferred without losing priority as a security monitoring obligation. The sequence following CAK-05 is unchanged. No parallel implementation or Batch J screening is authorised by documentation preparation.

Preserve all 130 mandatory controls (existing 114 plus RB01–RB16), IU01–IU06, V01–V16, QB01–QB08, EP01–EP06 and the 22-file technical allowlist, independent verifier provenance and runtime security qualification gates, and all 34 holds: H-R01, H-R02, H-R03, H-R04, H-R05, H-R06, H-R07, I-R01, I-R02, I-R03, I-R04, I-R05, I-R06, I-R07, LIB-000013, LIB-000014, LIB-000015, LIB-000016, LIB-000017, LIB-000018, LIB-000019, LIB-000020, LIB-000021, LIB-000022, LIB-000023, LIB-000024, LIB-000025, LIB-000026, LIB-000027, LIB-000028, LIB-000029, LIB-000030, LIB-000031, LIB-000032. Preserve the separate 8 January 2027 Library review gate, all other historical holds, protected application dependency identities, CAK-33 remediation, existing CI, production, Batch I and all worktrees. Approval for documentation is not approval for implementation, repository changes, build, dispatch, merge, deployment, indexing, source registration, archival acquisition, hosting or publication. Google indexing is manual; IndexNow requires specific authorisation. No technical path is included in this documentation preview.

## R04 finding dispositions

Historical R04.3 classifications recovered from accepted conversation summary; subsequent security findings qualify these classifications, not waive them.

| ID | Subject | Accepted R04.3 disposition |
| --- | --- | --- |
| F01 | GitHub Actions runtime transition | Planned modernisation; retain accepted R03 assessment and defer exact versions to R05 |
| F02 | Application Node.js runtime | Retain qualified Node.js 22.23.4 |
| F03 | npm reproducibility | Require explicit npm 10.9.9 qualification and enforcement |
| F04 | Unpinned Playwright | Pin browser testing tooling; retain 1.66.1 as the assessed reference version |
| F05 | Wrangler provisioning | Require controlled, exact-version provisioning; assess 4.177.0 for qualification |
| F06 | Lighthouse tooling reproducibility | Retain 13.6.0; assess browser and transitive tooling reproducibility |
| F07 | Deprecated punycode usage | Conditional monitoring; originating caller remains unresolved |
| F08 | Deprecated url.parse usage | Conditional investigation of the identified Vite reference |
| F09 | SVGO dependency overrides | Retain accepted overrides and monitor upstream compatibility |
| F10 | Historical lockfile import workflow | Propose retirement of executable workflow, preserving historical evidence |
| F11 | Main-targeted Node.js 20 workflows | Defer to separately authorised branch-specific assessment |
| F12 | Conditional unlocked npm installation | Require removal of unlocked installation fallback |
| F13 | Local Runtime Configuration Drift | P1 planned maintenance; qualify an exact local runtime pair |

The 95 absent optional lockfile entries were reconciled; no runtime traces executed. Actual punycode caller unresolved; url.parse references are static/potential, not confirmed runtime chains. Local drift was Node 26.13.1/npm 11.20.0 versus historical qualified Node 22.23.4/npm 10.9.9; no production regression established. F03-P01 and F04-P01 previously closed as provenance observations, not runtime security clearance.

## Five open P1 findings

| ID | Historical disposition (summary) |
| --- | --- |
| CAK-34-F01-S01 | GitHub Actions dependency security: undici / fast-xml-parser exposure; remediation and qualification open. |
| CAK-34-F02-S01 | Subsequent Node.js security releases; proposed 22.24.0 with npm 10.9.9 not qualified. |
| CAK-34-F04-S01 | Chromium 161.0.8219.4 security applicability unresolved; conditional retention, qualification required. |
| CAK-34-F04-S02 | Lighthouse existing --no-sandbox flag; browser sandbox qualification open. |
| CAK-34-F03-S01 | npm transitive advisory exposure; P1 runtime qualification blocker; no security waiver. |

## R06.2 provenance and comparative assessment

Independent verifier binary authentication and exact-version provenance remain mandatory. Git-bundled GPG/GPGV local receipts: SHA-256 A5140C85353E8399DA8D6BD7E3741524CD76A4E69BE88AF12042B1C9EF022984 and F4D13204D77FDF63C02B0E6742230F83A833128C28F7B715709C2C63A96C427B, unsigned; package manifest GnuPG 2.4.9-1, libgcrypt 1.12.2-1, libgpg-error 1.61-1. Exact distribution identity, signing-key provenance and npm publication lineage remain subject to qualification. Source lockfile identity is not distribution authentication. No acquisition, extraction or execution authorised.

| npm | Source commit | Lockfile blob | Source paths | Queries | Matches | Advisory IDs |
|---|---|---|---:|---:|---:|---:|
| 10.9.9 | 65d58277c32ac47721680bd3faa0434dcb59beec | d9009488d60b3b4777932e686f03373609733f45 | 327 | 294 | 74 | 66 |
| 10.9.11 | 3475294c2ef9d57a96e8778a1cf02afefe0130ae | e403a9207967f86f165a0e4ec59fe2ef69cd8ca7 | 327 | 294 | 73 | 66 |
| 11.21.3 | ae0528e68635c6bb921f851e9e6700e583f217a6 | 4c1f443838accb088795df61c5dd9aa7dc0fd294 | 277 | 264 | 52 | 52 |

852 completed metadata queries, 67 union advisory IDs. Evidence archive SHA-256 `9c0b69c3d79d8e1f07280ae39257e0d3ee76965ed5d8230e67911c1ac5c7e731` (119 files); accepted reconciled advisory ledger SHA-256 `4a78439e7a7c701d59cb588ce78b86c995b47239e20d278277cf1e741379409b`. Historical assessment only; not fresh advisory clearance. Source dev-only flags do not prove exclusion from delivered binaries; source absence or no match is not distribution clearance. The npm 12.2.3 preliminary lineage divergence remains unresolved (registry commit 7aa36da5c867b71fc7ea905f0392fc872f769cc6 versus tag cfd03796843cc9ae26c7034ab99bae6c002a4ba4; equal lockfile blob e0d7e033db33bd3e2f776f3cee54918cccaf2c83); no complete OSV clearance. No security-qualified runtime pair accepted.

### All 67 accepted advisory dispositions

The following are the exact ledger disposition strings and matched versions, not new security findings. The complete original CSV retains ranges, paths, aliases, timestamps, source classifications and references separately.

| Package | Advisory | Severity | 10.9.9 affected versions / disposition | 10.9.11 affected versions / disposition | 11.21.3 affected versions / disposition |
| --- | --- | --- | --- | --- | --- |
| @babel/core | GHSA-4x5r-pxfx-6jf8 | LOW | 7.23.6; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 7.23.6; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 7.23.6; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| @babel/helpers | GHSA-968p-4wvh-cqc8 | MODERATE | 7.23.6; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 7.23.6; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 7.23.6; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| @sigstore/core | GHSA-jfc7-64v2-mr8c | MODERATE | 2.0.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 2.0.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | —; No version match in reviewed source inventory; not distribution clearance |
| brace-expansion | GHSA-3jxr-9vmj-r5cp | HIGH | 1.1.11;2.0.2; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 1.1.11;2.0.2; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 1.1.11; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| brace-expansion | GHSA-6j4f-fj2g-mc7p | HIGH | 1.1.11;2.0.2; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 1.1.11;2.0.2; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 1.1.11; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| brace-expansion | GHSA-f886-m6hf-6m8v | MODERATE | 1.1.11;2.0.2; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 1.1.11;2.0.2; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 1.1.11; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| brace-expansion | GHSA-mh99-v99m-4gvg | HIGH | 1.1.11;2.0.2; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 1.1.11;2.0.2; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 1.1.11; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| brace-expansion | GHSA-q2hr-2g5m-vwhr | MODERATE | 1.1.11;2.0.2; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 1.1.11;2.0.2; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 1.1.11; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| brace-expansion | GHSA-qhr7-859c-m2p7 | HIGH | 1.1.11;2.0.2; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 1.1.11;2.0.2; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 1.1.11; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| brace-expansion | GHSA-rgw5-rvv9-x895 | HIGH | 1.1.11;2.0.2; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 1.1.11;2.0.2; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 1.1.11; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| brace-expansion | GHSA-v6h2-p8h4-qcjw | LOW | 1.1.11; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 1.1.11; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 1.1.11; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| browserslist | GHSA-73wf-gq98-2v4g | HIGH | 4.22.2; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 4.22.2; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 4.22.2; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| browserslist | GHSA-c83g-rgw3-j3cx | HIGH | 4.22.2; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 4.22.2; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 4.22.2; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| cross-spawn | GHSA-ghv9-86vm-4v8m | CRITICAL | 7.0.6; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.0.6; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | —; Absent from reviewed bundled source inventory; not distribution clearance |
| cross-spawn | GHSA-m6qr-m48x-3xhh | HIGH | 7.0.6; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.0.6; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | —; Absent from reviewed bundled source inventory; not distribution clearance |
| cross-spawn | GHSA-w3gc-668g-rf8f | HIGH | 7.0.6; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.0.6; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | —; Absent from reviewed bundled source inventory; not distribution clearance |
| glob | GHSA-3g3m-2fjr-6pw4 | MODERATE | 10.5.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 10.5.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 13.0.6; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| glob | GHSA-qxr8-q827-836c | MODERATE | —; No version match in reviewed source inventory; not distribution clearance | —; No version match in reviewed source inventory; not distribution clearance | 13.0.6; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| http-cache-semantics | GHSA-f27v-pv5m-c5g6 | HIGH | 4.2.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 4.2.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | —; No version match in reviewed source inventory; not distribution clearance |
| ip-address | GHSA-h3mg-xc3c-68pw | MODERATE | 10.1.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 10.1.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | —; No version match in reviewed source inventory; not distribution clearance |
| ip-address | GHSA-j6r3-76f7-8jcv | MODERATE | 10.1.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 10.1.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | —; No version match in reviewed source inventory; not distribution clearance |
| ip-address | GHSA-mwp4-54f8-5fhr | HIGH | 10.1.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 10.1.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | —; No version match in reviewed source inventory; not distribution clearance |
| ip-address | GHSA-rpw4-54j3-4h4q | MODERATE | 10.1.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 10.1.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | —; No version match in reviewed source inventory; not distribution clearance |
| ip-address | GHSA-rxp7-6hxx-x8q5 | MODERATE | 10.1.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 10.1.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | —; No version match in reviewed source inventory; not distribution clearance |
| ip-address | GHSA-v2v4-37r5-5v8g | MODERATE | 10.1.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 10.1.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | —; No version match in reviewed source inventory; not distribution clearance |
| lodash | GHSA-r5fr-rjxr-66jc | HIGH | 4.17.21; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 4.17.21; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 4.17.21; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| lodash | GHSA-xxjr-mmjv-4gpg | MODERATE | 4.17.21; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 4.17.21; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 4.17.21; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| minimatch | GHSA-23c5-xmqv-rm74 | HIGH | 3.1.2; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 3.1.2; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 3.1.2; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| minimatch | GHSA-3ppc-4f35-3m26 | HIGH | 3.1.2; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 3.1.2; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 3.1.2; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| minimatch | GHSA-7r86-cg39-jmmj | HIGH | 3.1.2; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 3.1.2; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 3.1.2; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| minimatch | GHSA-c859-jr93-m5j4 | MODERATE | 9.0.9; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 9.0.9; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 10.2.5; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| minimatch | GHSA-g3hv-75wg-m249 | MODERATE | 9.0.9; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 9.0.9; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 10.2.5; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| pacote | GHSA-w4pp-8pjf-rmxw | HIGH | 19.0.2; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 19.0.3; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | —; No version match in reviewed source inventory; not distribution clearance |
| picomatch | GHSA-3v7f-55p6-f55p | MODERATE | 4.0.3; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 4.0.3; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | —; No version match in reviewed source inventory; not distribution clearance |
| picomatch | GHSA-c2c7-rcm5-vvqj | HIGH | 4.0.3; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 4.0.3; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | —; No version match in reviewed source inventory; not distribution clearance |
| promzard | GHSA-fc4x-77cm-c82f | HIGH | 2.0.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 2.0.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 3.0.1; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| semver | GHSA-rfgr-cjwv-66j6 | MODERATE | 6.3.1;7.7.4; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 6.3.1; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 6.3.1; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| shell-quote | GHSA-395f-4hp3-45gv | HIGH | 1.8.1; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 1.8.1; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 1.8.1; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| shell-quote | GHSA-w7jw-789q-3m8p | CRITICAL | 1.8.1; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 1.8.1; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 1.8.1; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| sigstore | GHSA-52v5-jr5w-gjxr | HIGH | 3.1.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 3.1.0; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | —; No version match in reviewed source inventory; not distribution clearance |
| tar | GHSA-25mm-r35j-6hgm | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-343g-5v7x-x325 | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-3wwj-8j6r-q339 | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-4pf9-5fpx-xmr6 | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-5qxq-cgm8-6j7r | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-6wwr-g865-f46r | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-72fp-85cc-g945 | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-7c32-79xj-j3jp | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-9239-v992-p74f | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-98v3-7xjr-fg83 | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-9hmx-4f52-v64x | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-ffhw-4r4q-5cwv | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-gvrf-jx37-rjv5 | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-hqgx-p3r3-2cfg | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-jmj2-9c5q-vw73 | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-mhqm-9wj8-w7r4 | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-mpg7-vg3p-wc3m | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-p96f-8xj2-g85p | MODERATE | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-ph3c-p786-j4rp | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-qv2w-fc3h-pm27 | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-rgjp-p5j7-w36x | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-wpwg-r92p-fjjh | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| tar | GHSA-xm6h-2993-3ch9 | HIGH | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified | 7.5.22; Open: affected version in non-development source inventory; actual distribution and command reachability unverified |
| ws | GHSA-37g9-w4hg-h9qr | HIGH | 7.5.9; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 7.5.9; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 7.5.9; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| ws | GHSA-3h5v-q93c-6h6q | HIGH | 7.5.9; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 7.5.9; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 7.5.9; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| ws | GHSA-96hv-2xvq-fx4p | HIGH | 7.5.9; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 7.5.9; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 7.5.9; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |
| yaml | GHSA-48c2-rrv3-qjmp | MODERATE | 1.10.2; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 1.10.2; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure | 1.10.2; Conditional: development-only source lock paths; prove exclusion from actual npm distribution before closure |

## Technical implementation boundary — 22 paths (not part of this documentation candidate)

- `astro-site/.nvmrc`
- `astro-site/tooling/package.json`
- `astro-site/tooling/package-lock.json`
- `astro-site/tooling/runtime-policy.json`
- `astro-site/tooling/resolve-tool.mjs`
- `astro-site/tooling/verify-runtime.mjs`
- `astro-site/tooling/Invoke-CakRuntime.ps1`
- `.github/workflows/maintenance-candidate.yml`
- `astro-site/scripts/test-browser.mjs`
- `astro-site/scripts/test-production-browser.mjs`
- `astro-site/scripts/lighthouse-staging.mjs`
- `astro-site/scripts/test-library-pdf-browser.mjs`
- `astro-site/scripts/test-library-search-browser.mjs`
- `astro-site/scripts/test-msme-calculator-pages.mjs`
- `.github/workflows/ak-014a-seo-metadata.yml`
- `.github/workflows/ak-016-ai-readiness.yml`
- `.github/workflows/astro-migration.yml`
- `.github/workflows/editorial-candidate.yml`
- `.github/workflows/audit-worker-preview.yml`
- `.github/workflows/production-candidate.yml`
- `.github/workflows/library-candidate.yml`
- `.github/workflows/import-astro-lockfile.yml`

Protect application package.json, package-lock.json, production Wrangler configuration and all historical evidence. Historical workflow retirement is separately gated; do not restore obsolete dependencies or executable historical workflows automatically. IU01–IU06, V01–V16, QB01–QB08, EP01–EP06 and R06.1–R06.7 sequential gates remain in force; The recovered records follow below.

## Original 130 mandatory controls

All original individual wording is reproduced from recovered source exports and owner-supplied original conversation excerpts. The historical seven-addition wording of IB05 is preserved: the later accepted IU06 adds the eighth technical addition and does not supersede the guard. No control is discharged by design acceptance or this documentation candidate.

| Control | Original wording |
| --- | --- |
| SC01 | Pin all 21 in-scope action references to authenticated full SHAs |
| SC02 | Preserve least-privilege workflow permissions |
| SC03 | Prohibit unsafe PR checkout opt-in |
| SC04 | Explicitly disable automatic package-manager caching |
| SC05 | Preserve existing credential-persistence restrictions |
| SC06 | Preserve existing artifact contents and publication restrictions |
| SC07 | Recheck upstream security advisories before implementation and merge |
| SC08 | Track patched upstream releases under the approved maintenance policy |
| SC09 | Validate newer action-major behavioural changes before acceptance |
| SC10 | Prohibit unofficial forks or locally modified action bundles without separate approval |
| RT01 | Acquire portable archive from official Node.js distribution |
| RT02 | Authenticate signed upstream checksum manifest |
| RT03 | Verify archive SHA-256 before extraction |
| RT04 | Verify executable and npm package identities |
| RT05 | Confirm Windows x64 architecture |
| RT06 | Assert exact Node.js and npm versions |
| RT07 | Use explicit executable paths |
| RT08 | Reject unqualified cached or system binaries |
| RT09 | Record exact registry `dist.integrity` and tarball URL for each selected package |
| RT10 | Verify official Node.js release signing-key provenance |
| RT11 | Authenticate browser acquisition source and platform-specific revision |
| RT12 | Reconcile every repository script that directly or indirectly consumes the selected tools |
| RT13 | Reject any unapproved expansion of the changed-file allowlist |
| RT14 | Distinguish source identity, distribution integrity and security qualification in acceptance records |
| RT15 | Authenticate inherited `npm_execpath` against the qualified npm installation |
| RT16 | Verify that subprocess PATH resolves the qualified Node and npm executables |
| RT17 | Preserve browser test fixtures, assertions and network restrictions during tooling migration |
| ENV01 | Snapshot environment variable existence, type and exact value separately |
| ENV02 | Modify process-scoped environment only |
| ENV03 | Preserve original working directory |
| ENV04 | Restore environment in finally, including failure paths |
| ENV05 | Use explicit null-removal semantics where necessary |
| ENV06 | Verify exact restoration after execution |
| ENV07 | Never change permanent execution policy |
| ENV08 | Never modify system or user PATH persistently |
| ENV09 | Reject or temporarily isolate unauthorised browser download-host overrides |
| ENV10 | Reject browser-download suppression when provisioning is required |
| ENV11 | Restore exact original environment-variable existence and values after execution |
| BR01 | Reassess official Chromium security advisories before implementation |
| BR02 | Establish fix inclusion through affected-version records or upstream commit lineage |
| BR03 | Restrict automated browser execution to approved test origins |
| BR04 | Block unnecessary external network access during browser testing |
| BR05 | Preserve browser sandbox protections |
| BR06 | Reassess the Playwright version if an applicable material vulnerability is established |
| BR07 | Verify browser acquisition integrity and executable identity during qualification |
| BQ01 | Security currency — Refresh official browser advisories immediately before qualification. |
| BQ02 | Exact source applicability — Reconcile material advisories against the selected browser revision where upstream evidence permits. |
| BQ03 | Acquisition integrity — Authenticate acquisition source, available checksums and executable identity. |
| BQ04 | Network isolation — Validate approved origins, external request restrictions and redirect behaviour. |
| BQ05 | Sandbox enforcement — Inspect actual launch arguments and sandbox behaviour; prohibit unapproved disabling of protections. |
| BQ06 | Execution isolation — Prevent browser access to production credentials, sensitive files and unnecessary privileged resources. |
| BQ07 | Fail-closed acceptance — Block browser execution if an applicable material vulnerability or unacceptable isolation failure remains unresolved. |
| BQ08 | Version reconsideration — Assess a newer qualified Playwright/browser combination if the selected version cannot satisfy the preceding controls. |
| HR01 | Original workflow path, blob and introducing commit |
| HR02 | Original release checkpoint and retirement instruction |
| HR03 | Source run 45806628923 and successful import run 45807190738 |
| HR04 | Artifact identifiers, expiry dates and archive digests |
| HR05 | Reviewed historical lockfile content checksum |
| HR06 | Original imported lockfile commit and Git blob |
| HR07 | Subsequent lockfile revisions and current accepted baseline |
| HR08 | Owner retirement approval and implementation commit |
| HR09 | Post-retirement validation and rollback evidence |
| HV01 | Authenticate candidate base and original workflow blob |
| HV02 | Preserve historical source and execution evidence |
| HV03 | Confirm no active workflow or script depends on AK-009C |
| HV04 | Verify deletion-only scope for the retirement unit |
| HV05 | Preserve current application package and lockfile bytes |
| HV06 | Confirm mandatory `npm ci` and fail-closed behaviour |
| HV07 | Validate remaining workflow triggers and permissions |
| HV08 | Confirm retired workflow is absent from the candidate tree |
| HV09 | Verify post-merge workflow availability and state without dispatch |
| HV10 | Preserve all existing release and rollback gates |
| IB01 | Authenticate exact remote baseline and local repository identity. |
| IB02 | Verify worktree isolation, branch identity and destination availability. |
| IB03 | Preserve the primary editorial worktree and existing worktrees. |
| IB04 | Authenticate all fourteen existing allowlisted Git blobs. |
| IB05 | Verify absence of all seven proposed new paths. |
| IB06 | Enforce exact per-unit path and operation allowlists. |
| IB07 | Reject renames, unexpected file modes, symlinks and submodule changes. |
| IB08 | Reject changes to any protected tracked path. |
| IB09 | Reject unexpected staged, unstaged and untracked files. |
| IB10 | Authenticate runtime and tooling before execution. |
| IB11 | Enforce all accepted security and provenance qualification gates. |
| IB12 | Preserve and verify process environment restoration. |
| IB13 | Prevent generated artifacts and installed dependencies entering Git. |
| IB14 | Validate exact staged content before each local commit. |
| IB15 | Reconcile cumulative candidate against the approved baseline. |
| IB16 | Require separate approval for push, PR creation and merge, including automatic CI consequences. |
| IB17 | Prohibit deployment, indexing and production credential access without separate authority. |
| IB18 | Stop on unexpected results; preserve evidence and avoid automatic destructive recovery. |
| MC01 | Push trigger restricted to the exact approved maintenance branch for CAK-34 |
| MC02 | Authenticate full candidate SHA and approved base |
| MC03 | Verify exact permitted changed paths and operations |
| MC04 | `contents: read`; no repository write or deployment permissions |
| MC05 | No persistent checkout credentials or production secrets |
| MC06 | Full-SHA Action pins and explicit cache restrictions |
| MC07 | Windows and Linux validation with independent job results |
| MC08 | Qualified runtime and locked dependency installation |
| MC09 | No deployment, actual IndexNow submission or publication |
| MC10 | Candidate-specific evidence artifacts and fail-closed completion |
| MC11 | No changes to existing editorial or Library guards |
| MC12 | No broader future branch authorisation without a separate design decision |
| EV01 | Base commit, candidate commit and Git tree identity |
| EV02 | Exact changed-path and operation manifest |
| EV03 | Application and tooling lockfile hashes |
| EV04 | Runtime, npm, browser and CLI identities |
| EV05 | Security advisory and provenance assessment records |
| EV06 | Runner OS, architecture, version and relevant environment |
| EV07 | Test identifiers, commands, exit codes and assertion results |
| EV08 | Complete production payload comparison |
| EV09 | Raw Lighthouse reports and summary |
| EV10 | GitHub run IDs, job IDs, conclusions and artifact digests |
| EV11 | Environment restoration and protected-worktree verification |
| EV12 | Exceptions, residual findings and owner approval references |
| RB01 | Authenticate the incident, affected layer and exact failed candidate. |
| RB02 | Authenticate the proposed recovery baseline and its current availability. |
| RB03 | Require separate, operation-specific owner approval. |
| RB04 | Preserve failed-state evidence before corrective action. |
| RB05 | Preserve CAK-33 remediation and application dependency identities. |
| RB06 | Prohibit automatic restoration of obsolete executable workflows or dependencies. |
| RB07 | Preserve Batch I, all 34 holds and unrelated worktrees. |
| RB08 | Prohibit destructive Git recovery and unauthorised system changes. |
| RB09 | Verify exact environment restoration and qualified executable resolution. |
| RB10 | Use the smallest safe corrective or selective revert scope. |
| RB11 | Invalidate dependent acceptance evidence when candidate content changes. |
| RB12 | Reconcile automatic CI triggers before recovery pushes or merges. |
| RB13 | Separate repository recovery from production rollback. |
| RB14 | Authenticate a healthy, security-qualified Worker version before production rollback. |
| RB15 | Repeat applicable validation and independently verify recovered state. |
| RB16 | Record residual findings and obtain recovery acceptance before resuming execution. |

## Implementation units IU01–IU06

| ID | Unit | Scope | Specification | Gate |
| --- | --- | --- | --- | --- |
| IU01 | Runtime and tooling foundation | 7 additions | Introduce the independent tooling manifest, lockfile, runtime policy, resolver, verifier, version declaration and guarded PowerShell launcher. | Runtime identity, integrity, lockfile and environment qualification. |
| IU02 | Tooling consumer migration | 6 script modifications | Migrate browser and Lighthouse consumers to qualified tooling resolution. | Preserve existing assertions, fixtures, outputs and test coverage. |
| IU03 | Active CI modernisation | 7 workflow modifications | Apply approved Action pins, exact runtime provisioning, tooling installation and fail-closed application installation. | Workflow syntax, trigger, permission and behavioural validation. |
| IU04 | Historical workflow retirement | 1 deletion | Remove the obsolete import workflow without restoring or modifying its historical lockfile. | HR01–HR09 and HV01–HV10. |
| IU05 | Documentation reconciliation | Separate scope | Record accepted technical changes, findings, evidence, limitations and implementation status. | Separate documentation authorisation. |
| IU06 | Maintenance validation and candidate assembly | 1 addition | Add the dedicated maintenance workflow. Reconcile the cumulative 22-file candidate and prepare its exact-SHA evidence package. | Eight additions, thirteen modifications, one deletion; zero unauthorised changes. |

Sequence IU01 → IU02 → IU03 → IU04 → IU06; IU05 separate. The individual IU descriptions above consolidate R05.5 and the final R05.8 gate specification; they do not purport to reproduce unavailable collapsed UI recovery-matrix cells. The accepted IU recovery matrix remains binding, including dependent-evidence invalidation; consult original records before recovery. No recovery is authorised.

## Validation matrix V01–V16

Original validation records provided by the owner; historical conditional wording is retained. MC01–MC12 were subsequently accepted in the final design, not executed.

| ID | Title | Stage | Responsibility | Procedure | Acceptance | Controls |
| --- | --- | --- | --- | --- | --- | --- |
| V01 | Repository and baseline identity | Pre-merge | Local + remote | Authenticate exact base commit, candidate ancestry, worktree identity and protected editorial HEAD. | 100% identity match; zero unexpected repository changes. | IB01–IB05 |
| V02 | Implementation scope | Pre-merge | Local + remote | Compare per-unit and cumulative changes against exact approved path and operation manifest. | Zero unauthorised paths, modes, renames or operations. | IB06–IB09, IB13–IB15 |
| V03 | Security and provenance | Pre-merge | Local + upstream | Refresh advisories, authenticate distribution sources, signing keys, signatures, package integrity and applicable attestations. | All mandatory integrity controls pass; no unresolved material execution blocker. | F01-S01, F02-S01, F04-S01, SC01–SC10, RT01–RT17 |
| V04 | Runtime and environment | Pre-merge | Windows + Linux | Verify Node/npm identities, executable paths, architecture, subprocess inheritance and environment restoration. | Exact approved versions; all positive and negative fixtures pass; zero environment drift. | ENV01–ENV11, RT01–RT17 |
| V05 | Dependency reproducibility | Pre-merge | Windows + Linux | Clean locked installations of application and tooling dependencies; verify missing or inconsistent lockfile rejection. | Zero application manifest/lockfile changes; zero unexplained resolution drift; no unlocked fallback. | F03, F09, F12, F13 |
| V06 | Workflow integrity | Pre-merge | Local + remote | Validate YAML, exact Action references, trigger semantics, permissions, guards and runner compatibility. | All seven active workflow modifications valid; 21 approved existing Action references pinned; no privilege expansion. | M01–M04, SC01–SC10, MC01–MC12 if approved |
| V07 | Browser qualification | Pre-merge | Windows + Linux | Authenticate browser revision and executable, sandbox behaviour, permitted origins and network isolation. | All BR and BQ gates satisfied or explicitly dispositioned before execution; no unapproved security bypass. | BR01–BR07, BQ01–BQ08 |
| V08 | Wrangler and Lighthouse qualification | Pre-merge | Local + Linux | Verify exact locked CLI versions, executable resolution, browser provisioning and configuration compatibility. | No floating CLI provisioning; no global fallback; no production deployment. | F05, F06, RT01–RT17 |
| V09 | Build and application regression | Pre-merge | Windows + Linux | Execute existing application, production, SEO, Markdown, encoding, publishing, security-header and mocked enquiry tests. | All mandatory tests pass; no removed assertions or unexpected tracked changes. | IB10–IB15, RT17 |
| V10 | Editorial and Library preservation | Pre-merge | Local + remote | Reconcile Batch I identity, hold register, retained PDF hashes, registry and release exclusions. | 34/34 holds preserved; zero held PDFs packaged; Batch I unchanged. | Existing editorial and Library controls |
| V11 | Historical workflow retirement | Pre-merge | Local + remote | Authenticate deletion scope, dependency-reference inventory and historical retention evidence. | Only approved workflow deleted; no active dependency; historical lockfile not restored. | HR01–HR09, HV01–HV10 |
| V12 | Exact-candidate remote validation | Pre-merge | GitHub Actions | Execute separately approved maintenance validation against exact candidate SHA on both operating systems. | All required jobs successful; no skipped or unrelated evidence accepted. | IB14–IB16, MC01–MC12 if approved |
| V13 | Production payload equivalence | Pre-merge | Local + remote | Compare complete candidate payload against accepted production evidence and a controlled baseline rebuild. | Identical canonical inventory and ordinary payload bytes; every metadata-only difference explicitly reconciled. | IB08, IB15, IB17 |
| V14 | Functional and routing regression | Pre-merge | Isolated preview | Validate canonical routes, aliases, excluded paths, calculators, navigation, Library, enquiry mocks and security headers. | Zero unexpected HTTP, functional, accessibility or routing failures. | Existing CAK-33 acceptance controls |
| V15 | Performance regression | Pre-merge | Controlled Linux browser | Execute preserved Lighthouse sampling and compare against qualified same-environment baseline. | Existing thresholds retained; CAK-33 homepage acceptance criteria satisfied; material regressions dispositioned. | F06, BR01–BR07, BQ01–BQ08 |
| V16 | Integration and release acceptance | Post-merge | Remote + production read-only | Authenticate merged tree, automatic CI, retirement state, rollback evidence and production status. | Exact accepted integration; required CI successful; no unintended deployment or indexing. | IB16–IB18, HV09–HV10, separate release gates |

## Qualification blockers QB01–QB08

| ID | Title | Requirement |
| --- | --- | --- |
| QB01 | Current upstream security assessment | Refresh exact Action, Node.js, Chromium and tooling advisories. Previously recorded advisory claims must be supported by retrievable primary evidence before being relied upon. |
| QB02 | Runtime distribution authentication | Verify signed Node.js checksum manifest cryptographically, authenticate signing key and verify acquired archive before execution. |
| QB03 | Independent tooling lockfile | Generate and qualify the actual transitive dependency graph. Direct package provenance does not establish transitive security clearance. |
| QB04 | Browser acquisition and sandbox | Authenticate browser identity, launch configuration, permitted origins and network isolation. Resolve F04-S01 and F04-S02. |
| QB05 | Local isolation availability | Verify proposed branch and worktree availability, exact local baseline and protected Batch I identity. |
| QB06 | Maintenance workflow implementation | Validate the actual new workflow, candidate scope enforcement and Windows/Linux runner behaviour. |
| QB07 | Historical retirement evidence | Confirm no active dependency on AK-009C and preserve mandatory historical evidence. |
| QB08 | Production equivalence and recoverability | Obtain controlled payload comparison and, if release is proposed, authenticate current production and recovery-version availability. |

QB05 isolation was fulfilled in the accepted R06.1 receipt; reauthenticate before any resumed execution. F03-S01 and independent verifier provenance remain additional binding blockers within QB01/QB02.

## Evidence packages EP01–EP06

| ID | Title | Validation IDs | Evidence |
| --- | --- | --- | --- |
| EP01 | Repository and scope integrity | V01, V02, V10, V11 | Baseline, ancestry, exact manifest, protected files, holds, Batch I and retirement evidence. |
| EP02 | Security, provenance and runtime | V03, V04, V05, V07, V08 | Advisories, signatures, checksums, lockfiles, browser qualification, executable identities and environment restoration. |
| EP03 | Workflow and application regression | V06, V09, V14 | Workflow semantics, existing test coverage, functional assertions, routes and security headers. |
| EP04 | Payload and performance equivalence | V13, V15 | Complete payload inventory, byte hashes, metadata reconciliation and Lighthouse evidence. |
| EP05 | Exact-candidate remote validation | V12 | Windows/Linux maintenance workflow runs, exact candidate SHA and independently reviewed artifacts. |
| EP06 | Integration and recovery acceptance | V16 | Integrated tree, automatic CI, retirement state, production status and recovery evidence. |


## Final R05.8 findings (historical design)

| ID | Subject | Design disposition | Implementation unit |
| --- | --- | --- | --- |
| F01 | Actions runtime transition | Planned migration | IU03 |
| F02 | Application Node.js runtime | Upgrade subject to qualification | IU01 |
| F03 | npm reproducibility | Exact version enforcement | IU01 |
| F04 | Unpinned browser tooling | Locked and security-qualified | IU01–02 |
| F05 | Wrangler provisioning | Independent locked tooling | IU01 |
| F06 | Lighthouse reproducibility | Locked CLI and browser provisioning | IU01–02 |
| F07 | Deprecated punycode usage | Conditional monitoring; caller unresolved | Monitor |
| F08 | Deprecated url.parse usage | Conditional investigation; Vite candidate | Monitor |
| F09 | Temporary SVGO overrides | Retain pending qualified upstream support | Preserve |
| F10 | Historical lockfile import | Deletion-only retirement | IU04 |
| F11 | Main-branch Node.js runtime | Separate scope | Deferred |
| F12 | Unlocked npm installation fallback | Remove; mandatory npm ci | IU03 |
| F13 | Local runtime configuration drift | Exact portable runtime enforcement | IU01 |

R05.8 design acceptance did not close the four then-open P1 findings. F03-S01 subsequently became the fifth. F03-P01 and F04-P01 closed only at provenance-assessment level.

## Sequential R06 implementation specification (accepted design; suspended after R06.1)

### Seven sequential execution packages

I recommend seven sequential execution packages, followed by a distinct R07 validation and integration process.

These packages group the existing requirements rather than introduce another layer of repetitive design approvals.

1. **R06.1 — Baseline and isolation establishment**

   Authenticate the local repository, protected editorial worktree, exact baseline, proposed branch and destination. Create only the approved isolated implementation worktree after the relevant authorisation.

   Acceptance: exact baseline; zero protected-worktree changes.
2. **R06.2 — Runtime acquisition and qualification**

   Acquire and authenticate the portable runtime. Refresh security evidence, verify signed checksums, qualify exact Node/npm identities and environment restoration fixtures.

   Acceptance: all applicable provenance and runtime gates satisfied.
3. **R06.3 — IU01: Runtime and tooling foundation**

   Implement seven approved additions, generate the independent tooling lockfile, qualify its dependency graph and establish deterministic executable resolution.

   Acceptance: seven additions only; protected application files unchanged.
4. **R06.4 — IU02: Tooling consumer migration**

   Modify the six approved scripts. Resolve browser and Lighthouse qualification requirements without weakening existing test assertions or security controls.

   Acceptance: six modifications only; consumer regression tests pass.
5. **R06.5 — IU03: Active CI modernisation**

   Modify seven existing workflows using qualified Action pins, runtime provisioning and locked installations.

   Acceptance: exact workflow scope; no trigger or permission expansion.
6. **R06.6 — IU04: Historical workflow retirement**

   Authenticate retirement evidence and dependency references, then delete only the approved obsolete workflow.

   Acceptance: one deletion; HR and HV controls satisfied as applicable.
7. **R06.7 — IU06: Maintenance validation and candidate assembly**

   Add the dedicated maintenance workflow. Reconcile the cumulative 22-file candidate and prepare its exact-SHA evidence package.

   Acceptance: eight additions, thirteen modifications, one deletion; zero unauthorised changes.

**R06 completion boundary**

A locally qualified and committed candidate, subject to separately authorised local commits. Remote push, PR creation, remote validation and merge remain distinct gates.

IU05 documentation reconciliation remains separately authorised. Historical archive acquisition also remains a separate operation and must be scheduled before the recorded artifact expiry.

## Exact technical manifest and protected identities

| Path | Operation | Baseline blob | Baseline mode |
| --- | --- | --- | --- |
| astro-site/.nvmrc | A | Absent | Absent |
| astro-site/tooling/package.json | A | Absent | Absent |
| astro-site/tooling/package-lock.json | A | Absent | Absent |
| astro-site/tooling/runtime-policy.json | A | Absent | Absent |
| astro-site/tooling/resolve-tool.mjs | A | Absent | Absent |
| astro-site/tooling/verify-runtime.mjs | A | Absent | Absent |
| astro-site/tooling/Invoke-CakRuntime.ps1 | A | Absent | Absent |
| .github/workflows/maintenance-candidate.yml | A | Absent | Absent |
| astro-site/scripts/test-browser.mjs | M | 36dbda065ce0b8b1c13d0fdeafd596a7efb41d2c | 100644 |
| astro-site/scripts/test-production-browser.mjs | M | 98338971a079bc9ceed969031c6f3a054d16ea56 | 100644 |
| astro-site/scripts/lighthouse-staging.mjs | M | 399ff3b8910a872f87686c1ab22052d508d0eea5 | 100644 |
| astro-site/scripts/test-library-pdf-browser.mjs | M | 29773c369bd93e9cc943f96b0b462145f364cf34 | 100644 |
| astro-site/scripts/test-library-search-browser.mjs | M | 7693237b4eca8486c12220f08b087acf0984e38b | 100644 |
| astro-site/scripts/test-msme-calculator-pages.mjs | M | 37fd17db35fe7b0dc0773c57c417afe065a7e507 | 100644 |
| .github/workflows/ak-014a-seo-metadata.yml | M | be4ff2481baaba6e797c78d66031a37329c096ff | 100644 |
| .github/workflows/ak-016-ai-readiness.yml | M | 18f870ef799feabd51506e102ad5bd314d66df16 | 100644 |
| .github/workflows/astro-migration.yml | M | 8deabfad3a463806d9f567a1998403752ec48dd1 | 100644 |
| .github/workflows/editorial-candidate.yml | M | cb1e9b9bf4273cec396b11c80af9678dd016b76c | 100644 |
| .github/workflows/audit-worker-preview.yml | M | cdf2e56072c32cc1fef16172807b9474263efc4a | 100644 |
| .github/workflows/production-candidate.yml | M | b65e3b840cd70195b2a07a23d45279484bcef830 | 100644 |
| .github/workflows/library-candidate.yml | M | e9c386947c7e7d0072f9e59f4d78ff2ea1fefa67 | 100644 |
| .github/workflows/import-astro-lockfile.yml | D | 3c524ac9a32d5b621856c7076742a6b807e64f4c | 100644 |

| Protected path | Blob | Mode |
| --- | --- | --- |
| astro-site/package.json | 0682697a29949e25a8100a7ea832709591557b06 | 100644 |
| astro-site/package-lock.json | 14cacc14c2a98e788fffbdafd7487e18c2cb55ca | 100644 |
| astro-site/wrangler.production.jsonc | 305f69e922e6d95869b869931a4fdd05e2b0144b | 100644 |
| astro-site/deployment/RECOVERY.md | ff9813835de4269f93aabad9f4c9bd426c1b8802 | 100644 |

## Accepted runtime and workflow design (not execution clearance)

The R05.8 historical candidate pair is Node.js 22.24.0 and npm 10.9.9; application Astro 7.4.11 unchanged; Playwright 1.66.1, Chromium 161.0.8219.4 (Playwright revision 1260; Chromium r1772400), Wrangler 4.177.0 and Lighthouse 13.6.0. The runtime candidate is suspended, not security-qualified. Preserve the historical 22.23.4/npm 10.9.9 CAK-33 reference and system runtime; any alternative requires requalification. Proposed portable location: `D:\Codex\Chambers-of-AK\runtime\node-v22.24.0-win-x64`. Independent tooling package and lockfile; exact versions, anchored module resolution, process-only environment changes and no global fallback. T09 established metadata, not archive authentication. Node release signing fingerprint claim `5BE8A3F6C8A5C01D106C0AD820B1A390B168D356`; Windows x64 archive SHA-256 metadata `4263b6f719b291ceec663d4416100e745429f3981e76eb97d362409e635e3366`, Linux x64 `d97f6cf3dcda8aac8401ffc168b0e6b6debb387a10816752e40e4bc88de33fa2`. F03-P01 resolved SSH public-key representation fingerprint `SHA256:DhQ8wR5APBvFHLF/+Tc+AYvPOdTpcIDqOhxsBHRwC7U` and 10/10 registry signatures across five packages; F04-P01 closed source-lineage assessment only. Cryptographic Node distribution verification, independent GPG/GPGV provenance, archive integrity, SLSA verification, browser exact-fix inclusion and installed transitive security qualification remain gates. No security waiver.

| Control | Historical design selection |
| --- | --- |
| M01 | Eight checkout v7.0.1 substitutions, `3d3c42e5aac5ba805825da76410c181273ba90b1` |
| M02 | Eight setup-node v7.1.0 substitutions, `949feb2413d6458794dcd2491c4babbbce0c15c1`; package-manager-cache: false; exact qualified runtime |
| M03 | Five upload-artifact v7.0.2 substitutions, `cf430e030ddbb5b0abf93d22962f4752f3646cd9`; explicit archive: true |
| M04 | Mandatory `npm ci --no-audit --no-fund`; no unlocked fallback |

Preserve all five artifact contracts: astro-dependency-lockfile, ak-009-qa, editorial-evidence-*, production-candidate-manifest and lighthouse-staging; existing names, paths, conditions, retention, permissions and credential restrictions. No held PDF, private evidence or credential included. Existing IndexNow --initial invocation is dry run; --send and explicit AK_INDEXNOW_APPROVED=YES are separately controlled. Six known browser/Lighthouse consumer scripts are the only consumer changes; preserve assertions/fixtures/network restriction and exact inherited npm_execpath and PATH.

## Historical workflow retirement and archive boundary

AK-009C workflow ID 431504165, active at historical assessment, `.github/workflows/import-astro-lockfile.yml`, blob `3c524ac9a32d5b621856c7076742a6b807e64f4c`; introduced `d333c78b8ca5c17184b32c5dbf8e6d9491ff7fc3`. Source run 45806628923, source commit `e0ed71ebe5edf317f6d020567c1e4485798868f2`; successful import run 45807190738, import commit `403da3df716276fdd3cc0e2013ef4eb18f74b75d` and lockfile blob `7c6327f61749b6cdaaef5d172ee4b66c398dc8cb`. Release checkpoint blob `b591d48b4464322b70999d53f3ceca8e77f9f8ba`: “After successful import remove this workflow.” Artifact IDs 15110825128 and 15110246713, recorded expiry 24 February 2027 11:00 UTC. Historical reviewed lockfile SHA-256 `decb3a473d1f7adbb6bdbf808136469191a64e9bfed52aa4e70d8587f4d3d5b8`; archive digest `ccde9d484f56aa808871996a3d96c88d079fb3cef7a6241a79bb8e0f9f0442ef` (metadata, no archive bytes acquired). Subsequent lockfile revisions 8b0016dd20e0cc87c601350d2238f0859e3d704c, dc8cc71d224c6ed236256c64e6ac2d2c44a9407b, 5b23122f751422773cbd53854e7dacca07a49fd3. Preserve current lockfile and Git history. Separate archival operation before expiry, confirm no active dependencies, deletion-only IU04, verify remaining triggers/permissions without dispatch; no automatic restoration of obsolete executable workflow or dependencies. HR/HV/RB controls remain mandatory.

## Rollback and recovery design (not operational authority)

Recovery reference is the CAK-34 baseline, with selective corrective changes only. CAK-33 integrated production revision remains protected; pre-remediation b37faa9cba04b44c9ab1ceb3c8b14e479e9b38a9 is prohibited rollback target. Historical CAK-33 deployment b5ee7541-f795-409c-a8c6-ad3d276cd15c and Worker dbfc6774-1c9e-4816-88fb-efedd6f7ae9d; older fallback 8386d89b-6e2b-43f2-a9bb-27c1730915d5 predates remediation and is not automatically eligible. Current availability not freshly verified. Preserve AK-017.5 recovery runbook, DNS/domain/HTTPS/account settings and independent backup evidence. Stop on qualification failure, restore environment, preserve evidence; reject and correct smallest affected implementation unit, block merge on CI failure, invalidate changed-SHA evidence, use reviewed selective corrective PR after merge; production rollback only after separate authority, healthy qualified Worker identity and availability verified. No destructive Git recovery or automatic workflow/dependency restoration. All dependent acceptance evidence must be regenerated. IU01 recovery: distribution integrity failure, runtime mismatch, invalid tooling lockfile or failed environment restoration; stop execution, isolate affected installation, correct seven-file foundation only; protect app package/lock, system runtime, global PATH and worktrees; V03–V05, V08 and environment fixtures. Other IU recovery matrix collapsed wording unavailable; existing accepted safeguards remain binding. Recovery record: incident, candidate, failure evidence, recovery target/security, owner-approved scope, execution receipt, validation and owner acceptance; EV01–EV12. Historic planning targets healthy Worker within 60 minutes if available, independent Git backup within one working day, source recovery point last verified backup; not measured guarantees.

## Production equivalence and validation acceptance

Historical CAK-33 evidence: 423 payload files, 34,499,916 bytes, 137 canonical routes, 91 articles, 100 Markdown, 1,355 automated assertions, 685 security-header checks, five aliases, seven excluded routes, 20 manual checks, zero held PDFs. Compare A accepted production, B controlled original baseline rebuild, C exact qualified candidate build. Raw payload inventory, sizes and SHA-256 first; identical ordinary payload and canonical/sitemap/RSS sets; only specifically authenticated metadata differences (release-manifest candidate SHA, matching canonical hashes) may be reconciled. No broad normalisation. No deployment by default when equivalent.

Preserve existing functional assertions (including calculators, navigation, Library, mocked enquiry, security headers and route exclusions). Historical 18 Lighthouse measurements; homepage mobile median performance ≥90, LCP ≤2.5 s, TBT ≤200 ms, max CLS ≤0.10, accessibility and best practices minimum 100, other page/device thresholds unchanged; zero unresolved measurement failures. Investigate performance decrease >5 points, LCP deterioration >20%, TBT increase >100 ms or CLS increase >0.02 under comparable conditions; retain raw reports. No implication of real-user Core Web Vitals. Exact candidate Windows/Linux CI and separate post-merge integration checks mandatory; skipped or unrelated jobs cannot constitute successful candidate validation. No builds, tests, workflow dispatch or output-equivalence measurements in this documentation preparation.

## Historical approval reconciliation and limitations

The recovered R05.1–R05.7 design exports contain proposal wording and administrative closure context, not original message IDs for every intermediate owner action. The owner explicitly accepted R05.7/RB01–RB16, then R05.8, the 22-file manifest, IU01–IU06, V01–V16, 130 controls, QB01–QB08 and EP01–EP06. The owner subsequently accepted R06.1 V3 isolation, R06.2-C's 67 advisory dispositions and R06.2-D controlled deferral. The recovered original wording and the later explicit consolidated acceptance together establish the binding register; no intermediate message ID or precise time is invented. Full IU recovery matrix collapsed cells are not recovered; retain all original recovery obligations. No new security, release, retirement, archival or recovery clearance is implied.
