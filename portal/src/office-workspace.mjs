import {formatCivilDate} from "./display-time.mjs";
import {officeComponentCSS} from "./office-ui.mjs";
import {BILLING_BASE,BILLING_DETAIL,isBillingPage,billingView} from "./billing-directory.mjs";
import {canPerformBillingAction} from "./billing-policy.mjs";
import {FEE_BASE,FEE_DETAIL,FEE_NEW,FEE_EDIT,isFeePage,isFeeEditor,feeView} from "./fee-directory.mjs";
import {QUOTE_BASE,QUOTE_DETAIL,QUOTE_NEW,QUOTE_EDIT,isQuotePage,isQuoteEditor,quotationView} from "./quotation-directory.mjs";
import {associateDirectory} from "./associate-directory.mjs";
import {associateLinkScope} from "./associate-scope.mjs";
import {ONBOARDING_DETAIL,isOnboardingPage,onboardingView} from "./onboarding-directory.mjs";
import {STAFF_DETAIL,isStaffPage,staffView} from "./staff-directory.mjs";
import {canAccessOffice} from "./access-policy.mjs";
import {HEARING_DETAIL,HEARING_NEW,hearingView,hearingDetailHref} from "./hearing-directory.mjs";
import {hearingWorkspaceV2} from "./hearing-workspace-v2.mjs";
import {hearingOperationalPage} from "./hearing-operational-read.mjs";
import {OWNER_CLIENT_DETAIL,OWNER_CLIENT_NEW,ownerClientView} from "./client-directory.mjs";
import {OWNER_MATTER_DETAIL,OWNER_MATTER_NEW,ownerMatterView,associateMatterView,matterDetailHref} from "./matter-directory.mjs";

const pages=new Map([
  ["/office","Dashboard"],["/office/clients","Clients"],[OWNER_CLIENT_DETAIL,"Client details"],[OWNER_CLIENT_NEW,"Register client"],
  ["/office/matters","Cases & matters"],[OWNER_MATTER_DETAIL,"Matter details"],[OWNER_MATTER_NEW,"Register matter"],["/office/hearings","Hearings"],[HEARING_DETAIL,"Hearing details"],[HEARING_NEW,"Schedule hearing"],
  ["/office/staff","Staff"],[STAFF_DETAIL,"Staff profile"],["/office/staff/onboarding","Staff onboarding"],[ONBOARDING_DETAIL,"Onboarding details"],[BILLING_BASE,"Billing"],[BILLING_DETAIL,"Billing profile"],[FEE_BASE,"Fee arrangements"],[FEE_DETAIL,"Fee arrangement"],[FEE_NEW,"Record agreed fees"],[FEE_EDIT,"Revise agreed fees"],[QUOTE_BASE,"Quotations"],[QUOTE_DETAIL,"Quotation details"],[QUOTE_NEW,"Prepare quotation"],[QUOTE_EDIT,"Revise quotation draft"],["/office/account","My account"]
]);
export const isOfficePage=path=>pages.has(path);
const legalRole=p=>p.role==="owner"||p.role==="associate";
export const canViewOfficePage=(p,path)=>canAccessOffice(p)&&pages.has(path)&&
  (isQuotePage(path)?canPerformBillingAction(p,isQuoteEditor(path)?"quotation.draft":"quotation.read"):isFeePage(path)?canPerformBillingAction(p,isFeeEditor(path)?"fee.write":"fee.read"):isBillingPage(path)?canPerformBillingAction(p,"profile.read"):(path===OWNER_CLIENT_DETAIL||path===OWNER_CLIENT_NEW||path===OWNER_MATTER_NEW||isStaffPage(path)||isOnboardingPage(path))?p.role==="owner":path==="/office"||path==="/office/account"||legalRole(p));
const escape=value=>String(value??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const formatNumber=n=>new Intl.NumberFormat("en-IN").format(n);
const roleLabel=p=>({owner:"Owner",associate:"Associate",accounts:"Accounts"})[p.role];
const stmt=(db,sql,args)=>db.prepare(sql).bind(...args);
async function rows(db,sql,args=[]){
  const result=await stmt(db,sql,args).all();
  if(!Array.isArray(result?.results))throw Error("Workspace query unavailable");
  return result.results;
}
async function count(db,sql,args=[]){
  const result=await stmt(db,sql,args).first();
  if(!Number.isSafeInteger(result?.n)||result.n<0)throw Error("Workspace count unavailable");
  return result.n;
}
// India civil dates: all hearings are stored as YYYY-MM-DD, not UTC instants.
function hearingRange(now=new Date()){
  const local=new Date(now.getTime()+330*60*1000);
  const today=local.toISOString().slice(0,10);
  local.setUTCDate(local.getUTCDate()+7);
  return [today,local.toISOString().slice(0,10)];
}
function scope(p){
  // SQL fragments are fixed, only the verified server-side user ID is bound.
  const assigned=p.role==="associate";
  return {
    matter:assigned?" AND "+associateLinkScope:"",
    client:assigned?" AND EXISTS (SELECT 1 FROM matter_clients mc JOIN matters m ON m.id=mc.matter_id WHERE mc.client_id=c.id AND m.status='active' AND "+associateLinkScope+")":"",
    args:assigned?[p.userId]:[]
  };
}
const LIMIT=25;
async function load(db,p,path,cfg){
  if(!legalRole(p)||path==="/office/account")return {};
  const s=scope(p);
  const matterBase=" FROM matters m WHERE m.status='active'"+s.matter;
  const clientBase=" FROM clients c WHERE c.status='active'"+s.client;
  const [today,end]=hearingRange();
  const hearingBase=" FROM hearings h JOIN matters m ON m.id=h.matter_id WHERE m.status='active' AND h.status='scheduled' AND h.hearing_date>=? AND h.hearing_date<?"+s.matter;
  const upcomingArgs=[today,end,...s.args];
  if(path==="/office"){
    if(cfg?.hearingWorkflowV2){
      const [clients,matters,read]=await Promise.all([count(db,"SELECT COUNT(*) AS n"+clientBase,s.args),count(db,"SELECT COUNT(*) AS n"+matterBase,s.args),hearingOperationalPage(db,p,{status:"week"})]);
      return {clients,matters,hearings:read.total,upcoming:read.records.slice(0,8),hearingCounts:read.counts};
    }
    const [clients,matters,hearings,upcoming]=await Promise.all([
      count(db,"SELECT COUNT(*) AS n"+clientBase,s.args),
      count(db,"SELECT COUNT(*) AS n"+matterBase,s.args),
      count(db,"SELECT COUNT(*) AS n"+hearingBase,upcomingArgs),
      rows(db,"SELECT h.id,h.hearing_date,m.title,m.forum,h.purpose"+hearingBase+" ORDER BY h.hearing_date,h.id LIMIT 8",upcomingArgs)
    ]);
    return {clients,matters,hearings,upcoming};
  }
  if(path==="/office/clients")return {
    total:await count(db,"SELECT COUNT(*) AS n"+clientBase,s.args),
    records:await rows(db,"SELECT c.client_code,c.display_name,c.client_type"+clientBase+" ORDER BY c.display_name COLLATE NOCASE,c.id LIMIT "+LIMIT,s.args)
  };
  if(path==="/office/matters")return {
    total:await count(db,"SELECT COUNT(*) AS n"+matterBase,s.args),
    records:await rows(db,"SELECT m.id,m.matter_code,m.title,m.case_number,m.forum,m.stage"+matterBase+" ORDER BY m.title COLLATE NOCASE,m.id LIMIT "+LIMIT,s.args)
  };
  if(path==="/office/hearings")return {
    total:await count(db,"SELECT COUNT(*) AS n"+hearingBase,upcomingArgs),
    records:await rows(db,"SELECT h.hearing_date,m.title,m.forum,h.purpose"+hearingBase+" ORDER BY h.hearing_date,h.id LIMIT "+LIMIT,upcomingArgs)
  };
  return {};
}

const css=`
:root{color-scheme:light;--ink:#222321;--muted:#666a64;--line:#e3e1db;--gold:#c4a46b;--paper:#f6f5f1;--side:#1c1e1c;--white:#fff;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink)}a{color:inherit}a:focus-visible{outline:3px solid #a87b32;outline-offset:3px}h1,h2,p{margin:0}h1,h2,.brand{font-family:Georgia,"Times New Roman",serif}h1{font-size:clamp(28px,4vw,42px);line-height:1.15;font-weight:500}h2{font-size:22px;font-weight:500}.skip{position:absolute;left:-999px}.skip:focus{left:10px;top:10px;z-index:10;background:white;padding:12px}.layout{display:grid;grid-template-columns:244px minmax(0,1fr);min-height:100vh}.sidebar{background:var(--side);color:#eee;display:flex;flex-direction:column;padding:28px 18px;gap:30px}.brand{font-size:25px;line-height:1.15;letter-spacing:.02em;color:#fff}.brand span{color:var(--gold)}.brand small{display:block;font:10px/1.6 system-ui,sans-serif;letter-spacing:.18em;text-transform:uppercase;color:#c8c9c3;margin-top:8px}.nav-label{font-size:10px;letter-spacing:.14em;text-transform:uppercase;color:#c6c8c0;margin:0 12px 8px}.nav{display:grid;gap:4px}.nav a,.nav .disabled{display:flex;align-items:center;justify-content:space-between;padding:10px 12px;border-left:3px solid transparent;border-radius:4px;text-decoration:none;font-size:14px}.nav a:hover{background:#30332e}.nav a[aria-current=page]{background:#34362e;border-left-color:var(--gold);color:white}.nav .disabled{color:#a6a8a0}.nav .disabled small{font-size:10px}.side-note{margin-top:auto;font-size:12px;color:#b8bab2;border-top:1px solid #41443e;padding:14px 10px 0}.workspace{min-width:0}.topbar{min-height:68px;background:white;border-bottom:1px solid var(--line);display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 34px}.topbar>div{display:flex;align-items:center;gap:16px;flex-wrap:wrap}.environment{font-size:12px;color:#655225;border:1px solid #e8d9b7;background:#faf6ea;padding:4px 9px;border-radius:20px}.topbar a{font-size:13px;color:#474840}.main{max-width:1440px;margin:auto;padding:34px}.eyebrow{font-size:11px;font-weight:650;letter-spacing:.15em;text-transform:uppercase;color:#7b653a;margin-bottom:9px}.intro{display:flex;align-items:flex-end;justify-content:space-between;gap:18px;margin-bottom:27px}.muted{color:var(--muted)}.intro p{margin-top:9px}.cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:15px;margin-bottom:22px}.card,.panel{background:white;border:1px solid var(--line);border-radius:8px}.card{padding:22px;min-height:122px;border-top:3px solid var(--gold)}.card a{font-size:13px;text-decoration:none;color:#5d5140}.number{font-size:32px;line-height:1.3;font-weight:600;display:block;margin-top:10px;font-variant-numeric:tabular-nums}.panel{margin-bottom:20px;padding:23px}.panel-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px}.panel-head a{font-size:13px;color:#675632}.table-wrap{overflow:auto}table{width:100%;border-collapse:collapse;text-align:left}th{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#696b65;font-weight:600;white-space:nowrap}td,th{padding:12px 10px;border-bottom:1px solid #ebe9e3;vertical-align:top}td{font-size:14px;overflow-wrap:anywhere}td:first-child,th:first-child{padding-left:0}tbody tr:last-child td{border-bottom:0}.empty{padding:26px 15px;text-align:center;color:var(--muted);background:#faf9f6;border:1px dashed #ddd9ce;border-radius:5px}.foot{font-size:12px;color:var(--muted);padding:8px 0 20px}.detail{display:grid;grid-template-columns:130px 1fr;gap:8px 20px}.detail dt{color:var(--muted)}.detail dd{margin:0;min-width:0;overflow-wrap:anywhere}.module-note{font-size:13px;color:var(--muted);margin-top:13px}
.client-filter{display:flex;align-items:end;gap:12px;flex-wrap:wrap;margin-bottom:20px}.client-filter label{display:grid;gap:5px;font-size:13px;color:var(--muted);max-width:100%}.client-filter input,.client-filter select,.client-filter button{font:inherit;border:1px solid var(--line);border-radius:5px;padding:8px 10px;background:white;color:var(--ink);min-width:0;max-width:100%}.client-filter button{background:var(--side);color:white;cursor:pointer}.client-filter :focus-visible{outline:3px solid #a87b32;outline-offset:2px}.client-pagination{display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin-top:16px;font-size:13px}.client-pagination span{color:var(--muted)}
.client-edit{display:grid;gap:15px;max-width:560px;margin-top:18px}.client-edit label{display:grid;gap:6px;font-size:13px;color:var(--muted)}.client-edit input:not([type=hidden]),.client-edit select,.client-edit textarea{font:inherit;border:1px solid var(--line);border-radius:5px;padding:10px;color:var(--ink);background:white;width:100%}.primary-action,.danger-action{display:inline-block;justify-self:start;font:inherit;font-size:13px;font-weight:600;padding:9px 15px;border:1px solid transparent;border-radius:5px;text-decoration:none;cursor:pointer}.primary-action,.panel-head a.primary-action{background:var(--side);color:white}.danger-action{background:white;border-color:#a23c35;color:#922e29}.client-edit :focus-visible,.primary-action:focus-visible,.danger-action:focus-visible{outline:3px solid #a87b32;outline-offset:2px}.panel-head{flex-wrap:wrap}
.hearing-text{white-space:pre-wrap;overflow-wrap:anywhere}.client-edit textarea{resize:vertical}.matter-picker{min-width:0;border:1px solid var(--line);border-radius:5px;margin:0;padding:12px}.matter-picker legend{font-size:14px;font-weight:600}.matter-options{max-height:320px;overflow:auto;margin-top:10px;display:grid;gap:4px}.client-edit .matter-option{display:flex;align-items:flex-start;gap:9px;padding:7px 5px;color:var(--ink)}.client-edit .matter-option input[type=checkbox]{width:auto;flex:0 0 auto;margin:4px 0 0;accent-color:var(--side)}.matter-option span{overflow-wrap:anywhere}
@media(max-width:850px){.layout{grid-template-columns:190px minmax(0,1fr)}.sidebar{padding:20px 11px}.main{padding:22px}.topbar{padding:12px 22px}.cards{grid-template-columns:1fr}.card{min-height:auto}.intro{align-items:flex-start;flex-direction:column}}
@media(max-width:600px){.layout{display:block}.sidebar{padding:17px;gap:15px}.nav{grid-template-columns:repeat(2,minmax(0,1fr))}.side-note{display:none}.topbar{padding:12px 16px}.main{padding:20px 15px}.panel{padding:16px}.detail{grid-template-columns:1fr}.detail dd{margin-bottom:9px}}
/* Compact office shell. Native checkbox controls remain usable without JavaScript. */
.sidebar-toggle,.mobile-menu-toggle,.mobile-drawer-close,.nav-group-label{-webkit-user-select:none;user-select:none}
#mobile-menu-open,.mobile-menu-toggle,.mobile-backdrop,.mobile-drawer-head{display:none}
.layout{grid-template-columns:248px minmax(0,1fr)}
.sidebar{position:sticky;top:0;align-self:start;height:100vh;height:100dvh;overflow:hidden;display:flex;flex-direction:column;gap:0;min-width:0;padding:8px;background:var(--side);border-right:1px solid #41443e}
.sidebar-control{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;clip-path:inset(50%)}
.sidebar-header{height:44px;flex:none;padding:0 3px 0 10px;display:flex;align-items:center;justify-content:space-between;gap:8px;color:#f5f4ef}
.sidebar-wordmark{font-family:Georgia,"Times New Roman",serif;font-size:18px;letter-spacing:-.025em;white-space:nowrap}.sidebar-wordmark b{font-weight:400;color:var(--gold)}
.sidebar-toggle{width:32px;height:32px;display:grid;place-items:center;border-radius:6px;flex:none;color:#c8c9c3;cursor:pointer}
.sidebar-toggle:hover{background:#353832;color:white}
.sidebar svg{width:18px;height:18px;flex:none;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
.sidebar-content{display:flex;flex:1;flex-direction:column;min-height:0;min-width:0}
.sidebar-scroll{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#50534c transparent;padding:8px 2px}
.dashboard-nav{margin-bottom:12px}.nav-group{margin:0 0 12px}.nav-group-label{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:5px 8px;color:#b6b9b0;font-size:11px;font-weight:600;cursor:pointer;border-radius:6px}
.nav-group-label::after{content:"";width:5px;height:5px;border-right:1px solid currentColor;border-bottom:1px solid currentColor;transform:rotate(-45deg);flex:none;margin-right:5px}.nav-group-control:checked+.nav-group-label::after{transform:rotate(45deg)}

.dashboard-nav,.nav-group .nav,.sidebar-account .nav{gap:2px;margin-top:3px;grid-template-columns:minmax(0,1fr)}.dashboard-nav a,.nav-group .nav a,.sidebar-account .nav a{justify-content:flex-start;gap:10px;padding:8px;border:0;border-radius:7px;min-height:36px;font-size:13px;color:#e1e3dc;overflow-wrap:anywhere}.nav a:hover,.nav-group-label:hover{background:#30332e}.nav a[aria-current=page]{background:#393c34;color:white;box-shadow:inset 2px 0 var(--gold)}.nav a svg{color:#bfc2b9}.nav a[aria-current=page] svg{color:var(--gold)}
.sidebar a:focus-visible,#sidebar-collapsed:focus-visible~.sidebar-header .sidebar-toggle,.nav-group-control:focus-visible+.nav-group-label{outline:2px solid var(--gold);outline-offset:-2px}
.sidebar-account{flex:none;border-top:1px solid #41443e;padding:8px 2px 4px}.sidebar-account .nav{gap:2px;margin:0}.sidebar-account .nav a span{min-width:0}.account-role{display:block;font-size:10px;color:#bfc2b9;font-weight:400}
@media(min-width:601px){
#sidebar-collapsed:not(:checked)~.sidebar-content .nav-group-control:not(:checked)~.nav{display:none}
#sidebar-collapsed:checked~.sidebar-content .nav-group-control,#sidebar-collapsed:checked~.sidebar-content .nav-group-label{display:none}
#sidebar-collapsed:checked~.sidebar-content .nav a>span{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);clip-path:inset(50%);white-space:nowrap}
#sidebar-collapsed:checked~.sidebar-content .nav a{justify-content:center;gap:0;padding:7px;min-height:36px}
#sidebar-collapsed:checked~.sidebar-content .nav-group{margin:0 0 6px;padding-bottom:6px;border-bottom:1px solid #41443e}
#sidebar-collapsed:checked~.sidebar-content .nav-group:last-child{border-bottom:0}
#sidebar-collapsed:checked~.sidebar-content .sidebar-scroll{padding:6px 0;scrollbar-width:none}
#sidebar-collapsed:checked~.sidebar-content .sidebar-scroll::-webkit-scrollbar{display:none}
#sidebar-collapsed:checked~.sidebar-content .sidebar-account{padding:6px 0 3px}
#sidebar-collapsed:checked~.sidebar-header{padding:0;justify-content:center}
#sidebar-collapsed:checked~.sidebar-header .sidebar-wordmark{display:none}
#sidebar-collapsed:checked~.sidebar-content .dashboard-nav{margin-bottom:6px;padding-bottom:6px;border-bottom:1px solid #41443e}
}
.main{min-width:0;padding:26px 30px}.topbar{min-height:52px;padding:8px 30px;flex-wrap:wrap;font-size:13px}.intro{margin-bottom:20px}.intro p{margin-top:6px}h1{font-size:clamp(27px,3vw,34px)}h2{font-size:21px}.cards{gap:14px;margin-bottom:16px}.card{min-height:100px;padding:16px 19px}.number{font-size:28px;margin-top:5px}.panel{margin-bottom:16px;padding:19px}.panel-head{margin-bottom:12px}td,th{padding-top:10px;padding-bottom:10px}
@media(min-width:601px){.layout:has(#sidebar-collapsed:checked){grid-template-columns:56px minmax(0,1fr)}}
@media(min-width:601px) and (max-width:850px){.layout:not(:has(#sidebar-collapsed:checked)){grid-template-columns:216px minmax(0,1fr)}.sidebar-wordmark{font-size:16px}.main{padding:20px}.topbar{padding:8px 20px}}
@media(max-width:600px){
.layout{display:block}
.sidebar{position:sticky;top:0;z-index:20;height:auto;overflow:visible;padding:0 14px;border-right:0;border-bottom:1px solid #41443e;box-shadow:0 2px 8px #00000012}
.sidebar-header{height:58px;padding:0;gap:12px;justify-content:flex-start}
.sidebar-wordmark{font-size:18px}
#sidebar-collapsed,.sidebar-toggle{display:none}
#mobile-menu-open{display:block}
.mobile-menu-toggle,.mobile-drawer-close{display:grid;place-items:center;min-height:44px;min-width:44px;border:0;border-radius:8px;color:#f5f4ef;cursor:pointer;flex:none}
.mobile-menu-toggle{order:-1;margin-left:-6px}
.mobile-menu-toggle:hover,.mobile-drawer-close:hover{background:#353832}
.mobile-menu-toggle svg,.mobile-drawer-close svg{width:23px;height:23px}
.mobile-backdrop{display:block;position:fixed;inset:0;z-index:1;background:#0009;opacity:0;visibility:hidden;transition:opacity .2s ease,visibility 0s linear .2s}
.sidebar-content{position:fixed;inset:0 auto 0 0;z-index:2;display:grid;grid-template-rows:auto minmax(0,1fr) auto;width:min(310px,calc(100vw - 48px));height:100vh;height:100dvh;background:var(--side);border-right:1px solid #41443e;box-shadow:6px 0 24px #0003;padding:0 10px max(8px,env(safe-area-inset-bottom));flex:none;overflow:hidden;transform:translateX(-100%);visibility:hidden;transition:transform .22s ease,visibility 0s linear .22s}
#mobile-menu-open:checked~.mobile-backdrop{opacity:1;visibility:visible;transition-delay:0s}
#mobile-menu-open:checked~.sidebar-content{transform:translateX(0);visibility:visible;transition-delay:0s}
body:has(#mobile-menu-open:checked){overflow:hidden}
.mobile-drawer-head{display:flex;align-items:center;justify-content:space-between;gap:6px;min-height:60px;flex:none;padding:0 4px 0 8px;border-bottom:1px solid #41443e}
#mobile-menu-open:not(:checked):focus-visible~.sidebar-header .mobile-menu-toggle,#mobile-menu-open:checked:focus-visible~.sidebar-content .mobile-drawer-close{outline:2px solid var(--gold);outline-offset:-2px}
.sidebar-scroll{min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:8px 0}
.nav-group-control:not(:checked)~.nav{display:none}
.dashboard-nav,.nav-group .nav,.sidebar-account .nav{grid-template-columns:minmax(0,1fr)}
.dashboard-nav a,.nav-group .nav a,.sidebar-account .nav a{min-height:44px;font-size:14px;padding:10px 12px}
.nav-group-label{min-height:36px;font-size:12px}
.sidebar-account{align-self:end;background:var(--side);padding:8px 0 0}
.main{padding:18px 15px}.topbar{padding:8px 15px}.panel{padding:15px}
.table-wrap{max-width:100%;overflow-x:auto}
.table-wrap table:has(th:nth-child(5)){min-width:640px}
.table-wrap table:has(th:nth-child(6)){min-width:760px}
.table-wrap table:has(th:nth-child(5)) td{overflow-wrap:normal;word-break:normal}
.table-wrap table:has(th:nth-child(5)) td:first-child{white-space:nowrap}
}
@media(max-width:600px) and (prefers-reduced-motion:reduce){.mobile-backdrop,.sidebar-content{transition:none}}
@media print{.sidebar,.topbar,.skip,.foot{display:none!important}.layout{display:block}.main{max-width:none;padding:0}.panel,.card{break-inside:avoid}}
${officeComponentCSS}
`;
// Fixed, hash-authorized presentation script: desktop boolean preference and
// transient mobile drawer focus/visibility. No identity, records, network or authorization.
const sidebarPreference="(()=>{const control=document.getElementById(\"sidebar-collapsed\");if(!control)return;const key=\"ak-office-sidebar-collapsed-v1\";const restore=()=>{try{control.checked=localStorage.getItem(key)===\"1\"}catch{}};restore();control.addEventListener(\"change\",()=>{try{localStorage.setItem(key,control.checked?\"1\":\"0\")}catch{}});window.addEventListener(\"pageshow\",restore)})();;(()=>{const toggle=document.getElementById(\"mobile-menu-open\"),drawer=document.getElementById(\"office-navigation\"),sidebar=document.querySelector(\".sidebar\"),workspace=document.querySelector(\".workspace\"),skip=document.querySelector(\".skip\");if(!toggle||!drawer||!sidebar||!workspace||!skip)return;const narrow=window.matchMedia(\"(max-width:600px)\");const sync=()=>{if(!narrow.matches)toggle.checked=false;const open=narrow.matches&&toggle.checked;workspace.inert=open;skip.inert=open;drawer.inert=narrow.matches&&!open;if(open){sidebar.setAttribute(\"role\",\"dialog\");sidebar.setAttribute(\"aria-modal\",\"true\");sidebar.setAttribute(\"aria-label\",\"Office navigation\")}else{sidebar.removeAttribute(\"role\");sidebar.removeAttribute(\"aria-modal\");sidebar.removeAttribute(\"aria-label\")}};const reset=()=>{toggle.checked=false;sync()};toggle.addEventListener(\"change\",()=>{sync();toggle.focus({preventScroll:true})});sidebar.addEventListener(\"keydown\",event=>{if(!narrow.matches||!toggle.checked)return;if(event.key===\"Escape\"){event.preventDefault();reset();toggle.focus({preventScroll:true});return}if(event.key!==\"Tab\")return;const targets=Array.from(sidebar.querySelectorAll(\"a[href],input:not([disabled])\")).filter(node=>node.getClientRects().length);if(!targets.length)return;const first=targets[0],last=targets[targets.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}});narrow.addEventListener(\"change\",reset);window.addEventListener(\"pageshow\",reset);reset()})();";
// Fixed local SVG paths; no external icons, client data or inline handlers.
const icons={
  menu:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>',
  hamburger:'<path d="M4 6h16M4 12h16M4 18h16"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  dashboard:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  clients:'<circle cx="9" cy="7" r="3"/><path d="M3 20v-3a6 6 0 0 1 12 0v3M16 4a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 4v3"/>',
  matters:'<rect x="3" y="7" width="18" height="14" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 12h18"/>',
  hearings:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 5h2m4 0h2"/>',
  staff:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
  billing:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18m-14 5h4"/>',
  fees:'<path d="M6 3h12l3 3v15H6zM18 3v4h3M9 12h8m-8 4h5"/>',
  quotes:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h5"/>',
  account:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="9" r="3"/><path d="M6 18a6 6 0 0 1 12 0"/>',
  logout:'<path d="M10 17l5-5-5-5m5 5H3m11-8h6v16h-6"/>'
};
const icon=name=>'<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">'+icons[name]+'</svg>';
const navLink=(path,label,current,name,subtitle="")=>'<a href="'+path+'"'+(current===path?' aria-current="page"':'')+' title="'+escape(label)+'">'+icon(name)+'<span>'+escape(label)+(subtitle?'<small class="account-role">'+escape(subtitle)+'</small>':"")+'</span></a>';
// Navigation is a presentation of existing route policy, never an authorization grant.
function navigation(p,path){
  const active=isQuotePage(path)?QUOTE_BASE:isFeePage(path)?FEE_BASE:isBillingPage(path)?BILLING_BASE:
    (path===OWNER_CLIENT_DETAIL||path===OWNER_CLIENT_NEW)?"/office/clients":
    (path===OWNER_MATTER_DETAIL||path===OWNER_MATTER_NEW)?"/office/matters":
    (path===HEARING_DETAIL||path===HEARING_NEW)?"/office/hearings":
    (isStaffPage(path)||isOnboardingPage(path))?"/office/staff":path;
  const groups=[
    ["Practice",[["/office/clients","Clients","clients"],["/office/matters","Cases & matters","matters"],["/office/hearings","Hearings","hearings"],["/office/staff","Staff","staff"]]],
    ["Finance",[[BILLING_BASE,"Billing","billing"],[FEE_BASE,"Fee arrangements","fees"],[QUOTE_BASE,"Quotations","quotes"]]]
  ];
  const menu=groups.map(([label,items])=>{
    const links=items.filter(([href])=>canViewOfficePage(p,href)).map(([href,name,glyph])=>navLink(href,name,active,glyph)).join("");
    const id="nav-group-"+label.toLowerCase();
    return links?'<section class="nav-group"><input type="checkbox" class="sidebar-control nav-group-control" id="'+id+'" checked aria-label="Show '+label+' navigation"><label class="nav-group-label" for="'+id+'">'+label+'</label><nav class="nav" aria-label="'+label+'">'+links+'</nav></section>':"";
  }).join("");
  return '<div class="sidebar-scroll"><nav class="nav dashboard-nav" aria-label="Dashboard">'+navLink("/office","Dashboard",active,"dashboard")+'</nav>'+menu+'</div><div class="sidebar-account"><nav class="nav" aria-label="Account">'+navLink("/office/account","My account",active,"account",roleLabel(p))+navLink("/logout","Sign out",active,"logout")+'</nav></div>';
}
const table=(records,columns,empty)=>records.length?
  '<div class="table-wrap"><table><thead><tr>'+columns.map(([label])=>'<th scope="col">'+label+'</th>').join("")+
  '</tr></thead><tbody>'+records.map(r=>'<tr>'+columns.map(([,key,render])=>'<td>'+(render?render(r):escape(r[key]))+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>':
  '<p class="empty">'+empty+'</p>';
const hearingColumns=[["Date","hearing_date",r=>'<a href="'+escape(hearingDetailHref(r.id))+'">'+escape(formatCivilDate(r.hearing_date))+'</a>'],["Matter","title"],["Forum","forum"],["Purpose","purpose"]];
const card=(title,n,path)=>'<section class="card"><a href="'+path+'">'+title+'</a><strong class="number">'+formatNumber(n)+'</strong></section>';
function content(p,path,data){
  if(path==="/office/account")return '<section class="panel"><h2>Session and access</h2><dl class="detail"><dt>Role</dt><dd>'+roleLabel(p)+'</dd><dt>Environment</dt><dd>Private staging</dd><dt>Session</dt><dd>Authenticated staff session</dd></dl><p class="module-note">Use Sign out to end the portal session. Cloudflare Access sign-out is a separate action.</p></section>';
  if(!legalRole(p))return '<section class="panel"><h2>Accounts workspace</h2><p class="module-note">Billing profiles are available in the Billing workspace. Legal matter details are not available to this role.</p></section>';
  if(path==="/office")return '<div class="cards">'+card("Active clients",data.clients,p.role==="associate"?"/office/clients?status=active":"/office/clients")+card("Active matters",data.matters,"/office/matters")+card("Hearings in next 7 days",data.hearings,"/office/hearings")+(data.hearingCounts?card("Pending Update",data.hearingCounts.overdue,"/office/hearings?status=overdue")+card("Next Date Awaited",data.hearingCounts["date-awaited"],"/office/hearings?status=date-awaited")+card("Order Awaited",data.hearingCounts["order-awaited"],"/office/hearings?status=order-awaited"):"")+'</div><section class="panel"><div class="panel-head"><h2>Upcoming hearings</h2><a href="/office/hearings">View hearings</a></div>'+table(data.upcoming,hearingColumns,"No hearings in the next seven days.")+'</section><section class="panel"><h2>Practice management</h2><p class="module-note">' +(p.role==="owner"?"Client and matter registration, staff assignments and hearing management are available.":"Your assigned active and closed matters and related clients are available. Active case details support limited edits.")+'</p></section>';
  const columns=path==="/office/clients"?[["Client code","client_code"],["Client name","display_name"],["Type","client_type"]]:path==="/office/matters"?[["Matter code","matter_code",r=>'<a href="'+escape(matterDetailHref(r.id))+'">'+escape(r.matter_code)+'</a>'],["Title","title"],["Case number","case_number"],["Forum","forum"],["Stage","stage"]]:hearingColumns;
  const empty=path==="/office/clients"?"No active clients in your scope.":path==="/office/matters"?"No active matters in your scope.":"No hearings in the next seven days.";
  return '<section class="panel"><div class="panel-head"><h2>'+pages.get(path)+'</h2><span class="muted">'+formatNumber(data.total)+' records</span></div>'+table(data.records,columns,empty)+'<p class="module-note">Showing '+formatNumber(data.records.length)+' of '+formatNumber(data.total)+' records. '+(data.total>LIMIT?"This release shows only the first 25; search and pagination are planned. ":"")+'Read-only directory.</p></section>';
}
export async function officePage(db,p,path,headers,url=new URL(path,"https://portal-staging.chambersofak.in"),raw=null,privateQuery=null,cfg=null){
  if(!canViewOfficePage(p,path))throw Error("Office page unavailable");
  const ownerDirectory=p.role==="owner"&&(path==="/office/clients"||path===OWNER_CLIENT_DETAIL||path===OWNER_CLIENT_NEW);
  const ownerMatters=p.role==="owner"&&(path==="/office/matters"||path===OWNER_MATTER_DETAIL||path===OWNER_MATTER_NEW);
  const associateDetail=p.role==="associate"&&path===OWNER_MATTER_DETAIL;
  const associateList=p.role==="associate"&&(path==="/office/matters"||path==="/office/clients");
  const hearingPage=path==="/office/hearings"||path===HEARING_DETAIL||path===HEARING_NEW;
  const onboardingPage=isOnboardingPage(path),staffPage=isStaffPage(path)||onboardingPage;
  const billingPage=isBillingPage(path)||isFeePage(path)||isQuotePage(path);
  const view=isQuotePage(path)?await quotationView(db,p,url,raw,privateQuery):isFeePage(path)?await feeView(db,p,url,raw,privateQuery):billingPage?await billingView(db,p,url,raw,privateQuery):onboardingPage?await onboardingView(db,p,url,raw,cfg):staffPage?await staffView(db,p,url,raw,privateQuery):hearingPage?await (cfg?.hearingWorkflowV2?hearingWorkspaceV2:hearingView)(db,p,url,raw):ownerDirectory?await ownerClientView(db,p,url,raw,privateQuery):ownerMatters?await ownerMatterView(db,p,url,raw,privateQuery,cfg):associateDetail?await associateMatterView(db,p,url,raw,cfg):associateList?await associateDirectory(db,p,url,privateQuery):null;
  const data=view?null:await load(db,p,path,cfg);
  const title=pages.get(path),legal=legalRole(p);
  const intro=billingPage?"Manage billing details within your authorised financial scope.":path==="/office"?(p.role==="owner"?"Firm-wide overview of active clients, matters and upcoming hearings.":p.role==="associate"?"Overview of active matters assigned to you.":"Your restricted accounts workspace."):path==="/office/account"?"Your current staff session.":path==="/office/hearings"?"Hearing schedule and history within your authorised scope." :ownerDirectory?"Client records within your authorised owner scope." :ownerMatters?"Matter records within your authorised owner scope.":associateDetail?"Assigned matter within your authorised scope.":"Active records within your authorised scope.";
  const body='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>'+title+' | Chambers of AK</title><style>'+css+'</style></head><body><a class="skip" href="#main">Skip to content</a><div class="layout"><aside class="sidebar"><input type="checkbox" id="sidebar-collapsed" class="sidebar-control" aria-label="Collapse sidebar"><input type="checkbox" id="mobile-menu-open" class="sidebar-control" aria-label="Navigation menu" aria-controls="office-navigation" autocomplete="off"><div class="sidebar-header"><span class="sidebar-wordmark">Chambers <b>of</b> AK</span><label class="sidebar-toggle" for="sidebar-collapsed" title="Toggle sidebar">'+icon("menu")+'</label><label class="mobile-menu-toggle" for="mobile-menu-open" title="Open navigation">'+icon("hamburger")+'</label></div><label class="mobile-backdrop" for="mobile-menu-open" aria-hidden="true"></label><div id="office-navigation" class="sidebar-content"><div class="mobile-drawer-head"><span class="sidebar-wordmark">Chambers <b>of</b> AK</span><label class="mobile-drawer-close" for="mobile-menu-open" title="Close navigation">'+icon("close")+'</label></div>'+navigation(p,path)+'</div></aside><div class="workspace"><header class="topbar"><span>Office / '+escape(title)+'</span><span class="environment">Private staging · Synthetic data only</span></header><main id="main" class="main"><div class="intro"><div><h1>'+escape(view?.recordTitle??title)+'</h1><p class="muted">'+intro+'</p></div></div>'+(view?view.html:content(p,path,data))+'<footer class="foot">Chambers of AK · Private workspace</footer></main></div></div><script>'+sidebarPreference+'</script></body></html>';
  // Hash the fixed stylesheet and the exact local preference script. No external or dynamic scripts, inline handlers, or external assets.
  const hash=async value=>btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value)))));
  const [styleHash,scriptHash]=await Promise.all([hash(css),hash(sidebarPreference)]);
  const h=new Headers(headers);
  h.set("Content-Type","text/html; charset=utf-8");
  h.set("Cache-Control","no-store");
  // Native same-origin POSTs require a non-null Origin in browsers. Do not
  // send referrers to other origins; keep no-referrer for read-only pages.
  if(view?.postForms)h.set("Referrer-Policy","same-origin");
  h.set("Content-Security-Policy","default-src 'none'; style-src 'sha256-"+styleHash+"'; script-src 'sha256-"+scriptHash+"'; frame-ancestors 'none'; base-uri 'none'; form-action "+((billingPage&&view?.postForms||ownerDirectory&&(path==="/office/clients"||view?.postForms)||ownerMatters&&(view?.filterForm||view?.postForms)||staffPage&&p.role==="owner"&&view?.postForms||hearingPage&&legal&&(view?.postForms||path==="/office/hearings"&&view?.filterForm)||(associateList||associateDetail)&&view?.postForms)?"'self'":"'none'"));
  return new Response(body,{status:view?.status??200,headers:h});
}
