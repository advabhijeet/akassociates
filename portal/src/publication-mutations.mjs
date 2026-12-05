// P03D.4: owner-approved, audience-specific publication snapshots.
import {privateFields,validId} from "./private-read.mjs";
const actions=new Set(["publish","withdraw"]);
const encoder=new TextEncoder();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validRaw=raw=>typeof raw==="string"&&/^[A-Za-z0-9_-]{43}$/.test(raw);
const validRevision=r=>typeof r==="string"&&(r==="initial"||uuid.test(r));
const validTarget=(action,id,revision)=>actions.has(action)&&validId(id)&&validRevision(revision);
const now=()=>Math.floor(Date.now()/1000);
const key=raw=>crypto.subtle.importKey("raw",encoder.encode(raw),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const payload=(action,id,revision,nonce,expiry)=>encoder.encode(JSON.stringify(["ak-hearing-publication-v1",action,id,revision,nonce,expiry]));
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("");
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
export async function publicationFormToken(raw,action,id,revision){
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
export async function mutatePublication(db,p,access,raw,request,origin,action){
  if(p?.role!=="owner"||p.status!=="active"||!p.userId||!access||access.email!==p.email||!validRaw(raw))return {status:403};
  if(request.method!=="POST")return {status:405};
  if(!actions.has(action)||new URL(request.url).pathname!=="/office/hearings/"+action)return {status:403};
  const parsed=await privateFields(request,origin);
  if(parsed.status!==200)return {status:parsed.status};
  const f=parsed.fields,publish=action==="publish";
  const keys=["csrf","id","revision",...(publish?["summary","approve"]:["reason"])];
  const allowed=[...keys,...(publish?["client_id"]:[])];
  if([...f.keys()].some(k=>!allowed.includes(k))||!keys.every(k=>f.getAll(k).length===1))return {status:400};
  const id=f.get("id"),revision=f.get("revision");
  if(!validTarget(action,id,revision))return {status:400};
  const nonce=await verify(raw,action,id,revision,f.get("csrf"));
  if(!nonce)return {status:403};
  const summary=publish?clean(f.get("summary"),2000,true):null,reason=publish?null:clean(f.get("reason"),500,true);
  const clients=f.getAll("client_id");
  if(publish?(!summary||f.get("approve")!=="yes"||clients.length<1||clients.length>10||!clients.every(validId)||new Set(clients).size!==clients.length):!reason)return {status:400};
  const sessionHash=b64(await crypto.subtle.digest("SHA-256",encoder.encode(raw)));
  const guard="EXISTS (SELECT 1 FROM portal_sessions s JOIN users u ON u.id=s.user_id JOIN staff_access_identities a ON a.user_id=u.id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND u.id=? AND u.status='active' AND u.role='owner' AND s.role=u.role AND s.email=? AND lower(trim(u.email))=s.email AND a.issuer=? AND a.subject=?) AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)";
  const guards=[sessionHash,p.userId,p.email,access.issuer,access.subject,nonce];
  const prior=await stmt(db,"SELECT h.matter_id,h.published_at,h.published_by,(SELECT pub.audit_id FROM hearing_publications pub WHERE pub.audit_id=h.revision AND pub.hearing_id=h.id) AS publication_id FROM hearings h WHERE h.id=? AND h.revision=?",[id,revision]).first();
  if(!prior)return {status:409};
  const writes=[];
  if(publish){
    const placeholders=clients.map(()=>"?").join(",");
    const eligible=" AND EXISTS (SELECT 1 FROM matters m WHERE m.id=hearings.matter_id AND m.status='active') AND (SELECT COUNT(*) FROM matter_clients mc JOIN clients c ON c.id=mc.client_id WHERE mc.matter_id=hearings.matter_id AND c.status='active' AND c.id IN ("+placeholders+"))=?";
    writes.push(stmt(db,"UPDATE hearings SET client_summary=?,published_at=CURRENT_TIMESTAMP,published_by=?,revision=? WHERE id=? AND revision=? AND published_at IS NULL AND published_by IS NULL AND "+guard+eligible,[summary,p.userId,nonce,id,revision,...guards,...clients,clients.length]));
  }else{
    writes.push(stmt(db,"UPDATE hearings SET published_at=NULL,published_by=NULL,revision=? WHERE id=? AND revision=? AND published_at IS NOT NULL AND published_by IS NOT NULL AND "+guard,[nonce,id,revision,...guards]));
  }
  writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'hearing',id FROM hearings WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)",[nonce,p.userId,"hearing."+action,id,nonce,nonce]));
  if(publish){
    writes.push(stmt(db,"INSERT INTO hearing_publications(audit_id,hearing_id,summary,hearing_date,hearing_status) SELECT ?,id,client_summary,hearing_date,status FROM hearings WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM hearing_publications WHERE audit_id=?)",[nonce,id,nonce,nonce]));
    for(const client of clients)writes.push(stmt(db,"INSERT INTO hearing_publication_clients(publication_id,client_id) SELECT ?,? FROM hearings WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM hearing_publication_clients WHERE publication_id=? AND client_id=?)",[nonce,client,id,nonce,nonce,client]));
    writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT NULL,?,'hearing.publication-integrity','hearing',id FROM hearings WHERE id=? AND revision=? AND (NOT EXISTS (SELECT 1 FROM hearing_publications WHERE audit_id=? AND hearing_id=?) OR (SELECT COUNT(*) FROM hearing_publication_clients WHERE publication_id=?)<>?)",[p.userId,id,nonce,nonce,id,nonce,clients.length]));
  }else{
    writes.push(stmt(db,"INSERT INTO hearing_publication_withdrawals(audit_id,hearing_id,publication_id,reason) SELECT ?,id,?,? FROM hearings WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM hearing_publication_withdrawals WHERE audit_id=?)",[nonce,prior.publication_id,reason,id,nonce,nonce]));
    writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT NULL,?,'hearing.withdrawal-integrity','hearing',id FROM hearings WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM hearing_publication_withdrawals WHERE audit_id=? AND hearing_id=?)",[p.userId,id,nonce,nonce,id]));
  }
  const results=await db.batch(writes),changes=results?.map(r=>r?.meta?.changes);
  if(changes?.length===writes.length&&changes.slice(0,-1).every(n=>n===1)&&changes.at(-1)===0)return {status:303,id};
  if(changes?.length===writes.length&&changes.every(n=>n===0))return {status:409};
  throw Error("Hearing publication unavailable");
}
