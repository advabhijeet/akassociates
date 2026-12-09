// P04.1C: isolated Owner-only billing profile mutation engine.
// Only invoke with verified server-derived session and Access identity.
// No financial posting or HTTP wiring in this increment.
import {privateFields,validId} from "./private-read.mjs";
import {canPerformBillingAction} from "./billing-policy.mjs";
const actions=new Set(["create","revise"]);
const encoder=new TextEncoder();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validRaw=raw=>typeof raw==="string"&&/^[A-Za-z0-9_-]{43}$/.test(raw);
const targetOK=(action,id,revision)=>actions.has(action)&&validId(id)&&typeof revision==="string"&&(action==="create"?revision==="":uuid.test(revision));
const now=()=>Math.floor(Date.now()/1000);
const key=raw=>crypto.subtle.importKey("raw",encoder.encode(raw),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const payload=(action,id,revision,nonce,expiry)=>encoder.encode(JSON.stringify(["ak-billing-profile-v1",action,id,revision,nonce,expiry]));
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("");
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
export async function billingProfileToken(raw,action,id,revision=""){
  if(!validRaw(raw)||!targetOK(action,id,revision))throw Error("Invalid billing profile target");
  const nonce=crypto.randomUUID(),expiry=now()+900;
  return nonce+"."+expiry+"."+hex(await crypto.subtle.sign("HMAC",await key(raw),payload(action,id,revision,nonce,expiry)));
}
async function verify(raw,action,id,revision,token){
  if(!validRaw(raw)||!targetOK(action,id,revision)||typeof token!=="string")return null;
  const parts=token.split(".");
  if(parts.length!==3)return null;
  const [nonce,expiry,mac]=parts,t=now(),exp=Number(expiry);
  if(!uuid.test(nonce)||!/^\d{10}$/.test(expiry)||!(/^[a-f0-9]{64}$/).test(mac)||exp<=t||exp>t+900)return null;
  return await crypto.subtle.verify("HMAC",await key(raw),Uint8Array.from(mac.match(/../g),s=>parseInt(s,16)),payload(action,id,revision,nonce,exp))?{nonce,exp}:null;
}
const clean=(value,max,multiline=false)=>{
  if(typeof value!=="string")return undefined;
  const normalized=value.replace(/\r\n/g,"\n").trim();
  if(normalized.length>max||(multiline?/[\u0000-\u0008\u000b-\u001f\u007f]/u:/[\u0000-\u001f\u007f]/u).test(normalized))return undefined;
  return normalized||null;
};
const stmt=(db,query,args)=>db.prepare(query).bind(...args);
export async function mutateBillingProfile(db,p,access,raw,request,origin,action){
  if(!canPerformBillingAction(p,"profile.write")||!access||!p.email||access.email!==p.email||!validRaw(raw))return {status:403};
  if(request.method!=="POST")return {status:405};
  if(!actions.has(action)||new URL(request.url).pathname!=="/office/billing/profiles/"+action)return {status:403};
  const parsed=await privateFields(request,origin,32768);
  if(parsed.status!==200)return {status:parsed.status};
  const f=parsed.fields,expected=["csrf","client_id","revision","billing_name","billing_address",...(action==="revise"?["reason"]:[])];
  if([...f.keys()].length!==expected.length||!expected.every(k=>f.getAll(k).length===1))return {status:400};
  const id=f.get("client_id"),revision=f.get("revision");
  if(!targetOK(action,id,revision))return {status:400};
  const token=await verify(raw,action,id,revision,f.get("csrf"));
  if(!token)return {status:403};
  const name=clean(f.get("billing_name"),200),address=clean(f.get("billing_address"),2000,true);
  const reason=action==="revise"?clean(f.get("reason"),500):null;
  if(!name||address===undefined||(action==="revise"&&!reason))return {status:400};
  const {nonce,exp}=token,kind="billing.profile."+action;
  const sessionHash=b64(await crypto.subtle.digest("SHA-256",encoder.encode(raw)));
  // Both create and revise require an active client. Archived profiles remain
  // retained; restore the client before editing. No financial balance changes.
  const prior=action==="create"?
    "NOT EXISTS (SELECT 1 FROM billing_profiles WHERE client_id=?)":
    "EXISTS (SELECT 1 FROM billing_profiles WHERE client_id=? AND version_id=?)";
  const priorArgs=action==="create"?[id]:[id,revision];
  const live="EXISTS (SELECT 1 FROM portal_sessions s JOIN users u ON u.id=s.user_id JOIN staff_access_identities a ON a.user_id=u.id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND u.id=? AND u.status='active' AND u.role='owner' AND s.role=u.role AND s.email=? AND lower(trim(u.email))=s.email AND a.issuer=? AND a.subject=?) AND ?>unixepoch()";
  const liveArgs=[sessionHash,p.userId,p.email,access.issuer,access.subject,exp];
  const matched="EXISTS (SELECT 1 FROM audit_events WHERE id=? AND actor_id=? AND action=? AND resource_type='billing-profile' AND resource_id=?)";
  const matchedArgs=[nonce,p.userId,kind,id];
  const version="EXISTS (SELECT 1 FROM billing_profile_versions WHERE audit_id=? AND client_id=? AND audit_action=? AND previous_version_id IS ? AND billing_name=? AND billing_address IS ? AND reason IS ?)";
  const versionArgs=[nonce,id,kind,revision||null,name,address,reason];
  const writes=[];
  writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'billing-profile',id FROM clients WHERE id=? AND status='active' AND "+prior+" AND "+live+" AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)",[nonce,p.userId,kind,id,...priorArgs,...liveArgs,nonce]));
  writes.push(stmt(db,"INSERT INTO billing_profile_versions(audit_id,client_id,previous_version_id,audit_action,billing_name,billing_address,reason) SELECT ?,id,?,?,?,?,? FROM clients WHERE id=? AND status='active' AND "+prior+" AND "+live+" AND "+matched+" AND NOT EXISTS (SELECT 1 FROM billing_profile_versions WHERE audit_id=?)",[nonce,revision||null,kind,name,address,reason,id,...priorArgs,...liveArgs,...matchedArgs,nonce]));
  // Pointer advances only from the exact expected revision; it cannot be
  // resurrected by replaying an already consumed operation.
  if(action==="create"){
    writes.push(stmt(db,"INSERT INTO billing_profiles(client_id,version_id) SELECT id,? FROM clients WHERE id=? AND status='active' AND "+prior+" AND "+live+" AND "+matched+" AND "+version,[nonce,id,...priorArgs,...liveArgs,...matchedArgs,...versionArgs]));
  }else{
    writes.push(stmt(db,"UPDATE billing_profiles SET version_id=? WHERE client_id=? AND version_id=? AND EXISTS (SELECT 1 FROM clients WHERE id=? AND status='active') AND "+live+" AND "+matched+" AND "+version,[nonce,id,revision,id,...liveArgs,...matchedArgs,...versionArgs]));
  }
  // A suppressed audit write leaves zero changes. A matching audit without
  // its version, or a matching version with the pointer still at the old
  // revision, must roll back in the same batch. Use a distinct resource
  // table so an ignored audit/version/pointer statement cannot suppress
  // the sentinel. A completed replay (including after later revisions)
  // does not satisfy the old pointer predicate. Privileged SQL is outside
  // the application security boundary.
  writes.push(stmt(db,"UPDATE clients SET id=NULL WHERE id=? AND "+matched+" AND (NOT EXISTS (SELECT 1 FROM billing_profile_versions WHERE audit_id=? AND client_id=?) OR "+prior+")",[id,...matchedArgs,nonce,id,...priorArgs]));
  const results=await db.batch(writes),changes=results?.map(r=>r?.meta?.changes);
  if(changes?.length===4&&changes.slice(0,3).every(n=>n===1)&&changes[3]===0)return {status:303,id};
  if(changes?.length===4&&changes.every(n=>n===0))return {status:409};
  throw Error("Billing profile mutation unavailable");
}
