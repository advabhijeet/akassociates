import {statusPill} from "./office-ui.mjs";
import {formatAuditIST} from "./display-time.mjs";
// Owner-only staff directory and account controls. External identities are never edited here.
import {staffFormToken} from "./staff-mutations.mjs";
import {validId,validPage,hiddenField,validTerm} from "./private-read.mjs";
const BASE="/office/staff",LIMIT=25;
export const STAFF_DETAIL=BASE+"/detail";
export const isStaffPage=path=>path===BASE||path===STAFF_DETAIL;
const esc=v=>String(v??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const href=(path,params={})=>path+(Object.keys(params).length?"?"+new URLSearchParams(params).toString():"");
export const staffDetailHref=id=>href(STAFF_DETAIL,{id});
const stmt=(db,sql,args)=>db.prepare(sql).bind(...args);
const roles={owner:"Owner",associate:"Associate",accounts:"Accounts"};
const statuses={active:"Active",invited:"Invited",suspended:"Suspended"};
const allowed=(url,keys)=>[...url.searchParams.keys()].every(k=>keys.includes(k)&&url.searchParams.getAll(k).length===1);
const readPage=(url,key="page")=>{const v=url.searchParams.get(key)??"1";return validPage(v)?Number(v):null;};
const invalid=()=>({status:400,html:'<section class="panel"><h2>Invalid staff request</h2><a href="'+BASE+'">Return to staff</a></section>'});
const missing=()=>({status:404,html:'<section class="panel"><h2>Staff record not found</h2><a href="'+BASE+'">Return to staff</a></section>'});
async function paged(db,columns,base,args,order,requested){
  const total=(await stmt(db,"SELECT COUNT(*) n "+base,args).first())?.n;
  if(!Number.isSafeInteger(total)||total<0)throw Error("Staff count unavailable");
  const pages=Math.max(1,Math.ceil(total/LIMIT)),page=Math.min(requested,pages);
  const records=(await stmt(db,"SELECT "+columns+" "+base+" "+order+" LIMIT ? OFFSET ?",[...args,LIMIT,(page-1)*LIMIT]).all())?.results;
  if(!Array.isArray(records))throw Error("Staff records unavailable");
  return {total,pages,page,records};
}
const table=(headers,records)=>'<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+h+'</th>').join("")+'</tr></thead><tbody>'+records.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';
const nav=(d,link,label)=>'<nav class="client-pagination" aria-label="'+label+'">'+(d.page>1?'<a rel="prev" href="'+esc(link(d.page-1))+'">Previous</a>':'')+'<span>Page '+d.page+' of '+d.pages+' · '+d.records.length+' shown</span>'+(d.page<d.pages?'<a rel="next" href="'+esc(link(d.page+1))+'">Next</a>':'')+'</nav>';
const input=(name,value,max,label)=>'<label>'+label+'<input type="text" name="'+name+'" maxlength="'+max+'" value="'+esc(value??"")+'" required></label>';
const reason='<label>Reason (required)<textarea name="reason" maxlength="500" rows="3" required></textarea></label>';
async function form(raw,u,action){
  const fields=hiddenField("csrf",await staffFormToken(raw,action,u.id,u.staff_revision))+hiddenField("id",u.id)+hiddenField("revision",u.staff_revision);
  const inputs=action==="edit-profile"?input("display_name",u.display_name,160,"Display name"):action==="change-role"?'<label>New role<select name="role"><option value="'+(u.role==="associate"?"accounts":"associate")+'">'+(u.role==="associate"?"Accounts":"Associate")+'</option></select></label>'+reason:reason;
  const label={"edit-profile":"Save display name",suspend:"Suspend account",activate:"Activate account","change-role":"Change role"}[action];
  return '<form class="client-edit" method="post" action="'+BASE+'/'+action+'">'+fields+inputs+'<button type="submit" class="'+(action==="suspend"?"danger-action":"primary-action")+'">'+label+'</button></form>';
}
const mapped="EXISTS (SELECT 1 FROM staff_access_identities a WHERE a.user_id=u.id AND length(trim(a.issuer))>0 AND length(trim(a.subject))>0) AS mapped";
export async function staffView(db,p,url,raw,privateQuery=null){
  if(p?.role!=="owner"||p.status!=="active"||!p.userId)throw Error("Owner required");
  if(url.pathname===STAFF_DETAIL){
    const id=url.searchParams.get("id"),mp=readPage(url,"matter_page"),hp=readPage(url,"history_page");
    if(privateQuery||!allowed(url,["id","matter_page","history_page"])||!validId(id)||mp===null||hp===null)return invalid();
    const u=await stmt(db,"SELECT u.id,u.display_name,u.email,u.role,u.status,u.created_at,u.staff_revision,"+mapped+",length(trim(u.issuer))>0 AND length(trim(u.subject))>0 AS identity_present,(SELECT COUNT(*) FROM client_memberships cm WHERE cm.user_id=u.id) AS memberships,NOT EXISTS (SELECT 1 FROM staff_onboarding o WHERE o.email=lower(trim(u.email)) AND o.status='pending') AND (NOT EXISTS (SELECT 1 FROM staff_onboarding o WHERE o.email=lower(trim(u.email))) OR EXISTS (SELECT 1 FROM staff_onboarding o WHERE o.user_id=u.id AND o.status='linked' AND o.email=lower(trim(u.email)))) AS onboarding_ready FROM users u WHERE u.id=? AND u.role IN ('owner','associate','accounts')",[id]).first();
    if(!u)return missing();
    const matters=await paged(db,"m.id,m.matter_code,m.title,m.status","FROM matter_assignments ma JOIN matters m ON m.id=ma.matter_id WHERE ma.user_id=?",[id],"ORDER BY m.title COLLATE NOCASE,m.id",mp);
    const history=await paged(db,"h.previous_name,h.resulting_name,h.previous_role,h.resulting_role,h.previous_status,h.resulting_status,h.target_email,h.actor_email,h.reason,a.action,a.created_at","FROM staff_profile_history h JOIN audit_events a ON a.id=h.audit_id WHERE h.user_id=?",[id],"ORDER BY a.created_at DESC,h.audit_id DESC",hp);
    const link=(key,n)=>{const q=new URLSearchParams(url.searchParams);q.set(key,String(n));return STAFF_DETAIL+"?"+q.toString();};
    const fields=[["Display name",u.display_name??"Not set"],["Account email",u.email],["Role",roles[u.role]],["Status",statuses[u.status]],["Identity records",u.mapped&&u.identity_present?"Mapped — provider access still required":"Incomplete"],["Created (IST)",formatAuditIST(u.created_at)]];
    let body='<section class="panel"><div class="panel-head"><h2>Staff profile</h2><a href="'+BASE+'">All staff</a></div><dl class="detail">'+fields.map(([k,v])=>'<dt>'+k+'</dt><dd>'+esc(v)+'</dd>').join("")+'</dl></section>',postForms=false;
    if(u.role!=="owner"||u.id===p.userId){body+='<section class="panel"><h2>Edit display name</h2>'+await form(raw,u,"edit-profile")+'</section>';postForms=true;}
    if(u.role!=="owner"&&u.id!==p.userId){
      if(u.status==="active"){body+='<section class="panel"><h2>Suspend account</h2><p class="module-note">Revokes portal sessions and prevents login. Existing assignments are retained.</p>'+await form(raw,u,"suspend")+'</section>';postForms=true;}
      else if(u.mapped&&u.identity_present&&u.memberships===0&&u.onboarding_ready){body+='<section class="panel"><h2>Activate account</h2><p class="module-note">Requires independently verified provider identities and reviewed Access policy. Retained eligible assignments become accessible after fresh login.</p>'+await form(raw,u,"activate")+'</section>';postForms=true;}
      else body+='<section class="panel"><p class="module-note">Activation unavailable: identity mapping, onboarding or account relationships require review.</p></section>';
      if(u.status==="suspended"&&matters.total===0&&u.memberships===0){body+='<section class="panel"><h2>Change staff role</h2><p class="module-note">Account remains suspended until separately activated.</p>'+await form(raw,u,"change-role")+'</section>';postForms=true;}
    }
    body+='<section class="panel"><h2>Assigned matters</h2>'+(matters.records.length?table(["Matter code","Title","Status"],matters.records.map(m=>['<a href="'+esc(href("/office/matters/detail",{id:m.id}))+'">'+esc(m.matter_code)+'</a>',esc(m.title),esc(m.status)])):'<p class="empty">No assigned matters.</p>')+nav(matters,n=>link("matter_page",n),"Assigned matter pages")+'</section>';
    body+='<section class="panel"><h2>Account history</h2>'+(history.records.length?table(["Action","Previous name / role / status","Resulting name / role / status","Target email at event","Actor email at event","Reason","Recorded (IST)"],history.records.map(h=>[esc(h.action),esc([h.previous_name??"Not set",h.previous_role,h.previous_status].join(" · ")),esc([h.resulting_name??"Not set",h.resulting_role,h.resulting_status].join(" · ")),esc(h.target_email),esc(h.actor_email),esc(h.reason),esc(formatAuditIST(h.created_at))])):'<p class="empty">No recorded profile changes. Existing accounts have no invented history.</p>')+nav(history,n=>link("history_page",n),"Account history pages")+'</section>';
    return {status:200,html:body,postForms};
  }
  if(url.pathname!==BASE)return invalid();
  const keys=["status","role","page"],status=privateQuery?.get("status")??url.searchParams.get("status")??"all",role=privateQuery?.get("role")??url.searchParams.get("role")??"all",pageRaw=privateQuery?.get("page")??url.searchParams.get("page")??"1",q=privateQuery?.get("q")??"";
  if(!allowed(url,keys)||privateQuery&&([...privateQuery.keys()].some(k=>![...keys,"q"].includes(k))||["status","role","q"].some(k=>privateQuery.getAll(k).length!==1)||privateQuery.getAll("page").length>1)||!validPage(pageRaw)||!validTerm(q)||status!=="all"&&!Object.hasOwn(statuses,status)||role!=="all"&&!Object.hasOwn(roles,role))return invalid();
  const where=["u.role IN ('owner','associate','accounts')"],args=[];
  if(status!=="all"){where.push("u.status=?");args.push(status);}
  if(role!=="all"){where.push("u.role=?");args.push(role);}
  if(q.trim()){where.push("(instr(lower(coalesce(u.display_name,'')),lower(?))>0 OR instr(lower(u.email),lower(?))>0)");args.push(q.trim(),q.trim());}
  const result=await paged(db,"u.id,u.display_name,u.email,u.role,u.status,"+mapped,"FROM users u WHERE "+where.join(" AND "),args,"ORDER BY coalesce(u.display_name,u.email) COLLATE NOCASE,u.id",Number(pageRaw));
  const select=(key,options,value)=>'<select name="'+key+'">'+Object.entries({all:"All",...options}).map(([k,v])=>'<option value="'+k+'"'+(k===value?' selected':'')+'>'+v+'</option>').join("")+'</select>';
  const filters='<form class="client-edit" method="post" action="'+BASE+'/search"><label>Search name or email<input name="q" maxlength="100" value="'+esc(q)+'"></label><label>Role'+select("role",roles,role)+'</label><label>Status'+select("status",statuses,status)+'</label><button class="primary-action" type="submit">Filter staff</button><a href="'+BASE+'">Clear filters</a></form>';
  const pageButton=(n,label)=>'<button class="primary-action" type="submit" name="page" value="'+n+'">'+label+'</button>';
  const pagination='<form class="client-pagination" method="post" action="'+BASE+'/search" aria-label="Staff directory pages">'+hiddenField("q",q)+hiddenField("role",role)+hiddenField("status",status)+(result.page>1?pageButton(result.page-1,"Previous"):"")+'<span>Page '+result.page+' of '+result.pages+' · '+result.records.length+' shown</span>'+(result.page<result.pages?pageButton(result.page+1,"Next"):"")+'</form>';
  return {status:200,postForms:true,html:'<section class="panel" aria-label="Staff records"><div class="panel-head"><span class="muted">'+result.total+' '+(result.total===1?'staff member':'staff members')+'</span></div><p class="module-note">Manage existing staff profiles. <a href="/office/staff/onboarding">Staff onboarding and invitations</a>.</p>'+filters+(result.records.length?table(["Name","Email","Role","Status","Identity mapping"],result.records.map(u=>['<a href="'+esc(staffDetailHref(u.id))+'">'+esc(u.display_name??"Name not set")+'</a>',esc(u.email),esc(roles[u.role]),statusPill(statuses[u.status]),statusPill(u.mapped?"Mapped":"Incomplete")])):'<p class="empty">No staff match this filter.</p>')+pagination+'</section>'};
}
