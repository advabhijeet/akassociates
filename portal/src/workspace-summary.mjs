import {formatCivilDate,formatCivilTime} from "./display-time.mjs";
// Explicit read-only projections for existing authorized workspace summaries.
// No financial values, confidential notes, mutation forms or implicit client publication.
import {associateMatterScope} from "./associate-scope.mjs";
import {todayIST} from "./hearing-mutations.mjs";
import {statusPill} from "./office-ui.mjs";
const esc=v=>String(v??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const stmt=(db,sql,args)=>db.prepare(sql).bind(...args);
const rows=async(db,sql,args)=>{const r=await stmt(db,sql,args).all();if(!Array.isArray(r?.results))throw Error("Summary records unavailable");return r.results;};
const count=async(db,sql,args)=>{const n=(await stmt(db,sql,args).first())?.n;if(!Number.isSafeInteger(n)||n<0)throw Error("Summary count unavailable");return n;};
const link=(base,id)=>base+"?"+new URLSearchParams({id:String(id)}).toString();
const matterLink=id=>link("/office/matters/detail",id);
const hearingLink=id=>link("/office/hearings/detail",id);
const clientMatters=(id,status)=>link("/office/clients/detail",id)+"&tab=matters&matter_status="+status;
const hearingBase=" FROM hearings h JOIN matters m ON m.id=h.matter_id WHERE m.status='active' AND h.status='scheduled' AND h.hearing_date>=?";
const hearingFields="SELECT h.id,h.hearing_date,h.hearing_time,h.purpose,h.courtroom,h.bench,m.title,m.forum";
const hearingOrder=" ORDER BY h.hearing_date,CASE WHEN h.hearing_time IS NULL OR h.hearing_time='' THEN 1 ELSE 0 END,h.hearing_time,h.id";
const scopedClient="EXISTS (SELECT 1 FROM matter_clients mc WHERE mc.matter_id=m.id AND mc.client_id=?)";
export function summaryCards(items){
  return '<div class="cards summary-cards">'+items.map(([label,value,target])=>target?'<a class="card summary-card-link" href="'+esc(target)+'"><span class="muted">'+esc(label)+'</span><strong class="summary-value">'+esc(value)+'</strong></a>':'<div class="card"><span class="muted">'+esc(label)+'</span><strong class="summary-value">'+esc(value)+'</strong></div>').join("")+'</div>';
}
function hearingRows(records,{withMatter=false}={}){
  if(!records.length)return '<p class="empty">No scheduled hearings from today.</p>';
  return '<ul class="summary-list">'+records.map(h=>'<li><div class="summary-entry"><div class="record-identity"><a class="record-name" href="'+esc(hearingLink(h.id))+'">'+esc(h.purpose??"Hearing")+'</a>'+(withMatter?'<span class="record-code">'+esc(h.title)+'</span>':'')+'<span>'+esc(h.forum)+'</span><span class="record-code">'+esc([h.courtroom,h.bench].filter(Boolean).join(" · ")||"Courtroom / bench not recorded")+'</span></div><div class="summary-date"><strong>'+esc(formatCivilDate(h.hearing_date))+'</strong><span>'+esc(h.hearing_time?formatCivilTime(h.hearing_time):"Time not recorded")+'</span></div></div></li>').join("")+'</ul>';
}
export async function matterUpcoming(db,p,id){
  if(p?.status!=="active"||!p.userId||!["owner","associate"].includes(p.role))throw Error("Authorized legal role required");
  const where=hearingBase+" AND m.id=?"+(p.role==="associate"?" AND "+associateMatterScope:"");
  const args=[todayIST(),id,...(p.role==="associate"?[p.userId]:[])];
  const records=await rows(db,hearingFields+where+hearingOrder+" LIMIT 5",args);
  return records;
}
export function matterUpcomingPanel(records,{nextOnly=false,actions=""}={}){
  return '<section class="panel"><h2>'+(nextOnly?"Next scheduled hearing":"Upcoming hearings")+'</h2><p class="module-note">Scheduled dates from today (IST). '+(nextOnly?"":"Showing up to five.")+'</p>'+hearingRows(nextOnly?records.slice(0,1):records)+actions+'</section>';
}
export async function ownerClientOverview(db,p,id){
  if(p?.role!=="owner"||p.status!=="active"||!p.userId)throw Error("Owner required");
  const base=" FROM matters m WHERE "+scopedClient;
  const counts=await rows(db,"SELECT m.status,COUNT(*) AS n"+base+" GROUP BY m.status",[id]);
  const byStatus={active:0,closed:0,archived:0};
  for(const r of counts){if(!Object.hasOwn(byStatus,r.status)||!Number.isSafeInteger(r.n)||r.n<0)throw Error("Invalid matter count");byStatus[r.status]=r.n;}
  const total=Object.values(byStatus).reduce((a,b)=>a+b,0);
  if(!Number.isSafeInteger(total))throw Error("Invalid total");
  const active=await rows(db,"SELECT m.id,m.title,m.matter_code,m.case_number,m.forum,m.stage"+base+" AND m.status='active' ORDER BY m.title COLLATE NOCASE,m.id LIMIT 5",[id]);
  const hbase=hearingBase+" AND "+scopedClient,args=[todayIST(),id];
  const upcoming=await count(db,"SELECT COUNT(*) AS n"+hbase,args);
  const hearings=await rows(db,hearingFields+hbase+hearingOrder+" LIMIT 5",args);
  const cards=summaryCards([["Total matters",total,clientMatters(id,"all")],["Active matters",byStatus.active,clientMatters(id,"active")],["Closed matters",byStatus.closed,clientMatters(id,"closed")],["Archived matters",byStatus.archived,clientMatters(id,"archived")],["Upcoming hearings",upcoming,null]]);
  const list=active.length?'<ul class="summary-list">'+active.map(m=>'<li><div class="summary-entry"><div class="record-identity"><a class="record-name" href="'+esc(matterLink(m.id))+'">'+esc(m.title)+'</a><span class="record-code">'+esc(m.matter_code)+'</span><span>'+esc([m.case_number,m.forum].filter(Boolean).join(" · ")||"Case details not recorded")+'</span><span class="record-code">'+esc(m.stage)+'</span></div>'+statusPill("Active")+'</div></li>').join("")+'</ul>':'<p class="empty">No active associated matters.</p>';
  return cards+'<section class="panel"><div class="panel-head"><h2>Active matters</h2><a href="'+esc(clientMatters(id,"active"))+'">View all active matters</a></div><p class="module-note">Showing up to five associated matters.</p>'+list+'</section><section class="panel"><h2>Upcoming hearings</h2><p class="module-note">Scheduled dates from today (IST), linked to active associated matters. Showing up to five.</p>'+hearingRows(hearings,{withMatter:true})+'</section>';
}
