import {statusPill} from "./office-ui.mjs";
// P04.1D: private billing profile projection. Never join legal records.
import {canPerformBillingAction} from "./billing-policy.mjs";
import {billingProfileToken} from "./billing-profile-mutations.mjs";
import {searchParams,searchNav,hiddenField,validId,validPage} from "./private-read.mjs";
import {formatAuditIST} from "./display-time.mjs";
export const BILLING_BASE="/office/billing",BILLING_DETAIL=BILLING_BASE+"/profiles/detail";
export const isBillingPage=path=>path===BILLING_BASE||path===BILLING_DETAIL;
export const billingDetailHref=id=>BILLING_DETAIL+"?"+new URLSearchParams({id:String(id)}).toString();
const LIMIT=25,statuses=["active","archived","all"];
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const stmt=(db,query,args=[])=>db.prepare(query).bind(...args);
const invalid=()=>({status:400,html:'<section class="panel"><h2>Invalid billing request</h2><p><a href="'+BILLING_BASE+'">Return to Billing</a></p></section>'});
const missing=()=>({status:404,html:'<section class="panel"><h2>Billing record not found</h2><p><a href="'+BILLING_BASE+'">Return to Billing</a></p></section>'});
const allowed=(url,keys)=>[...url.searchParams.keys()].every(k=>keys.includes(k)&&url.searchParams.getAll(k).length===1);
async function count(db,query,args){
  const n=(await stmt(db,query,args).first())?.n;
  if(!Number.isSafeInteger(n)||n<0)throw Error("Billing count unavailable");
  return n;
}
async function rows(db,query,args){
  const r=await stmt(db,query,args).all();
  if(!Array.isArray(r?.results))throw Error("Billing records unavailable");
  return r.results;
}
const listHref=(status,page)=>BILLING_BASE+"?"+new URLSearchParams({status,page:String(page)}).toString();
const historyHref=(id,page)=>billingDetailHref(id)+"&page="+page;
const pager=(page,pages,href,label)=>'<nav class="client-pagination" aria-label="'+label+'">'+
  (page>1?'<a href="'+esc(href(page-1))+'">Previous</a>':"")+
  '<span>Page '+page+' of '+pages+'</span>'+
  (page<pages?'<a href="'+esc(href(page+1))+'">Next</a>':"")+'</nav>';
const projection=" FROM clients c LEFT JOIN billing_profiles b ON b.client_id=c.id LEFT JOIN billing_profile_versions v ON v.client_id=c.id AND v.audit_id=b.version_id";
async function profileForm(raw,r){
  const action=r.version_id?"revise":"create",revision=r.version_id??"";
  const token=await billingProfileToken(raw,action,r.id,revision);
  return '<section class="panel"><h2>'+(action==="create"?"Create billing profile":"Revise billing profile")+'</h2><form class="client-edit" method="post" action="'+BILLING_BASE+'/profiles/'+action+'">'+
    hiddenField("csrf",token)+hiddenField("client_id",r.id)+hiddenField("revision",revision)+
    '<label>Billing name<input name="billing_name" type="text" maxlength="200" required value="'+esc(r.billing_name??r.display_name)+'"></label>'+
    '<label>Billing address<textarea name="billing_address" rows="4" maxlength="2000">'+esc(r.billing_address)+'</textarea></label>'+
    (action==="revise"?'<label>Reason for revision<textarea name="reason" rows="2" maxlength="500" required></textarea></label>':"")+
    '<button class="primary-action" type="submit">'+(action==="create"?"Create profile":"Save revision")+'</button></form></section>';
}
export async function billingView(db,p,url,raw,privateQuery=null){
  if(!canPerformBillingAction(p,"profile.read"))throw Error("Billing scope required");
  const owner=canPerformBillingAction(p,"profile.write"),audit=canPerformBillingAction(p,"audit.read");
  if(url.pathname===BILLING_DETAIL){
    if(privateQuery!==null||!allowed(url,audit?["id","page"]:["id"]))return invalid();
    const id=url.searchParams.get("id"),requested=url.searchParams.get("page")??"1";
    if(!validId(id)||!validPage(requested))return invalid();
    const r=await stmt(db,"SELECT c.id,c.client_code,c.display_name,c.status,b.version_id,v.billing_name,v.billing_address"+projection+" WHERE c.id=?",[id]).first();
    if(!r)return missing();
    const canEdit=owner&&r.status==="active";
    let history="";
    if(audit){
      const total=await count(db,"SELECT COUNT(*) n FROM billing_profile_versions WHERE client_id=?",[id]);
      const pages=Math.max(1,Math.ceil(total/LIMIT)),page=Math.min(Number(requested),pages);
      const versions=await rows(db,"SELECT v.audit_id,v.audit_action,v.billing_name,v.billing_address,v.reason,a.created_at,u.display_name AS actor_name FROM billing_profile_versions v JOIN audit_events a ON a.id=v.audit_id JOIN users u ON u.id=a.actor_id WHERE v.client_id=? ORDER BY a.created_at DESC,v.audit_id DESC LIMIT ? OFFSET ?",[id,LIMIT,(page-1)*LIMIT]);
      history='<section class="panel"><div class="panel-head"><h2>Billing profile history</h2><span class="muted">'+total+' '+(total===1?"version":"versions")+'</span></div>'+
        (versions.length?'<div class="table-wrap"><table><thead><tr><th>Recorded (IST)</th><th>Version</th><th>Billing name</th><th>Address</th><th>Reason</th><th>Actor (current name)</th></tr></thead><tbody>'+versions.map(v=>'<tr><td>'+esc(formatAuditIST(v.created_at))+'</td><td>'+ (v.audit_id===r.version_id?"Current":v.audit_action==="billing.profile.create"?"Initial":"Previous")+'</td><td>'+esc(v.billing_name)+'</td><td class="hearing-text">'+esc(v.billing_address??"—")+'</td><td>'+esc(v.reason??"—")+'</td><td>'+esc(v.actor_name??"Staff account")+'</td></tr>').join("")+'</tbody></table></div>':'<p class="empty">No billing versions recorded.</p>')+
        pager(page,pages,n=>historyHref(id,n),"Billing history pages")+'</section>';
    }
    return {status:200,postForms:canEdit,html:'<section class="panel"><div class="panel-head"><h2>Billing profile details</h2><a href="'+BILLING_BASE+'">All billing profiles</a></div><dl class="detail"><dt>Client code</dt><dd>'+esc(r.client_code)+'</dd><dt>Client name</dt><dd>'+esc(r.display_name)+'</dd><dt>Client status</dt><dd>'+ (r.status==="active"?"Active":"Archived")+'</dd><dt>Profile status</dt><dd>'+ (r.version_id?"Registered":"Not registered")+'</dd><dt>Billing name</dt><dd>'+esc(r.billing_name??"—")+'</dd><dt>Billing address</dt><dd class="hearing-text">'+esc(r.billing_address??"—")+'</dd></dl><p class="module-note">'+(r.status==="archived"?"Archived client; existing billing details retained. Restore before editing.":owner?"Tax fields and financial transactions are not enabled yet.":"Read-only billing details.")+'</p></section>'+'<section class="panel"><h2>Fee arrangements</h2><p>'+'<a href="'+esc(BILLING_BASE+"/fees?"+new URLSearchParams({client:r.id})) +'">View client fee arrangements</a>'+(canEdit&&r.version_id?' · <a href="'+esc(BILLING_BASE+"/fees/new?"+new URLSearchParams({client:r.id})) +'">Record agreed fees</a>':"")+'</p></section>'+'<section class="panel"><h2>Quotations</h2><p><a href="'+esc(BILLING_BASE+"/quotations?"+new URLSearchParams({client:r.id}))+'">View client quotations</a>'+(r.status==="active"&&r.version_id&&canPerformBillingAction(p,"quotation.draft")?' · <a href="'+esc(BILLING_BASE+"/quotations/new?"+new URLSearchParams({client:r.id}))+'">Prepare quotation</a>':"")+'</p></section>'+(canEdit?await profileForm(raw,r):"")+history};
  }
  if(url.pathname!==BILLING_BASE||!allowed(url,["status","page"]))return invalid();
  const query=privateQuery?searchParams(privateQuery,statuses):{q:"",status:url.searchParams.get("status")??"active",page:url.searchParams.get("page")??"1"};
  if(!query||!statuses.includes(query.status)||!validPage(query.page))return invalid();
  const {q,status}=query,conditions=[],args=[];
  if(status!=="all"){conditions.push("c.status=?");args.push(status);}
  if(q){conditions.push("(instr(lower(c.display_name),lower(?))>0 OR instr(lower(c.client_code),lower(?))>0 OR instr(lower(coalesce(v.billing_name,'')),lower(?))>0)");args.push(q,q,q);}
  const where=conditions.length?" WHERE "+conditions.join(" AND "):"";
  const total=await count(db,"SELECT COUNT(*) n"+projection+where,args);
  const pages=Math.max(1,Math.ceil(total/LIMIT)),page=Math.min(Number(query.page),pages);
  const records=await rows(db,"SELECT c.id,c.client_code,c.display_name,c.status,b.version_id,v.billing_name"+projection+where+" ORDER BY c.display_name COLLATE NOCASE,c.id LIMIT ? OFFSET ?",[...args,LIMIT,(page-1)*LIMIT]);
  const filter='<form class="client-filter" method="post" action="'+BILLING_BASE+'/search"><label>Search client, code or billing name<input type="search" name="q" maxlength="100" value="'+esc(q)+'"></label><label>Client status<select name="status">'+statuses.map(s=>'<option value="'+s+'"'+(s===status?" selected":"")+'>'+({active:"Active",archived:"Archived",all:"All statuses"})[s]+'</option>').join("")+'</select></label><button type="submit">Search</button><a href="'+BILLING_BASE+'">Clear</a></form>';
  const table=records.length?'<div class="table-wrap"><table><thead><tr><th>Client code</th><th>Client name</th><th>Billing name</th><th>Client status</th><th>Profile</th></tr></thead><tbody>'+records.map(r=>'<tr><td><a href="'+esc(billingDetailHref(r.id))+'">'+esc(r.client_code)+'</a></td><td>'+esc(r.display_name)+'</td><td>'+esc(r.billing_name??"—")+'</td><td>'+statusPill(r.status==="active"?"Active":"Archived")+'</td><td>'+statusPill(r.version_id?"Registered":"Not registered")+'</td></tr>').join("")+'</tbody></table></div>':'<p class="empty">No billing clients match these filters.</p>';
  return {status:200,postForms:true,html:'<section class="panel"><div class="panel-head"><h2>Client billing profiles</h2><span class="muted">'+total+' '+(total===1?"client":"clients")+'</span></div><p><a href="/office/billing/fees">Fee arrangements</a> · <a href="/office/billing/quotations">Quotations</a></p>'+filter+table+(privateQuery?searchNav(BILLING_BASE+"/search",q,status,page,pages,records.length,"Billing directory pages"):pager(page,pages,n=>listHref(status,n),"Billing directory pages"))+'<p class="module-note">Billing identifiers only. Invoices, receipts and balances are not enabled.</p></section>'};
}
