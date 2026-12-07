// P03D.8: explicit draft preparation and approval. Never copy internal text.
import {draftFormToken,draftRevision} from "./client-draft-mutations.mjs";
import {approvalFormToken} from "./draft-approval.mjs";
import {hiddenField} from "./private-read.mjs";
import {associateMatterScope} from "./associate-scope.mjs";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const stmt=(db,sql,args)=>db.prepare(sql).bind(...args);
const input=(k,label,max,v,required=false)=>'<label>'+label+'<input type="text" name="'+k+'" maxlength="'+max+'" value="'+esc(v)+'"'+(required?' required':'')+'></label>';
export async function draftSection(db,p,raw,h){
  const owner=p.role==="owner";
  const scope=owner?"":" AND "+associateMatterScope;
  const args=owner?[]:[p.userId];
  const row=await stmt(db,"SELECT h.revision hr,h.hearing_date,h.hearing_time,h.status,h.disposition,h.published_at,h.published_by,m.revision mr,m.status matter_status,v.audit_id dr,v.hearing_revision,v.matter_revision,v.summary,v.case_title,v.case_number,v.forum,v.actor_name,v.actor_email FROM hearings h JOIN matters m ON m.id=h.matter_id LEFT JOIN hearing_client_drafts d ON d.hearing_id=h.id LEFT JOIN hearing_client_draft_versions v ON v.audit_id=d.version_id AND v.hearing_id=h.id WHERE h.id=?"+scope,[h.id,...args]).first();
  if(!row)return {html:"",postForms:false};
  const revision=draftRevision(row.hr,row.mr,row.dr);
  const current=!!row.dr&&row.hearing_revision===row.hr&&row.matter_revision===row.mr;
  let html='<section class="panel"><h2>Client-facing draft</h2><p class="module-note">Internal draft only. Enter client-safe case context explicitly; never copy confidential notes into the update.</p>';
  if(row.dr)html+='<p>Prepared by '+esc(row.actor_name??row.actor_email)+' · '+(current?"Current draft":"Review required — hearing or matter revision changed")+'</p>';
  if(row.matter_status!=="active")return {html:html+(row.dr?'<p>'+esc(row.case_title)+'</p><p class="hearing-text">'+esc(row.summary)+'</p>':'<p>No draft recorded.</p>')+'<p>Closed or archived matter: draft editing unavailable.</p></section>',postForms:false};
  const fields=hiddenField("id",h.id)+hiddenField("revision",revision);
  html+='<form class="client-edit" method="post" action="/office/hearings/save-draft">'+fields+hiddenField("csrf",await draftFormToken(raw,"save-draft",h.id,revision))+input("case_title","Client-facing case title",200,row.case_title,true)+input("case_number","Client-facing case number",120,row.case_number)+input("forum","Client-facing court / forum",200,row.forum)+'<label>Client-facing summary (required)<textarea name="summary" maxlength="4000" rows="7" required>'+esc(row.summary)+'</textarea></label><button class="primary-action" type="submit">Save draft</button></form></section>';
  if(owner&&current&&!row.published_at&&!row.published_by){
    const clients=(await stmt(db,"SELECT c.id,c.client_code,c.display_name FROM matter_clients mc JOIN clients c ON c.id=mc.client_id WHERE mc.matter_id=? AND c.status='active' ORDER BY c.display_name COLLATE NOCASE,c.id LIMIT 11",[h.matter_id]).all())?.results;
    if(!Array.isArray(clients))throw Error("Approval audience unavailable");
    html+='<section class="panel"><h2>Review and approve saved draft</h2><p class="module-note">This is the exact version that will be published. Save a revised draft first if changes are needed.</p><dl class="detail"><dt>Case title</dt><dd>'+esc(row.case_title)+'</dd><dt>Case number</dt><dd>'+esc(row.case_number)+'</dd><dt>Court / forum</dt><dd>'+esc(row.forum)+'</dd><dt>Hearing date and time (IST)</dt><dd>'+esc(row.hearing_date)+' '+esc(row.hearing_time)+'</dd><dt>Status</dt><dd>'+esc(row.status)+'</dd><dt>Summary</dt><dd class="hearing-text">'+esc(row.summary)+'</dd></dl>';
    if(clients.length&&clients.length<=10)html+='<form class="client-edit" method="post" action="/office/hearings/approve-draft">'+fields+hiddenField("csrf",await approvalFormToken(raw,"approve-draft",h.id,revision))+'<fieldset class="matter-picker"><legend>Approve specific client accounts</legend><div class="matter-options">'+clients.map(c=>'<label class="matter-option"><input type="checkbox" name="client_id" value="'+esc(c.id)+'"><span>'+esc(c.client_code)+' · '+esc(c.display_name)+'</span></label>').join("")+'</div></fieldset><label class="matter-option"><input type="checkbox" name="approve" value="yes" required><span>I approve this exact saved draft, date, time, status and selected audience for disclosure.</span></label><button class="primary-action" type="submit">Approve and publish</button></form>';
    else html+='<p>No eligible audience, or more than ten linked clients; review associations.</p>';
    html+='</section>';
  }
  return {html,postForms:true};
}
