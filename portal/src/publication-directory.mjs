// Owner-only publication controls and historical versions.
import {publicationFormToken} from "./publication-mutations.mjs";
import {hiddenField} from "./private-read.mjs";
const LIMIT=25;
const esc=v=>String(v??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const stmt=(db,sql,args)=>db.prepare(sql).bind(...args);
async function rows(db,sql,args){
  const result=await stmt(db,sql,args).all();
  if(!Array.isArray(result?.results))throw Error("Publication records unavailable");
  return result.results;
}
async function formFields(raw,action,h){
  return hiddenField("csrf",await publicationFormToken(raw,action,h.id,h.revision))+hiddenField("id",h.id)+hiddenField("revision",h.revision);
}
const audienceList=clients=>clients.length?'<ul>'+clients.map(c=>'<li>'+esc(c.client_code)+' · '+esc(c.display_name)+(c.status==="archived"?' (Archived)':'')+'</li>').join("")+'</ul>':'<p class="empty">No approved audience recorded.</p>';
export async function ownerPublicationSection(db,p,raw,h,url,requested){
  if(p?.role!=="owner"||p.status!=="active"||!p.userId)throw Error("Owner required");
  const published=!!h.published_at&&!!h.published_by;
  const current=published?await stmt(db,"SELECT audit_id,summary,hearing_date,hearing_status FROM hearing_publications WHERE audit_id=? AND hearing_id=?",[h.revision,h.id]).first():null;
  let forms=false,body='<section class="panel"><h2>Client publication</h2>';
  if(published){
    if(current){
      const clients=await rows(db,"SELECT c.client_code,c.display_name,c.status FROM hearing_publication_clients pc JOIN clients c ON c.id=pc.client_id WHERE pc.publication_id=? ORDER BY c.display_name COLLATE NOCASE,c.id",[current.audit_id]);
      body+='<p>Published (UTC): '+esc(h.published_at)+'</p><dl class="detail"><dt>Approved hearing date</dt><dd>'+esc(current.hearing_date)+'</dd><dt>Approved status</dt><dd>'+esc(current.hearing_status)+'</dd><dt>Approved summary</dt><dd class="hearing-text">'+esc(current.summary)+'</dd></dl><h3>Approved client accounts</h3>'+audienceList(clients);
      if(h.matter_status!=="active")body+='<p class="module-note">Inactive matter: client access is currently hidden. Reopening restores still-published updates.</p>';
    }else body+='<p class="module-note">Legacy publication has no reviewed audience and is not visible to clients. Withdraw and review before publishing again.</p><p class="hearing-text">'+esc(h.client_summary)+'</p>';
    forms=true;
    body+='<form class="client-edit" method="post" action="/office/hearings/withdraw">'+await formFields(raw,"withdraw",h)+'<label>Withdrawal reason (required)<textarea name="reason" maxlength="500" rows="3" required></textarea></label><button class="danger-action" type="submit">Withdraw client update</button></form><p class="module-note">Withdrawal removes subsequent client access. Previously viewed copies cannot be recalled.</p>';
  }else if(h.matter_status==="active"){
    const clients=await rows(db,"SELECT c.id,c.client_code,c.display_name FROM matter_clients mc JOIN clients c ON c.id=mc.client_id WHERE mc.matter_id=? AND c.status='active' ORDER BY c.display_name COLLATE NOCASE,c.id LIMIT 11",[h.matter_id]);
    if(clients.length>10)body+='<p class="module-note">More than ten eligible linked clients; review associations before publication.</p>';
    else if(!clients.length)body+='<p class="empty">No active linked client accounts are eligible.</p>';
    else{
      forms=true;
      body+='<p class="module-note">Write a separate client-safe summary. The date and status below will also be shared. Internal purpose, notes and cancellation reasons are not included.</p><p>'+esc(h.hearing_date)+' · '+esc(h.status)+'</p><form class="client-edit" method="post" action="/office/hearings/publish">'+await formFields(raw,"publish",h)+'<label>Client-facing summary (required)<textarea name="summary" maxlength="2000" rows="6" required></textarea></label><fieldset class="matter-picker"><legend>Approve specific client accounts</legend><p class="module-note">Active representatives of the selected accounts may view this update.</p><div class="matter-options">'+clients.map(c=>'<label class="matter-option"><input type="checkbox" name="client_id" value="'+esc(c.id)+'"><span>'+esc(c.client_code)+' · '+esc(c.display_name)+'</span></label>').join("")+'</div></fieldset><label class="matter-option"><input type="checkbox" name="approve" value="yes" required><span>I have reviewed the summary, hearing date, status and selected audience and approve disclosure.</span></label><button class="primary-action" type="submit">Publish hearing update</button></form>';
    }
  }else body+='<p class="module-note">New publication requires an active matter.</p>';
  body+='</section>';
  const total=(await stmt(db,"SELECT (SELECT COUNT(*) FROM hearing_publications WHERE hearing_id=?)+(SELECT COUNT(*) FROM hearing_publication_withdrawals WHERE hearing_id=?) AS n",[h.id,h.id]).first())?.n;
  if(!Number.isSafeInteger(total)||total<0)throw Error("Publication history unavailable");
  const pages=Math.max(1,Math.ceil(total/LIMIT)),page=Math.min(requested,pages);
  const history=await rows(db,"SELECT audit_id,action,created_at,summary,hearing_date,hearing_status,reason,publication_id FROM (SELECT pub.audit_id,'Published' AS action,a.created_at,pub.summary,pub.hearing_date,pub.hearing_status,NULL AS reason,pub.audit_id AS publication_id FROM hearing_publications pub JOIN audit_events a ON a.id=pub.audit_id WHERE pub.hearing_id=? UNION ALL SELECT w.audit_id,'Withdrawn',a.created_at,NULL,NULL,NULL,w.reason,w.publication_id FROM hearing_publication_withdrawals w JOIN audit_events a ON a.id=w.audit_id WHERE w.hearing_id=?) ORDER BY created_at DESC,audit_id DESC LIMIT ? OFFSET ?",[h.id,h.id,LIMIT,(page-1)*LIMIT]);
  const ids=[...new Set(history.filter(x=>x.action==="Published").map(x=>x.audit_id))];
  const audience=ids.length?await rows(db,"SELECT pc.publication_id,c.client_code,c.display_name,c.status FROM hearing_publication_clients pc JOIN clients c ON c.id=pc.client_id WHERE pc.publication_id IN ("+ids.map(()=>"?").join(",")+") ORDER BY c.display_name COLLATE NOCASE,c.id",ids):[];
  const link=n=>{const q=new URLSearchParams(url.searchParams);q.set("publication_page",String(n));return "/office/hearings/detail?"+q.toString();};
  body+='<section class="panel"><h2>Publication history</h2><p class="module-note">Historical versions are retained internally. Client names shown are current account labels.</p>'+(history.length?history.map(x=>'<article><h3>'+esc(x.action)+' · '+esc(x.created_at)+' UTC</h3>'+(x.action==="Published"?'<p>'+esc(x.hearing_date)+' · '+esc(x.hearing_status)+'</p><p class="hearing-text">'+esc(x.summary)+'</p>'+audienceList(audience.filter(c=>c.publication_id===x.audit_id)):'<p class="hearing-text">'+esc(x.reason)+'</p>'+(x.publication_id?'<p class="module-note">Prior approved version retained.</p>':'<p class="module-note">Legacy publication withdrawal.</p>'))+'</article>').join(""):'<p class="empty">No recorded publication changes.</p>')+'<nav class="client-pagination" aria-label="Publication history pages">'+(page>1?'<a rel="prev" href="'+esc(link(page-1))+'">Previous</a>':'')+'<span>Page '+page+' of '+pages+'</span>'+(page<pages?'<a rel="next" href="'+esc(link(page+1))+'">Next</a>':'')+'</nav></section>';
  return {html:body,postForms:forms};
}
