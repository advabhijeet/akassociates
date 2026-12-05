// P03D.5: verified staff profiles and account-state transitions.
import {privateFields,validId} from "./private-read.mjs";
const actions=new Set(["edit-profile","suspend","activate","change-role"]);
const encoder=new TextEncoder();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validRaw=raw=>typeof raw==="string"&&/^[A-Za-z0-9_-]{43}$/.test(raw);
const validRevision=r=>typeof r==="string"&&(r==="initial"||uuid.test(r));
const validTarget=(action,id,revision)=>actions.has(action)&&validId(id)&&validRevision(revision);
const now=()=>Math.floor(Date.now()/1000);
const key=raw=>crypto.subtle.importKey("raw",encoder.encode(raw),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const payload=(action,id,revision,nonce,expiry)=>encoder.encode(JSON.stringify(["ak-staff-v1",action,id,revision,nonce,expiry]));
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("");
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
export async function staffFormToken(raw,action,id,revision){
  if(!validRaw(raw)||!validTarget(action,id,revision))throw Error("Invalid staff form target");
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
export async function mutateStaff(db,p,access,raw,request,origin,action){
  if(p?.role!=="owner"||p.status!=="active"||!p.userId||!access||access.email!==p.email||!validRaw(raw))return {status:403};
  if(request.method!=="POST")return {status:405};
  if(!actions.has(action)||new URL(request.url).pathname!=="/office/staff/"+action)return {status:403};
  const parsed=await privateFields(request,origin);
  if(parsed.status!==200)return {status:parsed.status};
  const f=parsed.fields,profile=action==="edit-profile",changeRole=action==="change-role";
  const keys=["csrf","id","revision",...(profile?["display_name"]:changeRole?["role","reason"]:["reason"])];
  if([...f.keys()].some(k=>!keys.includes(k))||!keys.every(k=>f.getAll(k).length===1))return {status:400};
  const id=f.get("id"),revision=f.get("revision");
  if(!validTarget(action,id,revision))return {status:400};
  const nonce=await verify(raw,action,id,revision,f.get("csrf"));
  if(!nonce)return {status:403};
  const name=profile?clean(f.get("display_name"),160):null,reason=profile?null:clean(f.get("reason"),500,true);
  const role=changeRole?f.get("role"):null;
  if(profile?!name:!reason||changeRole&&!["associate","accounts"].includes(role))return {status:400};
  const prior=await stmt(db,"SELECT id,email,issuer,subject,display_name,role,status FROM users WHERE id=? AND staff_revision=? AND role IN ('owner','associate','accounts')",[id,revision]).first();
  if(!prior)return {status:409};
  // Protect all owner accounts; an owner may edit only their own display name.
  if(prior.role==="owner"&&(!profile||id!==p.userId)||!profile&&id===p.userId)return {status:403};
  if(action==="suspend"&&prior.status!=="active"||action==="activate"&&!["invited","suspended"].includes(prior.status)||changeRole&&(prior.status!=="suspended"||role===prior.role))return {status:409};
  const sessionHash=b64(await crypto.subtle.digest("SHA-256",encoder.encode(raw)));
  const guard="EXISTS (SELECT 1 FROM portal_sessions s JOIN users u ON u.id=s.user_id JOIN staff_access_identities a ON a.user_id=u.id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND u.id=? AND u.status='active' AND u.role='owner' AND s.role=u.role AND s.email=? AND lower(trim(u.email))=s.email AND a.issuer=? AND a.subject=?) AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)";
  const guards=[sessionHash,p.userId,p.email,access.issuer,access.subject,nonce];
  // No identity changes or email-based linking. Activation requires an existing
  // independently verified staff Access mapping and nonempty Auth0 subject.
  const mapped=" AND length(trim(issuer))>0 AND length(trim(subject))>0 AND EXISTS (SELECT 1 FROM staff_access_identities a WHERE a.user_id=users.id AND length(trim(a.issuer))>0 AND length(trim(a.subject))>0)";
  const noRelationships=" AND NOT EXISTS (SELECT 1 FROM matter_assignments ma WHERE ma.user_id=users.id) AND NOT EXISTS (SELECT 1 FROM client_memberships cm WHERE cm.user_id=users.id)";
  const onboarding=" AND NOT EXISTS (SELECT 1 FROM staff_onboarding o WHERE o.email=lower(trim(users.email)) AND o.status='pending') AND (NOT EXISTS (SELECT 1 FROM staff_onboarding o WHERE o.email=lower(trim(users.email))) OR EXISTS (SELECT 1 FROM staff_onboarding o WHERE o.user_id=users.id AND o.status='linked' AND o.email=lower(trim(users.email))))";
  const eligible=action==="activate"?mapped+onboarding+" AND NOT EXISTS (SELECT 1 FROM client_memberships cm WHERE cm.user_id=users.id)":changeRole?noRelationships:"";
  const resultName=profile?name:prior.display_name,resultRole=changeRole?role:prior.role,resultStatus=action==="suspend"?"suspended":action==="activate"?"active":prior.status;
  const writes=[stmt(db,"UPDATE users SET display_name=?,role=?,status=?,staff_revision=? WHERE id=? AND staff_revision=? AND role=? AND status=? AND email=? AND issuer=? AND subject=? AND display_name IS ? AND "+guard+eligible,[resultName,resultRole,resultStatus,nonce,id,revision,prior.role,prior.status,prior.email,prior.issuer,prior.subject,prior.display_name,...guards])];
  if(!profile)writes.push(stmt(db,"DELETE FROM portal_sessions WHERE user_id=? AND EXISTS (SELECT 1 FROM users WHERE id=? AND staff_revision=?) AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)",[id,id,nonce,nonce]));
  const auditIndex=writes.length;
  writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'staff',id FROM users WHERE id=? AND staff_revision=? AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)",[nonce,p.userId,"staff."+action,id,nonce,nonce]));
  writes.push(stmt(db,"INSERT INTO staff_profile_history(audit_id,user_id,previous_name,resulting_name,previous_role,resulting_role,previous_status,resulting_status,target_email,actor_email,reason) SELECT ?,id,?,?,?,?,?,?,?,?,? FROM users WHERE id=? AND staff_revision=? AND NOT EXISTS (SELECT 1 FROM staff_profile_history WHERE audit_id=?)",[nonce,prior.display_name,resultName,prior.role,resultRole,prior.status,resultStatus,prior.email,p.email,reason,id,nonce,nonce]));
  // Fail within the transaction even if a trigger silently ignores a history
  // insertion or a session deletion. Session count can legitimately be zero.
  const remaining=profile?"":" OR EXISTS (SELECT 1 FROM portal_sessions WHERE user_id=users.id)";
  writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT NULL,?,'staff.integrity','staff',id FROM users WHERE id=? AND staff_revision=? AND (NOT EXISTS (SELECT 1 FROM staff_profile_history WHERE audit_id=? AND user_id=?)"+remaining+")",[p.userId,id,nonce,nonce,id]));
  const results=await db.batch(writes),changes=results?.map(r=>r?.meta?.changes);
  if(changes?.length===writes.length&&changes[0]===1&&(profile||Number.isSafeInteger(changes[1])&&changes[1]>=0)&&changes[auditIndex]===1&&changes[auditIndex+1]===1&&changes.at(-1)===0)return {status:303,id};
  if(changes?.length===writes.length&&changes.every(n=>n===0))return {status:409};
  throw Error("Staff mutation unavailable");
}
