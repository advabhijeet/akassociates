import {statusPill} from "./office-ui.mjs";
import {formatAuditIST} from "./display-time.mjs";
// Owner-only onboarding queue. An invitation request is not a login credential.
import {onboardingFormToken} from "./onboarding-mutations.mjs";
import {staffDetailHref} from "./staff-directory.mjs";
import {validId,validPage,hiddenField} from "./private-read.mjs";
const BASE="/office/staff/onboarding",LIMIT=25;
export const ONBOARDING_DETAIL=BASE+"/detail";
export const isOnboardingPage=path=>path===BASE||path===ONBOARDING_DETAIL;
const esc=v=>String(v??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const href=(path,params={})=>path+(Object.keys(params).length?"?"+new URLSearchParams(params).toString():"");
export const onboardingDetailHref=id=>href(ONBOARDING_DETAIL,{id});
const stmt=(db,sql,args)=>db.prepare(sql).bind(...args);
const statuses={pending:"Pending verification",linked:"Linked",cancelled:"Cancelled"};
const allowed=(url,keys)=>[...url.searchParams.keys()].every(k=>keys.includes(k)&&url.searchParams.getAll(k).length===1);
const invalid=()=>({status:400,html:'<section class="panel"><h2>Invalid onboarding request</h2><a href="'+BASE+'">Return to onboarding</a></section>'});
const missing=()=>({status:404,html:'<section class="panel"><h2>Onboarding record not found</h2><a href="'+BASE+'">Return to onboarding</a></section>'});
const table=(headers,records)=>'<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+h+'</th>').join("")+'</tr></thead><tbody>'+records.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';
const formFields=async(raw,action,id,revision)=>hiddenField("id",id)+hiddenField("revision",revision)+hiddenField("csrf",await onboardingFormToken(raw,action,id,revision));
const reason='<label>Reason / verification reference (required)<textarea name="reason" maxlength="500" rows="3" required></textarea></label>';
const form=(action,fields,body,label)=>'<form class="client-edit" method="post" action="'+BASE+'/'+action+'">'+fields+body+'<button type="submit" class="'+(action==="cancel"?"danger-action":"primary-action")+'">'+label+'</button></form>';
export async function onboardingView(db,p,url,raw,cfg){
  if(p?.role!=="owner"||p.status!=="active"||!p.userId)throw Error("Owner required");
  if(url.pathname===ONBOARDING_DETAIL){
    const id=url.searchParams.get("id");
    if(!allowed(url,["id"])||!validId(id))return invalid();
    const o=await stmt(db,"SELECT id,display_name,email,role,status,revision,user_id,created_at FROM staff_onboarding WHERE id=?",[id]).first();
    if(!o)return missing();
    const fields=[["Name",o.display_name],["Email",o.email],["Requested role",o.role],["Status",statuses[o.status]],["Created (IST)",formatAuditIST(o.created_at)]];
    let body='<section class="panel"><div class="panel-head"><h2>Onboarding request</h2><a href="'+BASE+'">All requests</a></div><dl class="detail">'+fields.map(([k,v])=>'<dt>'+k+'</dt><dd>'+esc(v)+'</dd>').join("")+'</dl></section>',postForms=false;
    if(o.status==="pending"){
      postForms=true;
      const candidates=(await stmt(db,"SELECT u.id,u.display_name,u.email,u.role FROM users u JOIN staff_access_identities a ON a.user_id=u.id WHERE lower(trim(u.email))=? AND u.role=? AND u.status='invited' AND u.issuer=? AND length(trim(u.subject))>0 AND a.issuer=? AND length(trim(a.subject))>0 AND NOT EXISTS (SELECT 1 FROM portal_sessions s WHERE s.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM matter_assignments ma WHERE ma.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM client_memberships cm WHERE cm.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM staff_onboarding other WHERE other.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM users other WHERE other.id<>u.id AND lower(trim(other.email))=?) LIMIT 2",[o.email,o.role,cfg.auth0Issuer,cfg.accessIssuer,o.email]).all())?.results;
      if(!Array.isArray(candidates))throw Error("Onboarding records unavailable");
      body+='<section class="panel"><h2>Verify and reconcile account</h2><p class="module-note">An administrator must independently verify the Auth0 account and Cloudflare Access subject, approved staff role, and email. Do not enter passwords, tokens, or identity subjects here. Linking records does not activate the account.</p>';
      if(candidates.length===1){
        const u=candidates[0];
        body+=form("link",await formFields(raw,"link",o.id,o.revision),'<label>Verified staff record<select name="user_id" required><option value="">Select verified record</option><option value="'+esc(u.id)+'">'+esc(u.display_name??"Name not set")+' · '+esc(u.email)+' · '+esc(u.role)+'</option></select></label><label><input type="checkbox" name="confirm" value="yes" required> I independently verified both provider identities and this exact staff record.</label>'+reason,"Link verified account");
      }else body+='<p class="empty">No uniquely eligible independently provisioned invited account is available. Complete identity verification outside this portal first.</p>';
      body+='</section><section class="panel"><h2>Cancel request</h2><p class="module-note">Cancellation does not delete any provider account or grant portal access.</p>'+form("cancel",await formFields(raw,"cancel",o.id,o.revision),reason,"Cancel request")+'</section>';
    }else if(o.status==="linked"){
      body+='<section class="panel"><h2>Linked staff account</h2><p>Review the staff profile and activate separately when ready.</p><a href="'+esc(staffDetailHref(o.user_id))+'">Open linked staff profile</a></section>';
    }
    const history=(await stmt(db,"SELECT h.action,h.actor_email,h.reason,a.created_at FROM staff_onboarding_history h JOIN audit_events a ON a.id=h.audit_id WHERE h.onboarding_id=? ORDER BY a.created_at DESC,h.audit_id DESC",[id]).all())?.results;
    if(!Array.isArray(history))throw Error("Onboarding history unavailable");
    body+='<section class="panel"><h2>Request history</h2>'+(history.length?table(["Action","Actor","Reason / reference","Recorded (IST)"],history.map(h=>[esc(h.action),esc(h.actor_email),esc(h.reason),esc(formatAuditIST(h.created_at))])):'<p class="empty">No recorded events.</p>')+'</section>';
    return {status:200,html:body,postForms};
  }
  if(url.pathname!==BASE)return invalid();
  const status=url.searchParams.get("status")??"pending",pageRaw=url.searchParams.get("page")??"1";
  if(!allowed(url,["status","page"])||!validPage(pageRaw)||status!=="all"&&!Object.hasOwn(statuses,status))return invalid();
  const where=status==="all"?"":" WHERE status=?",args=status==="all"?[]:[status];
  const total=(await stmt(db,"SELECT COUNT(*) n FROM staff_onboarding"+where,args).first())?.n;
  if(!Number.isSafeInteger(total)||total<0)throw Error("Onboarding count unavailable");
  const pages=Math.max(1,Math.ceil(total/LIMIT)),page=Math.min(Number(pageRaw),pages);
  const records=(await stmt(db,"SELECT id,display_name,email,role,status FROM staff_onboarding"+where+" ORDER BY created_at DESC,id DESC LIMIT ? OFFSET ?",[...args,LIMIT,(page-1)*LIMIT]).all())?.results;
  if(!Array.isArray(records))throw Error("Onboarding records unavailable");
  const filters=Object.entries({all:"All",...statuses}).map(([k,v])=>'<a href="'+esc(href(BASE,{status:k}))+'">'+v+'</a>').join(" · ");
  const nav='<nav class="client-pagination" aria-label="Onboarding pages">'+(page>1?'<a href="'+esc(href(BASE,{status,page:page-1}))+'">Previous</a>':'')+'<span>Page '+page+' of '+pages+'</span>'+(page<pages?'<a href="'+esc(href(BASE,{status,page:page+1}))+'">Next</a>':'')+'</nav>';
  const create=form("request",await formFields(raw,"request","new","initial"),'<label>Display name<input name="display_name" maxlength="160" required></label><label>Email<input type="email" name="email" maxlength="320" required></label><label>Staff role<select name="role"><option value="associate">Associate</option><option value="accounts">Accounts</option></select></label>',"Create onboarding request");
  return {status:200,postForms:true,html:'<section class="panel"><div class="panel-head"><h2>Staff onboarding</h2><a href="/office/staff">Staff directory</a></div><p class="module-note">Local invitation requests do not send email, create credentials, or grant access. External identity verification and separate activation are required.</p><p>'+filters+'</p>'+(records.length?table(["Name","Email","Role","Status"],records.map(o=>['<a href="'+esc(onboardingDetailHref(o.id))+'">'+esc(o.display_name)+'</a>',esc(o.email),esc(o.role),statusPill(statuses[o.status])])):'<p class="empty">No onboarding requests in this filter.</p>')+nav+'</section><section class="panel"><h2>New staff invitation request</h2>'+create+'</section>'};
}
