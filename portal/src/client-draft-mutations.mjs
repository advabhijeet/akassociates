// P03D.8: versioned internal client-facing drafts; no publication writes.
import {privateFields,validId} from "./private-read.mjs";
const actions=new Set(["save-draft"]);
const encoder=new TextEncoder();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validRaw=raw=>typeof raw==="string"&&/^[A-Za-z0-9_-]{43}$/.test(raw);
const validRevision=r=>typeof r==="string"&&(r==="initial"||uuid.test(r));
const validTarget=(action,id,revision)=>actions.has(action)&&validId(id)&&typeof revision==="string"&&revision.split(":").length===3&&revision.split(":").every(validRevision);
const now=()=>Math.floor(Date.now()/1000);
const key=raw=>crypto.subtle.importKey("raw",encoder.encode(raw),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const payload=(action,id,revision,nonce,expiry)=>encoder.encode(JSON.stringify(["ak-hearing-client-draft-v1",action,id,revision,nonce,expiry]));
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("");
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
export async function draftFormToken(raw,action,id,revision){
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
export const draftRevision=(hearingRevision,matterRevision,draftVersion)=>[hearingRevision,matterRevision,draftVersion??"initial"].join(":");
export async function mutateDraft(db,p,access,raw,request,origin){
  const action="save-draft",owner=p?.role==="owner";
  if(!["owner","associate"].includes(p?.role)||p.status!=="active"||!p.userId||!access||access.email!==p.email||!validRaw(raw))return {status:403};
  if(request.method!=="POST")return {status:405};
  if(new URL(request.url).pathname!=="/office/hearings/save-draft")return {status:403};
  const parsed=await privateFields(request,origin,65536);
  if(parsed.status!==200)return {status:parsed.status};
  const f=parsed.fields,keys=["csrf","id","revision","summary","case_title","case_number","forum"];
  if([...f.keys()].some(k=>!keys.includes(k))||!keys.every(k=>f.getAll(k).length===1))return {status:400};
  const id=f.get("id"),revision=f.get("revision");
  if(!validTarget(action,id,revision))return {status:400};
  const nonce=await verify(raw,action,id,revision,f.get("csrf"));
  if(!nonce)return {status:403};
  const [hr,mr,dr]=revision.split(":");
  const summary=clean(f.get("summary"),4000,true),title=clean(f.get("case_title"),200),caseNumber=clean(f.get("case_number"),120),forum=clean(f.get("forum"),200);
  if(!summary||!title||caseNumber===undefined||forum===undefined)return {status:400};
  const hash=b64(await crypto.subtle.digest("SHA-256",encoder.encode(raw)));
  const guard="EXISTS (SELECT 1 FROM portal_sessions s JOIN users u ON u.id=s.user_id JOIN staff_access_identities a ON a.user_id=u.id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND u.id=? AND u.status='active' AND u.role=? AND s.role=u.role AND s.email=? AND lower(trim(u.email))=s.email AND a.issuer=? AND a.subject=?) AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)";
  const guards=[hash,p.userId,p.role,p.email,access.issuer,access.subject,nonce];
  const scope=owner?"":" AND EXISTS (SELECT 1 FROM matter_assignments ma WHERE ma.matter_id=m.id AND ma.user_id=?)";
  const scopeArgs=owner?[]:[p.userId];
  const eligible=" FROM hearings h JOIN matters m ON m.id=h.matter_id LEFT JOIN hearing_client_drafts d ON d.hearing_id=h.id WHERE h.id=? AND h.revision=? AND m.revision=? AND m.status='active' AND coalesce(d.version_id,'initial')=? AND "+guard+scope;
  const writes=[
    stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT ?,?,'hearing.save-draft','hearing',h.id"+eligible,[nonce,p.userId,id,hr,mr,dr,...guards,...scopeArgs]),
    stmt(db,"INSERT INTO hearing_client_draft_versions(audit_id,hearing_id,hearing_revision,matter_revision,summary,case_title,case_number,forum,actor_email,actor_name) SELECT a.id,h.id,?,?,?,?,?,?,u.email,u.display_name FROM audit_events a JOIN hearings h ON h.id=a.resource_id JOIN users u ON u.id=a.actor_id WHERE a.id=? AND a.actor_id=? AND a.action='hearing.save-draft' AND h.id=? AND NOT EXISTS (SELECT 1 FROM hearing_client_draft_versions WHERE audit_id=?)",[hr,mr,summary,title,caseNumber,forum,nonce,p.userId,id,nonce]),
    stmt(db,"INSERT INTO hearing_client_drafts(hearing_id,version_id) SELECT hearing_id,audit_id FROM hearing_client_draft_versions WHERE audit_id=? AND hearing_id=? AND NOT EXISTS (SELECT 1 FROM hearing_client_drafts WHERE hearing_id=? AND version_id=?) ON CONFLICT(hearing_id) DO UPDATE SET version_id=excluded.version_id WHERE hearing_client_drafts.version_id=?",[nonce,id,id,nonce,dr]),
    stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT NULL,?,'hearing.draft-integrity','hearing',? FROM audit_events a WHERE a.id=? AND a.action='hearing.save-draft' AND (NOT EXISTS (SELECT 1 FROM hearing_client_draft_versions v WHERE v.audit_id=? AND v.hearing_id=?) OR (coalesce((SELECT version_id FROM hearing_client_drafts WHERE hearing_id=?),'initial')=? AND NOT EXISTS (SELECT 1 FROM hearing_client_drafts WHERE hearing_id=? AND version_id=?)))",[p.userId,id,nonce,nonce,id,id,dr,id,nonce])
  ];
  // A committed replay must return a conflict before any dependent writes.
  const existing=await stmt(db,"SELECT id FROM audit_events WHERE id=?",[nonce]).first();
  if(existing)return {status:409};
  const results=await db.batch(writes),counts=results?.map(r=>r?.meta?.changes);
  if(counts?.length===4&&counts.slice(0,3).every(n=>n===1)&&counts[3]===0)return {status:303,id};
  if(counts?.length===4&&counts.every(n=>n===0))return {status:409};
  throw Error("Client draft unavailable");
}
