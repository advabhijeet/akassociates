import {formatAuditIST} from "./display-time.mjs";
// Owner-only staff management section. No account provisioning or role changes.
import {staffDetailHref} from "./staff-directory.mjs";
import {assignmentFormToken} from "./assignment-mutations.mjs";
const LIMIT=25;
const esc=v=>String(v??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const staffLabel=u=>'<a href="'+esc(staffDetailHref(u.id))+'">'+esc(u.display_name??u.email)+'</a>'+(u.display_name?' · '+esc(u.email):"");
const hidden=(k,v)=>'<input type="hidden" name="'+k+'" value="'+esc(v)+'">';
const stmt=(db,sql,args)=>db.prepare(sql).bind(...args);
async function paged(db,select,base,args,order,requested){
  const total=(await stmt(db,"SELECT COUNT(*) n "+base,args).first())?.n;
  if(!Number.isSafeInteger(total)||total<0)throw Error("Assignment count unavailable");
  const pages=Math.max(1,Math.ceil(total/LIMIT)),page=Math.min(requested,pages);
  const rows=(await stmt(db,select+" "+base+" "+order+" LIMIT ? OFFSET ?",[...args,LIMIT,(page-1)*LIMIT]).all())?.results;
  if(!Array.isArray(rows))throw Error("Assignment records unavailable");
  return {total,pages,page,rows};
}
async function actionForm(raw,m,user,action){
  const token=await assignmentFormToken(raw,action,m.id,m.revision,user.id);
  return '<form class="client-edit" method="post" action="/office/matters/'+action+'">'+hidden("csrf",token)+hidden("id",m.id)+hidden("revision",m.revision)+hidden("user_id",user.id)+'<button class="'+(action==="assign"?"primary-action":"danger-action")+'" type="submit">'+(action==="assign"?"Assign associate":"Revoke access")+'</button></form>';
}
function nav(url,key,data,label){
  const link=page=>{const q=new URLSearchParams(url.searchParams);q.set(key,String(page));return "/office/matters/detail?"+q.toString();};
  return '<nav class="client-pagination" aria-label="'+label+'">'+(data.page>1?'<a rel="prev" href="'+esc(link(data.page-1))+'">Previous</a>':'')+'<span>Page '+data.page+' of '+data.pages+' · '+data.rows.length+' shown</span>'+(data.page<data.pages?'<a rel="next" href="'+esc(link(data.page+1))+'">Next</a>':'')+'</nav>';
}
function table(headings,records){
  return '<div class="table-wrap"><table><thead><tr>'+headings.map(h=>'<th scope="col">'+h+'</th>').join("")+'</tr></thead><tbody>'+records.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';
}
export async function ownerAssignmentSection(db,p,raw,m,url,pages,section="all"){
  if(p?.role!=="owner"||p.status!=="active"||!p.userId)throw Error("Owner required");
  if(!["all","assignments","history"].includes(section))throw Error("Unknown assignment section");
  let assignmentHtml="";
  if(section!=="history"){
  const linked=await paged(db,"SELECT u.id,u.display_name,u.email,u.role,u.status,EXISTS (SELECT 1 FROM staff_access_identities a WHERE a.user_id=u.id) AS mapped","FROM matter_assignments ma JOIN users u ON u.id=ma.user_id WHERE ma.matter_id=?",[m.id],"ORDER BY coalesce(u.display_name,u.email) COLLATE NOCASE,u.id",pages.assigned);
  const effective=linked.rows.length?table(["Staff account","Role","Account status","Eligibility","Action"],await Promise.all(linked.rows.map(async u=>[staffLabel(u),esc(u.role),esc(u.status),u.role==="associate"&&u.status==="active"&&u.mapped?(m.status==="active"?"Eligible":m.status==="closed"?"Read-only historical access":"Matter archived"):"Not eligible",await actionForm(raw,m,u,"revoke")]))):'<p class="empty">No staff assignments recorded.</p>';
  let candidates='<p class="module-note">New assignments require an active matter.</p>';
  if(m.status==="active"){
    const eligible=await paged(db,"SELECT u.id,u.display_name,u.email","FROM users u JOIN staff_access_identities a ON a.user_id=u.id WHERE u.role='associate' AND u.status='active' AND NOT EXISTS (SELECT 1 FROM matter_assignments ma WHERE ma.matter_id=? AND ma.user_id=u.id)",[m.id],"ORDER BY coalesce(u.display_name,u.email) COLLATE NOCASE,u.id",pages.eligible);
    candidates=(eligible.rows.length?table(["Eligible associate","Action"],await Promise.all(eligible.rows.map(async u=>[staffLabel(u),await actionForm(raw,m,u,"assign")]))):'<p class="empty">No eligible unassigned associates. Provisioning staff accounts is a separate operation.</p>')+nav(url,"eligible_page",eligible,"Eligible associate pages");
  }
  assignmentHtml='<section class="panel"><div class="panel-head"><h2>Assigned staff</h2><span class="muted">'+linked.total+' linked</span></div><p class="module-note">Revocation removes the effective assignment, not its history. Archived matters are not visible in associate directories. Assigned closed matters remain read-only. Account eligibility also depends on a valid session and staff Access.</p>'+effective+nav(url,"assigned_page",linked,"Assigned staff pages")+'<h3>Assign an associate</h3>'+candidates+'</section>';
  }
  if(section==="assignments")return assignmentHtml;
  const history=await paged(db,"SELECT h.action,a.created_at,target.email AS target_email,actor.email AS actor_email","FROM matter_assignment_history h JOIN audit_events a ON a.id=h.audit_id JOIN users target ON target.id=h.user_id JOIN users actor ON actor.id=a.actor_id WHERE h.matter_id=?",[m.id],"ORDER BY a.created_at DESC,h.audit_id DESC",pages.history);
  const timeline=history.rows.length?table(["Event","Staff account (current email)","Owner account (current email)","Recorded (IST)"],history.rows.map(h=>[h.action==="assign"?"Assigned":"Revoked",esc(h.target_email),esc(h.actor_email),esc(formatAuditIST(h.created_at))])):'<p class="empty">No recorded assignment changes. Pre-existing assignments have no backdated history.</p>';
  return assignmentHtml+'<section class="panel"><h2>Assignment history</h2>'+timeline+nav(url,"history_page",history,"Assignment history pages")+'</section>';
}
