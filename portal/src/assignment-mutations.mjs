// P03D.1 owner-only effective staff assignments and historical attribution.
// Effective access and target-specific history change in one guarded batch.
import {privateFields,validId} from "./private-read.mjs";
const actions=new Set(["assign","revoke"]);
const encoder=new TextEncoder();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validRaw=raw=>typeof raw==="string"&&/^[A-Za-z0-9_-]{43}$/.test(raw);
const validRevision=r=>typeof r==="string"&&(r==="initial"||uuid.test(r));
const validTarget=(action,id,revision,target)=>actions.has(action)&&validId(id)&&validRevision(revision)&&validId(target);
const now=()=>Math.floor(Date.now()/1000);
const key=raw=>crypto.subtle.importKey("raw",encoder.encode(raw),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const payload=(action,id,revision,target,nonce,expiry)=>encoder.encode(JSON.stringify(["ak-assignment-v1",action,id,revision,target,nonce,expiry]));
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("");
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
export async function assignmentFormToken(raw,action,id,revision,target){
  if(!validRaw(raw)||!validTarget(action,id,revision,target))throw Error("Invalid assignment form target");
  const nonce=crypto.randomUUID(),expiry=now()+900;
  const mac=await crypto.subtle.sign("HMAC",await key(raw),payload(action,id,revision,target,nonce,expiry));
  return nonce+"."+expiry+"."+hex(mac);
}
async function verify(raw,action,id,revision,target,token){
  if(!validRaw(raw)||!validTarget(action,id,revision,target)||typeof token!=="string")return null;
  const parts=token.split(".");
  if(parts.length!==3)return null;
  const [nonce,expiry,mac]=parts;
  if(!uuid.test(nonce)||!/^\d{10}$/.test(expiry)||!(/^[a-f0-9]{64}$/).test(mac))return null;
  const exp=Number(expiry),t=now();
  if(exp<=t||exp>t+900)return null;
  const bytes=Uint8Array.from(mac.match(/../g),s=>parseInt(s,16));
  return await crypto.subtle.verify("HMAC",await key(raw),bytes,payload(action,id,revision,target,nonce,exp))?nonce:null;
}
const stmt=(db,sql,args)=>db.prepare(sql).bind(...args);
export async function mutateAssignment(db,p,access,raw,request,origin,action){
  if(p?.role!=="owner"||p.status!=="active"||!p.userId||!access||access.email!==p.email||!validRaw(raw))return {status:403};
  if(request.method!=="POST")return {status:405};
  if(!actions.has(action)||new URL(request.url).pathname!=="/office/matters/"+action)return {status:403};
  const parsed=await privateFields(request,origin);
  if(parsed.status!==200)return {status:parsed.status};
  const f=parsed.fields,keys=["csrf","id","revision","user_id"];
  if([...f.keys()].some(k=>!keys.includes(k))||!keys.every(k=>f.getAll(k).length===1))return {status:400};
  const id=f.get("id"),revision=f.get("revision"),target=f.get("user_id");
  if(!validTarget(action,id,revision,target))return {status:400};
  const nonce=await verify(raw,action,id,revision,target,f.get("csrf"));
  if(!nonce)return {status:403};
  const sessionHash=b64(await crypto.subtle.digest("SHA-256",encoder.encode(raw)));
  const guard="EXISTS (SELECT 1 FROM portal_sessions s JOIN users u ON u.id=s.user_id JOIN staff_access_identities a ON a.user_id=u.id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND u.id=? AND u.status='active' AND u.role='owner' AND s.role=u.role AND s.email=? AND lower(trim(u.email))=s.email AND a.issuer=? AND a.subject=?) AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)";
  const guards=[sessionHash,p.userId,p.email,access.issuer,access.subject,nonce];
  const link="EXISTS (SELECT 1 FROM matter_assignments WHERE matter_id=matters.id AND user_id=?)";
  const eligible=action==="assign"?" AND status='active' AND EXISTS (SELECT 1 FROM users u JOIN staff_access_identities a ON a.user_id=u.id WHERE u.id=? AND u.role='associate' AND u.status='active') AND NOT "+link:" AND "+link;
  const eligibility=action==="assign"?[target,target]:[target];
  const fresh="EXISTS (SELECT 1 FROM matters WHERE id=? AND revision=?) AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)";
  const writes=[stmt(db,"UPDATE matters SET revision=? WHERE id=? AND revision=? AND "+guard+eligible,[nonce,id,revision,...guards,...eligibility])];
  if(action==="assign"){
    writes.push(stmt(db,"INSERT INTO matter_assignments(matter_id,user_id) SELECT ?,? WHERE "+fresh,[id,target,id,nonce,nonce]));
  }else{
    writes.push(stmt(db,"DELETE FROM matter_assignments WHERE matter_id=? AND user_id=? AND "+fresh,[id,target,id,nonce,nonce]));
  }
  // A missing link insert or ignored deletion must abort within the batch.
  const expected=action==="assign"?1:0;
  writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT CASE WHEN (SELECT COUNT(*) FROM matter_assignments WHERE matter_id=? AND user_id=?)=? THEN ? ELSE NULL END,?,?,'matter',? FROM matters WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)",[id,target,expected,nonce,p.userId,"matter."+action,id,id,nonce,nonce]));
  // The history FK also forces failure if the audit insert did not occur.
  writes.push(stmt(db,"INSERT INTO matter_assignment_history(audit_id,matter_id,user_id,action) SELECT ?,?,?,? FROM matters WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM matter_assignment_history WHERE audit_id=?)",[nonce,id,target,action,id,nonce,nonce]));
  // Detect even a silently ignored history insertion before the batch commits.
  // A NOT NULL failure rolls back the revision, effective link and audit.
  writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT NULL,?,'matter.assignment-integrity','matter',? FROM matters WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM matter_assignment_history WHERE audit_id=? AND matter_id=? AND user_id=? AND action=?)",[p.userId,id,id,nonce,nonce,id,target,action]));
  const results=await db.batch(writes),changes=results?.map(r=>r?.meta?.changes);
  if(changes?.length===writes.length&&changes.slice(0,-1).every(n=>n===1)&&changes.at(-1)===0)return {status:303,id};
  if(changes?.length===writes.length&&changes.every(n=>n===0))return {status:409};
  throw Error("Assignment mutation unavailable");
}
