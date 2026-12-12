// P03D.8 lifecycle changes atomically invalidate existing client publications.
import {privateFields,validId} from "./private-read.mjs";
const actions=new Set(["schedule","revise","record-outcome","adjourn","cancel","correct"]);
const encoder=new TextEncoder();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validRaw=raw=>typeof raw==="string"&&/^[A-Za-z0-9_-]{43}$/.test(raw);
const validRevision=r=>typeof r==="string"&&(r==="initial"||uuid.test(r));
const validTarget=(action,id,revision)=>actions.has(action)&&validId(id)&&validRevision(revision);
const now=()=>Math.floor(Date.now()/1000);
const todayIST=(date=new Date())=>new Date(date.getTime()+330*60000).toISOString().slice(0,10);
function validHearingDate(value){
  if(typeof value!=="string"||!/^(19|20)\d{2}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(value+"T00:00:00Z");
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}
const key=raw=>crypto.subtle.importKey("raw",encoder.encode(raw),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const payload=(action,id,revision,nonce,expiry)=>encoder.encode(JSON.stringify(["ak-hearing-workflow-v2",action,id,revision,nonce,expiry]));
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("");
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
export async function workflowFormToken(raw,action,id,revision){
  if(!validRaw(raw)||!validTarget(action,id,revision))throw Error("Invalid hearing form target");
  const nonce=crypto.randomUUID(),expiry=now()+900;
  const mac=await crypto.subtle.sign("HMAC",await key(raw),payload(action,id,revision,nonce,expiry));
  return nonce+"."+expiry+"."+hex(mac);
}
async function verify(raw,action,id,revision,token){
  if(!validRaw(raw)||!validTarget(action,id,revision)||typeof token!=="string")return null;
  const parts=token.split(".");
  if(parts.length!==3)return null;
  const [nonce,expiry,mac]=parts;
  if(!uuid.test(nonce)||!/^\d{10}$/.test(expiry)||!(/^[a-f0-9]{64}$/).test(mac))return null;
  const exp=Number(expiry),t=now();
  if(exp<=t||exp>t+900)return null;
  return await crypto.subtle.verify("HMAC",await key(raw),Uint8Array.from(mac.match(/../g),s=>parseInt(s,16)),payload(action,id,revision,nonce,exp))?nonce:null;
}
const stmt=(db,sql,args)=>db.prepare(sql).bind(...args);
const clean=(value,max,multiline=false)=>{
  if(typeof value!=="string")return undefined;
  const normalized=value.replace(/\r\n/g,"\n").trim();
  if(normalized.length>max||(multiline?/[\u0000-\u0008\u000b-\u001f\u007f]/u:/[\u0000-\u001f\u007f]/u).test(normalized))return undefined;
  return normalized||null;
};

// All snapshots contain private notes. Never select them into associate or client views.
export const WORKFLOW_FIELDS=Object.freeze({purpose:200,hearing_time:5,courtroom:120,bench:200,listing_type:100,shared_notes:6000,internal_notes:6000,outcome:4000,cancellation_reason:500});
const scheduleFields=["hearing_date","purpose","hearing_time","courtroom","bench","listing_type","shared_notes"];
const snapshotKeys=["hearing_date","status","disposition",...Object.keys(WORKFLOW_FIELDS)];
const snapshot=r=>r?JSON.stringify(Object.fromEntries(snapshotKeys.map(k=>[k,r[k]??null]))):null;
export async function mutateHearingWorkflow(db,p,access,raw,request,origin,action,{legacyEmptySchema=false,independentV2=false}={}){
  const owner=p?.role==="owner";
  if(!["owner","associate"].includes(p?.role)||p.status!=="active"||!p.userId||!access||access.email!==p.email||!validRaw(raw))return {status:403};
  if(request.method!=="POST")return {status:405};
  if(!actions.has(action)||new URL(request.url).pathname!=="/office/hearings/workflow/"+action||action==="correct"&&!owner)return {status:403};
  const parsed=await privateFields(request,origin,65536);
  if(parsed.status!==200)return {status:parsed.status};
  const f=parsed.fields,create=action==="schedule",metadata=create||action==="revise",correct=action==="correct",finish=action==="record-outcome"||action==="adjourn";
  const editKeys=metadata?scheduleFields:finish?["shared_notes","outcome"]:correct?[...scheduleFields,"outcome","cancellation_reason","reason"]:["cancellation_reason"];
  const required=["csrf","id","revision",...editKeys];
  const optional=[...(owner&&(metadata||finish||correct)?["internal_notes"]:[]),...(create&&independentV2?["distinct_reason"]:[])];
  if([...f.keys()].some(k=>![...required,...optional].includes(k))||!required.every(k=>f.getAll(k).length===1)||optional.some(k=>f.getAll(k).length>1))return {status:400};
  const id=f.get("id"),revision=f.get("revision");
  if(!validTarget(action,id,revision))return {status:400};
  const nonce=await verify(raw,action,id,revision,f.get("csrf"));
  if(!nonce)return {status:403};
  const changes={};
  for(const k of [...editKeys,...optional.filter(k=>f.has(k))]){
    if(k==="reason"||k==="distinct_reason")continue;
    const v=k==="hearing_date"?f.get(k):clean(f.get(k),WORKFLOW_FIELDS[k],["shared_notes","internal_notes","outcome","cancellation_reason"].includes(k));
    if(v===undefined||k==="hearing_date"&&!validHearingDate(v)||k==="hearing_time"&&v!==null&&!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v))return {status:400};
    changes[k]=v;
  }
  const distinct=f.has("distinct_reason")?clean(f.get("distinct_reason"),500,true):null;
  if(distinct===undefined)return {status:400};
  const reason=correct?clean(f.get("reason"),500,true):distinct;
  if(correct&&!reason||finish&&!changes.outcome||action==="cancel"&&!changes.cancellation_reason)return {status:400};
  const hash=b64(await crypto.subtle.digest("SHA-256",encoder.encode(raw)));
  const guard=(legacyEmptySchema?"NOT EXISTS (SELECT 1 FROM hearing_followups) AND NOT EXISTS (SELECT 1 FROM hearing_followup_history) AND ":"")+"EXISTS (SELECT 1 FROM portal_sessions s JOIN users u ON u.id=s.user_id JOIN staff_access_identities a ON a.user_id=u.id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND u.id=? AND u.status='active' AND u.role=? AND s.role=u.role AND s.email=? AND lower(trim(u.email))=s.email AND a.issuer=? AND a.subject=?) AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)";
  const guards=[hash,p.userId,p.role,p.email,access.issuer,access.subject,nonce];
  const scope=(alias)=>owner?"":" AND EXISTS (SELECT 1 FROM matter_assignments ma WHERE ma.matter_id="+alias+" AND ma.user_id=?)";
  const scopeArgs=owner?[]:[p.userId];
  const resource=create?nonce:id,op=crypto.randomUUID();
  const state=correct?"status IN ('completed','cancelled')":"status='scheduled'";
  const prior=create?null:await stmt(db,"SELECT "+snapshotKeys.join(",")+",matter_id,published_at,published_by,(SELECT pub.audit_id FROM hearing_publications pub WHERE pub.audit_id=hearings.revision AND pub.hearing_id=hearings.id) AS publication_id FROM hearings WHERE id=? AND revision=? AND "+state+" AND "+guard+" AND EXISTS (SELECT 1 FROM matters m WHERE m.id=hearings.matter_id AND m.status='active'"+scope("m.id")+")",[id,revision,...guards,...scopeArgs]).first();
  if(!create&&!prior)return {status:409};
  if(finish&&prior.hearing_date>todayIST())return {status:409};
  if(correct){
    if(prior.status==="completed"&&(!changes.outcome||changes.hearing_date>todayIST()||changes.cancellation_reason!==null)||prior.status==="cancelled"&&(!changes.cancellation_reason||changes.outcome!==null))return {status:400};
  }
  if(finish){changes.status="completed";changes.disposition=action==="adjourn"?"adjourned":"heard";}
  if(action==="cancel")changes.status="cancelled";
  const resulting={...(prior??{status:"scheduled"}),...changes};
  // Every committed lifecycle revision of a published hearing requires fresh approval.
  // Conservative policy: even an internal-notes-only edit may change the legal context.
  const invalidating=!!prior?.published_at&&!!prior?.published_by;
  const withdrawalId=invalidating?crypto.randomUUID():null;
  const keys=Object.keys(changes),values=Object.values(changes),writes=[];
  const dup=create&&independentV2&&!distinct?" AND NOT EXISTS (SELECT 1 FROM hearings t WHERE t.matter_id=m.id AND t.status=\'scheduled\' AND t.hearing_date=? AND t.hearing_time IS ? AND t.purpose IS ?)":"";
  if(create){
    writes.push(stmt(db,"INSERT INTO hearings(id,matter_id,revision,"+keys.join(",")+") SELECT ?,m.id,?,"+keys.map(()=>"?").join(",")+" FROM matters m WHERE m.id=? AND m.revision=? AND m.status='active' AND "+guard+scope("m.id")+dup+" ON CONFLICT DO NOTHING",[resource,op,...values,id,revision,...guards,...scopeArgs,...(dup?[changes.hearing_date,changes.hearing_time,changes.purpose]:[])]));
  }else{
    writes.push(stmt(db,"UPDATE hearings SET "+keys.map(k=>k+"=?").join(",")+",revision=?,published_at=NULL,published_by=NULL WHERE id=? AND revision=? AND "+state+" AND published_at IS ? AND published_by IS ? AND "+guard+" AND EXISTS (SELECT 1 FROM matters m WHERE m.id=hearings.matter_id AND m.status='active'"+scope("m.id")+")",[...values,op,id,revision,prior.published_at,prior.published_by,...guards,...scopeArgs]));
  }
  const event=create?"create":action==="revise"?(prior.hearing_date===changes.hearing_date?"edit":"reschedule"):action==="record-outcome"?"complete":action;
  writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'hearing',id FROM hearings WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)",[nonce,p.userId,"hearing."+event,resource,op,nonce]));
  writes.push(stmt(db,"INSERT INTO hearing_history(audit_id,hearing_id,previous_date,previous_status,resulting_date,resulting_status) SELECT ?,id,?,?,hearing_date,status FROM hearings WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM hearing_history WHERE audit_id=?)",[nonce,prior?.hearing_date??null,prior?.status??null,resource,op,nonce]));
  writes.push(stmt(db,"INSERT INTO hearing_revision_history(audit_id,hearing_id,previous_snapshot,resulting_snapshot,actor_email,actor_name,reason) SELECT ?,h.id,?,?,u.email,u.display_name,? FROM hearings h JOIN users u ON u.id=? WHERE h.id=? AND h.revision=? AND NOT EXISTS (SELECT 1 FROM hearing_revision_history WHERE audit_id=?)",[nonce,snapshot(prior),snapshot(resulting),reason,p.userId,resource,op,nonce]));
  if(invalidating){
    writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT ?,?,'hearing.invalidate-publication','hearing',id FROM hearings WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)",[withdrawalId,p.userId,resource,op,withdrawalId]));
    writes.push(stmt(db,"INSERT INTO hearing_publication_withdrawals(audit_id,hearing_id,publication_id,reason) SELECT ?,id,?,? FROM hearings WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM hearing_publication_withdrawals WHERE audit_id=?)",[withdrawalId,prior.publication_id,"Automatically withdrawn after hearing lifecycle revision; fresh approval required.",resource,op,withdrawalId]));
  }
  const integrity=invalidating?" OR NOT EXISTS (SELECT 1 FROM hearing_publication_withdrawals w JOIN audit_events a ON a.id=w.audit_id WHERE w.audit_id=? AND w.hearing_id=hearings.id AND w.publication_id IS ? AND a.action='hearing.invalidate-publication')":"";
  writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT json('invalid hearing integrity assertion'),?,'hearing.workflow-integrity','hearing',id FROM hearings WHERE id=? AND revision=? AND (NOT EXISTS (SELECT 1 FROM hearing_revision_history WHERE audit_id=? AND hearing_id=?) OR NOT EXISTS (SELECT 1 FROM hearing_history WHERE audit_id=? AND hearing_id=?) OR published_at IS NOT NULL OR published_by IS NOT NULL"+integrity+")",[p.userId,resource,op,nonce,resource,nonce,resource,...(invalidating?[withdrawalId,prior.publication_id]:[])]));
  const results=await db.batch(writes),counts=results?.map(r=>r?.meta?.changes);
  if(counts?.length===writes.length&&counts.slice(0,-1).every(n=>n===1)&&counts.at(-1)===0)return {status:303,id:resource,matterId:create?id:prior.matter_id};
  if(counts?.length===writes.length&&counts.every(n=>n===0))return {status:409};
  throw Error("Hearing workflow unavailable");
}
