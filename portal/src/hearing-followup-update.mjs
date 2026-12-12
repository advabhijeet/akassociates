// HW-02B.2: inactive scheduled -> resolved hearing command. No route imports this module.
import {privateFields,validId} from "./private-read.mjs";
import {todayIST,validHearingDate} from "./hearing-mutations.mjs";
import {WORKFLOW_FIELDS} from "./hearing-workflow.mjs";

const encoder=new TextEncoder();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const revision=v=>typeof v==="string"&&(v==="initial"||uuid.test(v));
const rawValid=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{43}$/.test(v);
const now=()=>Math.floor(Date.now()/1000);
const key=raw=>crypto.subtle.importKey("raw",encoder.encode(raw),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("");
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const payload=(id,hr,mr,fr,n,e)=>encoder.encode(JSON.stringify(["ak-hearing-followup-v1","update",id,hr,mr,fr,n,e]));
const validTarget=(id,hr,mr,fr)=>validId(id)&&revision(hr)&&revision(mr)&&fr==="initial";
export async function followupUpdateToken(raw,id,hr,mr,fr="initial"){
  if(!rawValid(raw)||!validTarget(id,hr,mr,fr))throw Error("Invalid follow-up target");
  const n=crypto.randomUUID(),e=now()+900;
  return n+"."+e+"."+hex(await crypto.subtle.sign("HMAC",await key(raw),payload(id,hr,mr,fr,n,e)));
}
async function verify(raw,id,hr,mr,fr,token){
  const parts=token.split(".");
  if(parts.length!==3)return null;
  const [n,e,mac]=parts;
  if(!uuid.test(n)||!/^\d{10}$/.test(e)||!/^[a-f0-9]{64}$/.test(mac)||Number(e)<=now()||Number(e)>now()+900)return null;
  return await crypto.subtle.verify("HMAC",await key(raw),Uint8Array.from(mac.match(/../g),s=>parseInt(s,16)),payload(id,hr,mr,fr,n,Number(e)))?n:null;
}
const reasons={
  cancelled:["court_not_sitting","presiding_officer_unavailable","bench_not_constituted","cause_list_cancelled","administrative","other"],
  adjourned:["our_request","opposing_request","joint_request","court_direction","not_called"]
};
const clean=(v,max,multi=false)=>{
  if(typeof v!=="string")return undefined;
  const s=v.replace(/\r\n/g,"\n").trim();
  if(s.length>max||(multi?/[\u0000-\u0008\u000b-\u001f\u007f]/u:/[\u0000-\u001f\u007f]/u).test(s))return undefined;
  return s||null;
};
const keys=["hearing_date","status","disposition",...Object.keys(WORKFLOW_FIELDS)];
const snapshot=(r,followup)=>JSON.stringify({...Object.fromEntries(keys.map(k=>[k,r[k]??null])),...(followup?{followup}: {})});
const nextFields=["hearing_date","purpose","hearing_time","courtroom","bench","listing_type"];
const stmt=(db,sql,args=[])=>db.prepare(sql).bind(...args);

export function parseFollowupUpdate(f,owner){
  const required=["csrf","id","revision","matter_revision","followup_revision","disposition","next_kind"];
  const optional=["shared_notes",...(owner?["internal_notes"]:[])];
  const disposition=f.get("disposition"),kind=f.get("next_kind"),mode=f.get("successor_mode");
  if(!["heard","adjourned","cancelled"].includes(disposition)||!["date_fixed","date_awaited","order_awaited","disposed"].includes(kind))return null;
  if(disposition!=="heard"&&!["date_fixed","date_awaited"].includes(kind))return null;
  if(disposition!=="heard")required.push("reason_code");
  required.push(disposition==="cancelled"?"cancellation_reason":"outcome");
  optional.push("next_note");
  if(kind==="date_fixed"||kind==="order_awaited"){
    required.push("successor_mode");
    if(!["create","link",...(kind==="order_awaited"?["none"]:[])].includes(mode))return null;
    if(mode==="create"){
      required.push("next_hearing_date");
      optional.push(...nextFields.slice(1).map(k=>"next_"+k),"distinct_reason");
    }else if(mode==="link")required.push("successor_id","successor_revision");
    if(mode!=="none")optional.push("same_day_confirmed","earlier_date_reason","past_confirmed");
  }else if(mode!==null)return null;
  if([...f.keys()].some(k=>![...required,...optional].includes(k))||required.some(k=>f.getAll(k).length!==1)||optional.some(k=>f.getAll(k).length>1))return null;
  const id=f.get("id"),hr=f.get("revision"),mr=f.get("matter_revision"),fr=f.get("followup_revision");
  if(!validTarget(id,hr,mr,fr))return null;
  const reason=f.get("reason_code");
  if(disposition!=="heard"&&!reasons[disposition].includes(reason))return null;
  const changes={status:disposition==="cancelled"?"cancelled":"completed",disposition:disposition==="cancelled"?null:disposition,outcome:null,cancellation_reason:null};
  for(const k of ["shared_notes","internal_notes","outcome","cancellation_reason"])if(f.has(k)){
    const v=clean(f.get(k),WORKFLOW_FIELDS[k],true);
    if(v===undefined)return null;
    changes[k]=v;
  }
  if(!(disposition==="cancelled"?changes.cancellation_reason:changes.outcome))return null;
  const readText=(k,max)=>f.has(k)?clean(f.get(k),max,true):null;
  const note=readText("next_note",500),earlier=readText("earlier_date_reason",500),distinct=readText("distinct_reason",500);
  if([note,earlier,distinct].includes(undefined)||kind==="order_awaited"&&!note)return null;
  for(const k of ["same_day_confirmed","past_confirmed"])if(f.has(k)&&f.get(k)!=="yes")return null;
  if(f.has("earlier_date_reason")&&!earlier||f.has("distinct_reason")&&!distinct)return null;
  let target=null;
  if(mode==="create"){
    target={};
    for(const k of nextFields){
      const v=k==="hearing_date"?f.get("next_"+k):f.has("next_"+k)?clean(f.get("next_"+k),WORKFLOW_FIELDS[k]):null;
      if(v===undefined||k==="hearing_date"&&!validHearingDate(v)||k==="hearing_time"&&v!==null&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(v))return null;
      target[k]=v;
    }
  }else if(mode==="link"){
    target={id:f.get("successor_id"),revision:f.get("successor_revision")};
    if(!validId(target.id)||target.id===id||!revision(target.revision))return null;
  }
  return {id,hr,mr,fr,disposition,kind,mode,reason,changes,note,earlier,distinct,target,same:f.has("same_day_confirmed"),past:f.has("past_confirmed")};
}
export function validFollowupChronology(c,sourceDate,targetDate,today){
  if(!validHearingDate(sourceDate)||!validHearingDate(today))return false;
  if(c.disposition!=="cancelled"&&sourceDate>today)return false;
  if(!targetDate)return !c.same&&!c.earlier&&!c.past;
  if(!validHearingDate(targetDate))return false;
  if(c.same!==(targetDate===sourceDate)||!!c.earlier!==(targetDate<sourceDate)||c.past!==(targetDate<today))return false;
  return targetDate>=sourceDate||(c.disposition==="cancelled"&&sourceDate>today&&targetDate>=today&&!!c.earlier);
}

export async function mutateFollowupUpdate(db,p,access,raw,request,origin){
  const owner=p?.role==="owner";
  if(!["owner","associate"].includes(p?.role)||p.status!=="active"||!p.userId||!access||access.email!==p.email||!rawValid(raw))return {status:403};
  if(request.method!=="POST")return {status:405};
  if(new URL(request.url).pathname!=="/office/hearings/workflow/update")return {status:403};
  const parsed=await privateFields(request,origin,65536);
  if(parsed.status!==200)return {status:parsed.status};
  const c=parseFollowupUpdate(parsed.fields,owner);
  if(!c)return {status:400};
  const nonce=await verify(raw,c.id,c.hr,c.mr,c.fr,parsed.fields.get("csrf"));
  if(!nonce)return {status:403};
  const today=todayIST(),hash=b64(await crypto.subtle.digest("SHA-256",encoder.encode(raw)));
  const guard="EXISTS (SELECT 1 FROM portal_sessions s JOIN users u ON u.id=s.user_id JOIN staff_access_identities a ON a.user_id=u.id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND u.id=? AND u.status='active' AND u.role=? AND s.role=u.role AND s.email=? AND lower(trim(u.email))=s.email AND a.issuer=? AND a.subject=?) AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)";
  const ga=[hash,p.userId,p.role,p.email,access.issuer,access.subject,nonce];
  const scope=owner?"":" AND EXISTS (SELECT 1 FROM matter_assignments ma WHERE ma.matter_id=m.id AND ma.user_id=?)";
  const sa=owner?[]:[p.userId];
  const eligible="EXISTS (SELECT 1 FROM matters m WHERE m.id=hearings.matter_id AND m.status='active' AND m.revision=?"+scope+") AND NOT EXISTS (SELECT 1 FROM hearing_followups f WHERE f.source_hearing_id=hearings.id) AND NOT EXISTS (SELECT 1 FROM hearing_followup_history f WHERE f.source_hearing_id=hearings.id)";
  const ea=[c.mr,...sa];
  const where="id=? AND revision=? AND status='scheduled' AND disposition IS NULL AND "+guard+" AND "+eligible;
  const wa=[c.id,c.hr,...ga,...ea];
  const prior=await stmt(db,"SELECT "+keys.join(",")+",matter_id,published_at,published_by,(SELECT pub.audit_id FROM hearing_publications pub WHERE pub.audit_id=hearings.revision AND pub.hearing_id=hearings.id) AS publication_id FROM hearings WHERE "+where,wa).first();
  if(!prior)return {status:409};
  if((prior.published_at===null)!==(prior.published_by===null))return {status:409};
  const matter=prior.matter_id;
  let target=c.target,linkCondition="",linkArgs=[];
  // Only a scheduled, unclaimed leaf can become a successor. A leaf has no
  // outgoing current/history edge, so adding source -> leaf cannot close a cycle.
  const leaf="NOT EXISTS (SELECT 1 FROM hearing_followups f WHERE f.source_hearing_id=t.id OR f.successor_hearing_id=t.id) AND NOT EXISTS (SELECT 1 FROM hearing_followup_history f WHERE f.source_hearing_id=t.id)";
  if(c.mode==="link"){
    target=await stmt(db,"SELECT t.id,t.revision,"+nextFields.map(k=>"t."+k).join(",")+" FROM hearings t WHERE t.id=? AND t.matter_id=? AND t.revision=? AND t.status='scheduled' AND t.disposition IS NULL AND "+leaf,[c.target.id,matter,c.target.revision]).first();
    if(!target)return {status:409};
    linkCondition=" AND EXISTS (SELECT 1 FROM hearings t WHERE t.id=? AND t.matter_id=hearings.matter_id AND t.revision=? AND t.status='scheduled' AND t.disposition IS NULL AND "+nextFields.map(k=>"t."+k+" IS ?").join(" AND ")+" AND "+leaf+")";
    linkArgs=[target.id,target.revision,...nextFields.map(k=>target[k])];
  }
  if(!validFollowupChronology(c,prior.hearing_date,target?.hearing_date,today))return {status:400};
  const op=crypto.randomUUID(),child=c.mode==="create"?crypto.randomUUID():target?.id??null,childAudit=c.mode==="create"?crypto.randomUUID():null;
  if(c.mode==="create"){
    // Distinct listings are allowed, but a matching candidate requires an explicit reason.
    if(!c.distinct){
      linkCondition=" AND NOT EXISTS (SELECT 1 FROM hearings t WHERE t.matter_id=hearings.matter_id AND t.id<>hearings.id AND t.status='scheduled' AND t.hearing_date=? AND t.hearing_time IS ? AND t.purpose IS ?)";
      linkArgs=[target.hearing_date,target.hearing_time,target.purpose];
    }
  }
  const follow={reason_code:c.reason,next_kind:c.kind,successor_hearing_id:child,successor_date:target?.hearing_date??null,successor_time:target?.hearing_time??null,next_note:c.note,same_day_confirmed:c.same?1:0,earlier_date_reason:c.earlier,past_confirmed:c.past,distinct_reason:c.distinct,source_status:c.changes.status,source_disposition:c.changes.disposition};
  const full=JSON.stringify(follow),after=snapshot({...prior,...c.changes},follow),before=snapshot(prior);
  const changeKeys=Object.keys(c.changes),writes=[];
  // A fresh independent operation revision prevents downstream writes recognizing
  // a previous successful nonce as this transaction. The nonce is consumed by
  // a unique, non-ignoring audit insert, and every dependent write is gated on op.
  writes.push(stmt(db,"UPDATE hearings SET "+changeKeys.map(k=>k+"=?").join(",")+",revision=?,published_at=NULL,published_by=NULL WHERE "+where+" AND hearing_date=? AND published_at IS ? AND published_by IS ?"+linkCondition,[...Object.values(c.changes),op,...wa,prior.hearing_date,prior.published_at,prior.published_by,...linkArgs]));
  const gate="EXISTS (SELECT 1 FROM hearings h WHERE h.id=? AND h.revision=?)",g=[c.id,op];
  const add=(sql,args)=>writes.push(stmt(db,sql,args));
  const audit=(aid,action,id)=>add("INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'hearing',? WHERE "+gate,[aid,p.userId,action,id,...g]);
  const history=(aid,id,oldDate,oldStatus)=>add("INSERT INTO hearing_history(audit_id,hearing_id,previous_date,previous_status,resulting_date,resulting_status) SELECT ?,id,?,?,hearing_date,status FROM hearings WHERE id=? AND "+gate,[aid,oldDate,oldStatus,id,...g]);
  const revHistory=(aid,id,b,a,reason)=>add("INSERT INTO hearing_revision_history(audit_id,hearing_id,previous_snapshot,resulting_snapshot,actor_email,actor_name,reason) SELECT ?,?,?,?,u.email,u.display_name,? FROM users u WHERE u.id=? AND "+gate,[aid,id,b,a,reason,p.userId,...g]);
  audit(nonce,"hearing.followup.update",c.id);
  history(nonce,c.id,prior.hearing_date,prior.status);
  revHistory(nonce,c.id,before,after,c.distinct);
  let childSnapshot=null;
  if(childAudit){
    childSnapshot=snapshot({...target,status:"scheduled"});
    add("INSERT INTO hearings(id,matter_id,revision,"+nextFields.join(",")+") SELECT ?,?,?,"+nextFields.map(()=>"?").join(",")+" WHERE "+gate,[child,matter,childAudit,...nextFields.map(k=>target[k]),...g]);
    audit(childAudit,"hearing.create",child);
    history(childAudit,child,null,null);
    revHistory(childAudit,child,null,childSnapshot,null);
  }
  add("INSERT INTO hearing_followup_history(audit_id,source_hearing_id,matter_id,audit_action,resulting_snapshot,actor_email,actor_name,reason) SELECT ?,?,?,'hearing.followup.update',?,u.email,u.display_name,? FROM users u WHERE u.id=? AND "+gate,[nonce,c.id,matter,full,c.distinct,p.userId,...g]);
  add("INSERT INTO hearing_followups(source_hearing_id,matter_id,revision_audit_id,reason_code,next_kind,successor_hearing_id,next_note,same_day_confirmed,earlier_date_reason) SELECT ?,?,?,?,?,?,?,?,? WHERE "+gate,[c.id,matter,nonce,c.reason,c.kind,child,c.note,c.same?1:0,c.earlier,...g]);
  const withdrawal=prior.published_at!==null?crypto.randomUUID():null;
  if(withdrawal){
    audit(withdrawal,"hearing.invalidate-publication",c.id);
    add("INSERT INTO hearing_publication_withdrawals(audit_id,hearing_id,publication_id,reason) SELECT ?,?,?,? WHERE "+gate,[withdrawal,c.id,prior.publication_id,"Automatically withdrawn after hearing lifecycle revision; fresh approval required.",...g]);
  }
  // Mandatory in-transaction assertion. A NOT NULL failure rolls back the
  // entire D1 batch, including source revision and every audit/history row.
  const checks=[],args=[];
  const check=(sql,a)=>{checks.push("NOT EXISTS ("+sql+")");args.push(...a);};
  check("SELECT 1 FROM hearings WHERE id=? AND matter_id=? AND revision=? AND status=? AND disposition IS ? AND published_at IS NULL AND published_by IS NULL AND "+changeKeys.filter(k=>!["status","disposition"].includes(k)).map(k=>k+" IS ?").join(" AND "),[c.id,matter,op,c.changes.status,c.changes.disposition,...changeKeys.filter(k=>!["status","disposition"].includes(k)).map(k=>c.changes[k])]);
  check("SELECT 1 FROM matters WHERE id=? AND revision=? AND status='active'",[matter,c.mr]);
  check("SELECT 1 FROM audit_events WHERE id=? AND actor_id=? AND action='hearing.followup.update' AND resource_type='hearing' AND resource_id=?",[nonce,p.userId,c.id]);
  check("SELECT 1 FROM hearing_history WHERE audit_id=? AND hearing_id=? AND previous_date=? AND previous_status='scheduled' AND resulting_date=? AND resulting_status=?",[nonce,c.id,prior.hearing_date,prior.hearing_date,c.changes.status]);
  check("SELECT 1 FROM hearing_revision_history WHERE audit_id=? AND hearing_id=? AND previous_snapshot=? AND resulting_snapshot=?",[nonce,c.id,before,after]);
  check("SELECT 1 FROM hearing_followup_history WHERE audit_id=? AND source_hearing_id=? AND matter_id=? AND previous_revision_audit_id IS NULL AND resulting_snapshot=? AND actor_email=?",[nonce,c.id,matter,full,p.email]);
  check("SELECT 1 FROM hearing_followups WHERE source_hearing_id=? AND matter_id=? AND revision_audit_id=? AND reason_code IS ? AND next_kind=? AND successor_hearing_id IS ? AND next_note IS ? AND same_day_confirmed=? AND earlier_date_reason IS ?",[c.id,matter,nonce,c.reason,c.kind,child,c.note,c.same?1:0,c.earlier]);
  if(child){
    check("SELECT 1 FROM hearings t WHERE t.id=? AND t.matter_id=? AND t.revision=? AND t.status='scheduled' AND t.disposition IS NULL AND "+nextFields.map(k=>"t."+k+" IS ?").join(" AND ")+" AND NOT EXISTS (SELECT 1 FROM hearing_followups f WHERE f.source_hearing_id=t.id)",[child,matter,childAudit??target.revision,...nextFields.map(k=>target[k])]);
  }
  if(childAudit){
    check("SELECT 1 FROM hearings WHERE id=? AND shared_notes IS NULL AND internal_notes IS NULL AND outcome IS NULL AND cancellation_reason IS NULL AND published_at IS NULL AND published_by IS NULL AND client_summary IS NULL",[child]);
    check("SELECT 1 FROM audit_events WHERE id=? AND actor_id=? AND action='hearing.create' AND resource_type='hearing' AND resource_id=?",[childAudit,p.userId,child]);
    check("SELECT 1 FROM hearing_history WHERE audit_id=? AND hearing_id=? AND previous_date IS NULL AND previous_status IS NULL AND resulting_date=? AND resulting_status='scheduled'",[childAudit,child,target.hearing_date]);
    check("SELECT 1 FROM hearing_revision_history WHERE audit_id=? AND hearing_id=? AND previous_snapshot IS NULL AND resulting_snapshot=?",[childAudit,child,childSnapshot]);
  }
  if(withdrawal)check("SELECT 1 FROM hearing_publication_withdrawals w JOIN audit_events a ON a.id=w.audit_id WHERE w.audit_id=? AND w.hearing_id=? AND w.publication_id IS ? AND a.actor_id=? AND a.action='hearing.invalidate-publication' AND a.resource_type='hearing' AND a.resource_id=?",[withdrawal,c.id,prior.publication_id,p.userId,c.id]);
  // Split integrity checks to keep each D1 statement below its binding limit.
  // Each assertion is part of the same batch and has zero changes on success.
  const expected=writes.length;
  let group=[],bound=[];
  // checks currently have variable bindings; count literal placeholders.
  let pos=0;
  const flush=()=>{if(group.length)add("INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT NULL,?,'hearing.followup-integrity','hearing',? WHERE "+gate+" AND ("+group.join(" OR ")+")",[p.userId,c.id,...g,...bound]);group=[];bound=[];};
  for(const sql of checks){const n=(sql.match(/\?/g)||[]).length;if(bound.length+n>80)flush();group.push(sql);bound.push(...args.slice(pos,pos+n));pos+=n;}
  flush();
  // If earlier flushes were required, distinguish write statements from assertions by
  // capturing their count before building checks rather than accepting partial changes.
  const results=await db.batch(writes),counts=results?.map(r=>r?.meta?.changes);
  if(counts?.length===writes.length&&counts.every(n=>n===0))return {status:409};
  if(counts?.length===writes.length&&counts[0]===1&&counts.slice(0,expected).every(n=>n===1)&&counts.slice(expected).every(n=>n===0))return {status:303,id:c.id,matterId:matter,successorId:child};
  throw Error("Hearing follow-up unavailable");
}
