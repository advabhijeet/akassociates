// UI-02B.3B candidate. All workflow selection is server-rendered; no dynamic JS.
import {hearingOperationalPage,hearingOperationalDetail,parseHearingOperationalQuery,HEARING_FILTERS} from "./hearing-operational-read.mjs";
import {hearingRecords} from "./hearing-ui.mjs";
import {summaryCards} from "./workspace-summary.mjs";
import {associateMatterScope} from "./associate-scope.mjs";
import {draftSection} from "./draft-directory.mjs";
import {ownerPublicationSection} from "./publication-directory.mjs";
import {hearingView} from "./hearing-directory.mjs";
import {followupUpdateToken,followupActionToken} from "./hearing-followup-update.mjs";
import {todayIST} from "./hearing-mutations.mjs";
import {WORKFLOW_FIELDS} from "./hearing-workflow.mjs";
import {validId,validPage,hiddenField} from "./private-read.mjs";
import {formatAuditIST} from "./display-time.mjs";

const BASE="/office/hearings",DETAIL=BASE+"/detail",LIMIT=25;
const esc=v=>String(v??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const href=(path,q={})=>path+(Object.keys(q).length?"?"+new URLSearchParams(q):"");
export const hearingV2Href=(id,tab="overview")=>href(DETAIL,{id,tab});
const stmt=(db,sql,args=[])=>db.prepare(sql).bind(...args);
const legal=p=>["owner","associate"].includes(p?.role)&&p.status==="active"&&validId(p.userId);
const scope=p=>p.role==="owner"?"EXISTS (SELECT 1 FROM users u JOIN staff_access_identities a ON a.user_id=u.id WHERE u.id=? AND u.role='owner' AND u.status='active')":associateMatterScope;
const invalid=()=>({status:400,html:'<section class="panel"><h2>Invalid hearing request</h2><a href="'+BASE+'">Return to hearings</a></section>'});
const missing=()=>({status:404,html:'<section class="panel"><h2>Hearing or matter not found</h2><a href="'+BASE+'">Return to hearings</a></section>'});
const panel=(title,body)=>'<section class="panel"><h2>'+esc(title)+'</h2>'+body+'</section>';
const note=s=>'<p class="module-note">'+esc(s)+'</p>';
const link=(url,label)=>'<a href="'+esc(url)+'">'+esc(label)+'</a>';
const fields=o=>Object.entries(o).map(([k,v])=>hiddenField(k,String(v))).join("");
const facts=entries=>'<dl class="detail">'+entries.map(([k,v])=>'<dt>'+esc(k)+'</dt><dd class="hearing-text">'+esc(v)+'</dd>').join("")+'</dl>';
const textField=(k,label,max,value="",required=false)=>'<label>'+esc(label)+'<input type="text" name="'+k+'" maxlength="'+max+'" value="'+esc(value??"")+'"'+(required?' required':'')+'></label>';
const area=(k,label,max,value="",required=false)=>'<label>'+esc(label)+'<textarea name="'+k+'" maxlength="'+max+'" rows="4"'+(required?' required':'')+'>'+esc(value??"")+'</textarea></label>';
const dateField=(k,label,value)=>'<label>'+esc(label)+'<input type="date" name="'+k+'" min="1900-01-01" max="2099-12-31" value="'+esc(value??"")+'" required></label>';
const timeField=(k,value)=>'<label>Time (IST)<input type="time" name="'+k+'" step="60" value="'+esc(value??"")+'"></label>';
const check=(k,label,required=false)=>'<label class="matter-option"><input type="checkbox" name="'+k+'" value="yes"'+(required?' required':'')+'><span>'+esc(label)+'</span></label>';
const select=(k,label,options,value)=>'<label>'+esc(label)+'<select name="'+k+'" required>'+options.map(([v,t])=>'<option value="'+esc(v)+'"'+(v===value?' selected':'')+'>'+esc(t)+'</option>').join("")+'</select></label>';
const post=(action,hidden,inputs,label)=>'<form class="client-edit" method="post" action="'+BASE+'/workflow/'+action+'">'+fields(hidden)+inputs+'<button class="primary-action" type="submit">'+esc(label)+'</button></form>';
const tabNames={overview:"Overview",proceedings:"Proceedings","client-updates":"Client Updates",history:"History"};
const operations=["update","resolve-followup","enrich-followup","correct-followup","revise-listing","edit-particulars","correct-record"];
const kinds={date_fixed:"Date fixed",date_awaited:"Next Date Awaited",order_awaited:"Order Awaited",disposed:"Disposed"};
const dispositions={heard:"Heard",adjourned:"Adjourned",cancelled:"Cancelled"};
const reasons={cancelled:[["court_not_sitting","Court not sitting"],["presiding_officer_unavailable","Presiding officer unavailable"],["bench_not_constituted","Bench not constituted"],["cause_list_cancelled","Cause list cancelled"],["administrative","Administrative"],["other","Other"]],adjourned:[["our_request","Our request"],["opposing_request","Opposing request"],["joint_request","Joint request"],["court_direction","Court direction"],["not_called","Not called"],["other","Other"]]};
const optionKeys=["op","disposition","next","mode","target","target_page","exception","distinct"];
export function parseHearingV2Detail(url,owner){
  if(url.pathname!==DETAIL)return null;
  const q=url.searchParams,id=q.get("id");
  const allowed=["id","tab",...optionKeys,...(owner?["history_page","followup_page","publication_page"]:[])];
  if(!validId(id)||[...q.keys()].some(k=>!allowed.includes(k)||q.getAll(k).length!==1))return null;
  const tab=q.get("tab")??(q.has("history_page")||q.has("followup_page")||q.has("publication_page")?"history":"overview");
  if(!Object.hasOwn(tabNames,tab)||tab==="history"&&!owner||optionKeys.some(k=>q.has(k))&&tab!=="proceedings"||["history_page","followup_page","publication_page"].some(k=>q.has(k))&&tab!=="history")return null;
  for(const key of ["history_page","followup_page","publication_page","target_page"])if(q.has(key)&&!validPage(q.get(key)))return null;
  const opt=Object.fromEntries(optionKeys.filter(k=>q.has(k)).map(k=>[k,q.get(k)]));
  if(Object.values(opt).some(v=>!v)||opt.op&&!operations.includes(opt.op)||opt.disposition&&!Object.hasOwn(dispositions,opt.disposition)||opt.next&&!Object.hasOwn(kinds,opt.next)||opt.mode&&!["create","link","none"].includes(opt.mode)||opt.target&&!validId(opt.target)||q.has("target")&&!opt.target||opt.exception&&opt.exception!=="earlier"||opt.distinct&&opt.distinct!=="yes")return null;
  if((opt.target||opt.target_page)&&opt.mode!=="link")return null;
  return {id,tab,opt,historyPage:Number(q.get("history_page")??1),followupPage:Number(q.get("followup_page")??1),publicationPage:Number(q.get("publication_page")??1)};
}
function nav(data,make,label){
  return '<nav class="client-pagination" aria-label="'+esc(label)+'">'+(data.page>1?link(make(data.page-1),"Previous"):"")+'<span>Page '+data.page+' of '+data.pages+'</span>'+(data.page<data.pages?link(make(data.page+1),"Next"):"")+'</nav>';
}
const tabs=(id,tab,owner)=>'<nav class="record-tabs" aria-label="Hearing detail sections">'+Object.entries(tabNames).filter(([k])=>owner||k!=="history").map(([k,v])=>'<a href="'+esc(hearingV2Href(id,k))+'"'+(k===tab?' aria-current="page"':'')+'>'+v+'</a>').join("")+'</nav>';
const selectionLabels={op:"Action",disposition:"Disposition",next:"Subsequent action",mode:"Subsequent listing",distinct:"Duplicate listing",exception:"Earlier-date exception"};
const selection=(id,opt,key,values)=>'<p class="hearing-selection-label">'+esc(selectionLabels[key]??key)+'</p><nav class="record-tabs hearing-selection" aria-label="'+esc(selectionLabels[key]??key)+' selection">'+values.map(([v,label])=>{const next={...opt,[key]:v};const reset={op:optionKeys.slice(1),disposition:["next","mode","target","target_page","exception","distinct"],next:["mode","target","target_page","exception","distinct"],mode:["target","target_page","exception","distinct"]}[key]??[];for(const k of reset)delete next[k];return '<a href="'+esc(href(DETAIL,{id,tab:"proceedings",...next}))+'"'+(opt[key]===v?' aria-current="page"':'')+'>'+esc(label)+'</a>';}).join("")+'</nav>';
async function detailRow(db,p,id){
  const owner=p.role==="owner";
  const columns="h.id,h.matter_id,h.revision,h.hearing_date,h.hearing_time,h.purpose,h.courtroom,h.bench,h.listing_type,h.status,h.disposition,h.shared_notes,h.outcome,h.published_at,h.published_by,m.revision matter_revision,m.status matter_status,m.matter_code,m.title"+(owner?",h.internal_notes,h.cancellation_reason,h.client_summary":"");
  return stmt(db,"SELECT "+columns+",f.revision_audit_id followup_revision,f.reason_code,f.next_kind,f.next_note,f.successor_hearing_id,f.same_day_confirmed,f.earlier_date_reason,t.revision successor_revision,i.revision_audit_id incoming_revision,i.source_hearing_id incoming_id,i.earlier_date_reason incoming_earlier,i.same_day_confirmed incoming_same,ph.revision predecessor_revision,ph.hearing_date predecessor_date FROM hearings h JOIN matters m ON m.id=h.matter_id LEFT JOIN hearing_followups f ON f.source_hearing_id=h.id AND f.matter_id=m.id LEFT JOIN hearings t ON t.id=f.successor_hearing_id AND t.matter_id=m.id LEFT JOIN hearing_followups i ON i.successor_hearing_id=h.id AND i.matter_id=m.id LEFT JOIN hearings ph ON ph.id=i.source_hearing_id AND ph.matter_id=m.id WHERE h.id=? AND "+scope(p),[id,p.userId]).first();
}
function availableOperations(h,projection,owner){
  if(h.matter_status!=="active"||projection.followup_state==="inconsistent"||projection.listing_status==="inconsistent"||(h.incoming_id??null)!==projection.predecessor_id||(h.successor_hearing_id??null)!==projection.successor_id)return [];
  if(h.status==="scheduled")return ["update","revise-listing","edit-particulars"];
  if(!h.followup_revision)return owner?["enrich-followup","correct-record"]:[];
  const ops=[];
  if(!h.successor_hearing_id&&["date_awaited","order_awaited"].includes(h.next_kind))ops.push("resolve-followup");
  if(owner)ops.push("correct-followup","correct-record");
  return ops;
}
const operationLabels={update:"Record proceedings","resolve-followup":"Resolve awaited action","enrich-followup":"Classify / enrich legacy hearing","correct-followup":"Correct follow-up","revise-listing":"Correct scheduled date / time","edit-particulars":"Edit listing particulars","correct-record":"Correct historical record"};
async function eligibleTargets(db,p,h,page,selected){
  const args=[h.matter_id,h.id,h.id,p.userId];
  const where=" FROM hearings t JOIN matters m ON m.id=t.matter_id WHERE m.id=? AND t.id<>? AND t.status='scheduled' AND t.disposition IS NULL AND NOT EXISTS (SELECT 1 FROM hearing_followups f WHERE f.source_hearing_id=t.id OR (f.successor_hearing_id=t.id AND f.source_hearing_id<>?)) AND NOT EXISTS (SELECT 1 FROM hearing_followup_history v WHERE v.source_hearing_id=t.id) AND m.status='active' AND "+scope(p);
  const total=(await stmt(db,"SELECT COUNT(*) n"+where,args).first())?.n;
  if(!Number.isSafeInteger(total)||total<0)throw Error("Successor selection unavailable");
  const pages=Math.max(1,Math.ceil(total/LIMIT)),actual=Math.min(page,pages);
  const columns="SELECT t.id,t.revision,t.hearing_date,t.hearing_time,t.purpose";
  const rows=(await stmt(db,columns+where+" ORDER BY t.hearing_date,t.hearing_time,t.id LIMIT ? OFFSET ?",[...args,LIMIT,(actual-1)*LIMIT]).all())?.results;
  if(!Array.isArray(rows))throw Error("Successor selection unavailable");
  const target=selected?await stmt(db,columns+where+" AND t.id=?",[...args,selected]).first():null;
  return {records:rows,total,page:actual,pages,target};
}
function chronologyFields(h,opt,target,day){
  let html="";
  if(!target||target.hearing_date===h.hearing_date)html+=check("same_day_confirmed","This is a distinct listing on the same date.",!!target);
  if(!target||target.hearing_date<day)html+=check("past_confirmed","The subsequent listing is already past; record the actual listing.",!!target);
  if(opt.exception==="earlier"||target&&target.hearing_date<h.hearing_date)html+=area("earlier_date_reason","Reason and confirmation of earlier prospective cancellation relisting",500,"",true);
  if(opt.mode==="create"&&opt.distinct==="yes")html+=area("distinct_reason","Why this is a distinct listing rather than the existing candidate",500,"",true);
  return html;
}
async function proceedings(db,p,raw,h,projection,opt,day){
  const owner=p.role==="owner",available=availableOperations(h,projection,owner);
  if(!available.length)return {html:panel("Proceedings",note(h.matter_status==="active"?"No eligible procedural command is available for this record.":"Closed or archived matter: proceedings are read-only.")),postForms:false};
  if(opt.op&&!available.includes(opt.op))return invalid();
  const op=opt.op??available[0],active={...opt,op};
  let body=selection(h.id,active,"op",available.map(k=>[k,operationLabels[k]]));
  if(h.published_at)body+=note("Saving a procedural revision withdraws any currently approved client update. Fresh approval is required.");
  const base={id:h.id,revision:h.revision,matter_revision:h.matter_revision};
  if(["edit-particulars","correct-record"].includes(op)){
    if(opt.disposition||opt.next||opt.mode||opt.target||opt.exception||opt.target_page||op==="correct-record"&&opt.distinct)return invalid();
    const fr=h.followup_revision??"initial",ir=h.incoming_revision??"initial",historical=op==="correct-record";
    const hidden={...base,followup_revision:fr,incoming_revision:ir,csrf:await followupActionToken(raw,op,h.id,h.revision,h.matter_revision,fr)};
    let inputs=["purpose","courtroom","bench","listing_type"].map(k=>textField(k,({purpose:"Purpose",courtroom:"Courtroom",bench:"Bench",listing_type:"Listing type"})[k],WORKFLOW_FIELDS[k],h[k])).join("")+area("shared_notes","Shared internal notes",6000,h.shared_notes)+(owner?area("internal_notes","Owner-confidential notes",6000,h.internal_notes):"");
    if(historical){
      inputs=dateField("hearing_date","Historical hearing date (IST)",h.hearing_date)+timeField("hearing_time",h.hearing_time)+inputs;
      if(h.incoming_id){hidden.predecessor_revision=h.predecessor_revision;inputs+=check("incoming_same_day","If this correction newly places this listing on the same date as its predecessor, I confirm these are distinct listings.");}
      if(h.successor_hearing_id){hidden.successor_revision=h.successor_revision;inputs+=check("outgoing_same_day","If this correction newly places this listing on the same date as its successor, I confirm these are distinct listings.");}
      if(fr!=="initial"||ir!=="initial")body+=note("Date/time corrections revise the recorded follow-up history and withdraw any affected predecessor publication in the same transaction. Existing link identity is preserved; new retrospective earlier-date exceptions are not permitted.");
      inputs+=h.status==="completed"?area("outcome","Verified proceedings / outcome",4000,h.outcome,true):area("cancellation_reason","Cancellation reason",500,h.cancellation_reason,true);
    }else{
      if(opt.distinct==="yes")inputs+=area("distinct_reason","Distinct-listing justification",500,"",true);
      body+=selection(h.id,active,"distinct",[["yes","Distinct-listing justification"]]);
    }
    inputs+=area("reason","Correction reason",500,"",true);
    return {html:panel("Proceedings",body+post(op,hidden,inputs,operationLabels[op])),postForms:true};
  }
  if(op==="revise-listing"){
    if(opt.disposition||opt.next||opt.mode||opt.target)return invalid();
    const fr=h.incoming_revision??"initial";
    const hidden={...base,followup_revision:fr,csrf:await followupActionToken(raw,op,h.id,h.revision,h.matter_revision,fr),...(h.incoming_revision?{predecessor_revision:h.predecessor_revision}:{})};
    let inputs=dateField("hearing_date","Corrected hearing date (IST)",h.hearing_date)+timeField("hearing_time",h.hearing_time)+area("reason","Correction reason",500,"",true);
    if(h.hearing_date<=day)inputs+=check("no_proceedings","No proceedings are being erased by this correction.",true);
    if(h.incoming_id){inputs+=check("same_day_confirmed","The corrected date is a distinct same-day listing.");if(opt.exception==="earlier"||h.incoming_earlier)inputs+=area("earlier_date_reason","Earlier-date cancellation exception",500,h.incoming_earlier??"",true);body+=note("The linked predecessor is revised in the same transaction.");}
    if(opt.distinct==="yes")inputs+=area("distinct_reason","Distinct listing justification",500,"",true);
    body+=selection(h.id,active,"distinct",[["yes","Distinct-listing justification"]])+(opt.distinct?'<p>'+link(href(DETAIL,{id:h.id,tab:"proceedings",...Object.fromEntries(Object.entries(active).filter(([k])=>k!=="distinct"))}),"Remove distinct-listing justification")+'</p>':"");
    if(h.incoming_id&&owner)body+=selection(h.id,active,"exception",[["earlier","Earlier-date exception"]]);
    return {html:panel("Proceedings",body+post(op,hidden,inputs,"Save date / time correction")),postForms:true};
  }
  const root=op==="update",enrich=op==="enrich-followup";
  const actual=h.status==="cancelled"?"cancelled":h.disposition;
  const allowed=root?(h.hearing_date>day?["cancelled"]:["heard","adjourned","cancelled"]):enrich&&!actual?["heard","adjourned"]:[actual];
  if(opt.disposition&&!allowed.includes(opt.disposition)||!allowed[0])return invalid();
  const disposition=opt.disposition??allowed[0];
  active.disposition=disposition;
  body+=selection(h.id,active,"disposition",allowed.map(k=>[k,dispositions[k]]));
  let nextKinds=disposition==="heard"?Object.keys(kinds):["date_fixed","date_awaited"];
  if(op==="resolve-followup")nextKinds=h.next_kind==="date_awaited"?["date_fixed"]:["date_fixed","date_awaited","disposed","order_awaited"];
  if(opt.next&&!nextKinds.includes(opt.next))return invalid();
  const kind=opt.next??nextKinds[0];active.next=kind;
  body+=selection(h.id,active,"next",nextKinds.map(k=>[k,kinds[k]]));
  const modes=kind==="date_fixed"?["create","link"]:kind==="order_awaited"?["create","link",...(op==="resolve-followup"?[]:["none"])]:[];
  if(opt.mode&&!modes.includes(opt.mode))return invalid();
  const mode=modes.length?(opt.mode??(modes.includes("none")?"none":modes[0])):null;
  if(mode)active.mode=mode;
  if(modes.length)body+=selection(h.id,active,"mode",modes.map(k=>[k,({create:"Create next listing",link:"Link existing listing",none:"No date fixed"})[k]]));
  const fr=root||enrich?"initial":h.followup_revision;
  const hidden={...base,followup_revision:fr,csrf:root?await followupUpdateToken(raw,h.id,h.revision,h.matter_revision):await followupActionToken(raw,op,h.id,h.revision,h.matter_revision,fr),disposition,next_kind:kind,...(mode?{successor_mode:mode}:{})};
  let inputs="";
  if(disposition!=="heard"){
    if(op==="resolve-followup"){hidden.reason_code=h.reason_code;body+=note("Original reason: "+(reasons[disposition].find(([v])=>v===h.reason_code)?.[1]??"Recorded reason"));}
    else inputs+=select("reason_code","Reason classification",reasons[disposition],h.reason_code);
  }
  if(root)inputs+=area(disposition==="cancelled"?"cancellation_reason":"outcome",disposition==="cancelled"?"Cancellation reason":"Proceedings / outcome",disposition==="cancelled"?500:4000,"",true)+area("shared_notes","Shared internal notes",6000,h.shared_notes)+(owner?area("internal_notes","Owner-confidential notes",6000,h.internal_notes):"");
  else{
    inputs+=dateField("fact_date","Date of verified communication / fact (IST)",day)+area("reason","Reason and factual provenance",500,"",true);
    if(enrich&&!actual)inputs+=area("legacy_outcome","Verified historical proceedings",4000,"",true);
    if(op==="correct-followup"&&h.successor_hearing_id)hidden.old_successor_revision=h.successor_revision;
  }
  inputs+=area("next_note","Next action note",500,h.next_note??"",kind==="order_awaited");
  let target=null;
  if(mode==="link"){
    const candidates=await eligibleTargets(db,p,h,Number(opt.target_page??1),opt.target);
    if(opt.target&&!candidates.target)return missing();
    target=candidates.target;
    body+=panel("Choose an existing scheduled listing",candidates.records.length?'<ul class="summary-list">'+candidates.records.map(t=>'<li>'+link(href(DETAIL,{id:h.id,tab:"proceedings",...active,target:t.id}),t.hearing_date+" · "+(t.hearing_time??"Time not recorded")+" · "+(t.purpose??"Hearing"))+'</li>').join("")+'</ul>'+nav(candidates,page=>href(DETAIL,{id:h.id,tab:"proceedings",...active,target_page:String(page)}),"Eligible successor pages"):note("No eligible unclaimed scheduled listings."));
    if(!target)return {html:panel("Proceedings",body),postForms:false};
    Object.assign(hidden,{successor_id:target.id,successor_revision:target.revision});
    body+=note("Selected listing: "+target.hearing_date+" · "+(target.purpose??"Hearing"));
  }
  if(mode==="create"){
    inputs+=dateField("next_hearing_date","Next hearing date (IST)","")+timeField("next_hearing_time","")+["purpose","courtroom","bench","listing_type"].map(k=>textField("next_"+k,({purpose:"Purpose",courtroom:"Courtroom",bench:"Bench",listing_type:"Listing type"})[k],WORKFLOW_FIELDS[k])).join("");
    body+=selection(h.id,active,"distinct",[["yes","Distinct-listing justification"]])+(opt.distinct?'<p>'+link(href(DETAIL,{id:h.id,tab:"proceedings",...Object.fromEntries(Object.entries(active).filter(([k])=>k!=="distinct"))}),"Remove distinct-listing justification")+'</p>':"");
    if(disposition==="cancelled")body+=selection(h.id,active,"exception",[["earlier","Earlier-date exception"]]);
  }
  if(mode==="create"||mode==="link")inputs+=chronologyFields(h,active,target,day);
  return {html:panel("Proceedings",body+post(op,hidden,inputs,operationLabels[op])),postForms:true};
}
async function historyView(db,p,raw,h,q,url){
  if(p.role!=="owner")return invalid();
  const base=" FROM hearing_revision_history r JOIN audit_events a ON a.id=r.audit_id JOIN hearings h ON h.id=r.hearing_id JOIN matters m ON m.id=h.matter_id WHERE r.hearing_id=? AND "+scope(p);
  const args=[h.id,p.userId],total=(await stmt(db,"SELECT COUNT(*) n"+base,args).first())?.n;
  if(!Number.isSafeInteger(total)||total<0)throw Error("History unavailable");
  const pages=Math.max(1,Math.ceil(total/LIMIT)),page=Math.min(q.historyPage,pages);
  const records=(await stmt(db,"SELECT r.previous_snapshot,r.resulting_snapshot,r.reason,r.actor_email,r.actor_name,a.action,a.created_at"+base+" ORDER BY a.created_at DESC,r.audit_id DESC LIMIT ? OFFSET ?",[...args,LIMIT,(page-1)*LIMIT]).all())?.results;
  if(!Array.isArray(records))throw Error("History unavailable");
  const renderSnapshot=value=>value?'<pre class="hearing-text">'+esc(JSON.stringify(JSON.parse(value),null,2))+'</pre>':"<p>No prior snapshot.</p>";
  const html=panel("Confidential revision history",note("Owner only. Earlier records may have date/status history without a full snapshot.")+(records.length?records.map(x=>'<article><h3>'+esc(x.action)+" · "+esc(formatAuditIST(x.created_at))+' IST</h3><p>'+esc(x.actor_name??x.actor_email)+" · "+esc(x.reason)+'</p><details><summary>Previous and resulting record</summary><h4>Previous</h4>'+renderSnapshot(x.previous_snapshot)+'<h4>Resulting</h4>'+renderSnapshot(x.resulting_snapshot)+'</details></article>').join(""):note("No enhanced history recorded."))+nav({page,pages},n=>href(DETAIL,{id:h.id,tab:"history",history_page:n}),"Revision history pages"));
  const legacyBase=" FROM hearing_history r JOIN audit_events a ON a.id=r.audit_id JOIN hearings h ON h.id=r.hearing_id JOIN matters m ON m.id=h.matter_id WHERE r.hearing_id=? AND "+scope(p);
  const followBase=" FROM hearing_followup_history r JOIN audit_events a ON a.id=r.audit_id JOIN hearings h ON h.id=r.source_hearing_id JOIN matters m ON m.id=h.matter_id WHERE r.source_hearing_id=? AND r.matter_id=m.id AND "+scope(p);
  async function historyRows(base,columns,requested){
    const n=(await stmt(db,"SELECT COUNT(*) n"+base,args).first())?.n;
    if(!Number.isSafeInteger(n)||n<0)throw Error("History unavailable");
    const pages=Math.max(1,Math.ceil(n/LIMIT)),page=Math.min(requested,pages),rows=(await stmt(db,"SELECT "+columns+base+" ORDER BY a.created_at DESC,r.audit_id DESC LIMIT ? OFFSET ?",[...args,LIMIT,(page-1)*LIMIT]).all())?.results;
    if(!Array.isArray(rows))throw Error("History unavailable");
    return {page,pages,rows};
  }
  const legacy=await historyRows(legacyBase,"a.action,a.created_at,r.previous_date,r.resulting_date,r.previous_status,r.resulting_status",q.historyPage);
  const follow=await historyRows(followBase,"a.action,a.created_at,r.reason,r.actor_email,r.actor_name,r.previous_snapshot,r.resulting_snapshot",q.followupPage);
  const legacyHtml=panel("Date and status history",legacy.rows.length?legacy.rows.map(x=>'<article><h3>'+esc(x.action)+" · "+esc(formatAuditIST(x.created_at))+' IST</h3>'+facts([["Previous",x.previous_date+" · "+x.previous_status],["Resulting",x.resulting_date+" · "+x.resulting_status]])+'</article>').join("")+nav(legacy,n=>href(DETAIL,{id:h.id,tab:"history",history_page:n}),"Date and status history pages"):note("No recorded changes."));
  const followHtml=panel("Follow-up history",follow.rows.length?follow.rows.map(x=>'<article><h3>'+esc(x.action)+" · "+esc(formatAuditIST(x.created_at))+' IST</h3><p>'+esc(x.actor_name??x.actor_email)+" · "+esc(x.reason)+'</p><details><summary>Previous and resulting follow-up</summary>'+renderSnapshot(x.previous_snapshot)+renderSnapshot(x.resulting_snapshot)+'</details></article>').join("")+nav(follow,n=>href(DETAIL,{id:h.id,tab:"history",followup_page:n}),"Follow-up history pages"):note("No follow-up history recorded."));
  const publication=await ownerPublicationSection(db,p,raw,h,url,q.publicationPage,{section:"history"});
  return {html:legacyHtml+html+followHtml+publication.html,postForms:false};
}
export async function hearingWorkspaceV2(db,p,url,raw){
  if(!legal(p))throw Error("Legal staff required");
  if(url.pathname===BASE+"/new")return hearingView(db,p,url,raw,{independentV2:true});
  if(url.pathname===BASE){
    const q=parseHearingOperationalQuery(url);if(!q)return invalid();
    const result=await hearingOperationalPage(db,p,q);if(!result)return missing();
    const filter=(status,page=1)=>href(BASE,{...(q.matterId?{matter_id:q.matterId}:{}),status,...(page>1?{page}:{})});
    const cards=summaryCards(["today","week","overdue","date-awaited","order-awaited","upcoming"].map(k=>[HEARING_FILTERS[k],result.counts[k],filter(k)]));
    const controls='<nav class="record-tabs hearing-filters" aria-label="Hearing status filters">'+Object.entries(HEARING_FILTERS).filter(([k])=>k!=="pending-update").map(([k,label])=>'<a href="'+esc(filter(k))+'"'+(q.status===k||k==="overdue"&&q.status==="pending-update"?' aria-current="page"':'')+'>'+esc(label)+'</a>').join("")+'</nav>';
    const context=result.matter?link(href("/office/matters/detail",{id:result.matter.id}),"Return to matter")+(result.matter.status==="active"?' · '+link(href(BASE+"/new",{matter_id:result.matter.id}),"Schedule independent hearing"):""):note("Schedule a hearing from an active matter.");
    return {status:200,html:cards+panel(result.matter?result.matter.matter_code+" · "+result.matter.title:"Hearing directory",context+note(result.total+" matching hearings. Operational queues include active matters only.")+controls+hearingRecords(result.records)+nav(result,n=>filter(q.status,n),"Hearing directory pages")),postForms:false};
  }
  const owner=p.role==="owner",q=parseHearingV2Detail(url,owner);if(!q)return invalid();
  const day=todayIST(),projection=await hearingOperationalDetail(db,p,q.id,{day});if(!projection)return missing();
  const h=await detailRow(db,p,q.id);if(!h)return missing();
  const head=panel(h.purpose??"Hearing",facts([["Matter",h.matter_code+" · "+h.title],["Listing",projection.label],["Administrative status",h.matter_status],["Date / time (IST)",h.hearing_date+" · "+(h.hearing_time??"Time not recorded")]])+'<p>'+link(href("/office/matters/detail",{id:h.matter_id}),"Return to matter")+' · '+link(BASE,"All hearings")+'</p>'+tabs(h.id,q.tab,owner));
  let view;
  if(q.tab==="overview"){
    const links=(projection.predecessor_id?'<p>'+link(hearingV2Href(projection.predecessor_id),"Previous linked listing")+'</p>':"")+(projection.successor_id?'<p>'+link(hearingV2Href(projection.successor_id),"Next linked listing · "+projection.successor_date)+'</p>':"");
    view={html:panel("Hearing particulars",facts([["Courtroom",h.courtroom],["Bench",h.bench],["Listing type",h.listing_type],["Next action",projection.followup_label],["Shared notes",h.shared_notes],["Outcome",h.outcome],...(owner?[["Owner-confidential notes",h.internal_notes],["Cancellation reason",h.cancellation_reason]]:[])])+links),postForms:false};
  }else if(q.tab==="proceedings")view=await proceedings(db,p,raw,h,projection,q.opt,day);
  else if(q.tab==="history")view=await historyView(db,p,raw,h,q,url);
  else{
    const draft=await draftSection(db,p,raw,h);
    const publication=owner?await ownerPublicationSection(db,p,raw,h,url,q.publicationPage,{section:"controls"}):{html:"",postForms:false};
    view={html:publication.html+draft.html,postForms:publication.postForms||draft.postForms};
  }
  if(view.status&&view.status!==200)return view;
  return {status:200,html:head+view.html,postForms:!!view.postForms,recordTitle:"Hearing details"};
}
