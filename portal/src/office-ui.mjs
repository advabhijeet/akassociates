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
  "Active":"positive","Approved":"positive","Completed":"positive","Registered":"positive","Mapped":"positive","Linked":"positive","Recorded — active":"positive",
  "Scheduled":"info","Invited":"info","Draft":"neutral","Not registered":"neutral","Closed":"neutral","Archived":"neutral","Ended":"neutral","Withdrawn":"neutral","Cancelled":"neutral",
  "Pending verification":"warning","Incomplete":"warning","Adjourned":"warning","Recorded — future start":"info","Recorded — term elapsed":"warning","Draft — validity elapsed":"warning","Approved — validity elapsed":"warning","Suspended":"warning"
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
`;
