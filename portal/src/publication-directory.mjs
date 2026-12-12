import {formatAuditIST} from "./display-time.mjs";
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
export async function ownerPublicationSection(db,p,raw,h,url,requested,{section="all"}={}){
  if(p?.role!=="owner"||p.status!=="active"||!p.userId)throw Error("Owner required");
  if(!["all","controls","history"].includes(section))throw Error("Invalid publication section");
  let forms=false,body="";
  if(section!=="history"){
  const published=!!h.published_at&&!!h.published_by;
  const current=published?await stmt(db,"SELECT audit_id,summary,hearing_date,hearing_status,case_title,case_number,forum,hearing_time FROM hearing_publications WHERE audit_id=? AND hearing_id=?",[h.revision,h.id]).first():null;
  body='<section class="panel"><h2>Client publication</h2>';
  if(published){
    if(current){
      const clients=await rows(db,"SELECT c.client_code,c.display_name,c.status FROM hearing_publication_clients pc JOIN clients c ON c.id=pc.client_id WHERE pc.publication_id=? ORDER BY c.display_name COLLATE NOCASE,c.id",[current.audit_id]);
      body+='<p>Published (IST): '+esc(formatAuditIST(h.published_at))+'</p><dl class="detail"><dt>Approved case title</dt><dd>'+esc(current.case_title)+'</dd><dt>Approved case number</dt><dd>'+esc(current.case_number)+'</dd><dt>Approved forum</dt><dd>'+esc(current.forum)+'</dd><dt>Approved hearing date and time (IST)</dt><dd>'+esc(current.hearing_date)+' '+esc(current.hearing_time??"")+'</dd><dt>Approved status</dt><dd>'+esc(current.hearing_status)+'</dd><dt>Approved summary</dt><dd class="hearing-text">'+esc(current.summary)+'</dd></dl><h3>Approved client accounts</h3>'+audienceList(clients);
      if(h.matter_status==="archived")body+='<p class="module-note">Archived matter: client access is hidden. Restoring to closed restores access to still-published updates.</p>';
      else if(h.matter_status==="closed")body+='<p class="module-note">Closed matter: approved updates remain available to eligible clients.</p>';
    }else body+='<p class="module-note">Legacy publication has no reviewed audience and is not visible to clients. Withdraw and review before publishing again.</p><p class="hearing-text">'+esc(h.client_summary)+'</p>';
    forms=true;
    body+='<form class="client-edit" method="post" action="/office/hearings/withdraw">'+await formFields(raw,"withdraw",h)+'<label>Withdrawal reason (required)<textarea name="reason" maxlength="500" rows="3" required></textarea></label><button class="danger-action" type="submit">Withdraw client update</button></form><p class="module-note">Withdrawal removes subsequent client access. Previously viewed copies cannot be recalled.</p>';
  }else if(h.matter_status==="active"){
    body+='<p class="module-note">Save and review a client-facing draft below before approving publication.</p>';
  }else body+='<p class="module-note">New publication requires an active matter.</p>';
  body+='</section>';
  }
  if(section==="controls")return {html:body,postForms:forms};
  const total=(await stmt(db,"SELECT (SELECT COUNT(*) FROM hearing_publications WHERE hearing_id=?)+(SELECT COUNT(*) FROM hearing_publication_withdrawals WHERE hearing_id=?) AS n",[h.id,h.id]).first())?.n;
  if(!Number.isSafeInteger(total)||total<0)throw Error("Publication history unavailable");
  const pages=Math.max(1,Math.ceil(total/LIMIT)),page=Math.min(requested,pages);
  const history=await rows(db,"SELECT audit_id,action,created_at,summary,hearing_date,hearing_status,reason,publication_id FROM (SELECT pub.audit_id,'Published' AS action,a.created_at,pub.summary,pub.hearing_date,pub.hearing_status,NULL AS reason,pub.audit_id AS publication_id FROM hearing_publications pub JOIN audit_events a ON a.id=pub.audit_id WHERE pub.hearing_id=? UNION ALL SELECT w.audit_id,CASE WHEN a.action='hearing.invalidate-publication' THEN 'Automatically withdrawn' ELSE 'Withdrawn' END,a.created_at,NULL,NULL,NULL,w.reason,w.publication_id FROM hearing_publication_withdrawals w JOIN audit_events a ON a.id=w.audit_id WHERE w.hearing_id=?) ORDER BY created_at DESC,audit_id DESC LIMIT ? OFFSET ?",[h.id,h.id,LIMIT,(page-1)*LIMIT]);
  const ids=[...new Set(history.filter(x=>x.action==="Published").map(x=>x.audit_id))];
  const audience=ids.length?await rows(db,"SELECT pc.publication_id,c.client_code,c.display_name,c.status FROM hearing_publication_clients pc JOIN clients c ON c.id=pc.client_id WHERE pc.publication_id IN ("+ids.map(()=>"?").join(",")+") ORDER BY c.display_name COLLATE NOCASE,c.id",ids):[];
  const link=n=>{const q=new URLSearchParams(url.searchParams);q.set("publication_page",String(n));return "/office/hearings/detail?"+q.toString();};
  body+='<section class="panel"><h2>Publication history</h2><p class="module-note">Historical versions are retained internally. Client names shown are current account labels.</p>'+(history.length?history.map(x=>'<article><h3>'+esc(x.action)+' · '+esc(formatAuditIST(x.created_at))+' IST</h3>'+(x.action==="Published"?'<p>'+esc(x.hearing_date)+' · '+esc(x.hearing_status)+'</p><p class="hearing-text">'+esc(x.summary)+'</p>'+audienceList(audience.filter(c=>c.publication_id===x.audit_id)):'<p class="hearing-text">'+esc(x.reason)+'</p>'+(x.publication_id?'<p class="module-note">Prior approved version retained.</p>':'<p class="module-note">Legacy publication withdrawal.</p>'))+'</article>').join(""):'<p class="empty">No recorded publication changes.</p>')+'<nav class="client-pagination" aria-label="Publication history pages">'+(page>1?'<a rel="prev" href="'+esc(link(page-1))+'">Previous</a>':'')+'<span>Page '+page+' of '+pages+'</span>'+(page<pages?'<a rel="next" href="'+esc(link(page+1))+'">Next</a>':'')+'</nav></section>';
  return {html:body,postForms:forms};
}
