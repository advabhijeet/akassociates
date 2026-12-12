# LIB-016E — Historical and contemporary legislative source verification policy

Adopted for the LIB-016 research and editorial assessment workflow following owner approval of the proposed policy on 13 December 2026 IST. This is a research-branch policy document; it does not change the accepted production registry, grant individual publication clearance, or authorize distribution of any PDF. Apply prospectively to LIB-017 annotated Acts as well. Retain the scheduled 15 December legal-currency gate.

## 1. Principle

Evaluate sources in context of their original publication medium and available custody evidence. No fixed 2008 cutoff; a digitized paper Gazette need not have a digital signature. Later scan metadata, blank verso, faded non-substantive print, non-searchable image text, or lack of permanent direct link are not by themselves disqualifying. A missing digital signature is distinct from an embedded invalid signature. A successful signature check alone does not prove historical certificate trust or that all subsequent PDF revisions were signed.

## 2. Four independent findings

| Axis | Required evidence | Qualified treatment |
|---|---|---|
| Provenance | Issuing authority, Gazette/Act number, date, jurisdiction, official locator or archive retrieval particulars, acquisition route and corroborating primary records | Label owner-reported retrieval, third-party reproduction or failed independent fetch accurately. Never describe metadata as an exact PDF or invent a URL. |
| Textual integrity | Visual identification, completeness of substantive pages, numbering, provisos, schedules, language variants; compare independent text where available | Scan quality may be qualified if relevant wording remains legible. Blank pages may be preserved. Materially unreadable, missing, contradictory or uncertain provisions are withheld from transcription and substantive claims. |
| Legal currency | Enactment, assent, publication, provision-specific commencement, subsequent amendments/repeals/savings, judicial invalidation, jurisdiction and transition; dated review and evidence | Unknown commencement is not proof of noncommencement. Historical enacted text may be referenced as such without a current-law claim. Unresolved operative provisions receive explicit limits or are withheld. |
| Technical integrity | Original file hash, size, format, parser/render evidence, attachments, actions, encryption, signatures/ByteRange, certificate trust and warnings | Separate absent signature, invalid signature, partial signed revision and unknown trust. Do not equate parsing or visual match with security, authenticity or complete binary identity. |

## 3. Evidence hierarchy and archive handling

1. Prefer official Gazette and issuing-authority copies, including archives, State legislative repositories and official consolidations; distinguish a consolidation from enacted original.
2. Official archive landing page plus exact search particulars is acceptable for a historical link-only reference when a durable direct URL is unavailable, subject to corroborated identity and transparent limitations. Record publication type, date, Part/Section, issue number, notification number and department where known. Do not link to an invented or session-specific PDF URL.
3. Official metadata and primary judgments may corroborate enactment details and commencement but are not substitutes for missing substantive wording or proof of exact bytes.
4. PRS and other third-party materials are secondary discovery/corroboration. Do not copy proprietary annotations, assume unrestricted redistribution, or bypass the existing official-source allowlist. No new automated scraping.
5. Preserve original files outside public Git and record fingerprints in evidence documentation. Never repair, compress, crop, remove blank pages or re-sign an original to make it appear verified. If a derivative is separately approved, label it as such and retain separate provenance and digest.

## 4. Independent publication gates

**Link-only:** eligible for individual editorial review if authority and document identity are established to a reasonable, documented standard; substantive claims supported; legal limits prominent; source locator genuine and accurately described; rights for any original explanatory material addressed. An independent byte match, embedded signature or modern PDF structure is not universally required. A broken or inaccessible link must be disclosed; provide a corroborated official alternative or search path where available. Invalid-signature binaries must not be promoted as authenticated; prefer a separately corroborated official reproduction or withhold the affected source. Do not make unverified current-law claims.

**PDF hosting:** separate exact-file authorization under existing LIB-014 process. File-specific redistribution rights, provenance, SHA-256 binding, security/structural inspection and manual visual review must be assessed; unresolved invalid signature, unexpected unsigned revision, material warning or uncertain origin requires resolution or explicit documented withholding. A historical scan is not rejected solely for absent signature; absence may be expected. Existing hosting controls and release manifest remain unchanged. No binary approvals implied by link-only eligibility.

**Annotated statutory text (LIB-017):** separate transcription and editorial clearance. Preserve exact wording and numbering, including provisos and explanations; visually check each passage against the approved source, document normalized formatting and source locator, distinguish historical enacted text from editorial consolidation and operative legal status. No silent correction or mixing of versions. Withhold materially uncertain text; mark translations and editorial additions separately. Recheck applicable reproduction rights and substantive original commentary under the Copyright Act policy already documented in LIB-017. No government-issued-copy claim. No automatic mass publishing.

## 5. Decision record and review

For each candidate record four findings, supporting evidence references, proposed disposition, unresolved issues and review date. A qualified link-only recommendation is not editorial approval. An individual approval must bind the actual public record and relevant source/version, followed by existing validation and release gates. Use existing registry states truthfully; do not manufacture approval timestamps or public IDs for draft research. Keep review work on isolated branch; no change to live registry, source allowlist, deployment, search indexing, or automations. Review source drift and legal currency on the established schedule; do not silently promote a historical source to current-law authority.
