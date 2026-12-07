// P03D.6: delegated case metadata edits only.
import {privateFields,validId} from "./private-read.mjs";
const actions=new Set(["associate-edit"]);
const encoder=new TextEncoder();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validRaw=raw=>typeof raw==="string"&&/^[A-Za-z0-9_-]{43}$/.test(raw);
const validRevision=r=>typeof r==="string"&&(r==="initial"||uuid.test(r));
const validTarget=(action,id,revision)=>actions.has(action)&&validId(id)&&validRevision(revision);
const now=()=>Math.floor(Date.now()/1000);
const key=raw=>crypto.subtle.importKey("raw",encoder.encode(raw),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const payload=(action,id,revision,nonce,expiry)=>encoder.encode(JSON.stringify(["ak-associate-matter-v1",action,id,revision,nonce,expiry]));
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("");
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
export async function associateMatterToken(raw,action,id,revision){
  if(!validRaw(raw)||!validTarget(action,id,revision))throw Error("Invalid associate matter form target");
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
import {MATTER_FIELDS} from "./matter-mutations.mjs";
export const ASSOCIATE_FIELDS=Object.freeze(Object.fromEntries(["case_number","cnr_number","forum","jurisdiction","stage"].map(k=>[k,MATTER_FIELDS[k]])));
const names=Object.keys(ASSOCIATE_FIELDS);
export async function mutateAssociateMatter(db,p,access,raw,request,origin){
  const action="associate-edit";
  if(p?.role!=="associate"||p.status!=="active"||!p.userId||!access||access.email!==p.email||!validRaw(raw))return {status:403};
  if(request.method!=="POST")return {status:405};
  if(new URL(request.url).pathname!=="/office/matters/"+action)return {status:403};
  const parsed=await privateFields(request,origin);
  if(parsed.status!==200)return {status:parsed.status};
  const f=parsed.fields,keys=["csrf","id","revision",...names];
  if([...f.keys()].some(k=>!keys.includes(k))||!keys.every(k=>f.getAll(k).length===1))return {status:400};
  const id=f.get("id"),revision=f.get("revision");
  if(!validTarget(action,id,revision))return {status:400};
  const nonce=await verify(raw,action,id,revision,f.get("csrf"));
  if(!nonce)return {status:403};
  const values=names.map(k=>clean(f.get(k),ASSOCIATE_FIELDS[k]));
  if(values.some(v=>v===undefined)||values[1]!==null&&!/^[A-Za-z0-9]{16}$/.test(values[1]))return {status:400};
  if(values[1])values[1]=values[1].toUpperCase();
  const sessionHash=b64(await crypto.subtle.digest("SHA-256",encoder.encode(raw)));
  const guard="EXISTS (SELECT 1 FROM portal_sessions s JOIN users u ON u.id=s.user_id JOIN staff_access_identities a ON a.user_id=u.id JOIN matter_assignments ma ON ma.user_id=u.id WHERE ma.matter_id=matters.id AND s.token_hash=? AND s.expires_at>unixepoch() AND u.id=? AND u.status='active' AND u.role='associate' AND s.role=u.role AND s.email=? AND lower(trim(u.email))=s.email AND a.issuer=? AND a.subject=?) AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)";
  const guards=[sessionHash,p.userId,p.email,access.issuer,access.subject,nonce];
  const prior=await stmt(db,"SELECT "+names.join(",")+" FROM matters WHERE id=? AND revision=? AND status='active' AND "+guard,[id,revision,...guards]).first();
  if(!prior)return {status:409};
  const writes=[stmt(db,"UPDATE matters SET "+names.map(k=>k+"=?").join(",")+",revision=? WHERE id=? AND revision=? AND status='active' AND "+guard,[...values,nonce,id,revision,...guards])];
  writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT ?,?,'matter.associate-edit','matter',id FROM matters WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)",[nonce,p.userId,id,nonce,nonce]));
  const columns=names.flatMap(k=>["previous_"+k,"resulting_"+k]);
  const pairs=names.flatMap((k,i)=>[prior[k],values[i]]);
  writes.push(stmt(db,"INSERT INTO associate_matter_edit_history(audit_id,matter_id,"+columns.join(",")+",actor_email,actor_name) SELECT ?,m.id,"+columns.map(()=>"?").join(",")+",u.email,u.display_name FROM matters m JOIN users u ON u.id=? WHERE m.id=? AND m.revision=? AND NOT EXISTS (SELECT 1 FROM associate_matter_edit_history WHERE audit_id=?)",[nonce,...pairs,p.userId,id,nonce,nonce]));
  writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT NULL,?,'matter.associate-edit-integrity','matter',id FROM matters WHERE id=? AND revision=? AND NOT EXISTS (SELECT 1 FROM associate_matter_edit_history WHERE audit_id=? AND matter_id=?)",[p.userId,id,nonce,nonce,id]));
  const results=await db.batch(writes),changes=results?.map(r=>r?.meta?.changes);
  if(changes?.length===4&&changes.slice(0,3).every(n=>n===1)&&changes[3]===0)return {status:303,id};
  if(changes?.length===4&&changes.every(n=>n===0))return {status:409};
  throw Error("Associate matter mutation unavailable");
}
