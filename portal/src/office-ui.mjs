// Shared office-only presentation primitives. No request parsing, queries or mutations.
import {formatINRPaise} from "./billing-money.mjs";

const escapeText=value=>String(value??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

export const clientTypeLabels=Object.freeze({individual:"Individual",company:"Company",partnership:"Partnership",institution:"Institution",other:"Other"});
export const clientTypeLabel=value=>Object.hasOwn(clientTypeLabels,value)?clientTypeLabels[value]:"—";

// Preserve exact paise; grouping is for display only, never for form input.
export function displayINR(value){
  const canonical=formatINRPaise(value);
  const negative=canonical.startsWith("-");
  const [whole,fraction]=canonical.replace(/^-/,"").split(".");
  const prefix=whole.slice(0,-3).replace(/\B(?=(\d{2})+(?!\d))/g,",");
  const grouped=prefix?prefix+","+whole.slice(-3):whole;
  return (negative?"−":"")+"₹"+grouped+"."+fraction;
}

const tones=Object.freeze({
  "Active":"positive","Approved":"positive","Completed":"positive","Heard":"positive","Disposed":"positive","Registered":"positive","Mapped":"positive","Linked":"positive","Recorded — active":"positive",
  "Scheduled":"info","Invited":"info","Draft":"neutral","Not registered":"neutral","Closed":"neutral","Archived":"neutral","Ended":"neutral","Withdrawn":"neutral","Cancelled":"neutral",
  "Pending verification":"warning","Incomplete":"warning","Adjourned":"warning","Pending Update":"warning","Next Date Awaited":"warning","Order Awaited":"warning","Recorded — future start":"info","Recorded — term elapsed":"warning","Draft — validity elapsed":"warning","Approved — validity elapsed":"warning","Suspended":"warning"
});
// The caller supplies a display label, not HTML. Only fixed class names are emitted.
export function statusPill(label){
  const text=String(label??"—");
  const tone=Object.hasOwn(tones,text)?tones[text]:"neutral";
  return '<span class="status-pill status-'+tone+'">'+escapeText(text)+'</span>';
}

// Fixed CSS is included in the office stylesheet and covered by the existing CSP hash.
export const officeComponentCSS=`
:root{
  --ui-radius:10px;--ui-control-radius:7px;--ui-space-1:4px;--ui-space-2:8px;--ui-space-3:12px;--ui-space-4:16px;--ui-space-5:20px;--ui-space-6:24px;
  --ui-control-line:#d6d5ce;--ui-focus:#947038;--ui-link:#72572a;--ui-surface-muted:#faf9f6;
  --ui-positive-bg:#eaf2e9;--ui-positive-ink:#315c35;--ui-positive-line:#cbdcc9;
  --ui-info-bg:#eaf0f5;--ui-info-ink:#35546f;--ui-info-line:#cbd9e5;
  --ui-warning-bg:#faf0dc;--ui-warning-ink:#745218;--ui-warning-line:#ead8ad;
  --ui-neutral-bg:#f0f0ec;--ui-neutral-ink:#555b54;--ui-neutral-line:#ddded7
}
.main h1{letter-spacing:-.025em}
.main h2{letter-spacing:-.015em}
.main h3{font:600 15px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;margin:var(--ui-space-5) 0 var(--ui-space-2);color:var(--ink)}
.main .panel,.main .card{border-radius:var(--ui-radius)}
.main .panel-head{gap:var(--ui-space-3)}
.main .panel-head a:not(.primary-action),.main .table-wrap a,.main .client-pagination a{color:var(--ui-link);text-underline-offset:3px;text-decoration-thickness:1px}
.main .client-filter input,.main .client-filter select,.main .client-filter button,.main .client-edit input:not([type=hidden]),.main .client-edit select,.main .client-edit textarea,.main .primary-action,.main .danger-action{border-radius:var(--ui-control-radius)}
.main .client-filter input,.main .client-filter select,.main .client-edit input:not([type=hidden]),.main .client-edit select,.main .client-edit textarea{border-color:var(--ui-control-line);min-height:40px}
.main .client-filter button,.main .primary-action,.main .danger-action{min-height:40px;font-weight:600}
.main .client-filter label,.main .client-edit label{font-weight:500}
.main .client-filter :focus-visible,.main .client-edit :focus-visible,.main .primary-action:focus-visible,.main .danger-action:focus-visible{outline:2px solid var(--ui-focus);outline-offset:2px}
.main .client-filter button:hover,.main .primary-action:hover{background:#353832}
.main .danger-action:hover{background:#fff5f4}
.main .empty{border-radius:var(--ui-control-radius);background:var(--ui-surface-muted)}
.main .status-pill{display:inline-block;max-width:100%;padding:3px 8px;border:1px solid var(--ui-neutral-line);border-radius:999px;background:var(--ui-neutral-bg);color:var(--ui-neutral-ink);font-size:12px;font-weight:600;line-height:1.4;vertical-align:middle;overflow-wrap:break-word}
.main .status-positive{background:var(--ui-positive-bg);color:var(--ui-positive-ink);border-color:var(--ui-positive-line)}
.main .status-info{background:var(--ui-info-bg);color:var(--ui-info-ink);border-color:var(--ui-info-line)}
.main .status-warning{background:var(--ui-warning-bg);color:var(--ui-warning-ink);border-color:var(--ui-warning-line)}
@media(max-width:600px){
  .main .client-filter input,.main .client-filter select,.main .client-filter button,.main .client-edit input:not([type=hidden]),.main .client-edit select,.main .primary-action,.main .danger-action{min-height:44px}
}
@media print{.main .status-pill{background:transparent!important;color:inherit!important;border-color:#999!important}}
/* UI-02B.1 responsive records. Alternate views are hidden from layout and
   accessibility tree with display:none. Print retains the desktop table. */
.main .directory-toolbar{display:grid;grid-template-columns:minmax(0,1fr) minmax(140px,auto) auto auto;align-items:end;gap:10px;margin:0 0 18px}
.main .directory-toolbar .directory-search{min-width:0}
.main .directory-toolbar input{width:100%}
.main .directory-status{min-width:0;align-self:end}
.main .directory-status select{width:100%;min-width:0}
.main .directory-clear{min-height:40px;display:inline-flex;align-items:center;justify-content:center;font-size:13px;padding:6px 5px;color:var(--ui-link)}
.main .directory-desktop{border:1px solid var(--line);border-radius:var(--ui-radius)}
.main .directory-table th{background:var(--ui-surface-muted);padding:11px 14px}
.main .directory-table td{padding:14px;vertical-align:middle;overflow-wrap:normal}
.main .directory-table th:first-child,.main .directory-table td:first-child{width:62%}
.main .directory-table tbody tr:hover{background:#faf9f6}
.main .record-identity{display:grid;gap:4px;min-width:0;overflow-wrap:anywhere}
.main .record-name{font-weight:600;font-size:15px;line-height:1.4;color:var(--ink);text-underline-offset:3px}
.main .record-code{font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.main .directory-mobile{display:none;padding:0;margin:0;list-style:none}
.main .record-card{min-width:0;border:1px solid var(--line);border-radius:var(--ui-radius);background:white;padding:14px}
.main .record-card-head{display:flex;align-items:center;gap:10px;min-width:0}
.main .record-card-head .record-identity{flex:1}
.main .record-card-head a.record-name{display:flex;align-items:center;min-height:44px;text-decoration:underline}
.main .record-avatar{display:grid;place-items:center;width:38px;height:38px;flex:0 0 38px;border-radius:8px;background:#f3eee3;color:#72572a;font-size:16px;font-weight:600}
.main .record-chevron{font-size:21px;color:var(--muted)}
.main .record-card-meta{display:flex;justify-content:space-between;gap:12px;border-top:1px solid var(--line);margin:12px 0 0;padding:10px 0 0}
.main .record-card-meta div,.main .record-facts div{min-width:0}
.main .record-card-meta dt,.main .record-facts dt{font-size:12px;color:var(--muted)}
.main .record-card-meta dd,.main .record-facts dd{margin:4px 0 0;font-size:14px;overflow-wrap:anywhere}
.main .record-summary{padding-bottom:0}
.main .record-summary-head{display:flex;align-items:start;justify-content:space-between;gap:12px}
.main .record-summary-head h2{overflow-wrap:anywhere}
.main .record-summary-links{display:flex;flex-wrap:wrap;gap:16px;margin-top:12px;font-size:13px;color:var(--ui-link)}
.main .record-tabs{display:flex;gap:16px;overflow-x:auto;margin-top:14px}
.main .record-tabs a{display:flex;align-items:center;min-height:44px;padding:8px 4px;border-bottom:3px solid transparent;white-space:nowrap;text-decoration:none;font-size:14px}
.main .record-tabs a[aria-current=page]{color:var(--ui-link);font-weight:600;border-bottom-color:#a58b58}
.main .record-facts{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin:16px 0 0}
@media(max-width:850px){
  .main .directory-toolbar{grid-template-columns:minmax(0,1fr) auto auto;align-items:end}
  .main .directory-toolbar .directory-search{grid-column:1/-1}
}
@media(max-width:850px){
  .main .directory-desktop{display:none}
  .main .directory-mobile{display:grid;gap:10px}
  .main .directory-toolbar{grid-template-columns:minmax(0,1fr) auto auto;gap:8px}
  .main .directory-status select,.main .directory-clear{min-height:44px}
  .main .record-facts{grid-template-columns:1fr}
  .main .record-summary-head{flex-wrap:wrap}
}
@media print{.main .directory-desktop{display:block}.main .directory-mobile,.main .directory-toolbar,.main .record-tabs{display:none}}

/* UI-02B.2A: wider metadata tables and compact contextual actions. */
.main .matter-table th:first-child,.main .matter-table td:first-child{width:34%;white-space:normal}
.main .matter-table td{overflow-wrap:anywhere}
.main .matter-card-meta{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
.main .record-card-head .status-pill{flex-shrink:0}
.main .secondary-action{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:8px 12px;border:1px solid var(--ui-control-line);border-radius:var(--ui-control-radius);color:var(--ui-link);text-decoration:none;font-weight:500;overflow-wrap:anywhere}
.main .secondary-action:hover{background:var(--ui-surface-muted)}
.main .secondary-action:focus-visible{outline:2px solid var(--ui-focus);outline-offset:2px}
@media(max-width:850px){.main .secondary-action{min-height:44px}.main .directory-toolbar .directory-status{min-width:0}.main .directory-status select{max-width:100%}}
@media(max-width:360px){.main .directory-toolbar{grid-template-columns:minmax(0,1fr) auto}.main .directory-toolbar .directory-status{grid-column:1/-1}.main .matter-card-meta{grid-template-columns:1fr}}


/* UI-02B.2B: read-only scoped summary cards and hearing previews. */
.main .summary-cards{grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.main .summary-cards .card{display:flex;flex-direction:column;gap:6px;min-width:0}
.main .summary-value{font-size:clamp(18px,2.2vw,26px);line-height:1.3;overflow-wrap:anywhere;color:var(--ink)}
.main .summary-cards a{font-size:12px;color:var(--ui-link);text-underline-offset:3px}
.main .summary-cards a.summary-card-link{font-size:inherit;color:inherit;text-decoration:none;min-height:100%;cursor:pointer}
.main .summary-cards a.summary-card-link:hover{background:var(--ui-surface-muted);border-color:var(--ui-link)}
.main .summary-cards a.summary-card-link:focus-visible{outline:2px solid var(--ui-focus);outline-offset:2px}
.main .summary-cards a.summary-card-link .summary-value{color:var(--ink)}
.main .summary-list{list-style:none;padding:0;margin:12px 0 0;display:grid;gap:10px}
.main .summary-list li{border:1px solid var(--line);border-radius:var(--ui-radius);padding:14px;min-width:0}
.main .summary-entry{display:flex;align-items:start;justify-content:space-between;gap:12px}
.main .summary-entry .record-identity{flex:1}
.main .summary-entry .status-pill{flex-shrink:0}
.main .summary-date{display:grid;gap:4px;flex:0 0 auto;max-width:46%;text-align:right;font-size:13px;overflow-wrap:anywhere}
.main .summary-date span{font-size:12px;color:var(--muted)}
.main .record-tabs{max-width:100%}
.main .record-tabs a{flex:0 0 auto}
.main .record-tabs a:focus-visible,.main .summary-list a:focus-visible,.main .summary-cards a:focus-visible{outline:2px solid var(--ui-focus);outline-offset:-2px}
.main .intro h1{overflow-wrap:anywhere}
@media(max-width:600px){.main .summary-cards{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.main .summary-entry{flex-wrap:wrap}.main .summary-entry .record-identity{flex-basis:55%}.main .summary-date{max-width:100%;text-align:left}}
@media print{.main .summary-cards{grid-template-columns:repeat(2,minmax(0,1fr))}.main .summary-list li{break-inside:avoid}.main .record-summary-links{display:none}}

/* UI-02B.3A: grouped hearing schedule and consolidated matter overview. */
.main .hearing-filters{margin:12px 0 16px;display:flex;align-items:end;gap:8px;flex-wrap:wrap}
.main .hearing-filters label{flex:0 1 250px;min-width:0;max-width:100%}
.main .hearing-filters select{width:100%;min-width:0;max-width:100%}
.main .hearing-filters button{flex:0 0 auto}
@media(max-width:600px){.main .hearing-filters label{flex:1 1 160px}.main .hearing-filters select,.main .hearing-filters button{min-height:44px}}
@media print{.main .hearing-filters{display:none!important}}
.main .hearing-day{margin:16px 0}
.main pre.hearing-text{max-width:100%;white-space:pre-wrap;overflow-wrap:anywhere;font:13px/1.5 system-ui,sans-serif;background:#f6f5f1;border:1px solid var(--line);border-radius:6px;padding:12px}
.main .record-tabs[aria-label="Hearing detail sections"]{margin-bottom:8px}
.main .client-edit textarea,.main .client-edit select{min-width:0}
.main .hearing-day .hearing-day-heading{margin:0 0 10px;color:var(--muted);font-size:14px}
.main .hearing-table th:first-child,.main .hearing-table td:first-child{width:30%;white-space:normal}
.main .hearing-table td{overflow-wrap:anywhere}
.main .hearing-card-meta{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
.main .matter-overview-grid{display:grid;grid-template-columns:minmax(160px,1fr) minmax(0,2fr);gap:16px;align-items:start;margin-bottom:16px}
.main .matter-overview-grid>.cards,.main .matter-overview-grid>.panel{margin:0;min-width:0}
.main .matter-overview-grid>.cards{grid-template-columns:minmax(0,1fr)}
@media(max-width:850px){.main .matter-overview-grid{grid-template-columns:minmax(0,1fr);gap:12px}.main .matter-overview-grid>.cards{grid-template-columns:minmax(0,1fr)}}
@media(max-width:360px){.main .hearing-card-meta{grid-template-columns:1fr}}
/* UI-05: reflow, focus, explicit selection and print. */
.main .panel,.main .card,.main .client-edit,.main .detail{min-width:0;max-width:100%;overflow-wrap:anywhere}
.main .detail{grid-template-columns:minmax(0,130px) minmax(0,1fr)}
.main .client-edit label,.main .client-filter label{min-width:0;overflow-wrap:anywhere}
.main .client-edit input:not([type=hidden]):not([type=checkbox]),.main .client-edit select,.main .client-edit textarea{min-width:0;max-width:100%;font-size:16px}
.main .client-edit .matter-option{min-height:44px;align-items:center}
.main .client-edit .matter-option input[type=checkbox]{min-height:24px;min-width:24px;flex:0 0 24px;margin:0}
.main .record-card-head{flex-wrap:wrap;align-items:flex-start}
.main .record-card-head .record-identity{flex:1 1 140px}
.main .hearing-status{display:grid;gap:4px;min-width:0;max-width:100%;justify-items:start}
.main .record-card-head .status-pill{flex-shrink:1;white-space:normal}
.main .summary-entry .status-pill{flex-shrink:1}
.main .record-tabs[aria-label="Hearing detail sections"],.main .hearing-selection{flex-wrap:wrap;gap:4px 12px;overflow:visible}
.main .hearing-selection a{border:1px solid var(--ui-control-line);border-radius:var(--ui-control-radius);padding:8px 10px;white-space:normal;overflow-wrap:anywhere}
.main .hearing-selection a[aria-current=page]{border:2px solid var(--ui-link);padding:7px 9px;background:#f3eee3}
.main .hearing-selection-label{margin-top:16px;font-weight:600;font-size:14px}
.main .hearing-selection{margin-top:6px;margin-bottom:12px}
.main .panel>h2,.main .panel h3,.main .panel h4,.main .record-name{overflow-wrap:anywhere}
.main .client-pagination a{display:inline-flex;align-items:center;min-height:44px}
.main details>summary{cursor:pointer;min-height:44px;padding:10px 0;color:var(--ui-link);font-weight:600}
.main details>summary:focus-visible,.main a:focus-visible{outline:2px solid var(--ui-focus);outline-offset:2px}
.main .summary-cards .card a{min-height:44px;display:flex;align-items:center}
@media(max-width:600px){
  .main .detail{grid-template-columns:minmax(0,1fr)}
  .main .summary-cards .card{padding:12px;min-height:0}
  .main .client-edit button{max-width:100%;white-space:normal;overflow-wrap:anywhere}
}
@media(max-width:360px){
  .main .summary-cards{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .main .summary-cards .card{padding:9px;gap:3px}
  .main .summary-cards .card .muted{font-size:12px;line-height:1.35}
  .main .summary-cards .card a{font-size:12px;line-height:1.35;min-height:44px}
}
@media print{
  .main form,.main .primary-action,.main .secondary-action,.main .danger-action,.main .client-pagination,.main .hearing-selection,.main .hearing-selection-label,.main .record-tabs{display:none!important}
  .main .panel,.main .card{break-inside:auto;box-shadow:none}
  .main .table-wrap{overflow:visible;border:0}
  .main .directory-table{table-layout:fixed}
  .main .directory-table th,.main .directory-table td{white-space:normal;overflow-wrap:anywhere;padding:5px;font-size:10pt}
  .main .directory-table thead{display:table-header-group}
  .main .directory-table tr{break-inside:avoid}
  .main .hearing-text{overflow-wrap:anywhere}
}
`;
