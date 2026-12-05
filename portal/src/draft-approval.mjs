// P03D.8: explicit Owner approval of an exact saved draft version.
import {privateFields,validId} from "./private-read.mjs";
const actions=new Set(["approve-draft"]);
const encoder=new TextEncoder();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validRaw=raw=>typeof raw==="string"&&/^[A-Za-z0-9_-]{43}$/.test(raw);
const validRevision=r=>typeof r==="string"&&(r==="initial"||uuid.test(r));
const validTarget=(action,id,revision)=>actions.has(action)&&validId(id)&&typeof revision==="string"&&revision.split(":").length===3&&revision.split(":").every(validRevision);
const now=()=>Math.floor(Date.now()/1000);
const key=raw=>crypto.subtle.importKey("raw",encoder.encode(raw),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const payload=(action,id,revision,nonce,expiry)=>encoder.encode(JSON.stringify(["ak-hearing-draft-approval-v1",action,id,revision,nonce,expiry]));
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("");
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
export async function approvalFormToken(raw,action,id,revision){
  if(!validRaw(raw)||!validTarget(action,id,revision))throw Error("Invalid draft form target");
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
export async function approveDraft(db,p,access,raw,request,origin){
  const action="approve-draft";
  if(p?.role!=="owner"||p.status!=="active"||!p.userId||!access||access.email!==p.email||!validRaw(raw))return {status:403};
  if(request.method!=="POST")return {status:405};
  if(new URL(request.url).pathname!=="/office/hearings/approve-draft")return {status:403};
  const parsed=await privateFields(request,origin);
  if(parsed.status!==200)return {status:parsed.status};
  const f=parsed.fields,keys=["csrf","id","revision","approve"];
  if([...f.keys()].some(k=>![...keys,"client_id"].includes(k))||!keys.every(k=>f.getAll(k).length===1))return {status:400};
  const id=f.get("id"),revision=f.get("revision");
  if(!validTarget(action,id,revision))return {status:400};
  const nonce=await verify(raw,action,id,revision,f.get("csrf"));
  if(!nonce)return {status:403};
  const [hr,mr,dr]=revision.split(":"),clients=f.getAll("client_id");
  if(dr==="initial"||f.get("approve")!=="yes"||clients.length<1||clients.length>10||!clients.every(validId)||new Set(clients).size!==clients.length)return {status:400};
  const hash=b64(await crypto.subtle.digest("SHA-256",encoder.encode(raw)));
  const guard="EXISTS (SELECT 1 FROM portal_sessions s JOIN users u ON u.id=s.user_id JOIN staff_access_identities a ON a.user_id=u.id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND u.id=? AND u.status='active' AND u.role='owner' AND s.role=u.role AND s.email=? AND lower(trim(u.email))=s.email AND a.issuer=? AND a.subject=?) AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)";
  const guards=[hash,p.userId,p.email,access.issuer,access.subject,nonce];
  const eligible="EXISTS (SELECT 1 FROM matters m JOIN hearing_client_drafts d ON d.hearing_id=hearings.id JOIN hearing_client_draft_versions v ON v.audit_id=d.version_id AND v.hearing_id=hearings.id WHERE m.id=hearings.matter_id AND m.status='active' AND m.revision=? AND v.audit_id=? AND v.hearing_revision=hearings.revision AND v.matter_revision=m.revision) AND (SELECT COUNT(*) FROM matter_clients mc JOIN clients c ON c.id=mc.client_id WHERE mc.matter_id=hearings.matter_id AND c.status='active' AND c.id IN ("+clients.map(()=>"?").join(",")+"))=?";
  const writes=[stmt(db,"UPDATE hearings SET client_summary=(SELECT summary FROM hearing_client_draft_versions WHERE audit_id=? AND hearing_id=hearings.id),published_at=CURRENT_TIMESTAMP,published_by=?,revision=? WHERE id=? AND revision=? AND published_at IS NULL AND published_by IS NULL AND "+guard+" AND "+eligible,[dr,p.userId,nonce,id,hr,...guards,mr,dr,...clients,clients.length])];
  writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT ?,?,'hearing.publish','hearing',id FROM hearings WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)",[nonce,p.userId,id,nonce,nonce]));
  writes.push(stmt(db,"INSERT INTO hearing_publications(audit_id,hearing_id,summary,hearing_date,hearing_status,case_title,case_number,forum,hearing_time,draft_version_id) SELECT ?,h.id,v.summary,h.hearing_date,h.status,v.case_title,v.case_number,v.forum,h.hearing_time,v.audit_id FROM hearings h JOIN hearing_client_draft_versions v ON v.audit_id=? AND v.hearing_id=h.id WHERE h.id=? AND h.revision=? AND NOT EXISTS (SELECT 1 FROM hearing_publications WHERE audit_id=?)",[nonce,dr,id,nonce,nonce]));
  for(const client of clients)writes.push(stmt(db,"INSERT INTO hearing_publication_clients(publication_id,client_id) SELECT ?,? FROM hearings WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM hearing_publication_clients WHERE publication_id=? AND client_id=?)",[nonce,client,id,nonce,nonce,client]));
  writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT NULL,?,'hearing.approval-integrity','hearing',id FROM hearings WHERE id=? AND revision=? AND (NOT EXISTS (SELECT 1 FROM hearing_publications WHERE audit_id=? AND hearing_id=? AND draft_version_id=?) OR (SELECT COUNT(*) FROM hearing_publication_clients WHERE publication_id=?)<>?)",[p.userId,id,nonce,nonce,id,dr,nonce,clients.length]));
  const results=await db.batch(writes),counts=results?.map(r=>r?.meta?.changes);
  if(counts?.length===writes.length&&counts.slice(0,-1).every(n=>n===1)&&counts.at(-1)===0)return {status:303,id};
  if(counts?.length===writes.length&&counts.every(n=>n===0))return {status:409};
  throw Error("Draft approval unavailable");
}
