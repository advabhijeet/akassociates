// P03D.3: owner-only hearing lifecycle; no client publication writes.
import {privateFields,validId} from "./private-read.mjs";
const actions=new Set(["create","edit","complete","cancel"]);
const encoder=new TextEncoder();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validRaw=raw=>typeof raw==="string"&&/^[A-Za-z0-9_-]{43}$/.test(raw);
const validRevision=r=>typeof r==="string"&&(r==="initial"||uuid.test(r));
const validTarget=(action,id,revision)=>actions.has(action)&&validId(id)&&validRevision(revision);
const now=()=>Math.floor(Date.now()/1000);
export const todayIST=(date=new Date())=>new Date(date.getTime()+330*60000).toISOString().slice(0,10);
export function validHearingDate(value){
  if(typeof value!=="string"||!/^(19|20)\d{2}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(value+"T00:00:00Z");
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}
const key=raw=>crypto.subtle.importKey("raw",encoder.encode(raw),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const payload=(action,id,revision,nonce,expiry)=>encoder.encode(JSON.stringify(["ak-hearing-v1",action,id,revision,nonce,expiry]));
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("");
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
export async function hearingFormToken(raw,action,id,revision){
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
export async function mutateHearing(db,p,access,raw,request,origin,action){
  if(p?.role!=="owner"||p.status!=="active"||!p.userId||!access||access.email!==p.email||!validRaw(raw))return {status:403};
  if(request.method!=="POST")return {status:405};
  if(!actions.has(action)||new URL(request.url).pathname!=="/office/hearings/"+action)return {status:403};
  const parsed=await privateFields(request,origin);
  if(parsed.status!==200)return {status:parsed.status};
  const f=parsed.fields,metadata=action==="create"||action==="edit";
  const keys=["csrf","id","revision",...(metadata?["hearing_date","purpose","internal_notes"]:action==="complete"?["internal_notes"]:["cancellation_reason"])];
  if([...f.keys()].some(k=>!keys.includes(k))||!keys.every(k=>f.getAll(k).length===1))return {status:400};
  const id=f.get("id"),revision=f.get("revision");
  if(!validTarget(action,id,revision))return {status:400};
  const nonce=await verify(raw,action,id,revision,f.get("csrf"));
  if(!nonce)return {status:403};
  const date=metadata?f.get("hearing_date"):null,purpose=metadata?clean(f.get("purpose"),200):null;
  const notes=action==="cancel"?null:clean(f.get("internal_notes"),2000,true);
  const reason=action==="cancel"?clean(f.get("cancellation_reason"),500,true):null;
  if(metadata&&!validHearingDate(date)||purpose===undefined||notes===undefined||reason===undefined||action==="cancel"&&!reason)return {status:400};
  const sessionHash=b64(await crypto.subtle.digest("SHA-256",encoder.encode(raw)));
  const guard="EXISTS (SELECT 1 FROM portal_sessions s JOIN users u ON u.id=s.user_id JOIN staff_access_identities a ON a.user_id=u.id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND u.id=? AND u.status='active' AND u.role='owner' AND s.role=u.role AND s.email=? AND lower(trim(u.email))=s.email AND a.issuer=? AND a.subject=?) AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)";
  const guards=[sessionHash,p.userId,p.email,access.issuer,access.subject,nonce];
  const create=action==="create",resource=create?nonce:id;
  const prior=create?null:await stmt(db,"SELECT hearing_date,status,matter_id FROM hearings WHERE id=? AND revision=? AND status='scheduled' AND published_at IS NULL AND published_by IS NULL",[id,revision]).first();
  if(!create&&!prior)return {status:409};
  const matterId=create?id:prior.matter_id;
  if(action==="complete"&&prior.hearing_date>todayIST())return {status:409};
  const writes=[];
  if(create){
    writes.push(stmt(db,"INSERT INTO hearings(id,matter_id,hearing_date,purpose,internal_notes,status,revision) SELECT ?,id,?,?,?,'scheduled',? FROM matters WHERE id=? AND revision=? AND status='active' AND "+guard+" ON CONFLICT DO NOTHING",[resource,date,purpose,notes,nonce,id,revision,...guards]));
  }else{
    const values=metadata?[date,purpose,notes]:action==="complete"?[notes]:[reason];
    const change=metadata?"hearing_date=?,purpose=?,internal_notes=?":action==="complete"?"status='completed',internal_notes=?":"status='cancelled',cancellation_reason=?";
    const eligible=" AND EXISTS (SELECT 1 FROM matters m WHERE m.id=hearings.matter_id AND m.status='active')";
    writes.push(stmt(db,"UPDATE hearings SET "+change+",revision=? WHERE id=? AND revision=? AND status='scheduled' AND published_at IS NULL AND published_by IS NULL AND "+guard+eligible,[...values,nonce,id,revision,...guards]));
  }
  const event=action==="edit"&&prior.hearing_date!==date?"reschedule":action;
  writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'hearing',id FROM hearings WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)",[nonce,p.userId,"hearing."+event,resource,nonce,nonce]));
  // The old state was read under the same expected revision as the update.
  writes.push(stmt(db,"INSERT INTO hearing_history(audit_id,hearing_id,previous_date,previous_status,resulting_date,resulting_status) SELECT ?,id,?,?,hearing_date,status FROM hearings WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM hearing_history WHERE audit_id=?)",[nonce,prior?.hearing_date??null,prior?.status??null,resource,nonce,nonce]));
  writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT NULL,?,'hearing.integrity','hearing',id FROM hearings WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM hearing_history WHERE audit_id=? AND hearing_id=?)",[p.userId,resource,nonce,nonce,resource]));
  const results=await db.batch(writes),changes=results?.map(r=>r?.meta?.changes);
  if(changes?.length===writes.length&&changes.slice(0,-1).every(n=>n===1)&&changes.at(-1)===0)return {status:303,id:resource,matterId};
  if(changes?.length===writes.length&&changes.every(n=>n===0))return {status:409};
  throw Error("Hearing mutation unavailable");
}
