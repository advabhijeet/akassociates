import {displayINR,statusPill} from "./office-ui.mjs";
// P04.2E.3: private quotation workspace; no client release or financial posting.
import {canPerformBillingAction} from "./billing-policy.mjs";
import {quotationToken} from "./quotation-mutations.mjs";
import {formatINRPaise} from "./billing-money.mjs";
import {hiddenField,validId,validPage} from "./private-read.mjs";
import {formatAuditIST} from "./display-time.mjs";
export const QUOTE_BASE="/office/billing/quotations",QUOTE_DETAIL=QUOTE_BASE+"/detail",QUOTE_NEW=QUOTE_BASE+"/new",QUOTE_EDIT=QUOTE_BASE+"/edit";
export const isQuotePage=path=>[QUOTE_BASE,QUOTE_DETAIL,QUOTE_NEW,QUOTE_EDIT].includes(path);
export const isQuoteEditor=path=>path===QUOTE_NEW||path===QUOTE_EDIT;
const href=(path,params={})=>path+(Object.keys(params).length?"?"+new URLSearchParams(params):"");
export const quotationDetailHref=id=>href(QUOTE_DETAIL,{id});
const esc=v=>String(v??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const link=(path,label)=>'<a href="'+esc(path)+'">'+esc(label)+'</a>';
const input=(name,value="",type="text",extra="")=>'<input type="'+type+'" name="'+name+'" value="'+esc(value??"")+'" '+extra+'>';
const label=(name,control)=>'<label>'+esc(name)+control+'</label>';
const area=(name,v,max)=>'<textarea name="'+name+'" maxlength="'+max+'" rows="3" required>'+esc(v??"")+'</textarea>';
const dl=items=>'<dl class="detail">'+items.map(([k,v])=>'<dt>'+esc(k)+'</dt><dd class="hearing-text">'+esc(v)+'</dd>').join("")+'</dl>';
const table=(head,body)=>body.length?'<div class="table-wrap"><table><thead><tr>'+head.map(x=>'<th scope="col">'+esc(x)+'</th>').join("")+'</tr></thead><tbody>'+body.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>':'<p class="empty">No records.</p>';
const panel=(title,html)=>'<section class="panel"><div class="panel-head"><h2>'+esc(title)+'</h2></div>'+html+'</section>';
const nav=()=>panel("Billing workspace",link("/office/billing","Billing profiles")+' · '+link("/office/billing/fees","Fee arrangements")+' · '+link(QUOTE_BASE,"Quotations"));
const response=(html,postForms=false,status=200)=>({html:nav()+html,postForms,status});
const invalid=()=>response(panel("Invalid quotation request",link(QUOTE_BASE,"Return to quotations")),false,400);
const missing=()=>response(panel("Quotation or eligible record not found",link(QUOTE_BASE,"Return to quotations")),false,404);
const allowed=(url,keys)=>[...url.searchParams.keys()].every(k=>keys.includes(k)&&url.searchParams.getAll(k).length===1);
const stmt=(db,q,a=[])=>db.prepare(q).bind(...a);
const first=(db,q,a=[])=>stmt(db,q,a).first();
async function rows(db,q,a=[]){const r=await stmt(db,q,a).all();if(!Array.isArray(r?.results))throw Error("Quotation records unavailable");return r.results;}
async function count(db,q,a=[]){const n=(await first(db,q,a))?.n;if(!Number.isSafeInteger(n)||n<0)throw Error("Quotation count unavailable");return n;}
const LIMIT=25;
function pages(total,requested){const max=Math.max(1,Math.ceil(total/LIMIT));return {max,page:Math.min(Number(requested),max)};}
const pager=(page,max,make)=>'<nav class="client-pagination" aria-label="Record pages">'+(page>1?link(make(page-1),"Previous"):"")+'<span>Page '+page+' of '+max+'</span>'+(page<max?link(make(page+1),"Next"):"")+'</nav>';
const labels={fixed:"Fixed",appearance:"Per appearance",stage:"Stage-based",retainer_monthly:"Monthly retainer",hourly:"Hourly",consultation_fixed:"Fixed consultation",consultation_rate:"Per consultation"};
const money=displayINR;
const today=()=>new Date(Date.now()+330*60000).toISOString().slice(0,10);
const state=v=>({draft:"Draft",approved:"Approved",withdrawn:"Withdrawn"})[v.status]+(v.status!=="withdrawn"&&v.valid_until&&v.valid_until<today()?" — validity elapsed":"");
const core=" FROM fee_quotations q JOIN fee_quotation_current x ON x.quotation_id=q.id JOIN fee_quotation_versions v ON v.audit_id=x.version_id JOIN clients c ON c.id=q.client_id JOIN billing_profile_versions b ON b.audit_id=v.billing_profile_version_id LEFT JOIN matters m ON m.id=q.matter_id";
const fields="q.id,q.client_id,q.matter_id,x.version_id,x.approved_version_id,c.client_code,c.display_name,c.status AS client_status,b.billing_name,m.matter_code,m.status AS matter_status,v.status,v.proposed_on,v.valid_until,v.schedule_principal_paise";
async function current(db,id,owner){
  return first(db,"SELECT "+fields+",v.scope,v.payment_terms,v.billing_profile_version_id,bp.version_id AS live_profile,CASE WHEN q.matter_id IS NULL OR EXISTS (SELECT 1 FROM matter_clients mc WHERE mc.matter_id=q.matter_id AND mc.client_id=q.client_id) THEN 1 ELSE 0 END AS linked"+(owner?",v.reason":"")+core+" LEFT JOIN billing_profiles bp ON bp.client_id=q.client_id WHERE q.id=?",[id]);
}
const eligible=r=>r.client_status==="active"&&!!r.live_profile&&(r.matter_id===null||r.linked===1&&r.matter_status==="active");
async function children(db,version){
  return {components:await rows(db,"SELECT ordinal,basis,label,amount_paise FROM fee_quotation_components WHERE version_id=? ORDER BY ordinal",[version]),instalments:await rows(db,"SELECT ordinal,due_on,amount_paise FROM fee_quotation_instalments WHERE version_id=? ORDER BY ordinal",[version])};
}
async function snapshot(db,r,id,owner){
  const v=await first(db,"SELECT v.status,v.proposed_on,v.valid_until,v.scope,v.payment_terms,v.schedule_principal_paise,b.billing_name"+(owner?",v.reason":"")+" FROM fee_quotation_versions v JOIN billing_profile_versions b ON b.audit_id=v.billing_profile_version_id WHERE v.quotation_id=? AND v.audit_id=?",[r.id,id]);
  return v?{...r,...v}:null;
}
function termsView(v,ch,owner){
  return dl([["Client code",v.client_code],["Client name",v.display_name],["Billing name (recorded)",v.billing_name],["Matter code",v.matter_code??"Independent work"],["Status",state(v)],["Quotation date",v.proposed_on],["Valid until",v.valid_until??"Not specified"],["Scope of proposed services",v.scope],["Payment terms",v.payment_terms],["Fixed schedule principal",v.schedule_principal_paise===null?"Not scheduled":money(v.schedule_principal_paise)],...(owner?[["Internal decision reason",v.reason]]:[])])+
    '<h3>Proposed fees</h3>'+table(["Basis","Particulars","Amount / rate"],ch.components.map(c=>[esc(labels[c.basis]??c.basis),esc(c.label),esc(money(c.amount_paise))]))+
    '<h3>Proposed instalments</h3>'+table(["Due date","Proposed amount"],ch.instalments.map(s=>[esc(s.due_on),esc(money(s.amount_paise))]))+'<p class="module-note">Proposal only. Approval does not constitute client acceptance or issue a bill. No external delivery enabled.</p>';
}
async function list(db,url){
  if(!allowed(url,["client","status","page"]))return invalid();
  const client=url.searchParams.get("client"),status=url.searchParams.get("status")??"all",requested=url.searchParams.get("page")??"1";
  if(client!==null&&!validId(client)||!["all","draft","approved","withdrawn"].includes(status)||!validPage(requested))return invalid();
  const clauses=[],args=[];if(client!==null){clauses.push("q.client_id=?");args.push(client);}if(status!=="all"){clauses.push("v.status=?");args.push(status);}
  const where=clauses.length?" WHERE "+clauses.join(" AND "):"";
  const total=await count(db,"SELECT COUNT(*) n"+core+where,args),{page,max}=pages(total,requested);
  const records=await rows(db,"SELECT "+fields+core+where+" ORDER BY c.client_code,q.id LIMIT ? OFFSET ?",[...args,LIMIT,(page-1)*LIMIT]);
  const filters=["all","draft","approved","withdrawn"].map(s=>link(href(QUOTE_BASE,{...(client!==null?{client}:{}),status:s}),s[0].toUpperCase()+s.slice(1))).join(" · ");
  return response(panel("Quotations",'<p>'+filters+'</p><p class="module-note">'+total+' '+(total===1?'quotation':'quotations')+' · Open a registered client billing profile to prepare a quotation.</p>'+table(["Client code","Billing name","Matter code","Latest status","Retained approval","Quotation date"],records.map(r=>[link(quotationDetailHref(r.id),r.client_code),esc(r.billing_name),esc(r.matter_code??"Independent"),statusPill(state(r)),esc(r.approved_version_id?"Yes":"No"),esc(r.proposed_on)]))+pager(page,max,n=>href(QUOTE_BASE,{...(client!==null?{client}:{}),status,page:String(n)}))));
}
async function formFields(raw,action,id,revision="",profile="",matter=""){
  const token=await quotationToken(raw,action,id,revision,profile,matter);
  return Object.entries({csrf:token,target_id:id,revision,profile_revision:profile,matter_id:matter}).map(([k,v])=>hiddenField(k,v)).join("");
}
async function decisionForm(raw,r,action,title,description){
  const profile=action==="approve"?r.live_profile:"";
  return panel(title,'<form class="client-edit" method="post" action="'+QUOTE_BASE+'/'+action+'">'+await formFields(raw,action,r.id,r.version_id,profile)+
    '<p class="module-note">'+esc(description)+'</p>'+(action==="approve"?"":label("Reason",area("reason","",500)))+
    '<button type="submit" class="'+(action==="withdraw"?"danger-action":"primary-action")+'">'+esc(title)+'</button></form>');
}
async function detail(db,url,raw,owner){
  if(!allowed(url,owner?["id","version","page"]:["id"]))return invalid();
  const id=url.searchParams.get("id"),selected=url.searchParams.get("version"),requested=url.searchParams.get("page")??"1";
  if(!validId(id)||selected!==null&&!validId(selected)||!validPage(requested))return invalid();
  const r=await current(db,id,owner);if(!r)return missing();
  const version=selected??r.version_id,v=version===r.version_id?r:await snapshot(db,r,version,owner);if(!v)return missing();
  const historical=version!==r.version_id;
  let html=panel(historical?"Historical quotation":r.status==="draft"?"Current draft":r.status==="approved"?"Current approved quotation":"Withdrawn quotation",termsView(v,await children(db,version),owner)),forms=false;
  if(selected!==null)html+=panel("Read-only version snapshot",link(quotationDetailHref(id),"Return to current quotation"));
  if(selected===null&&r.status==="draft"&&r.approved_version_id){
    const approved=await snapshot(db,r,r.approved_version_id,owner);
    if(!approved||approved.status!=="approved")throw Error("Approved proposal unavailable");
    html+=panel("Retained approved quotation",'<p class="module-note">The previous approval remains recorded until replacement approval or withdrawal. Validity still applies.</p>'+termsView(approved,await children(db,r.approved_version_id),owner));
  }
  if(!historical&&selected===null&&r.status!=="withdrawn"){
    if(r.status==="draft"){
      if(eligible(r))html+=panel("Edit draft",link(href(QUOTE_EDIT,{id}),"Open draft editor"));
      else html+=panel("Draft editing unavailable","<p>Restore the eligible client, billing profile and matter association before editing.</p>");
      if(owner){
        if(eligible(r)&&r.billing_profile_version_id===r.live_profile&&r.proposed_on<=today()&&(!r.valid_until||r.valid_until>=today())){
          html+=await decisionForm(raw,r,"approve","Approve quotation",r.approved_version_id?"Approve these exact terms and supersede the retained approval. This is not client acceptance.":"Approve these exact terms internally. This is not client acceptance.");forms=true;
        }else html+=panel("Approval unavailable","<p>Review validity, current billing profile and client/matter eligibility; revise the draft if necessary.</p>");
      }
    }else if(owner&&eligible(r)){
      html+=await decisionForm(raw,r,"reopen","Open replacement draft","The existing approved proposal is retained until another approval or withdrawal.");forms=true;
    }
    if(owner){html+=await decisionForm(raw,r,"withdraw","Withdraw quotation","Withdraw the entire quotation, including any retained approval. Historical versions remain preserved.");forms=true;}
  }
  if(owner){
    const total=await count(db,"SELECT COUNT(*) n FROM fee_quotation_versions WHERE quotation_id=?",[id]),{page,max}=pages(total,requested);
    const history=await rows(db,"SELECT v.audit_id,v.audit_action,v.status,v.reason,a.created_at,u.display_name AS actor FROM fee_quotation_versions v JOIN audit_events a ON a.id=v.audit_id JOIN users u ON u.id=a.actor_id WHERE v.quotation_id=? ORDER BY a.created_at DESC,v.audit_id DESC LIMIT ? OFFSET ?",[id,LIMIT,(page-1)*LIMIT]);
    html+=panel("Quotation history",table(["Version","Recorded (IST)","Action","Reason","Actor (current name)"],history.map(x=>[link(x.audit_id===r.version_id?quotationDetailHref(id):href(QUOTE_DETAIL,{id,version:x.audit_id}),x.audit_id===r.version_id?"Current":x.audit_id===r.approved_version_id?"Retained approval":"Previous"),esc(formatAuditIST(x.created_at)),esc(x.audit_action),esc(x.reason),esc(x.actor??"Staff account")]))+pager(page,max,n=>href(QUOTE_DETAIL,{id,...(selected!==null?{version:selected}:{}),page:String(n)})));
  }
  return response(html,forms);
}
const bounded=(v,min,max)=>typeof v==="string"&&/^(0|[1-9][0-9]?)$/.test(v)&&Number(v)>=min&&Number(v)<=max;
async function editor(db,url,raw,owner){
  const create=url.pathname===QUOTE_NEW;
  if(!allowed(url,create?["client","matter","page","components","instalments"]:["id","components","instalments"]))return invalid();
  const id=url.searchParams.get(create?"client":"id");if(!validId(id))return invalid();
  let r,ch={components:[],instalments:[]},matter="",revision="",profile="",context={};
  if(create){
    r=await first(db,"SELECT c.id AS client_id,c.client_code,c.display_name,b.version_id AS live_profile,v.billing_name FROM clients c JOIN billing_profiles b ON b.client_id=c.id JOIN billing_profile_versions v ON v.audit_id=b.version_id WHERE c.id=? AND c.status='active'",[id]);if(!r)return missing();
    const selected=url.searchParams.get("matter"),requested=url.searchParams.get("page")??"1";
    if(!validPage(requested)||selected!==null&&selected!==""&&!validId(selected))return invalid();
    if(selected===null){
      if(url.searchParams.has("components")||url.searchParams.has("instalments"))return invalid();
      const from=" FROM matters m JOIN matter_clients mc ON mc.matter_id=m.id WHERE mc.client_id=? AND m.status='active'";
      const total=await count(db,"SELECT COUNT(*) n"+from,[id]),{page,max}=pages(total,requested);
      // Only billing identifiers; never select legal titles, notes or hearings.
      const records=await rows(db,"SELECT m.id,m.matter_code"+from+" ORDER BY m.matter_code,m.id LIMIT ? OFFSET ?",[id,LIMIT,(page-1)*LIMIT]);
      return response(panel("Choose matter",dl([["Client",r.client_code+" — "+r.billing_name]])+'<p>'+link(href(QUOTE_NEW,{client:id,matter:""}),"Independent work (no matter)")+'</p>'+table(["Matter code"],records.map(m=>[link(href(QUOTE_NEW,{client:id,matter:m.id}),m.matter_code)]))+pager(page,max,n=>href(QUOTE_NEW,{client:id,page:String(n)}))));
    }
    if(url.searchParams.has("page"))return invalid();
    matter=selected;
    if(matter){const m=await first(db,"SELECT m.matter_code FROM matters m JOIN matter_clients mc ON mc.matter_id=m.id WHERE m.id=? AND mc.client_id=? AND m.status='active'",[matter,id]);if(!m)return missing();r.matter_code=m.matter_code;}
    profile=r.live_profile;context={client:id,matter};
  }else{
    r=await current(db,id,owner);if(!r||r.status!=="draft"||!eligible(r))return missing();
    revision=r.version_id;profile=r.live_profile;ch=await children(db,revision);context={id};
  }
  const nc=url.searchParams.get("components")??String(Math.max(1,ch.components.length)),ni=url.searchParams.get("instalments")??String(ch.instalments.length);
  if(!bounded(nc,1,50)||!bounded(ni,0,60))return invalid();
  const reduced=Number(nc)<ch.components.length||Number(ni)<ch.instalments.length;
  const countForm='<form class="client-filter" method="get" action="'+url.pathname+'">'+Object.entries(context).map(([k,v])=>hiddenField(k,v)).join("")+label("Fee rows",input("components",nc,"number",'required min="1" max="50" step="1"'))+label("Instalment rows",input("instalments",ni,"number",'required min="0" max="60" step="1"'))+'<button type="submit">Set row counts</button></form><p class="module-note">Set row counts before entering terms. Reloading discards unsaved input. A saved revision replaces the current draft but preserves its history.</p>';
  const warning=reduced?'<p class="module-note"><strong>Fewer rows selected:</strong> saving replaces the draft with the displayed rows only. Earlier versions remain preserved. Review all remaining terms before saving.</p>':"";
  const comp=Array.from({length:Number(nc)},(_,i)=>{const c=ch.components[i];return '<fieldset class="matter-picker"><legend>Fee component '+(i+1)+'</legend>'+label("Basis",'<select name="component_basis" required>'+Object.entries(labels).map(([k,v])=>'<option value="'+k+'"'+(k===(c?.basis??"fixed")?" selected":"")+'>'+esc(v)+'</option>').join("")+'</select>')+label("Particulars",input("component_label",c?.label??"","text",'required maxlength="200"'))+label("Amount / rate (INR)",input("component_amount",c?formatINRPaise(c.amount_paise):"","text",'required maxlength="18" inputmode="decimal"'))+'</fieldset>';}).join("");
  const inst=Array.from({length:Number(ni)},(_,i)=>{const s=ch.instalments[i];return '<fieldset class="matter-picker"><legend>Instalment '+(i+1)+'</legend>'+label("Due date",input("instalment_due",s?.due_on??"","date","required"))+label("Amount (INR)",input("instalment_amount",s?formatINRPaise(s.amount_paise):"","text",'required maxlength="18" inputmode="decimal"'))+'</fieldset>';}).join("");
  const action=create?"create":"revise";
  return response(panel(create?"Prepare quotation":"Revise quotation draft",dl([["Client",r.client_code+" — "+r.billing_name],["Matter code",r.matter_code??"Independent work"]])+countForm+warning+'<form class="client-edit" method="post" action="'+QUOTE_BASE+'/'+action+'">'+await formFields(raw,action,id,revision,profile,matter)+label("Quotation date",input("proposed_on",r.proposed_on??today(),"date",'required max="'+today()+'"'))+label("Valid until (optional)",input("valid_until",r.valid_until??"","date"))+label("Scope of proposed services",area("scope",r.scope??"",2000))+label("Payment terms (optional)",'<textarea name="payment_terms" maxlength="1000" rows="3">'+esc(r.payment_terms??"")+'</textarea>')+comp+inst+(!create?label("Revision reason",area("reason","",500)):"")+'<p class="module-note">Use client-facing financial wording, not internal legal notes. Instalments must equal the full fixed fee. Saving a draft does not approve or send the proposal.</p><button class="primary-action" type="submit">'+(create?"Save draft":"Save draft revision")+'</button></form>'),true);
}
export async function quotationView(db,p,url,raw,privateQuery=null){
  if(!canPerformBillingAction(p,"quotation.read"))throw Error("Quotation scope required");
  const owner=canPerformBillingAction(p,"quotation.approve");
  if(privateQuery!==null)return invalid();
  if(url.pathname===QUOTE_BASE)return list(db,url);
  if(url.pathname===QUOTE_DETAIL)return detail(db,url,raw,owner);
  if(isQuoteEditor(url.pathname)&&canPerformBillingAction(p,"quotation.draft"))return editor(db,url,raw,owner);
  return invalid();
}
