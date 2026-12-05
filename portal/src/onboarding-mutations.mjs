// P03D.5: verified staff profiles and account-state transitions.
import {privateFields,validId} from "./private-read.mjs";
const actions=new Set(["request","cancel","link"]);
const encoder=new TextEncoder();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validRaw=raw=>typeof raw==="string"&&/^[A-Za-z0-9_-]{43}$/.test(raw);
const validRevision=r=>typeof r==="string"&&(r==="initial"||uuid.test(r));
const validTarget=(action,id,revision)=>actions.has(action)&&validId(id)&&validRevision(revision);
const now=()=>Math.floor(Date.now()/1000);
const key=raw=>crypto.subtle.importKey("raw",encoder.encode(raw),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const payload=(action,id,revision,nonce,expiry)=>encoder.encode(JSON.stringify(["ak-staff-onboarding-v1",action,id,revision,nonce,expiry]));
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("");
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
export async function onboardingFormToken(raw,action,id,revision){
  if(!validRaw(raw)||!validTarget(action,id,revision))throw Error("Invalid onboarding form target");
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
export async function mutateOnboarding(db,p,access,raw,request,cfg,action){
  if(p?.role!=="owner"||p.status!=="active"||!p.userId||!access||access.email!==p.email||!validRaw(raw))return {status:403};
  if(request.method!=="POST")return {status:405};
  if(!actions.has(action)||new URL(request.url).pathname!=="/office/staff/onboarding/"+action)return {status:403};
  const parsed=await privateFields(request,cfg.origin);
  if(parsed.status!==200)return {status:parsed.status};
  const f=parsed.fields,create=action==="request",link=action==="link";
  const keys=["csrf","id","revision",...(create?["display_name","email","role"]:link?["user_id","confirm","reason"]:["reason"])];
  if([...f.keys()].some(k=>!keys.includes(k))||!keys.every(k=>f.getAll(k).length===1))return {status:400};
  const id=f.get("id"),revision=f.get("revision");
  if(!validTarget(action,id,revision)||create&&(id!=="new"||revision!=="initial"))return {status:400};
  const nonce=await verify(raw,action,id,revision,f.get("csrf"));
  if(!nonce)return {status:403};
  const name=create?clean(f.get("display_name"),160):null,email=create?clean(f.get("email"),320)?.toLowerCase():null,role=create?f.get("role"):null;
  const reason=create?null:clean(f.get("reason"),500,true),target=link?f.get("user_id"):null;
  if(create?(!name||!email||!(/^[^\s@]+@[^\s@]+$/.test(email))||!["associate","accounts"].includes(role)):(!reason||link&&(!validId(target)||f.get("confirm")!=="yes")))return {status:400};
  const sessionHash=b64(await crypto.subtle.digest("SHA-256",encoder.encode(raw)));
  const guard="EXISTS (SELECT 1 FROM portal_sessions s JOIN users u ON u.id=s.user_id JOIN staff_access_identities a ON a.user_id=u.id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND u.id=? AND u.status='active' AND u.role='owner' AND s.role=u.role AND s.email=? AND lower(trim(u.email))=s.email AND a.issuer=? AND a.subject=?) AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)";
  const guards=[sessionHash,p.userId,p.email,access.issuer,access.subject,nonce];
  const resource=create?nonce:id;
  const writes=[];
  if(create){
    // Existing accounts are excluded except one separately provisioned,
    // still-invited staff record of the requested role. Never bind by email.
    writes.push(stmt(db,"INSERT INTO staff_onboarding(id,display_name,email,role,status,revision) SELECT ?,?,?,?,'pending',? WHERE "+guard+" AND NOT EXISTS (SELECT 1 FROM staff_onboarding WHERE email=? AND status IN ('pending','linked')) AND NOT EXISTS (SELECT 1 FROM users WHERE lower(trim(email))=? AND (role<>? OR status<>'invited')) AND (SELECT COUNT(*) FROM users WHERE lower(trim(email))=?)<=1 ON CONFLICT DO NOTHING",[resource,name,email,role,nonce,...guards,email,email,role,email]));
  }else if(link){
    if(typeof cfg.auth0Issuer!=="string"||typeof cfg.accessIssuer!=="string")return {status:403};
    // Owner selects an exact independently provisioned record, checks
    // provider identity evidence out of band and attests. No user or mapping
    // is created or modified, and the account remains invited.
    const eligible="EXISTS (SELECT 1 FROM users u JOIN staff_access_identities a ON a.user_id=u.id WHERE u.id=? AND u.role=staff_onboarding.role AND u.status='invited' AND lower(trim(u.email))=staff_onboarding.email AND u.issuer=? AND length(trim(u.subject))>0 AND a.issuer=? AND length(trim(a.subject))>0 AND NOT EXISTS (SELECT 1 FROM portal_sessions s WHERE s.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM matter_assignments ma WHERE ma.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM client_memberships cm WHERE cm.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM staff_onboarding o WHERE o.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM users other WHERE other.id<>u.id AND lower(trim(other.email))=staff_onboarding.email))";
    writes.push(stmt(db,"UPDATE staff_onboarding SET status='linked',user_id=?,revision=? WHERE id=? AND revision=? AND status='pending' AND "+guard+" AND "+eligible,[target,nonce,id,revision,...guards,target,cfg.auth0Issuer,cfg.accessIssuer]));
  }else{
    writes.push(stmt(db,"UPDATE staff_onboarding SET status='cancelled',revision=? WHERE id=? AND revision=? AND status='pending' AND "+guard,[nonce,id,revision,...guards]));
  }
  writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'staff-onboarding',id FROM staff_onboarding WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)",[nonce,p.userId,"staff-onboarding."+action,resource,nonce,nonce]));
  writes.push(stmt(db,"INSERT INTO staff_onboarding_history(audit_id,onboarding_id,action,user_id,reason,actor_email) SELECT ?,id,?,?,?,? FROM staff_onboarding WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM staff_onboarding_history WHERE audit_id=?)",[nonce,action,target,reason,p.email,resource,nonce,nonce]));
  writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT NULL,?,'staff-onboarding.integrity','staff-onboarding',id FROM staff_onboarding WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM staff_onboarding_history WHERE audit_id=? AND onboarding_id=?)",[p.userId,resource,nonce,nonce,resource]));
  const results=await db.batch(writes),changes=results?.map(r=>r?.meta?.changes);
  if(changes?.length===writes.length&&changes.slice(0,-1).every(n=>n===1)&&changes.at(-1)===0)return {status:303,id:resource};
  if(changes?.length===writes.length&&changes.every(n=>n===0))return {status:409};
  throw Error("Staff onboarding unavailable");
}
