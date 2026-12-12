// HW-02B.4: inactive, office-only operational read model. No live route imports it.
// All queries use the same scoped CTE and explicit allowlisted projection.
import {associateMatterScope} from "./associate-scope.mjs";
import {todayIST,validHearingDate} from "./hearing-mutations.mjs";
import {validId,validPage} from "./private-read.mjs";

export const HEARING_PAGE_SIZE=25;
export const HEARING_FILTERS=Object.freeze({
  today:"Today",week:"Next 7 days",upcoming:"All upcoming",
  overdue:"Pending Update","pending-update":"Pending Update",
  "date-awaited":"Next Date Awaited","order-awaited":"Order Awaited",
  heard:"Heard",adjourned:"Adjourned",completed:"Completed",
  cancelled:"Cancelled",disposed:"Disposed",all:"All hearings"
});
const filterKeys=Object.keys(HEARING_FILTERS);
const validStatus=s=>typeof s==="string"&&Object.hasOwn(HEARING_FILTERS,s);
const countKeys=filterKeys.filter(k=>k!=="pending-update");
const predicates={
  today:"operational=1 AND listing_status='scheduled' AND hearing_date=day",
  week:"operational=1 AND listing_status='scheduled' AND hearing_date>=day AND hearing_date<week_end",
  upcoming:"operational=1 AND listing_status='scheduled' AND hearing_date>=day",
  overdue:"operational=1 AND listing_status='scheduled' AND hearing_date<day",
  "date-awaited":"operational=1 AND next_kind='date_awaited' AND successor_id IS NULL",
  "order-awaited":"operational=1 AND next_kind='order_awaited' AND successor_id IS NULL",
  heard:"listing_status='heard'",
  adjourned:"listing_status='adjourned'",
  completed:"status='completed'",
  cancelled:"status='cancelled'",
  disposed:"next_kind='disposed' AND successor_id IS NULL",
  all:"1=1"
};
predicates["pending-update"]=predicates.overdue;
const countName=k=>"count_"+k.replace(/-/g,"_");
const columns=[
  "id","matter_id","matter_code","title","case_number","forum","matter_status",
  "hearing_date","hearing_time","purpose","courtroom","bench","listing_type",
  "status","disposition","listing_status","operational","pending_update",
  "followup_state","next_kind","successor_id","successor_date","successor_time",
  "successor_status","successor_disposition","predecessor_id","predecessor_kind",
  "reserved_listing","operational_queue"
];
const civil=col=>"("+col+" GLOB '[12][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND "+col+">='1900-01-01' AND "+col+"<='2099-12-31' AND date("+col+",'+0 days')="+col+")";
const compatible=(h,f)=>"(("+h+".status='completed' AND "+h+".disposition='heard' AND "+f+".reason_code IS NULL) OR ("+h+".status='completed' AND "+h+".disposition='adjourned' AND "+f+".reason_code IN ('our_request','opposing_request','joint_request','court_direction','not_called','other') AND "+f+".next_kind IN ('date_fixed','date_awaited')) OR ("+h+".status='cancelled' AND "+h+".disposition IS NULL AND "+f+".reason_code IN ('court_not_sitting','presiding_officer_unavailable','bench_not_constituted','cause_list_cancelled','administrative','other') AND "+f+".next_kind IN ('date_fixed','date_awaited')))";
const snapshotFields=["reason_code","next_kind","successor_hearing_id","next_note","same_day_confirmed","earlier_date_reason"];
const matching=snapshotFields.map(k=>"json_type(v.resulting_snapshot,'$."+k+"') IS NOT NULL AND json_extract(v.resulting_snapshot,'$."+k+"') IS f."+k).join(" AND ");
const validLifecycle=h=>"(("+h+".status='scheduled' AND "+h+".disposition IS NULL) OR "+h+".status='completed' OR ("+h+".status='cancelled' AND "+h+".disposition IS NULL))";
const edgeChronology="((s.hearing_date>h.hearing_date AND f.same_day_confirmed=0 AND f.earlier_date_reason IS NULL) OR (s.hearing_date=h.hearing_date AND f.same_day_confirmed=1 AND f.earlier_date_reason IS NULL) OR (s.hearing_date<h.hearing_date AND h.status='cancelled' AND f.same_day_confirmed=0 AND f.earlier_date_reason IS NOT NULL))";
// A malformed current row is neither an explicit awaited action nor legacy
// unknown. It is projected as inconsistent, without exposing its private data.
// Current valid links are scoped by both endpoints and matched to the tip;
// no recursive traversal is needed to select a leaf (no outgoing successor).
function cte(p,matterId,day,weekEnd,hearingId=null){
  const owner=p?.role==="owner";
  if(!["owner","associate"].includes(p?.role)||p.status!=="active"||!validId(p.userId))throw Error("Authorized legal role required");
  const scope=owner?"EXISTS (SELECT 1 FROM users u JOIN staff_access_identities sa ON sa.user_id=u.id WHERE u.id=? AND u.role='owner' AND u.status='active')":associateMatterScope;
  const args=[day,weekEnd,p.userId,...(matterId===null?[]:[matterId]),...(hearingId===null?[]:[hearingId])];
  return {args,sql:
    "WITH clock AS (SELECT ? AS day,? AS week_end),"+
    " scoped_matters AS (SELECT m.id,m.matter_code,m.title,m.case_number,m.forum,m.status FROM matters m WHERE "+scope+(matterId===null?"":" AND m.id=?")+(hearingId===null?"":" AND m.id=(SELECT matter_id FROM hearings WHERE id=?)")+"),"+
    " scoped_hearings AS (SELECT h.id,h.matter_id,h.hearing_date,h.hearing_time,h.purpose,h.courtroom,h.bench,h.listing_type,h.status,h.disposition,m.matter_code,m.title,m.case_number,m.forum,m.status matter_status FROM scoped_matters m JOIN hearings h ON h.matter_id=m.id),"+
    " valid_followups AS (SELECT f.source_hearing_id,f.matter_id,f.next_kind,f.successor_hearing_id,s.hearing_date successor_date,s.hearing_time successor_time,s.status successor_status,s.disposition successor_disposition FROM hearing_followups f JOIN scoped_hearings h ON h.id=f.source_hearing_id AND h.matter_id=f.matter_id JOIN hearing_followup_history v ON v.audit_id=f.revision_audit_id AND v.source_hearing_id=f.source_hearing_id AND v.matter_id=f.matter_id LEFT JOIN scoped_hearings s ON s.id=f.successor_hearing_id AND s.matter_id=f.matter_id WHERE "+compatible("h","f")+" AND "+civil("h.hearing_date")+" AND NOT EXISTS (SELECT 1 FROM hearing_followup_history n WHERE n.previous_revision_audit_id=v.audit_id AND n.source_hearing_id=f.source_hearing_id AND n.matter_id=f.matter_id) AND "+matching+" AND json_type(v.resulting_snapshot,'$.source_status') IS NOT NULL AND json_type(v.resulting_snapshot,'$.source_disposition') IS NOT NULL AND json_type(v.resulting_snapshot,'$.successor_date') IS NOT NULL AND json_type(v.resulting_snapshot,'$.successor_time') IS NOT NULL AND json_extract(v.resulting_snapshot,'$.source_status') IS h.status AND json_extract(v.resulting_snapshot,'$.source_disposition') IS h.disposition AND json_extract(v.resulting_snapshot,'$.successor_date') IS s.hearing_date AND json_extract(v.resulting_snapshot,'$.successor_time') IS s.hearing_time AND (f.next_kind<>'order_awaited' OR f.next_note IS NOT NULL) AND (f.successor_hearing_id IS NULL OR (s.id IS NOT NULL AND s.id<>h.id AND "+civil("s.hearing_date")+" AND "+validLifecycle("s")+" AND "+edgeChronology+"))),"+
    " classified AS (SELECT h.*,clock.day,clock.week_end,CASE WHEN h.matter_status='active' THEN 1 ELSE 0 END operational,"+
    " CASE WHEN NOT COALESCE("+civil("h.hearing_date")+",0) THEN 'inconsistent' WHEN h.status='scheduled' AND h.disposition IS NULL AND raw.source_hearing_id IS NULL AND NOT EXISTS (SELECT 1 FROM hearing_followup_history x WHERE x.source_hearing_id=h.id AND x.matter_id=h.matter_id) THEN 'scheduled' WHEN h.status='completed' AND h.disposition='heard' THEN 'heard' WHEN h.status='completed' AND h.disposition='adjourned' THEN 'adjourned' WHEN h.status='completed' AND h.disposition IS NULL THEN 'completed-legacy' WHEN h.status='cancelled' AND h.disposition IS NULL THEN 'cancelled' ELSE 'inconsistent' END listing_status,"+
    " CASE WHEN NOT COALESCE("+civil("h.hearing_date")+",0) OR NOT "+validLifecycle("h")+" THEN 'inconsistent' WHEN f.source_hearing_id IS NOT NULL THEN 'recorded' WHEN raw.source_hearing_id IS NOT NULL OR EXISTS (SELECT 1 FROM hearing_followup_history x WHERE x.source_hearing_id=h.id AND x.matter_id=h.matter_id) THEN 'inconsistent' WHEN h.status='scheduled' AND h.disposition IS NULL THEN 'not-applicable' WHEN (h.status='completed' OR (h.status='cancelled' AND h.disposition IS NULL)) THEN 'legacy-unknown' ELSE 'inconsistent' END followup_state,"+
    " f.next_kind,f.successor_hearing_id successor_id,f.successor_date,f.successor_time,f.successor_status,f.successor_disposition,p.source_hearing_id predecessor_id,p.next_kind predecessor_kind"+
    " FROM scoped_hearings h CROSS JOIN clock LEFT JOIN hearing_followups raw ON raw.source_hearing_id=h.id AND raw.matter_id=h.matter_id LEFT JOIN valid_followups f ON f.source_hearing_id=h.id AND f.matter_id=h.matter_id LEFT JOIN valid_followups p ON p.successor_hearing_id=h.id AND p.matter_id=h.matter_id),"+
    " projected AS (SELECT classified.*,CASE WHEN operational=1 AND listing_status='scheduled' AND hearing_date<day THEN 1 ELSE 0 END pending_update,CASE WHEN listing_status='scheduled' AND predecessor_kind='order_awaited' THEN 1 ELSE 0 END reserved_listing,CASE WHEN operational=1 AND listing_status='scheduled' AND hearing_date<day THEN 'pending-update' WHEN operational=1 AND next_kind='date_awaited' AND successor_id IS NULL THEN 'date-awaited' WHEN operational=1 AND next_kind='order_awaited' AND successor_id IS NULL THEN 'order-awaited' ELSE NULL END operational_queue FROM classified)"
  };
}
const countSQL=countKeys.map(k=>"COUNT(CASE WHEN "+predicates[k]+" THEN 1 END) AS "+countName(k)).join(",");
const order=desc=>"hearing_date "+(desc?"DESC":"ASC")+",CASE WHEN hearing_time IS NULL OR hearing_time='' THEN 1 ELSE 0 END,hearing_time ASC,id ASC";
const safeCount=n=>Number.isSafeInteger(n)&&n>=0;
const pick=(r,keys)=>Object.fromEntries(keys.map(k=>[k,r[k]??null]));
export function hearingListingLabel(record){
  if(record.pending_update===1)return "Pending Update";
  return ({scheduled:"Scheduled",heard:"Heard",adjourned:"Adjourned",cancelled:"Cancelled","completed-legacy":"Completed (legacy)",inconsistent:"Unclassified / inconsistent"})[record.listing_status]??"Unclassified / inconsistent";
}
export function hearingFollowupLabel(record){
  if(record.followup_state==="inconsistent")return "Follow-up inconsistent";
  if(record.followup_state==="legacy-unknown")return "Next action not recorded";
  if(record.followup_state!=="recorded")return null;
  if(record.next_kind==="order_awaited"&&record.successor_id!==null)return record.successor_status==="scheduled"?"Order awaited · listing fixed":"Order awaited · listing resolved";
  return ({date_fixed:"Date fixed",date_awaited:"Next Date Awaited",order_awaited:"Order Awaited",disposed:"Disposed"})[record.next_kind]??null;
}
// One SQL statement produces the count, clamped page, matter scope and next
// scheduled date from the same snapshot. Empty results retain a metadata row.
export async function hearingOperationalPage(db,p,{status="week",matterId=null,page=1,day=todayIST()}={}){
  if(!validStatus(status)||matterId!==null&&!validId(matterId)||!Number.isSafeInteger(page)||!validPage(String(page))||!validHearingDate(day))throw Error("Invalid hearing projection request");
  const end=new Date(day+"T00:00:00Z");end.setUTCDate(end.getUTCDate()+7);
  const weekEnd=end.toISOString().slice(0,10),base=cte(p,matterId,day,weekEnd);
  const countKey=countName(status==="pending-update"?"overdue":status);
  const descending=["overdue","pending-update","date-awaited","order-awaited","heard","adjourned","completed","cancelled","disposed","all"].includes(status);
  const ordering=order(descending);
  const sql=base.sql+
    ", stats AS (SELECT "+countSQL+",COUNT(CASE WHEN followup_state='inconsistent' OR listing_status='inconsistent' THEN 1 END) inconsistent_count,COUNT(CASE WHEN followup_state='legacy-unknown' THEN 1 END) legacy_unknown_count,COUNT(CASE WHEN operational=1 AND reserved_listing=1 THEN 1 END) reserved_listing_count FROM projected),"+
    " limits AS (SELECT stats.*,max(1,CAST(("+countKey+"+24)/25 AS INTEGER)) pages FROM stats),"+
    " bounds AS (SELECT limits.*,min(?,pages) page FROM limits),"+
    " selected AS (SELECT "+columns.join(",")+" FROM projected WHERE "+predicates[status]+" ORDER BY "+ordering+" LIMIT 25 OFFSET (SELECT (page-1)*25 FROM bounds)),"+
    " next_listing AS (SELECT id,hearing_date,hearing_time FROM projected WHERE "+predicates.upcoming+" ORDER BY "+order(false)+" LIMIT 1)"+
    " SELECT b.*,m.id selected_matter_id,m.status selected_matter_status,m.matter_code selected_matter_code,m.title selected_matter_title,n.id next_listing_id,n.hearing_date next_listing_date,n.hearing_time next_listing_time,"+columns.map(k=>"s."+k).join(",")+" FROM bounds b LEFT JOIN selected s ON 1=1 LEFT JOIN next_listing n ON 1=1 LEFT JOIN scoped_matters m ON m.id=? ORDER BY s.hearing_date "+(descending?"DESC":"ASC")+",CASE WHEN s.hearing_time IS NULL OR s.hearing_time='' THEN 1 ELSE 0 END,s.hearing_time,s.id";
  const result=await db.prepare(sql).bind(...base.args,page,matterId).all(),rows=result?.results;
  if(!Array.isArray(rows)||!rows.length)throw Error("Hearing projection unavailable");
  const first=rows[0];
  if(matterId!==null&&first.selected_matter_id!==matterId)return null;
  const counts=Object.fromEntries(countKeys.map(k=>[k,first[countName(k)]]));
  counts["pending-update"]=counts.overdue;
  const extra={inconsistent:first.inconsistent_count,legacy_unknown:first.legacy_unknown_count,reserved_listing:first.reserved_listing_count};
  if(!Object.values({...counts,...extra}).every(safeCount)||!safeCount(first.page)||!safeCount(first.pages)||first.page<1||first.pages<first.page)throw Error("Hearing projection count unavailable");
  const records=rows.filter(r=>r.id!==null).map(r=>({...pick(r,columns),label:hearingListingLabel(r),followup_label:hearingFollowupLabel(r)}));
  if(records.length>HEARING_PAGE_SIZE||records.length!==Math.min(HEARING_PAGE_SIZE,Math.max(0,counts[status]-(first.page-1)*HEARING_PAGE_SIZE)))throw Error("Hearing projection page unavailable");
  return {status,day,weekEnd,page:first.page,pages:first.pages,total:counts[status],counts,diagnostics:extra,records,matter:matterId===null?null:{id:first.selected_matter_id,status:first.selected_matter_status,matter_code:first.selected_matter_code,title:first.selected_matter_title},nextListing:first.next_listing_id===null?null:{id:first.next_listing_id,hearing_date:first.next_listing_date,hearing_time:first.next_listing_time}};
}
// Parse the existing GET directory contract without touching live route handlers.
export function parseHearingOperationalQuery(url){
  if(url.pathname!=="/office/hearings"||[...url.searchParams.keys()].some(k=>!["status","matter_id","page"].includes(k)||url.searchParams.getAll(k).length!==1))return null;
  const status=url.searchParams.get("status")??"week",matterId=url.searchParams.get("matter_id"),page=url.searchParams.get("page")??"1";
  return validStatus(status)&&(matterId===null||validId(matterId))&&validPage(page)?{status,matterId,page:Number(page)}:null;
}
export async function hearingMatterOverview(db,p,matterId,{day=todayIST()}={}){
  if(!validId(matterId))throw Error("Invalid matter projection request");
  const result=await hearingOperationalPage(db,p,{status:"week",matterId,day});
  if(!result)return null;
  const {matter,counts,diagnostics,nextListing}=result;
  return {matter,nextListing,counts:{today:counts.today,week:counts.week,upcoming:counts.upcoming,pending_update:counts.overdue,date_awaited:counts["date-awaited"],order_awaited:counts["order-awaited"],disposed:counts.disposed,reserved_listing:diagnostics.reserved_listing,legacy_unknown:diagnostics.legacy_unknown,inconsistent:diagnostics.inconsistent}};
}


// Single-record version of the same scoped projection, not a scan of paginated lists.
export async function hearingOperationalDetail(db,p,id,{day=todayIST()}={}){
  if(!validId(id)||!validHearingDate(day))throw Error("Invalid hearing detail request");
  const end=new Date(day+"T00:00:00Z");end.setUTCDate(end.getUTCDate()+7);
  const base=cte(p,null,day,end.toISOString().slice(0,10),id);
  const sql=base.sql+" SELECT "+columns.join(",")+" FROM projected WHERE id=?";
  const row=await db.prepare(sql).bind(...base.args,id).first();
  return row?{...pick(row,columns),label:hearingListingLabel(row),followup_label:hearingFollowupLabel(row)}:null;
}
