import {displayINR,statusPill} from "./office-ui.mjs";
// P04.2D: authenticated, server-rendered financial projection.
import {canPerformBillingAction} from "./billing-policy.mjs";
import {feeArrangementToken} from "./fee-arrangement-mutations.mjs";
import {formatINRPaise} from "./billing-money.mjs";
import {hiddenField,validId,validPage} from "./private-read.mjs";
import {formatAuditIST} from "./display-time.mjs";
export const FEE_BASE="/office/billing/fees",FEE_DETAIL=FEE_BASE+"/detail",FEE_NEW=FEE_BASE+"/new",FEE_EDIT=FEE_BASE+"/edit";
export const isFeePage=path=>[FEE_BASE,FEE_DETAIL,FEE_NEW,FEE_EDIT].includes(path);
export const isFeeEditor=path=>path===FEE_NEW||path===FEE_EDIT;
const href=(path,params={})=>path+(Object.keys(params).length?"?"+new URLSearchParams(params):"");
export const feeDetailHref=id=>href(FEE_DETAIL,{id});
const esc=v=>String(v??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const link=(path,label)=>'<a href="'+esc(path)+'">'+esc(label)+'</a>';
const input=(name,value="",type="text",extra="")=>'<input type="'+type+'" name="'+name+'" value="'+esc(value??"")+'" '+extra+'>';
const label=(name,control)=>'<label>'+esc(name)+control+'</label>';
const area=(name,v,max)=>'<textarea name="'+name+'" maxlength="'+max+'" rows="3" required>'+esc(v??"")+'</textarea>';
const dl=items=>'<dl class="detail">'+items.map(([k,v])=>'<dt>'+esc(k)+'</dt><dd class="hearing-text">'+esc(v)+'</dd>').join("")+'</dl>';
const table=(head,body)=>body.length?'<div class="table-wrap"><table><thead><tr>'+head.map(x=>'<th scope="col">'+esc(x)+'</th>').join("")+'</tr></thead><tbody>'+body.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>':'<p class="empty">No records.</p>';
const panel=(title,html)=>'<section class="panel"><div class="panel-head"><h2>'+esc(title)+'</h2></div>'+html+'</section>';
const nav=()=>panel("Billing workspace",link("/office/billing","Billing profiles")+' · '+link(FEE_BASE,"Fee arrangements")+' · '+link("/office/billing/quotations","Quotations"));
const response=(html,postForms=false,status=200)=>({html:nav()+html,postForms,status});
const invalid=()=>response(panel("Invalid fee arrangement request",link(FEE_BASE,"Return to fee arrangements")),false,400);
const missing=()=>response(panel("Fee arrangement or eligible record not found",link(FEE_BASE,"Return to fee arrangements")),false,404);
const allowed=(url,keys)=>[...url.searchParams.keys()].every(k=>keys.includes(k)&&url.searchParams.getAll(k).length===1);
const stmt=(db,q,a=[])=>db.prepare(q).bind(...a);
const first=(db,q,a=[])=>stmt(db,q,a).first();
async function rows(db,q,a=[]){const r=await stmt(db,q,a).all();if(!Array.isArray(r?.results))throw Error("Fee records unavailable");return r.results;}
async function count(db,q,a=[]){const n=(await first(db,q,a))?.n;if(!Number.isSafeInteger(n)||n<0)throw Error("Fee count unavailable");return n;}
const LIMIT=25;
function pages(total,requested){const max=Math.max(1,Math.ceil(total/LIMIT));return {max,page:Math.min(Number(requested),max)};}
const pager=(page,max,make)=>'<nav class="client-pagination" aria-label="Record pages">'+(page>1?link(make(page-1),"Previous"):"")+'<span>Page '+page+' of '+max+'</span>'+(page<max?link(make(page+1),"Next"):"")+'</nav>';
const labels={fixed:"Fixed",appearance:"Per appearance",stage:"Stage-based",retainer_monthly:"Monthly retainer",hourly:"Hourly",consultation_fixed:"Fixed consultation",consultation_rate:"Per consultation"};
const money=displayINR;
const today=()=>new Date(Date.now()+330*60000).toISOString().slice(0,10);
const state=(v)=>v.status==="ended"?"Ended":v.effective_start_on>today()?"Recorded — future start":v.effective_end_on&&v.effective_end_on<today()?"Recorded — term elapsed":"Recorded — active";
const core=" FROM fee_arrangements a JOIN fee_arrangement_current x ON x.arrangement_id=a.id JOIN fee_arrangement_versions v ON v.audit_id=x.version_id JOIN clients c ON c.id=a.client_id JOIN billing_profile_versions b ON b.audit_id=v.billing_profile_version_id LEFT JOIN matters m ON m.id=a.matter_id";
const baseFields="a.id,a.client_id,a.matter_id,x.version_id,c.client_code,c.display_name,c.status AS client_status,b.billing_name,m.matter_code,m.status AS matter_status,v.status,v.effective_start_on,v.effective_end_on,v.agreed_on,v.schedule_principal_paise";
async function current(db,id,owner){
  // Accounts never selects internal scope, agreement evidence or reason.
  return first(db,"SELECT "+baseFields+(owner?",v.scope,v.agreement_basis,v.reason,v.billing_profile_version_id, bp.version_id AS live_profile, CASE WHEN a.matter_id IS NULL OR EXISTS (SELECT 1 FROM matter_clients mc WHERE mc.matter_id=a.matter_id AND mc.client_id=a.client_id) THEN 1 ELSE 0 END AS linked":"")+core+(owner?" LEFT JOIN billing_profiles bp ON bp.client_id=a.client_id":"")+" WHERE a.id=?",[id]);
}
async function children(db,version){
  return {components:await rows(db,"SELECT ordinal,basis,label,amount_paise FROM fee_arrangement_components WHERE version_id=? ORDER BY ordinal",[version]),instalments:await rows(db,"SELECT ordinal,due_on,amount_paise FROM fee_arrangement_instalments WHERE version_id=? ORDER BY ordinal",[version])};
}
function termsView(v,ch,owner){
  return dl([["Client code",v.client_code],["Client name",v.display_name],["Billing name (recorded)",v.billing_name],["Matter code",v.matter_code??"Independent work"],["Status",state(v)],["Agreement date",v.agreed_on],["Effective start",v.effective_start_on],["Effective end",v.effective_end_on],["Fixed schedule principal",v.schedule_principal_paise===null?"Not scheduled":money(v.schedule_principal_paise)],...(owner?[["Scope",v.scope],["Agreement basis",v.agreement_basis],["Revision / end reason",v.reason]]:[])])+
    '<h3>Fee components</h3>'+table(["Basis","Particulars","Amount / rate"],ch.components.map(c=>[esc(labels[c.basis]??c.basis),esc(c.label),esc(money(c.amount_paise))]))+
    '<h3>Instalment schedule</h3>'+table(["Due date","Agreed amount"],ch.instalments.map(s=>[esc(s.due_on),esc(money(s.amount_paise))]))+'<p class="module-note">Recorded terms only. Not an invoice, receipt, or outstanding balance.</p>';
}
async function list(db,url,owner){
  if(!allowed(url,["client","status","page"]))return invalid();
  const client=url.searchParams.get("client"),status=url.searchParams.get("status")??"all",requested=url.searchParams.get("page")??"1";
  if(client!==null&&!validId(client)||!["all","active","ended"].includes(status)||!validPage(requested))return invalid();
  const clauses=[],args=[];if(client!==null){clauses.push("a.client_id=?");args.push(client);}if(status!=="all"){clauses.push("v.status=?");args.push(status);}
  const where=clauses.length?" WHERE "+clauses.join(" AND "):"";
  const total=await count(db,"SELECT COUNT(*) n"+core+where,args),{page,max}=pages(total,requested);
  const records=await rows(db,"SELECT "+baseFields+core+where+" ORDER BY c.client_code,a.id LIMIT ? OFFSET ?",[...args,LIMIT,(page-1)*LIMIT]);
  const filters=["all","active","ended"].map(s=>link(href(FEE_BASE,{...(client!==null?{client}:{}),status:s}),s==="all"?"All":s==="active"?"Recorded active":"Ended")).join(" · ");
  return response(panel("Fee arrangements",'<p>'+filters+'</p><p class="module-note">'+total+' '+(total===1?'fee arrangement':'fee arrangements')+' · '+(owner?"To create an arrangement, open a registered client billing profile.":"Read-only current financial terms.")+'</p>'+table(["Client code","Billing name","Matter code","Recorded status","Effective start"],records.map(r=>[link(feeDetailHref(r.id),r.client_code),esc(r.billing_name),esc(r.matter_code??"Independent"),statusPill(state(r)),esc(r.effective_start_on)]))+pager(page,max,n=>href(FEE_BASE,{...(client!==null?{client}:{}),status,page:String(n)}))));
}
async function detail(db,url,raw,owner){
  if(!allowed(url,owner?["id","version","page"]:["id"]))return invalid();
  const id=url.searchParams.get("id"),selected=url.searchParams.get("version"),requested=url.searchParams.get("page")??"1";
  if(!validId(id)||selected!==null&&!validId(selected)||!validPage(requested))return invalid();
  const r=await current(db,id,owner);if(!r)return missing();
  let v=r,version=r.version_id;
  if(owner&&selected!==null&&selected!==version){
    const past=await first(db,"SELECT v.status,v.agreed_on,v.effective_start_on,v.effective_end_on,v.scope,v.agreement_basis,v.reason,v.schedule_principal_paise,b.billing_name FROM fee_arrangement_versions v JOIN billing_profile_versions b ON b.audit_id=v.billing_profile_version_id WHERE v.arrangement_id=? AND v.audit_id=?",[id,selected]);
    if(!past)return missing();v={...r,...past};version=selected;
  }
  const ch=await children(db,version);
  let html=panel(version===r.version_id?"Current recorded terms":"Historical recorded terms",termsView(v,ch,owner)),forms=false;
  if(owner){
    if(selected!==null)html+=panel("Read-only version snapshot",link(feeDetailHref(id),"Return to current fee arrangement"));
    if(selected===null&&version===r.version_id&&r.status==="active"){
      const eligible=r.client_status==="active"&&r.live_profile&&(r.matter_id===null||r.linked===1&&r.matter_status==="active");
      if(eligible)html+=panel("Revise terms",link(href(FEE_EDIT,{id}),"Open revision form"));
      else html+=panel("Revision unavailable","<p>Restore eligible client, billing profile and matter association before revising.</p>");
      if(r.effective_start_on<=today()){
        const token=await feeArrangementToken(raw,"end",id,r.version_id,"","");
        html+=panel("End arrangement",'<form class="client-edit" method="post" action="'+FEE_BASE+'/end">'+hiddenField("csrf",token)+hiddenField("target_id",id)+hiddenField("revision",r.version_id)+hiddenField("profile_revision","")+hiddenField("matter_id","")+label("Effective end date",input("effective_end_on",r.effective_end_on&&r.effective_end_on<today()?r.effective_end_on:today(),"date",'required min="'+esc(r.effective_start_on)+'" max="'+esc(r.effective_end_on&&r.effective_end_on<today()?r.effective_end_on:today())+'"'))+label("Reason",area("reason","",500))+'<p class="module-note">Ending does not waive dues or create a financial entry.</p><button class="danger-action" type="submit">End arrangement</button></form>');forms=true;
      }else html+=panel("Future start","<p>Ending before commencement requires a separately reviewed withdrawal workflow.</p>");
    }
    const total=await count(db,"SELECT COUNT(*) n FROM fee_arrangement_versions WHERE arrangement_id=?",[id]),{page,max}=pages(total,requested);
    const history=await rows(db,"SELECT v.audit_id,v.audit_action,v.status,v.reason,a.created_at,u.display_name AS actor FROM fee_arrangement_versions v JOIN audit_events a ON a.id=v.audit_id JOIN users u ON u.id=a.actor_id WHERE v.arrangement_id=? ORDER BY a.created_at DESC,v.audit_id DESC LIMIT ? OFFSET ?",[id,LIMIT,(page-1)*LIMIT]);
    html+=panel("Fee arrangement history",table(["Version","Recorded (IST)","Action","Reason","Actor (current name)"],history.map(x=>[link(x.audit_id===r.version_id?feeDetailHref(id):href(FEE_DETAIL,{id,version:x.audit_id}),x.audit_id===r.version_id?"Current":"Previous"),esc(formatAuditIST(x.created_at)),esc(x.audit_action),esc(x.reason),esc(x.actor??"Staff account")]))+pager(page,max,n=>href(FEE_DETAIL,{id,...(selected!==null?{version:selected}:{}),page:String(n)})));
  }
  return response(html,forms);
}
const bounded=(v,min,max)=>typeof v==="string"&&/^(0|[1-9][0-9]?)$/.test(v)&&Number(v)>=min&&Number(v)<=max;
async function editor(db,url,raw){
  const create=url.pathname===FEE_NEW;
  if(!allowed(url,create?["client","matter","page","components","instalments"]:["id","components","instalments"]))return invalid();
  const id=url.searchParams.get(create?"client":"id");if(!validId(id))return invalid();
  let r,ch={components:[],instalments:[]},matter="",target=id,revision="",profile="",context={};
  if(create){
    r=await first(db,"SELECT c.id AS client_id,c.client_code,c.display_name,b.version_id AS live_profile,v.billing_name FROM clients c JOIN billing_profiles b ON b.client_id=c.id JOIN billing_profile_versions v ON v.audit_id=b.version_id WHERE c.id=? AND c.status='active'",[id]);if(!r)return missing();
    const selected=url.searchParams.get("matter"),requested=url.searchParams.get("page")??"1";
    if(!validPage(requested)||selected!==null&&selected!==""&&!validId(selected))return invalid();
    if(selected===null){
      if(url.searchParams.has("components")||url.searchParams.has("instalments"))return invalid();
      const from=" FROM matters m JOIN matter_clients mc ON mc.matter_id=m.id WHERE mc.client_id=? AND m.status='active'";
      const total=await count(db,"SELECT COUNT(*) n"+from,[id]),{page,max}=pages(total,requested);
      const records=await rows(db,"SELECT m.id,m.matter_code,m.title"+from+" ORDER BY m.matter_code,m.id LIMIT ? OFFSET ?",[id,LIMIT,(page-1)*LIMIT]);
      return response(panel("Choose matter",dl([["Client",r.client_code+" — "+r.billing_name]])+'<p>'+link(href(FEE_NEW,{client:id,matter:""}),"Independent work (no matter)")+'</p>'+table(["Matter code","Title"],records.map(m=>[link(href(FEE_NEW,{client:id,matter:m.id}),m.matter_code),esc(m.title)]))+pager(page,max,n=>href(FEE_NEW,{client:id,page:String(n)}))));
    }
    if(url.searchParams.has("page"))return invalid();
    matter=selected;
    if(matter){const m=await first(db,"SELECT m.matter_code FROM matters m JOIN matter_clients mc ON mc.matter_id=m.id WHERE m.id=? AND mc.client_id=? AND m.status='active'",[matter,id]);if(!m)return missing();r.matter_code=m.matter_code;}
    profile=r.live_profile;context={client:id,matter};
  }else{
    r=await current(db,id,true);
    if(!r||r.status!=="active"||r.client_status!=="active"||!r.live_profile||r.matter_id!==null&&(!r.linked||r.matter_status!=="active"))return missing();
    revision=r.version_id;profile=r.live_profile;ch=await children(db,revision);context={id};
  }
  const nc=url.searchParams.get("components")??String(Math.max(1,ch.components.length)),ni=url.searchParams.get("instalments")??String(ch.instalments.length);
  if(!bounded(nc,Math.max(1,ch.components.length),50)||!bounded(ni,ch.instalments.length,60))return invalid();
  // Counts may be reduced only by an explicit replacement workflow; avoid
  // silently discarding existing rows in a server-rendered revision.
  const countForm='<form class="client-filter" method="get" action="'+url.pathname+'">'+Object.entries(context).map(([k,v])=>hiddenField(k,v)).join("")+label("Fee rows",input("components",nc,"number",'required min="'+Math.max(1,ch.components.length)+'" max="50" step="1"'))+label("Instalment rows",input("instalments",ni,"number",'required min="'+ch.instalments.length+'" max="60" step="1"'))+'<button type="submit">Set row counts</button></form><p class="module-note">Set counts before entering terms. Reloading this form discards unsaved edits. Existing rows cannot be removed in this initial editor; use a reviewed replacement workflow if needed.</p>';
  const action=create?"create":"revise",token=await feeArrangementToken(raw,action,target,revision,profile,matter);
  const fields={csrf:token,target_id:target,revision,profile_revision:profile,matter_id:matter};
  const comp=Array.from({length:Number(nc)},(_,i)=>{const c=ch.components[i];return '<fieldset class="matter-picker"><legend>Fee component '+(i+1)+'</legend>'+label("Basis",'<select name="component_basis" required>'+Object.entries(labels).map(([k,v])=>'<option value="'+k+'"'+(k===(c?.basis??"fixed")?" selected":"")+'>'+esc(v)+'</option>').join("")+'</select>')+label("Particulars",input("component_label",c?.label??"","text",'required maxlength="200"'))+label("Amount / rate (INR)",input("component_amount",c?formatINRPaise(c.amount_paise):"","text",'required maxlength="18" inputmode="decimal"'))+'</fieldset>';}).join("");
  const inst=Array.from({length:Number(ni)},(_,i)=>{const s=ch.instalments[i];return '<fieldset class="matter-picker"><legend>Instalment '+(i+1)+'</legend>'+label("Due date",input("instalment_due",s?.due_on??"","date","required"))+label("Amount (INR)",input("instalment_amount",s?formatINRPaise(s.amount_paise):"","text",'required maxlength="18" inputmode="decimal"'))+'</fieldset>';}).join("");
  const overlap=await count(db,"SELECT COUNT(*) n FROM fee_arrangements a JOIN fee_arrangement_current x ON x.arrangement_id=a.id JOIN fee_arrangement_versions v ON v.audit_id=x.version_id WHERE a.client_id=? AND a.matter_id IS ? AND a.id<>? AND v.status='active'",[r.client_id,create?matter||null:r.matter_id,create?"":id]);
  const warning=overlap?'<p class="module-note"><strong>Review existing arrangements:</strong> '+overlap+' other recorded-active arrangement(s) for this client/matter. Confirm distinct scope and effective periods; no automatic duplicate determination.</p>':"";
  return response(panel(create?"Record agreed fees":"Revise agreed fees",dl([["Client",r.client_code+" — "+r.billing_name],["Matter code",r.matter_code??"Independent work"]])+warning+countForm+'<form class="client-edit" method="post" action="'+FEE_BASE+'/'+action+'">'+Object.entries(fields).map(([k,v])=>hiddenField(k,v)).join("")+label("Agreement date",input("agreed_on",r.agreed_on??today(),"date",'required max="'+today()+'"'))+label("Effective start",input("effective_start_on",r.effective_start_on??today(),"date","required"))+label("Effective end (optional)",input("effective_end_on",r.effective_end_on??"","date"))+label("Scope of agreed services",area("scope",r.scope??"",2000))+label("Agreement basis / evidence reference",area("agreement_basis",r.agreement_basis??"",1000))+comp+inst+'<p class="module-note">Instalments must equal the full fixed fee; variable rates cannot be included in a scheduled arrangement. No invoice is issued.</p>'+(!create?label("Revision reason",area("reason","",500)):"")+'<button class="primary-action" type="submit">'+(create?"Record agreed fees":"Save revision")+'</button></form>'),true);
}
export async function feeView(db,p,url,raw,privateQuery=null){
  if(!canPerformBillingAction(p,"fee.read"))throw Error("Fee scope required");
  const owner=canPerformBillingAction(p,"fee.write");
  if(privateQuery!==null)return invalid();
  if(url.pathname===FEE_BASE)return list(db,url,owner);
  if(url.pathname===FEE_DETAIL)return detail(db,url,raw,owner);
  if(isFeeEditor(url.pathname)&&owner)return editor(db,url,raw);
  return invalid();
}
