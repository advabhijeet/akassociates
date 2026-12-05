// P03C: owner-only matter mutation engine.
// Separate token namespace from client mutations; no GET writes.
const TRANSITIONS=Object.freeze({close:["active","closed"],reopen:["closed","active"],archive:["closed","archived"],restore:["archived","closed"]});
const ACTIONS=new Set(["create","edit","add-clients",...Object.keys(TRANSITIONS)]);
export const MATTER_CLIENT_LIMIT=10;
const encoder=new TextEncoder();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validSession=raw=>typeof raw==="string"&&/^[A-Za-z0-9_-]{43}$/.test(raw);
const validId=id=>typeof id==="string"&&id.length>0&&id.length<=128&&!/[\u0000-\u001f\u007f]/u.test(id);
const validRevision=r=>typeof r==="string"&&(r==="initial"||uuid.test(r));
const now=()=>Math.floor(Date.now()/1000);
const hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,"0")).join("");
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
const key=raw=>crypto.subtle.importKey("raw",encoder.encode(raw),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const payload=(action,id,revision,nonce,expires)=>encoder.encode(JSON.stringify(["ak-matter-v1",action,id,revision,nonce,expires]));
const targetOK=(action,id,revision)=>ACTIONS.has(action)&&(action==="create"?id===""&&revision==="":validId(id)&&validRevision(revision));
export async function matterFormToken(raw,action,id="",revision=""){
  if(!validSession(raw)||!targetOK(action,id,revision))throw Error("Invalid matter form target");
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
  const max=32768,length=request.headers.get("Content-Length");
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>max))return null;
  if(!request.body)return null;
  const reader=request.body.getReader(),chunks=[];let size=0;
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
      if(size>max){await reader.cancel();return null;}chunks.push(value);}
    const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
    const body=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
    for(const pair of body.split("&")){if(!pair.includes("="))return null;for(const piece of pair.split("="))decodeURIComponent(piece.replace(/\+/g," "));}
    return new URLSearchParams(body);
  }catch{return null;}finally{reader.releaseLock();}
}
export const MATTER_FIELDS=Object.freeze({title:200,case_number:120,cnr_number:16,forum:160,jurisdiction:120,category:100,stage:120});
const names=Object.keys(MATTER_FIELDS);
function metadata(fields){
  const values=[];
  for(const name of names){
    const value=fields.get(name)?.trim();
    if(value===undefined||value.length>MATTER_FIELDS[name]||/[\u0000-\u001f\u007f]/u.test(value)||name==="title"&&!value)return null;
    if(name==="cnr_number"&&value&&!/^[A-Za-z0-9]{16}$/.test(value))return null;
    values.push(value?(name==="cnr_number"?value.toUpperCase():value):null);
  }
  return values;
}
const stmt=(db,query,args)=>db.prepare(query).bind(...args);
const outcome=status=>({status});
export async function mutateMatter(db,p,access,raw,request,origin,action){
  if(p?.role!=="owner"||p.status!=="active"||!p.userId||!access||access.email!==p.email||!validSession(raw))return outcome(403);
  if(request.method!=="POST")return outcome(405);
  const url=new URL(request.url);
  if(!ACTIONS.has(action)||url.origin!==origin||url.pathname!=="/office/matters/"+action||url.search||request.headers.get("Origin")!==origin)return outcome(403);
  const fields=await formBody(request);
  if(!fields)return outcome(400);
  const editsMetadata=action==="create"||action==="edit";
  const single=["csrf",...(editsMetadata?names:[]),...(action!=="create"?["id","revision"]:[])];
  const linksClients=action==="create"||action==="add-clients";
  const allowed=new Set([...single,...(linksClients?["client_id"]:[])]);
  if([...fields.keys()].some(k=>!allowed.has(k))||!single.every(k=>fields.getAll(k).length===1))return outcome(400);
  const id=action==="create"?"":fields.get("id"),revision=action==="create"?"":fields.get("revision");
  if(!targetOK(action,id,revision))return outcome(400);
  const nonce=await verifyToken(raw,action,id,revision,fields.get("csrf"));
  if(!nonce)return outcome(403);
  const values=editsMetadata?metadata(fields):[];
  if(!values)return outcome(400);
  const clients=fields.getAll("client_id");
  if(linksClients&&(clients.length<1||clients.length>MATTER_CLIENT_LIMIT||!clients.every(validId)||new Set(clients).size!==clients.length))return outcome(400);
  const resource=action==="create"?nonce:id;
  const sessionHash=b64(await crypto.subtle.digest("SHA-256",encoder.encode(raw)));
  const guard="EXISTS (SELECT 1 FROM portal_sessions s JOIN users u ON u.id=s.user_id JOIN staff_access_identities a ON a.user_id=u.id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND u.id=? AND u.status='active' AND u.role='owner' AND s.role=u.role AND s.email=? AND lower(trim(u.email))=s.email AND a.issuer=? AND a.subject=?) AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)";
  const guards=[sessionHash,p.userId,p.email,access.issuer,access.subject,nonce];
  const writes=[];
  if(action==="create"){
    const code="MAT-"+nonce.replace(/-/g,"").slice(0,12).toUpperCase();
    const placeholders=clients.map(()=>"?").join(",");
    // This check is inside the D1 batch: archival cannot interleave with
    // matter creation. Every chosen client must exist and be active.
    const eligible="(SELECT COUNT(*) FROM clients WHERE status='active' AND id IN ("+placeholders+"))=?";
    writes.push(stmt(db,"INSERT INTO matters(id,matter_code,"+names.join(",")+",status,revision) SELECT ?,?,"+names.map(()=>"?").join(",")+",'active',? WHERE "+guard+" AND "+eligible+" ON CONFLICT DO NOTHING",[resource,code,...values,nonce,...guards,...clients,clients.length]));
    for(const client of clients){
      // Do not silently ignore failed link inserts. Failure rolls back batch.
      writes.push(stmt(db,"INSERT INTO matter_clients(matter_id,client_id) SELECT ?,? WHERE EXISTS (SELECT 1 FROM matters WHERE id=? AND revision=?) AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)",[resource,client,resource,nonce,nonce]));
    }
  }else if(action==="add-clients"){
    const placeholders=clients.map(()=>"?").join(",");
    const eligible=" AND (SELECT COUNT(*) FROM clients c WHERE c.status='active' AND c.id IN ("+placeholders+") AND NOT EXISTS (SELECT 1 FROM matter_clients mc WHERE mc.matter_id=matters.id AND mc.client_id=c.id))=? AND (SELECT COUNT(*) FROM matter_clients mc WHERE mc.matter_id=matters.id)+?<=?";
    writes.push(stmt(db,"UPDATE matters SET revision=? WHERE id=? AND revision=? AND status='active' AND "+guard+eligible,[nonce,resource,revision,...guards,...clients,clients.length,clients.length,MATTER_CLIENT_LIMIT]));
    for(const client of clients){
      writes.push(stmt(db,"INSERT INTO matter_clients(matter_id,client_id) SELECT ?,? WHERE EXISTS (SELECT 1 FROM matters WHERE id=? AND revision=?) AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)",[resource,client,resource,nonce,nonce]));
    }
  }else if(action==="edit"){
    // Metadata-only edit: associations cannot be removed or replaced by a form.
    writes.push(stmt(db,"UPDATE matters SET "+names.map(n=>n+"=?").join(",")+",revision=? WHERE id=? AND revision=? AND status='active' AND "+guard,[...values,nonce,resource,revision,...guards]));
  }else{
    const [from,to]=TRANSITIONS[action];
    // Historical associations are preserved. Reopening requires at least
    // one linked client and every linked client to be active in this batch.
    const eligible=action==="reopen"?" AND EXISTS (SELECT 1 FROM matter_clients mc WHERE mc.matter_id=matters.id) AND NOT EXISTS (SELECT 1 FROM matter_clients mc LEFT JOIN clients c ON c.id=mc.client_id WHERE mc.matter_id=matters.id AND (c.id IS NULL OR c.status<>'active'))":"";
    writes.push(stmt(db,"UPDATE matters SET status=?,revision=? WHERE id=? AND revision=? AND status=? AND "+guard+eligible,[to,nonce,resource,revision,from,...guards]));
  }
  // A partial link set must fail *inside* the transaction, not after commit.
  // The audit primary key is NOT NULL; the CASE deliberately aborts if a
  // successful create has fewer/more links than requested.
  const auditId=action==="create"?"CASE WHEN (SELECT COUNT(*) FROM matter_clients WHERE matter_id=?)=? THEN ? ELSE NULL END":action==="add-clients"?"CASE WHEN (SELECT COUNT(*) FROM matter_clients WHERE matter_id=? AND client_id IN ("+clients.map(()=>"?").join(",")+"))=? THEN ? ELSE NULL END":"?";
  const auditArgs=action==="create"?[resource,clients.length,nonce]:action==="add-clients"?[resource,...clients,clients.length,nonce]:[nonce];
  writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT "+auditId+",?,?,'matter',? FROM matters WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)",[...auditArgs,p.userId,"matter."+action,resource,resource,nonce,nonce]));
  // Independently require the audit row even if its INSERT was silently ignored.
  // An impossible resource primary key aborts the whole batch on that path.
  writes.push(stmt(db,"UPDATE matters SET id=NULL WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=? AND actor_id=? AND action=? AND resource_type='matter' AND resource_id=?)",[resource,nonce,nonce,p.userId,"matter."+action,resource]));
  const results=await db.batch(writes);
  const changes=results?.map(r=>r?.meta?.changes);
  if(changes?.length===writes.length&&changes.slice(0,-1).every(n=>n===1)&&changes.at(-1)===0)return {status:303,id:resource};
  if(changes?.length===writes.length&&changes.every(n=>n===0))return outcome(409);
  throw Error("Matter mutation unavailable");
}
