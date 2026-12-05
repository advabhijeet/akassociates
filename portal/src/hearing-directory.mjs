// P03D.3: scoped hearing views, owner-only lifecycle controls.
import {ownerPublicationSection} from "./publication-directory.mjs";
import {hearingFormToken,todayIST} from "./hearing-mutations.mjs";
import {validId,validPage,hiddenField} from "./private-read.mjs";
const BASE="/office/hearings",LIMIT=25;
export const HEARING_DETAIL=BASE+"/detail",HEARING_NEW=BASE+"/new";
const esc=v=>String(v??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const stmt=(db,sql,args)=>db.prepare(sql).bind(...args);
const href=(path,params={})=>path+(Object.keys(params).length?"?"+new URLSearchParams(params).toString():"");
export const hearingDetailHref=id=>href(HEARING_DETAIL,{id});
const matterHref=id=>href("/office/matters/detail",{id});
const filters=Object.freeze({week:"Next 7 days",upcoming:"All upcoming",overdue:"Past scheduled",completed:"Completed",cancelled:"Cancelled",all:"All hearings"});
const labels={scheduled:"Scheduled",completed:"Completed",cancelled:"Cancelled"};
const invalid=()=>({status:400,html:'<section class="panel"><h2>Invalid hearing request</h2><a href="'+BASE+'">Return to hearings</a></section>'});
const missing=()=>({status:404,html:'<section class="panel"><h2>Hearing or matter not found</h2><a href="'+BASE+'">Return to hearings</a></section>'});
const allowed=(url,keys)=>[...url.searchParams.keys()].every(k=>keys.includes(k)&&url.searchParams.getAll(k).length===1);
const readPage=(url,key="page")=>{const v=url.searchParams.get(key)??"1";return validPage(v)?Number(v):null;};
const scope=p=>p.role==="associate"?" AND m.status='active' AND EXISTS (SELECT 1 FROM matter_assignments ma JOIN users u ON u.id=ma.user_id JOIN staff_access_identities sa ON sa.user_id=u.id WHERE ma.matter_id=m.id AND ma.user_id=? AND u.role='associate' AND u.status='active')":"";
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
async function form(raw,action,record){
  const token=await hearingFormToken(raw,action,record.id,record.revision);
  const fields=hiddenField("csrf",token)+hiddenField("id",record.id)+hiddenField("revision",record.revision);
  const metadata=action==="create"||action==="edit";
  const inputs=metadata?'<label>Hearing date (IST, required)<input type="date" name="hearing_date" min="1900-01-01" max="2099-12-31" value="'+esc(record.hearing_date??todayIST())+'" required></label><label>Purpose<input name="purpose" type="text" maxlength="200" value="'+esc(record.purpose??"")+'"></label>'+textarea("internal_notes",record.internal_notes,2000,"Internal notes (Owner only)"):action==="complete"?textarea("internal_notes",record.internal_notes,2000,"Internal notes / outcome (Owner only)"):textarea("cancellation_reason","",500,"Cancellation reason (required)",true);
  const label={create:"Schedule hearing",edit:"Save changes / reschedule",complete:"Mark completed",cancel:"Cancel hearing"}[action];
  return '<form class="client-edit" method="post" action="'+BASE+'/'+action+'">'+fields+inputs+'<button class="'+(action==="cancel"?"danger-action":"primary-action")+'" type="submit">'+label+'</button></form>';
}
export function matterHearingLinks(p,matterId,status){
  return '<section class="panel"><h2>Hearings</h2><p><a href="'+esc(href(BASE,{matter_id:matterId,status:"all"}))+'">View hearing schedule and history</a></p>'+(p.role==="owner"&&status==="active"?'<p><a class="primary-action" href="'+esc(href(HEARING_NEW,{matter_id:matterId}))+'">Schedule hearing</a></p>':"")+'</section>';
}
export async function hearingView(db,p,url,raw){
  if(!["owner","associate"].includes(p?.role)||p.status!=="active"||!p.userId)throw Error("Legal staff required");
  const owner=p.role==="owner",restriction=scope(p),args=scopeArgs(p);
  if(url.pathname===HEARING_NEW){
    if(!owner)return {status:403,html:'<section class="panel"><h2>Access denied</h2></section>'};
    const id=url.searchParams.get("matter_id");
    if(!allowed(url,["matter_id"])||!validId(id))return invalid();
    const m=await stmt(db,"SELECT id,matter_code,title,revision FROM matters WHERE id=? AND status='active'",[id]).first();
    if(!m)return missing();
    return {status:200,postForms:true,html:'<section class="panel"><div class="panel-head"><h2>Schedule hearing</h2><a href="'+esc(matterHref(m.id))+'">Return to matter</a></div><p>'+esc(m.matter_code)+' · '+esc(m.title)+'</p><p class="module-note">Past dates are permitted for historical records. Internal notes remain private. No automatic client publication.</p>'+await form(raw,"create",m)+'</section>'};
  }
  if(url.pathname===HEARING_DETAIL){
    const id=url.searchParams.get("id"),requested=readPage(url,"history_page"),publicationPage=readPage(url,"publication_page");
    if(!allowed(url,owner?["id","history_page","publication_page"]:["id"])||!validId(id)||requested===null||publicationPage===null)return invalid();
    const columns="h.id,h.matter_id,h.hearing_date,h.purpose,h.status,m.matter_code,m.title,m.status AS matter_status"+(owner?",h.revision,h.internal_notes,h.cancellation_reason,h.client_summary,h.published_at,h.published_by":"");
    const h=await stmt(db,"SELECT "+columns+" FROM hearings h JOIN matters m ON m.id=h.matter_id WHERE h.id=?"+restriction,[id,...args]).first();
    if(!h)return missing();
    const fields=[["Matter",h.matter_code+" · "+h.title],["Hearing date (IST)",h.hearing_date],["Purpose",h.purpose],["Status",labels[h.status]]];
    if(owner)fields.push(["Internal notes",h.internal_notes],["Cancellation reason",h.cancellation_reason],["Publication",h.published_at?"Published (locked)":"Not published"]);
    const details=fields.map(([k,v])=>'<dt>'+k+'</dt><dd class="hearing-text">'+esc(v)+'</dd>').join("");
    let extra="",publicationForms=false;
    if(owner){
      if(h.matter_status==="active"&&h.status==="scheduled"&&!h.published_at&&!h.published_by){
        extra='<section class="panel"><h2>Edit or reschedule hearing</h2>'+await form(raw,"edit",h)+'</section>';
        if(h.hearing_date<=todayIST())extra+='<section class="panel"><h2>Record hearing outcome</h2>'+await form(raw,"complete",h)+'</section>';
        else extra+='<section class="panel"><p class="module-note">Completion is available on or after the hearing date (IST).</p></section>';
        extra+='<section class="panel"><h2>Cancel hearing</h2>'+await form(raw,"cancel",h)+'</section>';
      }else extra='<section class="panel"><p class="module-note">This hearing is locked against lifecycle edits. Publication controls may still be available below.</p></section>';
      const history=await paged(db,"SELECT a.action,a.created_at,h.previous_date,h.previous_status,h.resulting_date,h.resulting_status","FROM hearing_history h JOIN audit_events a ON a.id=h.audit_id WHERE h.hearing_id=?",[id],"ORDER BY a.created_at DESC,h.audit_id DESC",requested);
      extra+='<section class="panel"><h2>Hearing history</h2>'+(history.records.length?table(["Action","Previous date","New date","Previous status","New status","Recorded (UTC)"],history.records.map(x=>[esc(x.action),esc(x.previous_date),esc(x.resulting_date),esc(labels[x.previous_status]),esc(labels[x.resulting_status]),esc(x.created_at)])):'<p class="empty">No recorded changes. Legacy hearings have no backdated history.</p>')+nav(history,page=>href(HEARING_DETAIL,{id,history_page:String(page)}),"Hearing history pages")+'</section>';
      const publication=await ownerPublicationSection(db,p,raw,h,url,publicationPage);extra+=publication.html;publicationForms=publication.postForms;
    }
    return {status:200,postForms:owner&&(publicationForms||h.matter_status==="active"&&h.status==="scheduled"&&!h.published_at&&!h.published_by),html:'<section class="panel"><div class="panel-head"><h2>Hearing details</h2><a href="'+esc(matterHref(h.matter_id))+'">Return to matter</a></div><dl class="detail">'+details+'</dl></section>'+extra};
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
  if(status==="week"||status==="upcoming"||status==="overdue"){
    where.push("m.status='active'","h.status='scheduled'");
    const today=todayIST();
    where.push("h.hearing_date"+(status==="overdue"?"<?":">=?"));params.push(today);
    if(status==="week"){const end=new Date(today+"T00:00:00Z");end.setUTCDate(end.getUTCDate()+7);where.push("h.hearing_date<?");params.push(end.toISOString().slice(0,10));}
  }else if(status!=="all"){where.push("h.status=?");params.push(status);}
  const result=await paged(db,"SELECT h.id,h.hearing_date,h.purpose,h.status,m.matter_code,m.title,m.forum","FROM hearings h JOIN matters m ON m.id=h.matter_id WHERE "+where.join(" AND ")+restriction,[...params,...args],"ORDER BY h.hearing_date "+(["completed","cancelled","all","overdue"].includes(status)?"DESC":"ASC")+",h.id",requested);
  if(matterId!==null&&!await stmt(db,"SELECT 1 AS ok FROM matters m WHERE m.id=?"+restriction,[matterId,...args]).first())return missing();
  const link=(s,page=1)=>href(BASE,{...(matterId!==null?{matter_id:matterId}:{}),status:s,...(page>1?{page:String(page)}:{})});
  const controls='<nav class="client-pagination" aria-label="Hearing status filters">'+Object.entries(filters).map(([k,v])=>'<a href="'+esc(link(k))+'"'+(k===status?' aria-current="page"':'')+'>'+v+'</a>').join("")+'</nav>';
  const head='<section class="panel"><div class="panel-head"><h2>'+esc(matter?matter.matter_code+" · "+matter.title:"Hearing directory")+'</h2><span class="muted">'+result.total+' records</span></div>';
  const actions=matter?'<p><a href="'+esc(matterHref(matter.id))+'">Return to matter</a> · <a href="'+BASE+'">All matters</a></p>'+(owner&&matter.status==="active"?'<p><a class="primary-action" href="'+esc(href(HEARING_NEW,{matter_id:matter.id}))+'">Schedule hearing</a></p>':""):owner?'<p class="module-note">To schedule a hearing, open an active matter from <a href="/office/matters">Cases &amp; matters</a>.</p>':"";
  return {status:200,html:head+actions+controls+(result.records.length?table(["Date (IST)","Matter","Forum","Purpose","Status"],result.records.map(h=>['<a href="'+esc(hearingDetailHref(h.id))+'">'+esc(h.hearing_date)+'</a>',esc(h.matter_code+" · "+h.title),esc(h.forum),esc(h.purpose),esc(labels[h.status])])):'<p class="empty">No hearings match this filter.</p>')+nav(result,page=>link(status,page),"Hearing directory pages")+'</section>'};
}
