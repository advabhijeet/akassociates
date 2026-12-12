import {hearingRecords} from "./hearing-ui.mjs";
import {summaryCards} from "./workspace-summary.mjs";
import {statusPill} from "./office-ui.mjs";
import {formatAuditIST} from "./display-time.mjs";
// P03D.7: enhanced scoped hearing views and lifecycle controls.
import {associateMatterScope} from "./associate-scope.mjs";
import {draftSection} from "./draft-directory.mjs";
import {ownerPublicationSection} from "./publication-directory.mjs";
import {todayIST} from "./hearing-mutations.mjs";
import {workflowFormToken,WORKFLOW_FIELDS} from "./hearing-workflow.mjs";
import {validId,validPage,hiddenField} from "./private-read.mjs";
const BASE="/office/hearings",LIMIT=25;
export const HEARING_DETAIL=BASE+"/detail",HEARING_NEW=BASE+"/new";
const esc=v=>String(v??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const stmt=(db,sql,args)=>db.prepare(sql).bind(...args);
const href=(path,params={})=>path+(Object.keys(params).length?"?"+new URLSearchParams(params).toString():"");
export const hearingDetailHref=id=>href(HEARING_DETAIL,{id});
const matterHref=id=>href("/office/matters/detail",{id});
const filters=Object.freeze({today:"Today",week:"Next 7 days",upcoming:"All upcoming",overdue:"Overdue",completed:"Completed",cancelled:"Cancelled",all:"All hearings"});
const labels={scheduled:"Scheduled",completed:"Completed",cancelled:"Cancelled"};
const invalid=()=>({status:400,html:'<section class="panel"><h2>Invalid hearing request</h2><a href="'+BASE+'">Return to hearings</a></section>'});
const missing=()=>({status:404,html:'<section class="panel"><h2>Hearing or matter not found</h2><a href="'+BASE+'">Return to hearings</a></section>'});
const allowed=(url,keys)=>[...url.searchParams.keys()].every(k=>keys.includes(k)&&url.searchParams.getAll(k).length===1);
const readPage=(url,key="page")=>{const v=url.searchParams.get(key)??"1";return validPage(v)?Number(v):null;};
const scope=p=>p.role==="associate"?" AND "+associateMatterScope:"";
const scopeArgs=p=>p.role==="associate"?[p.userId]:[];
async function paged(db,select,base,args,order,requested){
  const total=(await stmt(db,"SELECT COUNT(*) n "+base,args).first())?.n;
  if(!Number.isSafeInteger(total)||total<0)throw Error("Hearing count unavailable");
  const pages=Math.max(1,Math.ceil(total/LIMIT)),page=Math.min(requested,pages);
  const records=(await stmt(db,select+" "+base+" "+order+" LIMIT ? OFFSET ?",[...args,LIMIT,(page-1)*LIMIT]).all())?.results;
  if(!Array.isArray(records))throw Error("Hearing records unavailable");
  return {total,pages,page,records};
}
function nav(data,link,label){
  return '<nav class="client-pagination" aria-label="'+label+'">'+(data.page>1?'<a rel="prev" href="'+esc(link(data.page-1))+'">Previous</a>':'')+'<span>Page '+data.page+' of '+data.pages+' · '+data.records.length+' shown</span>'+(data.page<data.pages?'<a rel="next" href="'+esc(link(data.page+1))+'">Next</a>':'')+'</nav>';
}
function table(headers,records){
  return '<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+h+'</th>').join("")+'</tr></thead><tbody>'+records.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';
}
const textarea=(name,value,max,label,required=false)=>'<label>'+label+'<textarea name="'+name+'" maxlength="'+max+'" rows="5"'+(required?' required':'')+'>'+esc(value??"")+'</textarea></label>';
const fieldLabels={hearing_date:"Hearing date (IST)",status:"Status",disposition:"Disposition",purpose:"Purpose",hearing_time:"Time (IST)",courtroom:"Courtroom",bench:"Bench",listing_type:"Listing type",shared_notes:"Shared internal notes",internal_notes:"Owner-confidential notes",outcome:"Hearing outcome",cancellation_reason:"Cancellation reason"};
const input=(key,value,type="text")=>'<label>'+fieldLabels[key]+'<input name="'+key+'" type="'+type+'"'+(type==="date"?' min="1900-01-01" max="2099-12-31" required':type==="time"?' step="60"':' maxlength="'+WORKFLOW_FIELDS[key]+'"')+' value="'+esc(value??"")+'"></label>';
async function form(raw,action,record,owner,{independentV2=false}={}){
  const token=await workflowFormToken(raw,action,record.id,record.revision);
  const fields=hiddenField("csrf",token)+hiddenField("id",record.id)+hiddenField("revision",record.revision);
  const metadata=["schedule","revise","correct"].includes(action),finish=["record-outcome","adjourn"].includes(action);
  let inputs=metadata?input("hearing_date",record.hearing_date??todayIST(),"date")+input("hearing_time",record.hearing_time,"time")+["purpose","courtroom","bench","listing_type"].map(k=>input(k,record[k])).join(""):"";
  if(metadata||finish)inputs+=textarea("shared_notes",record.shared_notes,WORKFLOW_FIELDS.shared_notes,"Shared internal notes (assigned advocates)")+(owner?textarea("internal_notes",record.internal_notes,WORKFLOW_FIELDS.internal_notes,"Owner-confidential notes"):"");
  if(finish||action==="correct")inputs+=textarea("outcome",record.outcome,WORKFLOW_FIELDS.outcome,"Hearing outcome",record.status==="completed"||finish);
  if(action==="cancel"||action==="correct")inputs+=textarea("cancellation_reason",action==="correct"?record.cancellation_reason:"",WORKFLOW_FIELDS.cancellation_reason,"Cancellation reason",action==="cancel"||record.status==="cancelled");
  if(action==="correct")inputs+=textarea("reason","",500,"Correction reason (required)",true);
  if(action==="schedule"&&independentV2)inputs+=textarea("distinct_reason","",500,"Distinct-listing reason (required if a matching scheduled listing exists)");
  const label={schedule:"Schedule hearing",revise:"Save changes / reschedule","record-outcome":"Record as heard",adjourn:"Record adjournment",cancel:"Cancel hearing",correct:"Save correction"}[action];
  return '<form class="client-edit" method="post" action="'+BASE+'/workflow/'+action+'">'+fields+inputs+'<button class="'+(action==="cancel"?"danger-action":"primary-action")+'" type="submit">'+label+'</button></form>';
}
const revisionTable=(before,after)=>table(["Field","Previous","Resulting"],Object.keys(fieldLabels).map(k=>[fieldLabels[k],'<div class="hearing-text">'+esc(before?.[k])+'</div>','<div class="hearing-text">'+esc(after?.[k])+'</div>']));
export function matterHearingLinks(p,matterId,status){
  return '<section class="panel"><h2>Hearings</h2><p><a href="'+esc(href(BASE,{matter_id:matterId,status:"all"}))+'">View hearing schedule and history</a></p>'+(["owner","associate"].includes(p.role)&&status==="active"?'<p><a class="primary-action" href="'+esc(href(HEARING_NEW,{matter_id:matterId}))+'">Schedule hearing</a></p>':"")+'</section>';
}
export async function hearingView(db,p,url,raw,{independentV2=false}={}){
  if(!["owner","associate"].includes(p?.role)||p.status!=="active"||!p.userId)throw Error("Legal staff required");
  const owner=p.role==="owner",restriction=scope(p),args=scopeArgs(p);
  if(url.pathname===HEARING_NEW){
    const id=url.searchParams.get("matter_id");
    if(!allowed(url,["matter_id"])||!validId(id))return invalid();
    const m=await stmt(db,"SELECT m.id,m.matter_code,m.title,m.revision FROM matters m WHERE m.id=? AND m.status='active'"+restriction,[id,...args]).first();
    if(!m)return missing();
    return {status:200,postForms:true,html:'<section class="panel"><div class="panel-head"><h2>Schedule hearing</h2><a href="'+esc(matterHref(m.id))+'">Return to matter</a></div><p>'+esc(m.matter_code)+' · '+esc(m.title)+'</p><p class="module-note">Past dates are permitted for historical records. Shared notes are visible to assigned advocates. Confidential notes are Owner-only. No automatic client publication.</p>'+await form(raw,"schedule",m,owner,{independentV2})+'</section>'};
  }
  if(url.pathname===HEARING_DETAIL){
    const id=url.searchParams.get("id"),requested=readPage(url,"history_page"),publicationPage=readPage(url,"publication_page");
    if(!allowed(url,owner?["id","history_page","publication_page"]:["id"])||!validId(id)||requested===null||publicationPage===null)return invalid();
    const columns="h.id,h.matter_id,h.hearing_date,h.purpose,h.status,h.revision,h.hearing_time,h.courtroom,h.bench,h.listing_type,h.shared_notes,h.outcome,h.disposition,h.published_at,h.published_by,m.matter_code,m.title,m.status AS matter_status"+(owner?",h.internal_notes,h.cancellation_reason,h.client_summary":"");
    const h=await stmt(db,"SELECT "+columns+" FROM hearings h JOIN matters m ON m.id=h.matter_id WHERE h.id=?"+restriction,[id,...args]).first();
    if(!h)return missing();
    const fields=[["Matter",h.matter_code+" · "+h.title],["Hearing date (IST)",h.hearing_date],["Purpose",h.purpose],["Status",labels[h.status]],["Disposition",h.disposition],["Time (IST)",h.hearing_time],["Courtroom",h.courtroom],["Bench",h.bench],["Listing type",h.listing_type],["Shared internal notes",h.shared_notes],["Hearing outcome",h.outcome]];
    if(owner)fields.push(["Owner-confidential notes",h.internal_notes],["Cancellation reason",h.cancellation_reason],["Publication",h.published_at?"Published":"Not published"]);
    const details=fields.map(([k,v])=>'<dt>'+k+'</dt><dd class="hearing-text">'+esc(v)+'</dd>').join("");
    let extra="",publicationForms=false,workflowForms=false;
    const editable=h.matter_status==="active";
    if(editable&&h.status==="scheduled"){
      workflowForms=true;
      extra='<section class="panel"><h2>Edit or reschedule hearing</h2>'+await form(raw,"revise",h,owner)+'</section>';
      if(h.hearing_date<=todayIST())extra+='<section class="panel"><h2>Record hearing outcome</h2>'+await form(raw,"record-outcome",h,owner)+'</section><section class="panel"><h2>Record adjournment</h2>'+await form(raw,"adjourn",h,owner)+'</section>';
      else extra+='<section class="panel"><p class="module-note">Outcome recording is available on or after the hearing date (IST).</p></section>';
      extra+='<section class="panel"><h2>Cancel hearing</h2>'+await form(raw,"cancel",h,owner)+'</section>';
    }else if(editable&&owner&&["completed","cancelled"].includes(h.status)){
      workflowForms=true;
      extra='<section class="panel"><h2>Correct historical hearing</h2><p class="module-note">Status and disposition are preserved. A correction reason and full revision history are required.</p>'+await form(raw,"correct",h,owner)+'</section>';
    }else extra='<section class="panel"><p class="module-note">This hearing is locked against lifecycle edits.</p></section>';
    if(editable&&h.published_at&&(h.status==="scheduled"||owner))extra='<section class="panel"><p class="module-note">Saving a hearing revision will withdraw the currently published update. Fresh Owner approval is required before clients can see a replacement.</p></section>'+extra;
    if(h.matter_status==="active"&&h.status==="completed"){
      const nextMatter=await stmt(db,"SELECT m.id,m.revision FROM matters m WHERE m.id=? AND m.status='active'"+restriction,[h.matter_id,...args]).first();
      if(!nextMatter)return missing();
      // Fresh schedule token against the parent matter; no confidential
      // historical notes or outcomes are copied into the next record.
      workflowForms=true;
      extra+='<section class="panel"><h2>Schedule next hearing</h2><p class="module-note">Record the next date below as a separate hearing. Review the date before saving; the previous hearing is retained.</p>'+await form(raw,"schedule",{...nextMatter,hearing_date:""},owner)+'</section>';
    }
    if(owner){
      const history=await paged(db,"SELECT a.action,a.created_at,h.previous_date,h.previous_status,h.resulting_date,h.resulting_status","FROM hearing_history h JOIN audit_events a ON a.id=h.audit_id WHERE h.hearing_id=?",[id],"ORDER BY a.created_at DESC,h.audit_id DESC",requested);
      extra+='<section class="panel"><h2>Hearing history</h2>'+(history.records.length?table(["Action","Previous date","New date","Previous status","New status","Recorded (IST)"],history.records.map(x=>[esc(x.action),esc(x.previous_date),esc(x.resulting_date),esc(labels[x.previous_status]),esc(labels[x.resulting_status]),esc(formatAuditIST(x.created_at))])):'<p class="empty">No recorded changes. Legacy hearings have no backdated history.</p>')+nav(history,page=>href(HEARING_DETAIL,{id,history_page:String(page)}),"Hearing history pages")+'</section>';
      const revisions=await paged(db,"SELECT r.previous_snapshot,r.resulting_snapshot,r.actor_email,r.actor_name,r.reason,a.action,a.created_at","FROM hearing_revision_history r JOIN audit_events a ON a.id=r.audit_id WHERE r.hearing_id=?",[id],"ORDER BY a.created_at DESC,r.audit_id DESC",requested);
      extra+='<section class="panel"><h2>Confidential revision history</h2><p class="module-note">Owner only. Older events may have date/status history only.</p>'+(revisions.records.length?revisions.records.map(x=>'<article><h3>'+esc(x.action)+' · '+esc(x.actor_name??x.actor_email)+' · '+esc(formatAuditIST(x.created_at))+' IST</h3><p>'+esc(x.reason)+'</p>'+revisionTable(x.previous_snapshot?JSON.parse(x.previous_snapshot):null,JSON.parse(x.resulting_snapshot))+'</article>').join(""):'<p class="empty">No enhanced revision snapshots recorded.</p>')+nav(revisions,page=>href(HEARING_DETAIL,{id,history_page:String(page)}),"Revision history pages")+'</section>';
      const publication=await ownerPublicationSection(db,p,raw,h,url,publicationPage);extra+=publication.html;publicationForms=publication.postForms;
    }
    const draft=await draftSection(db,p,raw,h);extra+=draft.html;
    return {status:200,postForms:workflowForms||publicationForms||draft.postForms,html:'<section class="panel"><div class="panel-head"><h2>Hearing details</h2><a href="'+esc(matterHref(h.matter_id))+'">Return to matter</a></div><dl class="detail">'+details+'</dl></section>'+extra};
  }
  const status=url.searchParams.get("status")??"week",matterId=url.searchParams.get("matter_id"),requested=readPage(url);
  if(url.pathname!==BASE||!allowed(url,["status","matter_id","page"])||!Object.hasOwn(filters,status)||requested===null||(matterId!==null&&!validId(matterId)))return invalid();
  let matter=null;
  if(matterId!==null){
    matter=await stmt(db,"SELECT m.id,m.title,m.matter_code,m.status FROM matters m WHERE m.id=?"+restriction,[matterId,...args]).first();
    if(!matter)return missing();
  }
  const where=["1=1"],params=[];
  if(matterId!==null){where.push("m.id=?");params.push(matterId);}
  const today=todayIST(),end=new Date(today+"T00:00:00Z");
  end.setUTCDate(end.getUTCDate()+7);
  const weekEnd=end.toISOString().slice(0,10);
  const summaryWhere=where.join(" AND ")+restriction;
  const counts=await stmt(db,"SELECT COUNT(CASE WHEN h.hearing_date=? THEN 1 END) AS today,COUNT(CASE WHEN h.hearing_date>=? AND h.hearing_date<? THEN 1 END) AS week,COUNT(CASE WHEN h.hearing_date<? THEN 1 END) AS overdue,COUNT(CASE WHEN h.hearing_date>=? THEN 1 END) AS upcoming FROM hearings h JOIN matters m ON m.id=h.matter_id WHERE m.status='active' AND h.status='scheduled' AND "+summaryWhere,[today,today,weekEnd,today,today,...params,...args]).first();
  if(!counts||!["today","week","overdue","upcoming"].every(k=>Number.isSafeInteger(counts[k])&&counts[k]>=0))throw Error("Hearing summary unavailable");
  if(["today","week","upcoming","overdue"].includes(status)){
    where.push("m.status='active'","h.status='scheduled'");
    where.push("h.hearing_date"+(status==="today"?"=?":status==="overdue"?"<?":">=?"));params.push(today);
    if(status==="week"){where.push("h.hearing_date<?");params.push(weekEnd);}
  }else if(status!=="all"){where.push("h.status=?");params.push(status);}
  const result=await paged(db,"SELECT h.id,h.hearing_date,h.hearing_time,h.purpose,h.status,h.disposition,h.courtroom,h.bench,m.matter_code,m.title,m.case_number,m.forum","FROM hearings h JOIN matters m ON m.id=h.matter_id WHERE "+where.join(" AND ")+restriction,[...params,...args],"ORDER BY h.hearing_date "+(["completed","cancelled","all","overdue"].includes(status)?"DESC":"ASC")+",CASE WHEN h.hearing_time IS NULL OR h.hearing_time='' THEN 1 ELSE 0 END,h.hearing_time ASC,h.id",requested);
  if(matterId!==null&&!await stmt(db,"SELECT 1 AS ok FROM matters m WHERE m.id=?"+restriction,[matterId,...args]).first())return missing();
  const link=(s,page=1)=>href(BASE,{...(matterId!==null?{matter_id:matterId}:{}),status:s,...(page>1?{page:String(page)}:{})});
  const controls='<nav class="record-tabs hearing-filters" aria-label="Hearing status filters">'+Object.entries(filters).map(([k,v])=>'<a href="'+esc(link(k))+'"'+(k===status?' aria-current="page"':'')+'>'+v+'</a>').join("")+'</nav>';
  const head=summaryCards([["Today",counts.today,link("today")],["Next 7 days",counts.week,link("week")],["Overdue",counts.overdue,link("overdue")],["Upcoming",counts.upcoming,link("upcoming")]])+'<section class="panel"><div class="panel-head"><h2>'+esc(matter?matter.matter_code+" · "+matter.title:"Hearing directory")+'</h2><span class="muted">'+result.total+' '+(result.total===1?'hearing':'hearings')+'</span></div>';
  const actions=matter?'<p><a href="'+esc(matterHref(matter.id))+'">Return to matter</a> · <a href="'+BASE+'">All matters</a></p>'+(matter.status==="active"?'<p><a class="primary-action" href="'+esc(href(HEARING_NEW,{matter_id:matter.id}))+'">Schedule hearing</a></p>':""):'<p class="module-note">To schedule a hearing, open an active matter from <a href="/office/matters">Cases &amp; matters</a>.</p>';
  return {status:200,html:head+actions+'<p class="module-note">Today, upcoming and overdue counts include scheduled hearings on active matters only. Next 7 days includes today. Overdue means a past scheduled date, not a recorded court outcome.</p>'+controls+hearingRecords(result.records)+nav(result,page=>link(status,page),"Hearing directory pages")+'</section>'};
}
