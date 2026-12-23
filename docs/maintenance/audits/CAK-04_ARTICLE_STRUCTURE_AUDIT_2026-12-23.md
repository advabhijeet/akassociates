# CAK-04 — Current Astro article structure and presentation audit

Date: 23 December 2026 (IST). Issue #8; #9 closed duplicate. Historical June 25-article reports retained unchanged.

## Evidence and scope

Exact live release `13dae5bdaf47229e4bcb78919307f9fb8615aae0`. [Current browser audit 51247969051](https://github.com/advabhijeet/akassociates/actions/runs/51247969051), [artifact 17626274288](https://github.com/advabhijeet/akassociates/actions/runs/51247969051/artifacts/17626274288), SHA-256 752ab9b31ef121ecbede50edf09108a085e6a9f6f9a7c07d07eec69bb6bba9b5 verified after download. Earlier historical static audit 51062706908 and CAK-03 metadata/schema verification 51243382544 retained. No fresh SEO audit, source/legal clearance, or publication changes.

91 articles (51 legacy and 40 native), 182 Chromium observations (390/1440 CSS px, light), zero inconclusive. Raw classification: 37 clean, 15 correction candidates, 39 review-only. 86 have a featured figure; 172/172 present figures loaded and were within the reading body at both widths, all natural dimensions 1200x675. Zero root or reading-body horizontal overflow across all checks. All 91 had the shared reading structure, visible category/tags, summary, single main heading, resolvable TOC links and shared reader notice as tested; zero detected internal-marker, mojibake or promotional-link hints. This is not exhaustive manual verification of all legal claims, internal-note variants, artwork approval history or accessibility.

66 screenshots captured; 10 representative images manually inspected: arbitration-clause-checklist mobile/desktop mast, cheque-bounce-30-days mobile mast, Udyam registration mobile/desktop mast, MSME delayed payment mobile/desktop figure, LU-013 maintenance mobile/desktop figure, commercial-suit-documents-checklist mobile figure. Representative current reading layouts are readable and figures fit; the legacy commercial checklist has an additional visible unstyled duplicate article index, and Udyam has a distinct custom hero. Existing MSME artwork includes historical embedded lettering/domain; retain approved images and do not retrospectively redesign without owner review. Earlier CAK-02 contrast/browser gates retained, not repeated.

## Recommended batches — audit only, correction approval pending

- **A — P2 missing displayed artwork (5).** Exact legacy sources have no featured figure/image in article body, while registry/social-image parity passed CAK-03. Arbitration clause checklist, cheque bounce first 30 days, cheque bounce defence after summons, commercial recovery before suit: restore the existing registered image with appropriate alt and dimensions; no new artwork. Udyam registration has bespoke hero; confirm whether owner wants the existing approved artwork inserted below hero rather than change hero design. Preserve image bytes and metadata approvals.
- **B — P3 chronological display (13).** Publication dates absent from article:published_time and visible Astro byline, but present in original BlogPosting.datePublished; updated date is visible. These are presentation consistency gaps, not missing date evidence. Restore existing verified publication dates via narrowly scoped metadata/display fallback; do not assign new dates or change modified time. Source date table below. Two additional visible date-line conflicts: RERA delayed possession Bihar body May 2026 vs byline 22 June 2026; UAPA bail body 24 May 2026 vs byline 25 May 2026. Reconcile recorded revision history separately; no automatic redating. 33 equal-date publication-only flags are legitimate day-one display, not a defect or evidence of missing review.
- **C — P3 duplicate generic disclaimers (9).** Exact generic sentence in native article body duplicates centrally rendered reader notice. Keep single central notice; remove only exact duplicates after editorial approval. Seven other flags contain substantive cautions, legal-source review dates, artwork qualifications, or fuller relationship disclaimer: retain pending contextual owner review, not blanket deletion.
- **D — P2 legacy presentation/prose (2 confirmed).** Commercial suit documents checklist retains inline commercial-guide-index despite shared Astro navigation; screenshot shows duplicated index and concatenated numbering; remove only redundant index markup after link/TOC check, preserve body sections. RERA promoter reply source contains dangling wording "through the  with complaint copy" after legacy link removal; propose a neutral grammatical repair only, owner approval before changing article copy.
- **E — source presentation — CAK-05 legal clearance or owner-directed follow-up.** Of 18 no-heading flags, 17 have alternate explicit reference headings, including numbered and Primary references; do not rename all. RERA promoter reply has no distinct legal sources section and no external source links in article body. RERA delayed-possession Bihar has generic property-record references and no external legal-source link; non-reportable judgments brief identifies the case but no external source link; commercial recovery names statutes without external links. These are source-presentation/clearance observations, not legal-accuracy findings; do not invent links or amend legal copy absent verified source review. Arbitration checklist's separate Legal References And Sources includes a link; summary judgment contains a named case citation and another official judgment link, not missing source section. One Sabarimala image follows a section heading: no demonstrated clipping or missing image, retain unless owner requests standardization.

## Existing publication dates for B (schema evidence, not new dates)

| Article slug | Recorded publication date |
|---|---|
| arbitration-clause-checklist | 2026-05-05 |
| cheque-bounce-defence-after-summons | 2026-05-07 |
| commercial-recovery-before-suit | 2026-05-05 |
| commercial-suit-documents-checklist | 2026-05-05 |
| msme-documents-checklist | 2026-05-05 |
| msme-facilitation-council-process | 2026-05-07 |
| non-reportable-judgments-online-publication-case-brief | 2026-05-08 |
| property-injunction-suit-documents | 2026-05-05 |
| reply-to-rera-complaint-builder-promoter | 2026-07-02 |
| rera-delayed-possession-bihar | 2026-05-05 |
| sarfaesi-auction-sale-challenge-documents | 2026-05-08 |
| section-34-arbitration-award-challenge | 2026-05-06 |
| summary-judgment-commercial-suits-order-xiii-a | 2026-05-07 |

## Per-article reconciliation

All rows have CAK-03 original metadata/schema evidence; common structure/TOC and encoding/internal marker checks passed within the audit scope. References headed differently are recorded as present, not as legal-source verified. "Loaded/parity" means figure present and visually measured, URL matches approved metadata; it does not certify artwork licensing/branding. Codes A/B/C/D/E as above; R = review only, no correction authorized. P2/P3 denote proposed execution priority. Full original per-article evidence (including source headings, geometry and flags) in artifact.

| Slug under /updates/ | Visible title | Source | Featured figure | Byline | Sources | Reader disclaimer | Priority | Proposed batch / review |
|---|---|---|---|---|---|---|---|---|
| after-msefc-award-challenge-deposit-stay-enforcement | After an MSEFC Award: Challenge, 75% Deposit, Stay and Enforcement | legacy | loaded/parity | published and updated | present | shared | no change | none |
| arbitration-clause-checklist | Arbitration Clause Checklist Before A Dispute | legacy | missing | updated; schema publication retained | linked alternate heading | shared | P2 | A, B |
| arbitration-notice-before-claim | Section 21 of the Arbitration Act Explained: When Do Arbitral Proceedings Commence? | legacy | loaded/parity | published and updated | present | shared | no change | none |
| bihar-msefc-filing-procedure-msme-delayed-payment | Bihar MSEFC Filing and Procedure: MSME Delayed Payment Guide | legacy | loaded/parity | published and updated | present | shared | no change | none |
| bihar-rera-complaint | How to File a RERA Complaint in Bihar: Forms, Fees and Procedure | legacy | loaded/parity | published and updated | present | shared | no change | none |
| builder-buyer-agreement-clauses-before-rera-complaint | Builder-Buyer Agreement: Clauses to Check Before a RERA Complaint | legacy | loaded/parity | published; same date | present | shared | no change | none |
| cheque-bounce-30-days | Cheque Bounce After Dishonour: First 30 Days, Notice And Records | legacy | missing | published and updated | alternate heading | shared | P2 | A |
| cheque-bounce-defence-after-summons | Cheque Bounce Case After Summons: Defence Preparation Under Section 138 | legacy | missing | updated; schema publication retained | alternate heading | shared | P2 | A, B |
| cheque-bounce-notice-limitation | Cheque Bounce Legal Notice: Drafting, Service and Limitation | legacy | loaded/parity | published and updated | present | shared | no change | none |
| commercial-contract-review-checklist | Commercial Contract Review Checklist: Clauses, Risks and Documents | legacy | loaded/parity | published and updated | present | shared | no change | none |
| commercial-recovery-before-suit | Commercial Recovery Before Filing a Money Recovery Suit | legacy | missing | updated; schema publication retained | source specificity review | shared | P2 | A, B, E-source |
| commercial-suit-documents-checklist | Commercial Suit Filing Documents: Checklist for Recovery Claims | legacy | loaded/parity | updated; schema publication retained | alternate heading | shared + caution review | P2 | B, R-caution, D-index |
| commercial-suit-filing-procedure-delhi | How to File a Commercial Suit in Delhi: Jurisdiction, Court Fees, Mediation and Filing Procedure | native | loaded/parity | published and updated | present | shared + caution review | review | R-caution |
| copyright-registration-india | Copyright Registration in India: Procedure, Documents, Government Fees and Protection | native | loaded/parity | published; same date | alternate heading | shared | no change | none |
| delayed-pension-interest-retirement-benefits | Can a Retiree Claim Interest on Delayed Pension? | native | loaded/parity | published; same date | present | shared | no change | none |
| delhi-msefc-filing-procedure-msme-delayed-payment | Delhi MSEFC Filing and Procedure: MSME Delayed Payment Guide | legacy | loaded/parity | published and updated | present | shared | no change | none |
| delhi-rera-complaint-filing-procedure | How to File a Delhi RERA Complaint: Form M, Form N and Supporting Documents | native | loaded/parity | published; same date | present | shared + caution review | review | R-caution |
| diac-arbitration-filing-procedure-delhi | How to Initiate Arbitration Before the Delhi International Arbitration Centre (DIAC): Request, Documents and Fees | native | loaded/parity | published; same date | present | shared + caution review | review | R-caution |
| haryana-msefc-filing-procedure-msme-delayed-payment | Haryana MSEFC Filing Procedure for MSME Delayed Payments: Council Jurisdiction and Documents | native | loaded/parity | published; same date | present | shared + caution review | review | R-caution |
| hotel-room-tv-music-licence-india | Does a Broadcaster’s Music Licence Cover Hotel Rooms? | native | loaded/parity | published; same date | present | shared | no change | none |
| hrera-gurugram-complaint-filing-procedure | HRERA Gurugram Complaint Filing: CRA and CAO Forms, Jurisdiction and Service | native | loaded/parity | published; same date | present | shared + caution review | review | R-caution |
| live-in-relationship-maintenance-spousal-status | Maintenance in Live-in Relationships: What Evidence Establishes Spousal Status? | native | loaded/parity | published; same date | present | shared | no change | none |
| msefc-award-without-prior-conciliation | Can an MSEFC Arbitral Award Be Set Aside for Failure to Conduct Conciliation? | native | loaded/parity | published; same date | present | shared + exact duplicate | P3 | C |
| msefc-defective-goods-set-off-counterclaim | Defective Goods in an MSME Claim: Can a Buyer Raise Set-Off or Counterclaim before MSEFC? | legacy | loaded/parity | published and updated | present | shared | no change | none |
| msefc-jurisdiction-supplier-buyer-different-states | MSEFC Jurisdiction: Supplier and Buyer in Different States | legacy | loaded/parity | published and updated | present | shared | no change | none |
| msefc-notice-buyer-reply-defences-documents | MSEFC Notice Received? Buyer Response, Defences and Documents | legacy | loaded/parity | published and updated | present | shared | no change | none |
| msme-45-days-payment-rule | Section 15 of the MSMED Act Explained: When Must a Buyer Pay an MSE Supplier? | legacy | loaded/parity | published and updated | present | shared | no change | none |
| msme-arbitration-fees-msefc-filing-charges | MSME Arbitration Fees and MSEFC Filing Charges: A Practical Guide | native | loaded/parity | published and updated | present | shared + exact duplicate | P3 | C |
| msme-delayed-payment-vs-civil-suit-vs-arbitration | MSME Delayed Payment: MSEFC vs Civil Suit vs Arbitration | legacy | loaded/parity | published and updated | present | shared | no change | none |
| msme-delayed-payment | MSME Payment Delayed? First Steps for an Unpaid Supplier | legacy | loaded/parity | published and updated | present | shared | review | R-art |
| msme-documents-checklist | MSME Documents Checklist for Delayed Payment Recovery | legacy | loaded/parity | updated; schema publication retained | present | shared | P3 | B |
| msme-facilitation-council-process | MSME Facilitation Council Process For Delayed Payment Claims | legacy | loaded/parity | updated; schema publication retained | present | shared | P3 | B |
| msme-interest-calculation-documents-caution-points | MSME Interest Calculation: Documents and Caution Points | legacy | loaded/parity | published and updated | present | shared | no change | none |
| msme-interest-only-claim-after-principal-payment | Can an MSME Claim Interest Alone After Principal Payment? | native | loaded/parity | published; same date | present | shared + exact duplicate | P3 | C |
| msme-limitation-period-section-18-conciliation-arbitration | MSME Limitation Period: Section 18 Conciliation vs Arbitration | legacy | loaded/parity | published and updated | present | shared | no change | none |
| msme-odr-case-status-soc-scrutiny | MSME ODR Case Status Explained: SOC Scrutiny, Pending Applications and Next Steps | native | loaded/parity | published; same date | present | shared | no change | none |
| msme-odr-portal-filing-procedure | MSME ODR Portal: How to File a Delayed Payment Claim in 2026 | native | loaded/parity | published and updated | present | shared | no change | none |
| msme-payment-tax-disallowance-section-43b-h | MSME Payment Delays: Section 43B(h) and Section 37(2)(g) of the Income-tax Act | native | loaded/parity | published; same date | alternate heading | shared + exact duplicate | P3 | C |
| msme-recovery-ibc-moratorium | Can an MSME Recover Its Dues When the Buyer Enters Insolvency? | native | loaded/parity | published; same date | alternate heading | shared | no change | none |
| msme-registration-after-contract-supply | MSME Registration After Contract or Supply: Can a Supplier Approach the MSEFC? | native | loaded/parity | published and updated | present | shared | no change | none |
| msme-registration-benefits-eligibility | MSME (Udyam) Registration in India Benefits, Eligibility & Legal Rights | legacy | missing | published and updated | alternate heading | shared | P2 | A |
| msme-samadhaan-filing-checklist | MSME Samadhaan Filing Checklist: Before and After Submission | legacy | loaded/parity | published and updated | present | shared | no change | none |
| msme-traders-distributors-delayed-payment-recovery | Can Traders, Wholesalers and Distributors Claim Delayed Payments Under the MSMED Act? | native | loaded/parity | published; same date | present | shared + exact duplicate | P3 | C |
| msmed-amendment-act-2026 | MSMED Amendment Act, 2026: What Is in Force and What Is Still Awaiting Commencement? | native | loaded/parity | published and updated | present | shared | no change | none |
| non-reportable-judgments-online-publication-case-brief | Can Non-Reportable Judgments Be Published Online? | legacy | loaded/parity | updated; schema publication retained | source specificity review | shared | P3 | B, E-source |
| patent-registration-india | Patent Registration in India: Eligibility, Application Procedure, Documents and Government Fees | native | loaded/parity | published; same date | alternate heading | shared | no change | none |
| pmla-complaint-pre-cognizance-hearing-bnss | Pre-Cognizance Hearing of Accused in PMLA Complaints After BNSS: Supreme Court Position Explained | legacy | loaded/parity | published; same date | present | shared | no change | none |
| prepare-msme-delayed-payment-claim | How to Prepare an MSME Delayed-Payment Claim | legacy | loaded/parity | published and updated | present | shared | no change | none |
| property-injunction-suit-documents | Property Injunction Suit Documents for Patna and Bihar Disputes | legacy | loaded/parity | updated; schema publication retained | present | shared | P3 | B |
| property-settlement-future-transfer-ownership | Does a Property Settlement Transfer Ownership Immediately? | native | loaded/parity | published; same date | present | shared | no change | none |
| property-title-search-before-purchase-india | Property Title Search Before Purchase in India: Document Checklist and State-Wise Records | legacy | loaded/parity | published and updated | alternate heading | shared | no change | none |
| registered-office-shift-pending-insolvency-appeal | Can a Company Shift Its Registered Office While a Resolution Plan Appeal Is Pending? | native | loaded/parity | published; same date | present | shared | no change | none |
| reply-to-rera-complaint-builder-promoter | Reply to RERA Complaint by Builder or Promoter: Documents, Defence and Strategy | legacy | loaded/parity | updated; schema publication retained | no distinct section | shared | P2 | B, D-prose, E-source |
| rera-complaint-drafting-documents-reliefs | RERA Complaint Drafting: Documents, Reliefs and Legal Strategy | legacy | loaded/parity | published; same date | present | shared | no change | none |
| rera-delayed-possession-bihar | RERA Delayed Possession in Bihar: Documents and Relief Options | legacy | loaded/parity | updated; schema publication retained | source specificity review | shared | P3 | B, B-conflict, E-source |
| rera-delayed-possession-complaint-checklist | RERA Delayed Possession Complaint Checklist | legacy | loaded/parity | published; same date | present | shared | no change | none |
| rera-execution-enforcement-after-order | RERA Execution and Enforcement After an Order: Section 40 Guide | legacy | loaded/parity | published; same date | present | shared | no change | none |
| rera-homebuyer-documents-before-complaint | Homebuyer Documents Before Filing a RERA Complaint: Evidence Checklist | legacy | loaded/parity | published; same date | present | shared | no change | none |
| rera-refund-interest-delayed-possession | Section 18 of the RERA Act Explained: Refund, Interest and Compensation for Delayed Possession | legacy | loaded/parity | published and updated | present | shared | no change | none |
| rera-refund-vs-possession-document-review | RERA Refund vs Possession: Documents to Review Before Choosing Relief | legacy | loaded/parity | published; same date | present | shared | no change | none |
| rti-exemption-criminal-trial-section-8-1-h | Can an RTI Application Be Rejected During a Criminal Trial? | native | loaded/parity | published; same date | present | shared | no change | none |
| sabarimala-case-9-judge-bench-2026 | Sabarimala Nine-Judge Bench: 2018 Judgment and 2026 Case Status | legacy | loaded/parity | published and updated | present | shared | review | R-placement |
| sarfaesi-auction-sale-challenge-documents | SARFAESI Auction Sale Challenge: Documents And Rule 9(4) Timeline | legacy | loaded/parity | updated; schema publication retained | present | shared | P3 | B |
| sarfaesi-notice-reply-documents | SARFAESI Notice Reply: Documents, Objections and Borrower Strategy | legacy | loaded/parity | published; same date | present | shared | no change | none |
| section-11-arbitrator-appointment | Section 11 of the Arbitration Act: Appointment of Arbitrators, Limitation and Court Jurisdiction | native | loaded/parity | published; same date | present | shared | no change | none |
| section-12a-commercial-courts-pre-institution-mediation | Section 12A of the Commercial Courts Act Explained: Pre-Institution Mediation Before Suit | legacy | loaded/parity | published and updated | present | shared | no change | none |
| section-138-cheque-bounce-limitation | Section 138 of the NI Act Explained: When Does Cheque Dishonour Become an Offence? | legacy | loaded/parity | published and updated | present | shared | no change | none |
| section-16-msmed-act-compound-interest | Section 16 of the MSMED Act Explained: Compound Interest on Delayed MSME Payments | legacy | loaded/parity | published and updated | present | shared | no change | none |
| section-19-msmed-act-75-percent-pre-deposit | Section 19 MSMED Act: 75% Pre-Deposit for Challenging an MSEFC Award | legacy | loaded/parity | published and updated | present | shared | no change | none |
| section-29a-msme-arbitration-mandate-extension | Does Section 29A of the Arbitration Act Apply to MSME Arbitration Proceedings? | native | loaded/parity | published; same date | present | shared + exact duplicate | P3 | C |
| section-33-arbitral-award-correction | Section 33 of the Arbitration Act: Correction, Interpretation and Additional Awards | native | loaded/parity | published; same date | alternate heading | shared | no change | none |
| section-34-arbitration-award-challenge | Section 34 Arbitration Award Challenge: Document Checklist | legacy | loaded/parity | updated; schema publication retained | present | shared | P3 | B |
| section-34-arbitration-limitation-3-months-30-days | Section 34 Arbitration Limitation: The 3 Months + 30 Days Rule Explained | legacy | loaded/parity | published and updated | present | shared | no change | none |
| section-34-partially-reasoned-award-challenge | Partly Reasoned Arbitral Award: When Can a Section 34 Court Interfere? | legacy | loaded/parity | published and updated | present | shared | no change | none |
| section-9-arbitration-interim-relief | Section 9 Arbitration Interim Relief: Documents, Urgency and Court Strategy | legacy | loaded/parity | published and updated | present | shared | no change | none |
| special-educator-tet-requirement-india | Is TET Mandatory for Special Educators in India? | native | loaded/parity | published; same date | present | shared | no change | none |
| summary-judgment-commercial-suits-order-xiii-a | Summary Judgment in Commercial Suits: Document Preparation Under Order XIII-A CPC | legacy | loaded/parity | updated; schema publication retained | named citation; other judgment link | shared | P3 | B |
| supreme-court-adjournment-affidavit-filing | Supreme Court Adjournments for Filing Affidavits: When Is a Judicial Order Required? | native | loaded/parity | published; same date | present | shared | no change | none |
| supreme-court-bail-direction-release-on-surrender | Supreme Court Bail Directions: Can a Magistrate Refuse Release on Surrender? | native | loaded/parity | published; same date | present | shared | no change | none |
| trademark-examination-objection-reply-india | Trademark Examination and Objections in India: How to Respond to an Examination Report | native | loaded/parity | published; same date | alternate heading | shared | no change | none |
| trademark-infringement-passing-off-india | Trademark Infringement and Passing Off in India: Grounds, Remedies, Jurisdiction and Legal Procedure | native | loaded/parity | published; same date | alternate heading | shared | no change | none |
| trademark-opposition-india | Trademark Opposition in India: Procedure, Limitation, Evidence and Government Fees | native | loaded/parity | published; same date | alternate heading | shared | no change | none |
| trademark-registration-india | Trademark Registration in India: Procedure, Documents and Government Fees | native | loaded/parity | published; same date | alternate heading | shared | no change | none |
| trademark-renewal-restoration-india | Trademark Renewal and Restoration in India: Validity, Limitation, Procedure and Government Fees | native | loaded/parity | published; same date | alternate heading | shared | no change | none |
| trademark-search-classification-india | Trademark Search and Classification in India: How to Choose the Correct Trademark Class | native | loaded/parity | published; same date | alternate heading | shared | no change | none |
| treds-msme-invoice-settlement-section-15a | TReDS for MSMEs: Mandatory Invoice Settlement Under Section 15A of the MSMED Act | native | loaded/parity | published; same date | alternate heading | shared + exact duplicate | P3 | C |
| uapa-bail-section-43d5-supreme-court-2026 | UAPA Bail, Section 43D(5) and Article 21: Supreme Court 2026 Update | legacy | loaded/parity | published and updated | present | shared | P3 | B-conflict |
| up-rera-complaint-filing-procedure | UP RERA Complaint Filing Procedure: Form M, Form N, Online Documents and Conciliation | native | loaded/parity | published; same date | present | shared + caution review | review | R-caution |
| women-reservation-delimitation-act-2026 | Women's Reservation and Delimitation in 2026: What Has Changed and When Will Reservation Take Effect? | native | loaded/parity | published; same date | present | shared | no change | none |
| works-contract-msmed-act-msefc-jurisdiction | Are Works Contracts Covered Under the MSMED Act? Legal Position and MSEFC Jurisdiction | native | loaded/parity | published and updated | present | shared + exact duplicate | P3 | C |
| writ-petition-against-msefc-proceedings | When Can an MSEFC Proceeding Be Challenged Through a Writ Petition? | native | loaded/parity | published and updated | present | shared + exact duplicate | P3 | C |

## Release boundary

Classification and proposal only. No application, approved artwork, legal copy, sitemap/RSS, canonical URL, indexing, deployment or portal changes. Owner approval required for implementation; subsequent exact candidate validation, release decision and live audit as applicable. Fresh Google Search Console monitoring remains CAK-10. No model escalation.
