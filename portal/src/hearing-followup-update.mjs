// HW-02B.2–3: inactive hearing update, terminal follow-up and listing correction. No route imports this module.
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
const payload=(action,id,hr,mr,fr,n,e)=>encoder.encode(JSON.stringify(["ak-hearing-followup-v1",action,id,hr,mr,fr,n,e]));
const validTarget=(id,hr,mr,fr)=>validId(id)&&revision(hr)&&revision(mr)&&fr==="initial";
const terminalActions=new Set(["resolve-followup","enrich-followup","correct-followup"]);
const terminalTarget=(action,id,hr,mr,fr)=>validId(id)&&revision(hr)&&revision(mr)&&(["revise-listing","edit-particulars","correct-record"].includes(action)?revision(fr):terminalActions.has(action)&&(action==="enrich-followup"?fr==="initial":uuid.test(fr)));
export async function followupActionToken(raw,action,id,hr,mr,fr){
  if(!rawValid(raw)||!terminalTarget(action,id,hr,mr,fr))throw Error("Invalid follow-up target");
  const n=crypto.randomUUID(),e=now()+900;
  return n+"."+e+"."+hex(await crypto.subtle.sign("HMAC",await key(raw),payload(action,id,hr,mr,fr,n,e)));
}
export async function followupUpdateToken(raw,id,hr,mr,fr="initial"){
  if(!rawValid(raw)||!validTarget(id,hr,mr,fr))throw Error("Invalid follow-up target");
  const n=crypto.randomUUID(),e=now()+900;
  return n+"."+e+"."+hex(await crypto.subtle.sign("HMAC",await key(raw),payload("update",id,hr,mr,fr,n,e)));
}
async function verify(raw,action,id,hr,mr,fr,token){
  const parts=token.split(".");
  if(parts.length!==3)return null;
  const [n,e,mac]=parts;
  if(!uuid.test(n)||!/^\d{10}$/.test(e)||!/^[a-f0-9]{64}$/.test(mac)||Number(e)<=now()||Number(e)>now()+900)return null;
  return await crypto.subtle.verify("HMAC",await key(raw),Uint8Array.from(mac.match(/../g),s=>parseInt(s,16)),payload(action,id,hr,mr,fr,n,Number(e)))?n:null;
}
const reasons={
  cancelled:["court_not_sitting","presiding_officer_unavailable","bench_not_constituted","cause_list_cancelled","administrative","other"],
  adjourned:["our_request","opposing_request","joint_request","court_direction","not_called","other"]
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

// Terminal commands share the same atomic engine. They never edit the original
// proceedings, except explicit Owner classification of an unknown legacy listing.
export function parseFollowupAction(f,owner,action){
  if(!terminalActions.has(action)||(!owner&&action!=="resolve-followup"))return null;
  const hr=f.get("revision"),mr=f.get("matter_revision"),fr=f.get("followup_revision"),id=f.get("id");
  if(!terminalTarget(action,id,hr,mr,fr))return null;
  const reason=clean(f.get("reason"),500,true),factDate=f.get("fact_date");
  if(!reason||!validHearingDate(factDate)||f.getAll("reason").length!==1||f.getAll("fact_date").length!==1)return null;
  const oldTargetRevision=f.get("old_successor_revision");
  if(f.has("old_successor_revision")&&(action!=="correct-followup"||f.getAll("old_successor_revision").length!==1||!revision(oldTargetRevision)))return null;
  for(const k of ["internal_notes","shared_notes","outcome","cancellation_reason"])if(f.has(k))return null;
  const legacyOutcome=f.has("legacy_outcome")?clean(f.get("legacy_outcome"),4000,true):null;
  if(f.has("legacy_outcome")&&(action!=="enrich-followup"||f.getAll("legacy_outcome").length!==1||!legacyOutcome))return null;
  if(f.getAll("followup_revision").length!==1)return null;
  const copy=new URLSearchParams(f);
  for(const k of ["reason","fact_date","old_successor_revision","legacy_outcome"])copy.delete(k);
  copy.set("followup_revision","initial");
  copy.set(f.get("disposition")==="cancelled"?"cancellation_reason":"outcome","Terminal command validation only");
  const c=parseFollowupUpdate(copy,owner);
  if(!c)return null;
  return {...c,fr,actionReason:reason,factDate,oldTargetRevision,legacyOutcome};
}
export function validTerminalTransition(action,prior,c,today){
  const classification=prior.status==="cancelled"&&prior.disposition===null?"cancelled":prior.status==="completed"?prior.disposition:null;
  if(c.factDate>today||c.factDate<prior.hearing_date&&c.disposition!=="cancelled")return false;
  if(action==="enrich-followup"){
    if(prior.followup_id!==null)return false;
    if(classification===null)return prior.status==="completed"&&prior.disposition===null&&["heard","adjourned"].includes(c.disposition)&&!!c.legacyOutcome;
    return classification===c.disposition&&!c.legacyOutcome;
  }
  if(classification!==c.disposition||c.legacyOutcome||prior.followup_id===null)return false;
  if(action==="correct-followup")return true;
  if(c.reason!==prior.followup_reason||prior.successor_id!==null)return false;
  if(prior.followup_kind==="date_awaited")return c.kind==="date_fixed";
  if(prior.followup_kind==="order_awaited")return ["date_fixed","date_awaited","disposed"].includes(c.kind)||c.kind==="order_awaited"&&c.mode!=="none";
  return false;
}
export async function mutateFollowupUpdate(db,p,access,raw,request,origin){
  return mutateCommand(db,p,access,raw,request,origin,"update");
}
export async function mutateFollowupAction(db,p,access,raw,request,origin,action){
  if(!terminalActions.has(action))return {status:403};
  return mutateCommand(db,p,access,raw,request,origin,action);
}
async function mutateCommand(db,p,access,raw,request,origin,action){
  const root=action==="update",enrich=action==="enrich-followup";
  const owner=p?.role==="owner";
  if(!["owner","associate"].includes(p?.role)||p.status!=="active"||!p.userId||!access||access.email!==p.email||!rawValid(raw))return {status:403};
  if(request.method!=="POST")return {status:405};
  if(new URL(request.url).pathname!=="/office/hearings/workflow/"+action||!root&&!owner&&action!=="resolve-followup")return {status:403};
  const parsed=await privateFields(request,origin,65536);
  if(parsed.status!==200)return {status:parsed.status};
  const c=root?parseFollowupUpdate(parsed.fields,owner):parseFollowupAction(parsed.fields,owner,action);
  if(!c)return {status:400};
  const nonce=await verify(raw,action,c.id,c.hr,c.mr,c.fr,parsed.fields.get("csrf"));
  if(!nonce)return {status:403};
  const today=todayIST(),hash=b64(await crypto.subtle.digest("SHA-256",encoder.encode(raw)));
  const guard="EXISTS (SELECT 1 FROM portal_sessions s JOIN users u ON u.id=s.user_id JOIN staff_access_identities a ON a.user_id=u.id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND u.id=? AND u.status='active' AND u.role=? AND s.role=u.role AND s.email=? AND lower(trim(u.email))=s.email AND a.issuer=? AND a.subject=?) AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)";
  const ga=[hash,p.userId,p.role,p.email,access.issuer,access.subject,nonce];
  const scope=owner?"":" AND EXISTS (SELECT 1 FROM matter_assignments ma WHERE ma.matter_id=m.id AND ma.user_id=?)";
  const sa=owner?[]:[p.userId];
  const noFollowup="NOT EXISTS (SELECT 1 FROM hearing_followups f WHERE f.source_hearing_id=hearings.id) AND NOT EXISTS (SELECT 1 FROM hearing_followup_history f WHERE f.source_hearing_id=hearings.id)";
  const tip="EXISTS (SELECT 1 FROM hearing_followups f JOIN hearing_followup_history h ON h.audit_id=f.revision_audit_id AND h.source_hearing_id=f.source_hearing_id AND h.matter_id=f.matter_id WHERE f.source_hearing_id=hearings.id AND f.matter_id=hearings.matter_id AND f.revision_audit_id=? AND NOT EXISTS (SELECT 1 FROM hearing_followup_history n WHERE n.previous_revision_audit_id=h.audit_id))";
  const eligible="EXISTS (SELECT 1 FROM matters m WHERE m.id=hearings.matter_id AND m.status='active' AND m.revision=?"+scope+") AND "+(root||enrich?noFollowup:tip);
  const ea=[c.mr,...sa,...(root||enrich?[]:[c.fr])];
  const where="id=? AND revision=? AND "+(root?"status='scheduled' AND disposition IS NULL":"status IN ('completed','cancelled')")+" AND "+guard+" AND "+eligible;
  const wa=[c.id,c.hr,...ga,...ea];
  const prior=await stmt(db,"SELECT "+keys.join(",")+",matter_id,published_at,published_by,(SELECT pub.audit_id FROM hearing_publications pub WHERE pub.audit_id=hearings.revision AND pub.hearing_id=hearings.id) AS publication_id FROM hearings WHERE "+where,wa).first();
  if(!prior)return {status:409};
  if((prior.published_at===null)!==(prior.published_by===null))return {status:409};
  const matter=prior.matter_id;
  let previous=null,previousJSON=null,oldTarget=null,oldCondition="",oldArgs=[];
  if(!root){
    const current=await stmt(db,"SELECT f.*,h.resulting_snapshot FROM hearing_followups f JOIN hearing_followup_history h ON h.audit_id=f.revision_audit_id WHERE f.source_hearing_id=? AND f.matter_id=? AND f.revision_audit_id=?",[c.id,matter,c.fr]).first();
    if(!enrich&&!current)return {status:409};
    Object.assign(prior,{followup_id:current?.revision_audit_id??null,followup_reason:current?.reason_code??null,followup_kind:current?.next_kind??null,successor_id:current?.successor_hearing_id??null});
    if(!validTerminalTransition(action,prior,c,today))return {status:400};
    if(current){
      previousJSON=current.resulting_snapshot;
      previous=JSON.parse(previousJSON);
      if(action==="resolve-followup"&&previous.fact_date&&c.factDate<previous.fact_date)return {status:400};
      const matching=["reason_code","next_kind","successor_hearing_id","next_note","same_day_confirmed","earlier_date_reason"].every(k=>previous[k]===current[k])&&previous.source_status===prior.status&&previous.source_disposition===prior.disposition;
      if(!matching||current.successor_hearing_id!==null&&!c.oldTargetRevision||current.successor_hearing_id===null&&c.oldTargetRevision!==null)return {status:409};
      oldCondition=" AND EXISTS (SELECT 1 FROM hearing_followups f JOIN hearing_followup_history h ON h.audit_id=f.revision_audit_id WHERE f.source_hearing_id=hearings.id AND f.revision_audit_id=? AND h.resulting_snapshot=? AND "+["reason_code","next_kind","successor_hearing_id","next_note","same_day_confirmed","earlier_date_reason"].map(k=>"f."+k+" IS ?").join(" AND ")+")";
      oldArgs=[c.fr,previousJSON,...["reason_code","next_kind","successor_hearing_id","next_note","same_day_confirmed","earlier_date_reason"].map(k=>current[k])];
      if(current.successor_hearing_id){
        oldTarget=await stmt(db,"SELECT id,revision,hearing_date,hearing_time FROM hearings WHERE id=? AND matter_id=? AND revision=?",[current.successor_hearing_id,matter,c.oldTargetRevision]).first();
        if(!oldTarget||oldTarget.hearing_date!==previous.successor_date||oldTarget.hearing_time!==previous.successor_time)return {status:409};
        oldCondition+=" AND EXISTS (SELECT 1 FROM hearings t WHERE t.id=? AND t.matter_id=hearings.matter_id AND t.revision=? AND t.hearing_date=? AND t.hearing_time IS ?)";
        oldArgs.push(oldTarget.id,oldTarget.revision,oldTarget.hearing_date,oldTarget.hearing_time);
      }
    }else if(c.oldTargetRevision!==null)return {status:400};
    // Terminal amendments preserve original factual proceedings and notes.
    c.changes={status:prior.status,disposition:prior.disposition,outcome:prior.outcome,cancellation_reason:prior.cancellation_reason};
    if(enrich&&prior.status==="completed"&&prior.disposition===null){
      c.changes.disposition=c.disposition;
      c.changes.outcome=c.legacyOutcome;
    }
  }
  let target=c.target,linkCondition="",linkArgs=[];
  // Only a scheduled, unclaimed leaf can become a successor. A leaf has no
  // outgoing current/history edge, so adding source -> leaf cannot close a cycle.
  const leaf="NOT EXISTS (SELECT 1 FROM hearing_followups f WHERE f.source_hearing_id=t.id OR (f.successor_hearing_id=t.id AND f.source_hearing_id<>?)) AND NOT EXISTS (SELECT 1 FROM hearing_followup_history f WHERE f.source_hearing_id=t.id)";
  if(c.mode==="link"){
    target=await stmt(db,"SELECT t.id,t.revision,"+nextFields.map(k=>"t."+k).join(",")+" FROM hearings t WHERE t.id=? AND t.matter_id=? AND t.revision=? AND t.status='scheduled' AND t.disposition IS NULL AND "+leaf,[c.target.id,matter,c.target.revision,c.id]).first();
    if(!target)return {status:409};
    linkCondition=" AND EXISTS (SELECT 1 FROM hearings t WHERE t.id=? AND t.matter_id=hearings.matter_id AND t.revision=? AND t.status='scheduled' AND t.disposition IS NULL AND "+nextFields.map(k=>"t."+k+" IS ?").join(" AND ")+" AND "+leaf+")";
    linkArgs=[target.id,target.revision,...nextFields.map(k=>target[k]),c.id];
  }
  if(!validFollowupChronology(c,prior.hearing_date,target?.hearing_date,today)||!root&&action==="resolve-followup"&&target?.hearing_date<c.factDate)return {status:400};
  const op=crypto.randomUUID(),child=c.mode==="create"?crypto.randomUUID():target?.id??null,childAudit=c.mode==="create"?crypto.randomUUID():null;
  if(c.mode==="create"){
    // Distinct listings are allowed, but a matching candidate requires an explicit reason.
    if(!c.distinct){
      linkCondition=" AND NOT EXISTS (SELECT 1 FROM hearings t WHERE t.matter_id=hearings.matter_id AND t.id<>hearings.id AND t.status='scheduled' AND t.hearing_date=? AND t.hearing_time IS ? AND t.purpose IS ?)";
      linkArgs=[target.hearing_date,target.hearing_time,target.purpose];
    }
  }
  const follow={reason_code:c.reason,next_kind:c.kind,successor_hearing_id:child,successor_date:target?.hearing_date??null,successor_time:target?.hearing_time??null,next_note:c.note,same_day_confirmed:c.same?1:0,earlier_date_reason:c.earlier,past_confirmed:c.past,distinct_reason:c.distinct,source_status:c.changes.status,source_disposition:c.changes.disposition,...(!root?{fact_date:c.factDate,action_reason:c.actionReason}:{})};
  const full=JSON.stringify(follow),after=snapshot({...prior,...c.changes},follow),before=snapshot(prior,previous);
  const changeKeys=Object.keys(c.changes),writes=[];
  // A fresh independent operation revision prevents downstream writes recognizing
  // a previous successful nonce as this transaction. The nonce is consumed by
  // a unique, non-ignoring audit insert, and every dependent write is gated on op.
  writes.push(stmt(db,"UPDATE hearings SET "+changeKeys.map(k=>k+"=?").join(",")+",revision=?,published_at=NULL,published_by=NULL WHERE "+where+" AND hearing_date=? AND published_at IS ? AND published_by IS ?"+oldCondition+linkCondition,[...Object.values(c.changes),op,...wa,prior.hearing_date,prior.published_at,prior.published_by,...oldArgs,...linkArgs]));
  const gate="EXISTS (SELECT 1 FROM hearings h WHERE h.id=? AND h.revision=?)",g=[c.id,op];
  const add=(sql,args)=>writes.push(stmt(db,sql,args));
  const audit=(aid,action,id)=>add("INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'hearing',? WHERE "+gate,[aid,p.userId,action,id,...g]);
  const history=(aid,id,oldDate,oldStatus)=>add("INSERT INTO hearing_history(audit_id,hearing_id,previous_date,previous_status,resulting_date,resulting_status) SELECT ?,id,?,?,hearing_date,status FROM hearings WHERE id=? AND "+gate,[aid,oldDate,oldStatus,id,...g]);
  const revHistory=(aid,id,b,a,reason)=>add("INSERT INTO hearing_revision_history(audit_id,hearing_id,previous_snapshot,resulting_snapshot,actor_email,actor_name,reason) SELECT ?,?,?,?,u.email,u.display_name,? FROM users u WHERE u.id=? AND "+gate,[aid,id,b,a,reason,p.userId,...g]);
  const auditAction="hearing.followup."+(root?"update":enrich?"enrich":action==="resolve-followup"?"resolve":"correct");
  const eventReason=root?c.distinct:c.actionReason;
  audit(nonce,auditAction,c.id);
  history(nonce,c.id,prior.hearing_date,prior.status);
  revHistory(nonce,c.id,before,after,eventReason);
  let childSnapshot=null;
  if(childAudit){
    childSnapshot=snapshot({...target,status:"scheduled"});
    add("INSERT INTO hearings(id,matter_id,revision,"+nextFields.join(",")+") SELECT ?,?,?,"+nextFields.map(()=>"?").join(",")+" WHERE "+gate,[child,matter,childAudit,...nextFields.map(k=>target[k]),...g]);
    audit(childAudit,"hearing.create",child);
    history(childAudit,child,null,null);
    revHistory(childAudit,child,null,childSnapshot,null);
  }
  add("INSERT INTO hearing_followup_history(audit_id,source_hearing_id,matter_id,previous_revision_audit_id,audit_action,previous_snapshot,resulting_snapshot,actor_email,actor_name,reason) SELECT ?,?,?,?,?,?,?,u.email,u.display_name,? FROM users u WHERE u.id=? AND "+gate,[nonce,c.id,matter,previous?c.fr:null,auditAction,previousJSON,full,eventReason,p.userId,...g]);
  if(previous){
    add("UPDATE hearing_followups SET revision_audit_id=?,reason_code=?,next_kind=?,successor_hearing_id=?,next_note=?,same_day_confirmed=?,earlier_date_reason=? WHERE source_hearing_id=? AND matter_id=? AND revision_audit_id=? AND "+gate,[nonce,c.reason,c.kind,child,c.note,c.same?1:0,c.earlier,c.id,matter,c.fr,...g]);
  }else{
    add("INSERT INTO hearing_followups(source_hearing_id,matter_id,revision_audit_id,reason_code,next_kind,successor_hearing_id,next_note,same_day_confirmed,earlier_date_reason) SELECT ?,?,?,?,?,?,?,?,? WHERE "+gate,[c.id,matter,nonce,c.reason,c.kind,child,c.note,c.same?1:0,c.earlier,...g]);
  }
  const withdrawal=prior.published_at!==null?crypto.randomUUID():null;
  if(withdrawal){
    audit(withdrawal,"hearing.invalidate-publication",c.id);
    add("INSERT INTO hearing_publication_withdrawals(audit_id,hearing_id,publication_id,reason) SELECT ?,?,?,? WHERE "+gate,[withdrawal,c.id,prior.publication_id,"Automatically withdrawn after hearing lifecycle revision; fresh approval required.",...g]);
  }
  // Mandatory in-transaction assertion. An invalid JSON expression raises before
  // an audit INSERT trigger can suppress the sentinel. The entire batch rolls back.
  const checks=[],args=[];
  const check=(sql,a)=>{checks.push("NOT EXISTS ("+sql+")");args.push(...a);};
  check("SELECT 1 FROM hearings WHERE id=? AND matter_id=? AND revision=? AND status=? AND disposition IS ? AND published_at IS NULL AND published_by IS NULL AND "+changeKeys.filter(k=>!["status","disposition"].includes(k)).map(k=>k+" IS ?").join(" AND "),[c.id,matter,op,c.changes.status,c.changes.disposition,...changeKeys.filter(k=>!["status","disposition"].includes(k)).map(k=>c.changes[k])]);
  check("SELECT 1 FROM matters WHERE id=? AND revision=? AND status='active'",[matter,c.mr]);
  check("SELECT 1 FROM audit_events WHERE id=? AND actor_id=? AND action=? AND resource_type='hearing' AND resource_id=?",[nonce,p.userId,auditAction,c.id]);
  check("SELECT 1 FROM hearing_history WHERE audit_id=? AND hearing_id=? AND previous_date=? AND previous_status=? AND resulting_date=? AND resulting_status=?",[nonce,c.id,prior.hearing_date,prior.status,prior.hearing_date,c.changes.status]);
  check("SELECT 1 FROM hearing_revision_history WHERE audit_id=? AND hearing_id=? AND previous_snapshot=? AND resulting_snapshot=?",[nonce,c.id,before,after]);
  check("SELECT 1 FROM hearing_followup_history WHERE audit_id=? AND source_hearing_id=? AND matter_id=? AND previous_revision_audit_id IS ? AND previous_snapshot IS ? AND resulting_snapshot=? AND reason IS ? AND lower(trim(actor_email))=?",[nonce,c.id,matter,previous?c.fr:null,previousJSON,full,eventReason,p.email]);
  check("SELECT 1 FROM hearing_followups WHERE source_hearing_id=? AND matter_id=? AND revision_audit_id=? AND reason_code IS ? AND next_kind=? AND successor_hearing_id IS ? AND next_note IS ? AND same_day_confirmed=? AND earlier_date_reason IS ?",[c.id,matter,nonce,c.reason,c.kind,child,c.note,c.same?1:0,c.earlier]);
  if(previous)check("SELECT 1 FROM hearing_followup_history WHERE audit_id=? AND resulting_snapshot=?",[c.fr,previousJSON]);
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
  const flush=()=>{if(group.length)add("INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT json('invalid hearing integrity assertion'),?,'hearing.followup-integrity','hearing',? WHERE "+gate+" AND ("+group.join(" OR ")+")",[p.userId,c.id,...g,...bound]);group=[];bound=[];};
  for(const sql of checks){const n=(sql.match(/\?/g)||[]).length;if(bound.length+n>80)flush();group.push(sql);bound.push(...args.slice(pos,pos+n));pos+=n;}
  flush();
  const results=await db.batch(writes),counts=results?.map(r=>r?.meta?.changes);
  if(counts?.length===writes.length&&counts.every(n=>n===0))return {status:409};
  if(counts?.length===writes.length&&counts[0]===1&&counts.slice(0,expected).every(n=>n===1)&&counts.slice(expected).every(n=>n===0))return {status:303,id:c.id,matterId:matter,successorId:child};
  throw Error("Hearing follow-up unavailable");
}

// Correct a scheduled listing's date/time without resolving its proceedings.
// An immediate predecessor's immutable follow-up snapshot must be revised in
// the same batch; old client approvals remain stored but cease to be current.
export async function reviseFollowupListing(db,p,access,raw,request,origin){
  const owner=p?.role==="owner";
  if(!["owner","associate"].includes(p?.role)||p.status!=="active"||!p.userId||!access||access.email!==p.email||!rawValid(raw))return {status:403};
  if(request.method!=="POST")return {status:405};
  const action="revise-listing";
  if(new URL(request.url).pathname!=="/office/hearings/workflow/"+action)return {status:403};
  const parsed=await privateFields(request,origin,65536);
  if(parsed.status!==200)return {status:parsed.status};
  const f=parsed.fields,required=["csrf","id","revision","matter_revision","followup_revision","hearing_date","hearing_time","reason"],optional=["predecessor_revision","no_proceedings","same_day_confirmed","earlier_date_reason","distinct_reason"];
  if([...f.keys()].some(k=>![...required,...optional].includes(k))||required.some(k=>f.getAll(k).length!==1)||optional.some(k=>f.getAll(k).length>1))return {status:400};
  const id=f.get("id"),hr=f.get("revision"),mr=f.get("matter_revision"),fr=f.get("followup_revision"),pr=f.get("predecessor_revision");
  const date=f.get("hearing_date"),time=clean(f.get("hearing_time"),5),reason=clean(f.get("reason"),500,true),earlier=f.has("earlier_date_reason")?clean(f.get("earlier_date_reason"),500,true):null,distinct=f.has("distinct_reason")?clean(f.get("distinct_reason"),500,true):null;
  if(!terminalTarget(action,id,hr,mr,fr)||!validHearingDate(date)||time===undefined||time!==null&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)||!reason||f.has("earlier_date_reason")&&!earlier||f.has("distinct_reason")&&!distinct||fr==="initial"&&pr!==null||fr!=="initial"&&!revision(pr))return {status:400};
  for(const k of ["no_proceedings","same_day_confirmed"])if(f.has(k)&&f.get(k)!=="yes")return {status:400};
  const nonce=await verify(raw,action,id,hr,mr,fr,f.get("csrf"));
  if(!nonce)return {status:403};
  const today=todayIST(),hash=b64(await crypto.subtle.digest("SHA-256",encoder.encode(raw)));
  const guard="EXISTS (SELECT 1 FROM portal_sessions s JOIN users u ON u.id=s.user_id JOIN staff_access_identities a ON a.user_id=u.id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND u.id=? AND u.status='active' AND u.role=? AND s.role=u.role AND s.email=? AND lower(trim(u.email))=s.email AND a.issuer=? AND a.subject=?) AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)";
  const scope=owner?"":" AND EXISTS (SELECT 1 FROM matter_assignments a WHERE a.matter_id=m.id AND a.user_id=?)";
  const where="id=? AND revision=? AND status='scheduled' AND disposition IS NULL AND "+guard+" AND EXISTS (SELECT 1 FROM matters m WHERE m.id=hearings.matter_id AND m.revision=? AND m.status='active'"+scope+") AND NOT EXISTS (SELECT 1 FROM hearing_followup_history h WHERE h.source_hearing_id=hearings.id) AND NOT EXISTS (SELECT 1 FROM hearing_followups h WHERE h.source_hearing_id=hearings.id)";
  const wa=[id,hr,hash,p.userId,p.role,p.email,access.issuer,access.subject,nonce,mr,...(owner?[]:[p.userId])];
  const columns=keys.join(",")+",id,matter_id,revision,published_at,published_by,(SELECT pub.audit_id FROM hearing_publications pub WHERE pub.audit_id=hearings.revision AND pub.hearing_id=hearings.id) AS publication_id";
  const h=await stmt(db,"SELECT "+columns+" FROM hearings WHERE "+where,wa).first();
  if(!h)return {status:409};
  if((h.published_at===null)!==(h.published_by===null)||!validHearingDate(h.hearing_date))return {status:409};
  if(date===h.hearing_date&&time===h.hearing_time||date!==h.hearing_date&&date<today||f.has("no_proceedings")!==(h.hearing_date<=today))return {status:400};
  const link=await stmt(db,"SELECT f.*,v.resulting_snapshot FROM hearing_followups f JOIN hearing_followup_history v ON v.audit_id=f.revision_audit_id WHERE f.successor_hearing_id=? AND f.matter_id=?",[id,h.matter_id]).first();
  if((link?.revision_audit_id??"initial")!==fr)return {status:409};
  let parent=null,old=null,next=null,parentCondition="",pa=[];
  if(link){
    parent=await stmt(db,"SELECT "+columns+" FROM hearings WHERE id=? AND matter_id=? AND revision=? AND status IN ('completed','cancelled')",[link.source_hearing_id,h.matter_id,pr]).first();
    if(!parent||(parent.published_at===null)!==(parent.published_by===null))return {status:409};
    old=JSON.parse(link.resulting_snapshot);
    if(!["date_fixed","order_awaited"].includes(link.next_kind)||!["reason_code","next_kind","successor_hearing_id","next_note","same_day_confirmed","earlier_date_reason"].every(k=>old[k]===link[k])||old.source_status!==parent.status||old.source_disposition!==parent.disposition||old.successor_date!==h.hearing_date||old.successor_time!==h.hearing_time)return {status:409};
    const same=f.has("same_day_confirmed");
    // Preserve the earlier-date exception only for the exact already-approved
    // date on a time-only correction; new exceptional dates are Owner-only.
    const unchangedDate=date===h.hearing_date;
    if(same!==(date===parent.hearing_date)||!!earlier!==(date<parent.hearing_date))return {status:400};
    if(date<parent.hearing_date&&!(unchangedDate&&link.earlier_date_reason===earlier)&&(!owner||parent.status!=="cancelled"||parent.hearing_date<=today||date<today))return {status:400};
    next={...old,successor_date:date,successor_time:time,same_day_confirmed:same?1:0,earlier_date_reason:earlier,past_confirmed:date<today,successor_correction_date:today,successor_correction_reason:reason,successor_correction_distinct_reason:distinct};
    parentCondition=" AND EXISTS (SELECT 1 FROM hearing_followups f JOIN hearing_followup_history v ON v.audit_id=f.revision_audit_id JOIN hearings p ON p.id=f.source_hearing_id AND p.matter_id=f.matter_id WHERE f.successor_hearing_id=hearings.id AND f.matter_id=hearings.matter_id AND f.revision_audit_id=? AND v.resulting_snapshot=? AND p.revision=? AND p.hearing_date=? AND p.status=? AND p.disposition IS ? AND p.published_at IS ? AND p.published_by IS ? AND f.reason_code IS ? AND f.next_kind=? AND f.next_note IS ? AND f.same_day_confirmed=? AND f.earlier_date_reason IS ? AND NOT EXISTS (SELECT 1 FROM hearing_followup_history n WHERE n.previous_revision_audit_id=v.audit_id))";
    pa=[fr,link.resulting_snapshot,pr,parent.hearing_date,parent.status,parent.disposition,parent.published_at,parent.published_by,link.reason_code,link.next_kind,link.next_note,link.same_day_confirmed,link.earlier_date_reason];
  }else{
    if(f.has("same_day_confirmed")||earlier)return {status:400};
    parentCondition=" AND NOT EXISTS (SELECT 1 FROM hearing_followups f WHERE f.successor_hearing_id=hearings.id)";
  }
  const dup=distinct?"":" AND NOT EXISTS (SELECT 1 FROM hearings t WHERE t.id<>hearings.id AND t.matter_id=hearings.matter_id AND t.status='scheduled' AND t.hearing_date=? AND t.hearing_time IS ? AND t.purpose IS ?)";
  const op=crypto.randomUUID(),parentOp=parent?crypto.randomUUID():null,parentAudit=parent?crypto.randomUUID():null;
  const writes=[stmt(db,"UPDATE hearings SET hearing_date=?,hearing_time=?,revision=?,published_at=NULL,published_by=NULL WHERE "+where+" AND hearing_date=? AND hearing_time IS ? AND published_at IS ? AND published_by IS ?"+parentCondition+dup,[date,time,op,...wa,h.hearing_date,h.hearing_time,h.published_at,h.published_by,...pa,...(distinct?[]:[date,time,h.purpose])])];
  const gate="EXISTS (SELECT 1 FROM hearings h WHERE h.id=? AND h.revision=?)",g=[id,op];
  const add=(sql,args)=>writes.push(stmt(db,sql,args));
  const checks=[],assertRow=(sql,args)=>checks.push([sql,args]);
  const audit=(aid,act,target)=>{add("INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'hearing',? WHERE "+gate,[aid,p.userId,act,target,...g]);assertRow("SELECT 1 FROM audit_events WHERE id=? AND actor_id=? AND action=? AND resource_type='hearing' AND resource_id=?",[aid,p.userId,act,target]);};
  const history=(aid,row,after,oldF,newF)=>{
    const before=snapshot(row,oldF),result=row.id===id?JSON.stringify({...JSON.parse(snapshot(after,newF)),listing_correction:{no_proceedings_confirmed:f.has("no_proceedings"),distinct_reason:distinct,correction_date:today}}):snapshot(after,newF);
    add("INSERT INTO hearing_history(audit_id,hearing_id,previous_date,previous_status,resulting_date,resulting_status) SELECT ?,?,?,?,?,? WHERE "+gate,[aid,row.id,row.hearing_date,row.status,after.hearing_date,after.status,...g]);
    add("INSERT INTO hearing_revision_history(audit_id,hearing_id,previous_snapshot,resulting_snapshot,actor_email,actor_name,reason) SELECT ?,?,?,?,u.email,u.display_name,? FROM users u WHERE u.id=? AND "+gate,[aid,row.id,before,result,reason,p.userId,...g]);
    assertRow("SELECT 1 FROM hearing_history WHERE audit_id=? AND hearing_id=? AND previous_date=? AND previous_status=? AND resulting_date=? AND resulting_status=?",[aid,row.id,row.hearing_date,row.status,after.hearing_date,after.status]);
    assertRow("SELECT 1 FROM hearing_revision_history WHERE audit_id=? AND hearing_id=? AND previous_snapshot=? AND resulting_snapshot=? AND reason=?",[aid,row.id,before,result,reason]);
  };
  const withdraw=row=>{
    if(row.published_at===null)return;
    const a=crypto.randomUUID();audit(a,"hearing.invalidate-publication",row.id);
    add("INSERT INTO hearing_publication_withdrawals(audit_id,hearing_id,publication_id,reason) SELECT ?,?,?,? WHERE "+gate,[a,row.id,row.publication_id,"Automatically withdrawn after linked listing correction; fresh approval required.",...g]);
    assertRow("SELECT 1 FROM hearing_publication_withdrawals WHERE audit_id=? AND hearing_id=? AND publication_id IS ?",[a,row.id,row.publication_id]);
  };
  audit(nonce,date===h.hearing_date?"hearing.edit":"hearing.reschedule",id);
  history(nonce,h,{...h,hearing_date:date,hearing_time:time},null,null);withdraw(h);
  assertRow("SELECT 1 FROM hearings WHERE id=? AND matter_id=? AND revision=? AND hearing_date=? AND hearing_time IS ? AND status='scheduled' AND published_at IS NULL AND published_by IS NULL",[id,h.matter_id,op,date,time]);
  assertRow("SELECT 1 FROM matters WHERE id=? AND revision=? AND status='active'",[h.matter_id,mr]);
  if(parent){
    add("UPDATE hearings SET revision=?,published_at=NULL,published_by=NULL WHERE id=? AND matter_id=? AND revision=? AND "+gate,[parentOp,parent.id,h.matter_id,pr,...g]);
    audit(parentAudit,"hearing.followup.successor-revision",parent.id);history(parentAudit,parent,parent,old,next);withdraw(parent);
    const full=JSON.stringify(next);
    add("INSERT INTO hearing_followup_history(audit_id,source_hearing_id,matter_id,previous_revision_audit_id,audit_action,previous_snapshot,resulting_snapshot,actor_email,actor_name,reason) SELECT ?,?,?,?,'hearing.followup.successor-revision',?,?,u.email,u.display_name,? FROM users u WHERE u.id=? AND "+gate,[parentAudit,parent.id,h.matter_id,fr,link.resulting_snapshot,full,reason,p.userId,...g]);
    add("UPDATE hearing_followups SET revision_audit_id=?,same_day_confirmed=?,earlier_date_reason=? WHERE source_hearing_id=? AND revision_audit_id=? AND "+gate,[parentAudit,next.same_day_confirmed,earlier,parent.id,fr,...g]);
    assertRow("SELECT 1 FROM hearings WHERE id=? AND matter_id=? AND revision=? AND status=? AND disposition IS ? AND published_at IS NULL AND published_by IS NULL",[parent.id,h.matter_id,parentOp,parent.status,parent.disposition]);
    assertRow("SELECT 1 FROM hearing_followup_history WHERE audit_id=? AND source_hearing_id=? AND previous_revision_audit_id=? AND previous_snapshot=? AND resulting_snapshot=? AND reason=?",[parentAudit,parent.id,fr,link.resulting_snapshot,full,reason]);
    assertRow("SELECT 1 FROM hearing_followups WHERE source_hearing_id=? AND matter_id=? AND revision_audit_id=? AND successor_hearing_id=? AND same_day_confirmed=? AND earlier_date_reason IS ? AND reason_code IS ? AND next_kind=? AND next_note IS ?",[parent.id,h.matter_id,parentAudit,id,next.same_day_confirmed,earlier,link.reason_code,link.next_kind,link.next_note]);
  }
  const expected=writes.length;
  for(const [sql,args] of checks)add("INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT json('invalid hearing integrity assertion'),?,'hearing.followup-integrity','hearing',? WHERE "+gate+" AND NOT EXISTS ("+sql+")",[p.userId,id,...g,...args]);
  const counts=(await db.batch(writes))?.map(r=>r?.meta?.changes);
  if(counts?.length===writes.length&&counts.every(n=>n===0))return {status:409};
  if(counts?.length===writes.length&&counts.slice(0,expected).every(n=>n===1)&&counts.slice(expected).every(n=>n===0))return {status:303,id,matterId:h.matter_id};
  throw Error("Hearing listing correction unavailable");
}


// Metadata-only scheduled edits and Owner historical corrections. Historical
// date/time changes revise both incident follow-up edges atomically.
export async function editFollowupParticulars(db,p,access,raw,request,origin,action){
  const owner=p?.role==="owner",historical=action==="correct-record";
  if(!["edit-particulars","correct-record"].includes(action)||historical&&!owner||!["owner","associate"].includes(p?.role)||p.status!=="active"||!p.userId||!access||access.email!==p.email||!rawValid(raw))return {status:403};
  if(request.method!=="POST")return {status:405};
  if(new URL(request.url).pathname!=="/office/hearings/workflow/"+action)return {status:403};
  const parsed=await privateFields(request,origin,65536);
  if(parsed.status!==200)return {status:parsed.status};
  const f=parsed.fields,metadata=["purpose","courtroom","bench","listing_type","shared_notes"];
  const required=["csrf","id","revision","matter_revision","followup_revision","incoming_revision","reason",...metadata];
  const optional=[...(owner?["internal_notes"]:[]),...(historical?["outcome","cancellation_reason","hearing_date","hearing_time","incoming_same_day","outgoing_same_day","predecessor_revision","successor_revision"]:["distinct_reason"])];
  if([...f.keys()].some(k=>![...required,...optional].includes(k))||required.some(k=>f.getAll(k).length!==1)||optional.some(k=>f.getAll(k).length>1))return {status:400};
  const id=f.get("id"),hr=f.get("revision"),mr=f.get("matter_revision"),fr=f.get("followup_revision"),ir=f.get("incoming_revision");
  const reason=clean(f.get("reason"),500,true),distinct=f.has("distinct_reason")?clean(f.get("distinct_reason"),500,true):null;
  if(!terminalTarget(action,id,hr,mr,fr)||!revision(ir)||!reason||f.has("distinct_reason")&&!distinct)return {status:400};
  for(const k of ["incoming_same_day","outgoing_same_day"])if(f.has(k)&&f.get(k)!=="yes")return {status:400};
  for(const k of ["predecessor_revision","successor_revision"])if(f.has(k)&&!revision(f.get(k)))return {status:400};
  const nonce=await verify(raw,action,id,hr,mr,fr,f.get("csrf"));
  if(!nonce)return {status:403};
  const changes={};
  for(const k of [...metadata,...(owner&&f.has("internal_notes")?["internal_notes"]:[]),...["outcome","cancellation_reason","hearing_time"].filter(k=>historical&&f.has(k))]){
    const v=clean(f.get(k),WORKFLOW_FIELDS[k],["shared_notes","internal_notes","outcome","cancellation_reason"].includes(k));
    if(v===undefined||k==="hearing_time"&&v!==null&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(v))return {status:400};
    changes[k]=v;
  }
  if(f.has("hearing_date")){if(!validHearingDate(f.get("hearing_date")))return {status:400};changes.hearing_date=f.get("hearing_date");}
  const hash=b64(await crypto.subtle.digest("SHA-256",encoder.encode(raw))),today=todayIST();
  const guard="EXISTS (SELECT 1 FROM portal_sessions s JOIN users u ON u.id=s.user_id JOIN staff_access_identities a ON a.user_id=u.id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND u.id=? AND u.status='active' AND u.role=? AND s.role=u.role AND s.email=? AND lower(trim(u.email))=s.email AND a.issuer=? AND a.subject=?) AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)";
  const scope=owner?"":" AND EXISTS (SELECT 1 FROM matter_assignments a WHERE a.matter_id=m.id AND a.user_id=?)";
  const outgoing=fr==="initial"?"NOT EXISTS (SELECT 1 FROM hearing_followups f WHERE f.source_hearing_id=hearings.id) AND NOT EXISTS (SELECT 1 FROM hearing_followup_history v WHERE v.source_hearing_id=hearings.id)":"EXISTS (SELECT 1 FROM hearing_followups f JOIN hearing_followup_history v ON v.audit_id=f.revision_audit_id AND v.source_hearing_id=f.source_hearing_id AND v.matter_id=f.matter_id WHERE f.source_hearing_id=hearings.id AND f.matter_id=hearings.matter_id AND f.revision_audit_id=? AND NOT EXISTS (SELECT 1 FROM hearing_followup_history n WHERE n.previous_revision_audit_id=v.audit_id))";
  const incoming=ir==="initial"?"NOT EXISTS (SELECT 1 FROM hearing_followups f WHERE f.successor_hearing_id=hearings.id)":"EXISTS (SELECT 1 FROM hearing_followups f JOIN hearing_followup_history v ON v.audit_id=f.revision_audit_id AND v.source_hearing_id=f.source_hearing_id AND v.matter_id=f.matter_id WHERE f.successor_hearing_id=hearings.id AND f.matter_id=hearings.matter_id AND f.revision_audit_id=? AND NOT EXISTS (SELECT 1 FROM hearing_followup_history n WHERE n.previous_revision_audit_id=v.audit_id))";
  const where="id=? AND revision=? AND "+(historical?"((status='completed' AND (disposition IS NULL OR disposition IN ('heard','adjourned'))) OR (status='cancelled' AND disposition IS NULL))":"status='scheduled' AND disposition IS NULL")+" AND "+guard+" AND EXISTS (SELECT 1 FROM matters m WHERE m.id=hearings.matter_id AND m.status='active' AND m.revision=?"+scope+") AND "+outgoing+" AND "+incoming;
  const wa=[id,hr,hash,p.userId,p.role,p.email,access.issuer,access.subject,nonce,mr,...(owner?[]:[p.userId]),...(fr==="initial"?[]:[fr]),...(ir==="initial"?[]:[ir])];
  const prior=await stmt(db,"SELECT "+keys.join(",")+",matter_id,published_at,published_by,(SELECT pub.audit_id FROM hearing_publications pub WHERE pub.audit_id=hearings.revision AND pub.hearing_id=hearings.id) publication_id FROM hearings WHERE "+where,wa).first();
  if(!prior)return {status:409};
  if((prior.published_at===null)!==(prior.published_by===null)||!validHearingDate(prior.hearing_date)||!historical&&fr!=="initial")return {status:409};
  const linked=fr!=="initial"||ir!=="initial";
  if(historical){
    if(prior.status==="completed"){
      if(!f.has("outcome")||!changes.outcome||f.has("cancellation_reason")||((changes.hearing_date??prior.hearing_date)>today))return {status:400};
    }else if(!f.has("cancellation_reason")||!changes.cancellation_reason||f.has("outcome"))return {status:400};
    if(f.has("hearing_date")!==f.has("hearing_time")||!linked&&!f.has("hearing_date"))return {status:400};
  }
  if(Object.keys(changes).every(k=>changes[k]===prior[k]))return {status:400};
  const dateChanged=historical&&Object.hasOwn(changes,"hearing_date")&&changes.hearing_date!==prior.hearing_date;
  const temporal=historical&&(dateChanged||Object.hasOwn(changes,"hearing_time")&&changes.hearing_time!==prior.hearing_time);
  const correctedDate=changes.hearing_date??prior.hearing_date,correctedTime=Object.hasOwn(changes,"hearing_time")?changes.hearing_time:prior.hearing_time;
  let follow=null,nextFollow=null,edgeCondition="",edgeArgs=[],incident=[],parent=null;
  const confirmations=new Set();
  const edgeFields=["reason_code","next_kind","successor_hearing_id","next_note","same_day_confirmed","earlier_date_reason"];
  for(const [edge,revisionId] of [["source_hearing_id",fr],["successor_hearing_id",ir]]){
    if(revisionId==="initial")continue;
    const row=await stmt(db,"SELECT f.*,v.resulting_snapshot,h.status source_status,h.disposition source_disposition,h.hearing_date source_date,h.revision source_revision,t.hearing_date target_date,t.hearing_time target_time,t.revision target_revision FROM hearing_followups f JOIN hearing_followup_history v ON v.audit_id=f.revision_audit_id JOIN hearings h ON h.id=f.source_hearing_id AND h.matter_id=f.matter_id LEFT JOIN hearings t ON t.id=f.successor_hearing_id AND t.matter_id=f.matter_id WHERE f."+edge+"=? AND f.matter_id=? AND f.revision_audit_id=?",[id,prior.matter_id,revisionId]).first();
    if(!row)return {status:409};
    const snap=JSON.parse(row.resulting_snapshot);
    if(!edgeFields.every(k=>Object.hasOwn(snap,k)&&snap[k]===row[k])||snap.source_status!==row.source_status||snap.source_disposition!==row.source_disposition||snap.successor_date!==row.target_date||snap.successor_time!==row.target_time)return {status:409};
    const isOutgoing=edge==="source_hearing_id";
    if(isOutgoing)follow=snap;
    if(temporal){
      const neighborRevision=isOutgoing?"successor_revision":"predecessor_revision";
      const neighbor=isOutgoing?row.target_revision:row.source_revision;
      if(neighbor!==null&&f.get(neighborRevision)!==neighbor)return {status:409};
      if(neighbor===null&&f.has(neighborRevision))return {status:400};
      const from=isOutgoing?correctedDate:row.source_date,to=isOutgoing?row.target_date:correctedDate;
      const same=to!==null&&from===to,earlier=to!==null&&to<from;
      // No newly invented retrospective exception. Preserve an existing
      // documented cancellation exception only while its direction remains.
      if(earlier&&!(row.source_status==="cancelled"&&row.earlier_date_reason&&row.target_date<row.source_date))return {status:400};
      const confirmation=isOutgoing?"outgoing_same_day":"incoming_same_day";
      if(same&&row.same_day_confirmed!==1){confirmations.add(confirmation);if(!f.has(confirmation))return {status:400};}
      if(isOutgoing&&row.source_status!=="cancelled"&&snap.fact_date&&snap.fact_date<correctedDate)return {status:400};
      const next={...snap,same_day_confirmed:same?1:0,earlier_date_reason:earlier?row.earlier_date_reason:null,...(isOutgoing?{source_correction_date:today,source_correction_reason:reason,source_corrected_date:correctedDate,source_corrected_time:correctedTime}:{successor_date:correctedDate,successor_time:correctedTime,successor_correction_date:today,successor_correction_reason:reason})};
      if(isOutgoing)nextFollow=next;
      else{
        parent=await stmt(db,"SELECT "+keys.join(",")+",id,matter_id,revision,published_at,published_by,(SELECT pub.audit_id FROM hearing_publications pub WHERE pub.audit_id=hearings.revision AND pub.hearing_id=hearings.id) publication_id FROM hearings WHERE id=? AND matter_id=? AND revision=?",[row.source_hearing_id,prior.matter_id,row.source_revision]).first();
        if(!parent||(parent.published_at===null)!==(parent.published_by===null))return {status:409};
      }
      incident.push({row,snap,next,isOutgoing});
    }
    edgeCondition+=" AND EXISTS (SELECT 1 FROM hearing_followups f JOIN hearing_followup_history v ON v.audit_id=f.revision_audit_id JOIN hearings h ON h.id=f.source_hearing_id AND h.matter_id=f.matter_id LEFT JOIN hearings t ON t.id=f.successor_hearing_id AND t.matter_id=f.matter_id WHERE f."+edge+"=hearings.id AND f.matter_id=hearings.matter_id AND f.revision_audit_id=? AND v.resulting_snapshot=? AND h.status=? AND h.disposition IS ? AND h.hearing_date=? AND h.revision=? AND t.hearing_date IS ? AND t.hearing_time IS ? AND t.revision IS ? AND "+edgeFields.map(k=>"f."+k+" IS ?").join(" AND ")+")";
    edgeArgs.push(revisionId,row.resulting_snapshot,row.source_status,row.source_disposition,row.source_date,row.source_revision,row.target_date,row.target_time,row.target_revision,...edgeFields.map(k=>row[k]));
  }
  if(["incoming_same_day","outgoing_same_day"].some(k=>f.has(k)&&!confirmations.has(k)))return {status:400};
  if(temporal&&((ir==="initial"&&f.has("predecessor_revision"))||(fr==="initial"&&f.has("successor_revision"))))return {status:400};
  const duplicate=!historical&&!distinct&&changes.purpose!==prior.purpose?" AND NOT EXISTS (SELECT 1 FROM hearings t WHERE t.id<>hearings.id AND t.matter_id=hearings.matter_id AND t.status='scheduled' AND t.hearing_date=hearings.hearing_date AND t.hearing_time IS hearings.hearing_time AND t.purpose IS ?)":"";
  const op=crypto.randomUUID(),event=historical?"hearing.correct":"hearing.edit",after={...prior,...changes},beforeJSON=snapshot(prior,follow),afterJSON=JSON.stringify({...JSON.parse(snapshot(after,nextFollow??follow)),particulars_correction:{reason,distinct_reason:distinct}});
  const changedKeys=Object.keys(changes),writes=[stmt(db,"UPDATE hearings SET "+changedKeys.map(k=>k+"=?").join(",")+",revision=?,published_at=NULL,published_by=NULL WHERE "+where+" AND hearing_date=? AND hearing_time IS ? AND published_at IS ? AND published_by IS ?"+edgeCondition+duplicate,[...Object.values(changes),op,...wa,prior.hearing_date,prior.hearing_time,prior.published_at,prior.published_by,...edgeArgs,...(duplicate?[changes.purpose]:[])])];
  const gate="EXISTS (SELECT 1 FROM hearings h WHERE h.id=? AND h.revision=?)",g=[id,op],add=(sql,args)=>writes.push(stmt(db,sql,args)),checks=[];
  const check=(sql,args)=>checks.push([sql,args]);
  const audit=(aid,act,target=id)=>{add("INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'hearing',? WHERE "+gate,[aid,p.userId,act,target,...g]);check("SELECT 1 FROM audit_events WHERE id=? AND actor_id=? AND action=? AND resource_type='hearing' AND resource_id=?",[aid,p.userId,act,target]);};
  audit(nonce,event);
  add("INSERT INTO hearing_history(audit_id,hearing_id,previous_date,previous_status,resulting_date,resulting_status) SELECT ?,?,?,?,?,? WHERE "+gate,[nonce,id,prior.hearing_date,prior.status,after.hearing_date,after.status,...g]);
  add("INSERT INTO hearing_revision_history(audit_id,hearing_id,previous_snapshot,resulting_snapshot,actor_email,actor_name,reason) SELECT ?,?,?,?,u.email,u.display_name,? FROM users u WHERE u.id=? AND "+gate,[nonce,id,beforeJSON,afterJSON,reason,p.userId,...g]);
  check("SELECT 1 FROM hearing_history WHERE audit_id=? AND hearing_id=? AND previous_date=? AND previous_status=? AND resulting_date=? AND resulting_status=?",[nonce,id,prior.hearing_date,prior.status,after.hearing_date,after.status]);
  check("SELECT 1 FROM hearing_revision_history WHERE audit_id=? AND hearing_id=? AND previous_snapshot=? AND resulting_snapshot=? AND reason=?",[nonce,id,beforeJSON,afterJSON,reason]);
  check("SELECT 1 FROM hearings WHERE id=? AND matter_id=? AND revision=? AND status=? AND disposition IS ? AND published_at IS NULL AND published_by IS NULL AND "+keys.filter(k=>!["status","disposition"].includes(k)).map(k=>k+" IS ?").join(" AND "),[id,prior.matter_id,op,prior.status,prior.disposition,...keys.filter(k=>!["status","disposition"].includes(k)).map(k=>after[k]??null)]);
  check("SELECT 1 FROM matters WHERE id=? AND revision=? AND status='active'",[prior.matter_id,mr]);
  if(!temporal){
    if(fr!=="initial")check("SELECT 1 FROM hearing_followups f JOIN hearing_followup_history v ON v.audit_id=f.revision_audit_id WHERE f.source_hearing_id=? AND f.revision_audit_id=? AND v.resulting_snapshot=?",[id,fr,JSON.stringify(follow)]);
    if(ir!=="initial")check("SELECT 1 FROM hearing_followups WHERE successor_hearing_id=? AND revision_audit_id=?",[id,ir]);
  }
  for(const {row,snap,next,isOutgoing} of incident){
    const aid=crypto.randomUUID(),act=isOutgoing?"hearing.followup.correct":"hearing.followup.successor-revision",source=row.source_hearing_id,full=JSON.stringify(next);
    audit(aid,act,source);
    add("INSERT INTO hearing_followup_history(audit_id,source_hearing_id,matter_id,previous_revision_audit_id,audit_action,previous_snapshot,resulting_snapshot,actor_email,actor_name,reason) SELECT ?,?,?,?,?,?,?,u.email,u.display_name,? FROM users u WHERE u.id=? AND "+gate,[aid,source,prior.matter_id,row.revision_audit_id,act,row.resulting_snapshot,full,reason,p.userId,...g]);
    add("UPDATE hearing_followups SET revision_audit_id=?,same_day_confirmed=?,earlier_date_reason=? WHERE source_hearing_id=? AND matter_id=? AND revision_audit_id=? AND "+gate,[aid,next.same_day_confirmed,next.earlier_date_reason,source,prior.matter_id,row.revision_audit_id,...g]);
    check("SELECT 1 FROM hearing_followup_history WHERE audit_id=? AND source_hearing_id=? AND previous_revision_audit_id=? AND previous_snapshot=? AND resulting_snapshot=? AND reason=?",[aid,source,row.revision_audit_id,row.resulting_snapshot,full,reason]);
    check("SELECT 1 FROM hearing_followups WHERE source_hearing_id=? AND matter_id=? AND revision_audit_id=? AND successor_hearing_id IS ? AND reason_code IS ? AND next_kind=? AND next_note IS ? AND same_day_confirmed=? AND earlier_date_reason IS ?",[source,prior.matter_id,aid,row.successor_hearing_id,row.reason_code,row.next_kind,row.next_note,next.same_day_confirmed,next.earlier_date_reason]);
    if(!isOutgoing){
      const parentOp=crypto.randomUUID();
      add("UPDATE hearings SET revision=?,published_at=NULL,published_by=NULL WHERE id=? AND matter_id=? AND revision=? AND published_at IS ? AND published_by IS ? AND "+gate,[parentOp,source,prior.matter_id,parent.revision,parent.published_at,parent.published_by,...g]);
      add("INSERT INTO hearing_history(audit_id,hearing_id,previous_date,previous_status,resulting_date,resulting_status) SELECT ?,?,?,?,?,? WHERE "+gate,[aid,source,parent.hearing_date,parent.status,parent.hearing_date,parent.status,...g]);
      add("INSERT INTO hearing_revision_history(audit_id,hearing_id,previous_snapshot,resulting_snapshot,actor_email,actor_name,reason) SELECT ?,?,?,?,u.email,u.display_name,? FROM users u WHERE u.id=? AND "+gate,[aid,source,snapshot(parent,snap),snapshot(parent,next),reason,p.userId,...g]);
      check("SELECT 1 FROM hearing_history WHERE audit_id=? AND hearing_id=? AND previous_date=? AND resulting_date=? AND previous_status=? AND resulting_status=?",[aid,source,parent.hearing_date,parent.hearing_date,parent.status,parent.status]);
      check("SELECT 1 FROM hearing_revision_history WHERE audit_id=? AND hearing_id=? AND previous_snapshot=? AND resulting_snapshot=? AND reason=?",[aid,source,snapshot(parent,snap),snapshot(parent,next),reason]);
      check("SELECT 1 FROM hearings WHERE id=? AND matter_id=? AND revision=? AND published_at IS NULL AND published_by IS NULL AND hearing_date=? AND status=? AND disposition IS ?",[source,prior.matter_id,parentOp,parent.hearing_date,parent.status,parent.disposition]);
      if(parent.published_at!==null){
        const w=crypto.randomUUID();audit(w,"hearing.invalidate-publication",source);
        add("INSERT INTO hearing_publication_withdrawals(audit_id,hearing_id,publication_id,reason) SELECT ?,?,?,? WHERE "+gate,[w,source,parent.publication_id,"Automatically withdrawn after linked historical correction; fresh approval required.",...g]);
        check("SELECT 1 FROM hearing_publication_withdrawals WHERE audit_id=? AND hearing_id=? AND publication_id IS ?",[w,source,parent.publication_id]);
      }
    }
  }
  if(prior.published_at!==null){
    const w=crypto.randomUUID();audit(w,"hearing.invalidate-publication");
    add("INSERT INTO hearing_publication_withdrawals(audit_id,hearing_id,publication_id,reason) SELECT ?,?,?,? WHERE "+gate,[w,id,prior.publication_id,"Automatically withdrawn after hearing particulars correction; fresh approval required.",...g]);
    check("SELECT 1 FROM hearing_publication_withdrawals WHERE audit_id=? AND hearing_id=? AND publication_id IS ?",[w,id,prior.publication_id]);
  }
  const expected=writes.length;
  for(const [sql,args] of checks)add("INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT json('invalid hearing integrity assertion'),?,'hearing.followup-integrity','hearing',? WHERE "+gate+" AND NOT EXISTS ("+sql+")",[p.userId,id,...g,...args]);
  const counts=(await db.batch(writes))?.map(r=>r?.meta?.changes);
  if(counts?.length===writes.length&&counts.every(n=>n===0))return {status:409};
  if(counts?.length===writes.length&&counts.slice(0,expected).every(n=>n===1)&&counts.slice(expected).every(n=>n===0))return {status:303,id,matterId:prior.matter_id};
  throw Error("Hearing particulars correction unavailable");
}
