// P03B.2 mutation engine. Only call from the verified staff
// handler with server-derived principal, Access identity and raw session cookie.
const ACTIONS=new Set(["create","edit","archive","restore"]);
const TYPES=new Set(["individual","company","partnership","institution","other"]);
const encoder=new TextEncoder();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validSession=raw=>typeof raw==="string"&&/^[A-Za-z0-9_-]{43}$/.test(raw);
const validId=id=>typeof id==="string"&&id.length>0&&id.length<=128&&!/[\u0000-\u001f\u007f]/u.test(id);
const validRevision=r=>r==="initial"||uuid.test(r);
const now=()=>Math.floor(Date.now()/1000);
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const key=raw=>crypto.subtle.importKey("raw",encoder.encode(raw),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const payload=(action,id,revision,nonce,expires)=>encoder.encode(JSON.stringify(["ak-client-v1",action,id,revision,nonce,expires]));
function targetOK(action,id,revision){
  return ACTIONS.has(action)&&(action==="create"?id===""&&revision==="":validId(id)&&validRevision(revision));
}
// No database writes on GET: a signed random operation ID becomes consumed
// only on successful mutation, atomically with the audit event.
export async function clientFormToken(raw,action,id="",revision=""){
  if(!validSession(raw)||!targetOK(action,id,revision))throw Error("Invalid form target");
  const nonce=crypto.randomUUID(),expires=now()+900;
  const mac=await crypto.subtle.sign("HMAC",await key(raw),payload(action,id,revision,nonce,expires));
  return nonce+"."+expires+"."+hex(mac);
}
async function verifyToken(raw,action,id,revision,token){
  if(!validSession(raw)||!targetOK(action,id,revision)||typeof token!=="string")return null;
  const parts=token.split(".");
  if(parts.length!==3)return null;
  const [nonce,expiry,mac]=parts;
  if(!uuid.test(nonce)||!/^\d{10}$/.test(expiry)||!(/^[0-9a-f]{64}$/).test(mac))return null;
  const expires=Number(expiry),t=now();
  if(expires<=t||expires>t+900)return null;
  const bytes=Uint8Array.from(mac.match(/../g),s=>parseInt(s,16));
  return await crypto.subtle.verify("HMAC",await key(raw),bytes,payload(action,id,revision,nonce,expires))?nonce:null;
}
async function formBody(request){
  if(!/^application\/x-www-form-urlencoded(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get("Content-Type")||""))return null;
  const length=request.headers.get("Content-Length");
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>8192))return null;
  if(!request.body)return null;
  const reader=request.body.getReader(),chunks=[];let size=0;
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
      if(size>8192){await reader.cancel();return null;}chunks.push(value);}
    const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
    const body=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
    // URLSearchParams is forgiving of bad escapes; reject ambiguous encoding first.
    for(const pair of body.split("&")){if(!pair.includes("="))return null;for(const piece of pair.split("="))decodeURIComponent(piece.replace(/\+/g," "));}
    return new URLSearchParams(body);
  }catch{return null;}finally{reader.releaseLock();}
}
const stmt=(db,query,args)=>db.prepare(query).bind(...args);
const outcome=(status)=>({status});
export async function mutateClient(db,p,access,raw,request,origin,action){
  if(p?.role!=="owner"||p.status!=="active"||!access||access.email!==p.email||!validSession(raw))return outcome(403);
  if(request.method!=="POST")return outcome(405);
  const url=new URL(request.url);
  if(!ACTIONS.has(action)||url.origin!==origin||url.pathname!=="/office/clients/"+action||url.search||request.headers.get("Origin")!==origin)return outcome(403);
  const fields=await formBody(request);
  if(!fields)return outcome(400);
  const expected=action==="create"?["csrf","display_name","client_type"]:action==="edit"?["csrf","id","revision","display_name","client_type"]:["csrf","id","revision"];
  if([...fields.keys()].length!==expected.length||!expected.every(k=>fields.getAll(k).length===1))return outcome(400);
  const id=action==="create"?"":fields.get("id"),revision=action==="create"?"":fields.get("revision");
  if(!targetOK(action,id,revision))return outcome(400);
  const nonce=await verifyToken(raw,action,id,revision,fields.get("csrf"));
  if(!nonce)return outcome(403);
  const name=fields.get("display_name")?.trim(),type=fields.get("client_type");
  if(["create","edit"].includes(action)&&(!name||name.length>200||/[\u0000-\u001f\u007f]/u.test(name)||!TYPES.has(type)))return outcome(400);
  const resource=action==="create"?nonce:id;
  // Recheck current user, session and Access mapping inside the write
  // transaction; a revoked session cannot write based on an earlier read.
  const sessionHash=b64(await crypto.subtle.digest("SHA-256",encoder.encode(raw)));
  const guard="EXISTS (SELECT 1 FROM portal_sessions s JOIN users u ON u.id=s.user_id JOIN staff_access_identities a ON a.user_id=u.id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND u.id=? AND u.status='active' AND u.role='owner' AND s.role=u.role AND s.email=? AND lower(trim(u.email))=s.email AND a.issuer=? AND a.subject=?) AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)";
  const guards=[sessionHash,p.userId,p.email,access.issuer,access.subject,nonce];
  let write;
  if(action==="create"){
    // Collision-safe, stable code, no COUNT/MAX sequence. Collision requires
    // a fresh form. Existing codes are never overwritten.
    const code="AK-"+nonce.replace(/-/g,"").slice(0,12).toUpperCase();
    write=stmt(db,"INSERT INTO clients(id,client_code,display_name,client_type,status,revision) SELECT ?,?,?,?,'active',? WHERE "+guard+" ON CONFLICT DO NOTHING",[resource,code,name,type,nonce,...guards]);
  }else{
    const set=action==="edit"?"display_name=?,client_type=?,revision=?":"status=?,revision=?";
    const args=action==="edit"?[name,type,nonce]:[action==="archive"?"archived":"active",nonce];
    const state=action==="archive"?" AND status='active' AND NOT EXISTS (SELECT 1 FROM matter_clients mc JOIN matters m ON m.id=mc.matter_id WHERE mc.client_id=clients.id AND m.status='active') AND NOT EXISTS (SELECT 1 FROM client_memberships cm WHERE cm.client_id=clients.id AND cm.status='active')":action==="restore"?" AND status='archived'":" AND status='active'";
    write=stmt(db,"UPDATE clients SET "+set+" WHERE id=? AND revision=?"+state+" AND "+guard,[...args,resource,revision,...guards]);
  }
  // The fresh revision marker is set only by this guarded write. The
  // unique audit ID blocks replay; both statements commit or roll back.
  const audit=stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT ?,?,?, 'client',? FROM clients WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)",[nonce,p.userId,"client."+action,resource,resource,nonce,nonce]);
  // A suppressed audit INSERT must also fail inside the transaction.
  // Check via the resource table, not audit_events (whose INSERT may be ignored).
  // The NOT NULL primary key forces rollback; the normal path touches no row.
  const integrity=stmt(db,"UPDATE clients SET id=NULL WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=? AND actor_id=? AND action=? AND resource_type='client' AND resource_id=?)",[resource,nonce,nonce,p.userId,"client."+action,resource]);
  const results=await db.batch([write,audit,integrity]);
  const changes=results?.map(r=>r?.meta?.changes);
  if(changes?.length===3&&changes[0]===1&&changes[1]===1&&changes[2]===0)return {status:303,id:resource};
  if(changes?.length===3&&changes.every(n=>n===0))return outcome(409);
  throw Error("Client mutation unavailable");
}
