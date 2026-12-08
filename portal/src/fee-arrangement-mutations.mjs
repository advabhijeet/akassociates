// P04.2C: backend-only fee arrangement operations. Call only with verified
// server-derived principal and Access identity. No invoice/payment posting.
import {privateFields,validId} from "./private-read.mjs";
import {canPerformBillingAction} from "./billing-policy.mjs";
import {parseINRPaise,sumPaise,indianFinancialYear} from "./billing-money.mjs";
const actions=new Set(["create","revise","end"]);
const bases=new Set(["fixed","appearance","stage","retainer_monthly","hourly","consultation_fixed","consultation_rate"]);
const fixed=new Set(["fixed","stage","consultation_fixed"]);
const encoder=new TextEncoder();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validRaw=raw=>typeof raw==="string"&&/^[A-Za-z0-9_-]{43}$/.test(raw);
const now=()=>Math.floor(Date.now()/1000);
const today=()=>new Date(Date.now()+330*60000).toISOString().slice(0,10);
const idOK=v=>validId(v)&&v.trim()===v;
const targetOK=(action,id,revision,profile,matter)=>actions.has(action)&&idOK(id)&&(
  action==="create"?revision===""&&idOK(profile)&&(matter===""||idOK(matter)):
  idOK(revision)&&matter===""&&(action==="end"?profile==="":idOK(profile)));
const key=raw=>crypto.subtle.importKey("raw",encoder.encode(raw),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const payload=(action,id,revision,profile,matter,nonce,exp)=>encoder.encode(JSON.stringify(["ak-fee-arrangement-v1",action,id,revision,profile,matter,nonce,exp]));
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("");
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
export async function feeArrangementToken(raw,action,id,revision="",profile="",matter=""){
  if(!validRaw(raw)||!targetOK(action,id,revision,profile,matter))throw Error("Invalid fee arrangement target");
  const nonce=crypto.randomUUID(),exp=now()+900;
  return nonce+"."+exp+"."+hex(await crypto.subtle.sign("HMAC",await key(raw),payload(action,id,revision,profile,matter,nonce,exp)));
}
async function verify(raw,action,id,revision,profile,matter,token){
  if(!validRaw(raw)||!targetOK(action,id,revision,profile,matter)||typeof token!=="string")return null;
  const parts=token.split(".");
  if(parts.length!==3)return null;
  const [nonce,expiry,mac]=parts,t=now(),exp=Number(expiry);
  if(!uuid.test(nonce)||!/^\d{10}$/.test(expiry)||!/^[a-f0-9]{64}$/.test(mac)||exp<=t||exp>t+900)return null;
  return await crypto.subtle.verify("HMAC",await key(raw),Uint8Array.from(mac.match(/../g),s=>parseInt(s,16)),payload(action,id,revision,profile,matter,nonce,exp))?{nonce,exp}:null;
}
function clean(value,max,multiline=false){
  if(typeof value!=="string")throw Error("Invalid text");
  const v=value.replace(/\r\n/g,"\n").trim();
  if(!v||v.length>max||(multiline?/[\u0000-\u0008\u000b-\u001f\u007f]/u:/[\u0000-\u001f\u007f]/u).test(v))throw Error("Invalid text");
  return v;
}
function civil(v){indianFinancialYear(v);return v;}
function positive(v){const n=parseINRPaise(v);if(n<=0)throw Error("Positive amount required");return n;}
const single=["csrf","target_id","revision","profile_revision","matter_id"];
const terms=["agreed_on","effective_start_on","effective_end_on","scope","agreement_basis"];
const repeated=["component_basis","component_label","component_amount","instalment_due","instalment_amount"];
// Strict flat form: aligned repeated fields, no arbitrary JSON or row IDs.
// Latest recorded terms can be prospective; no effective-date posting.
export function parseFeeTerms(f,action,asOf=today()){
  if(!actions.has(action))throw Error("Invalid action");
  civil(asOf);
  const expected=[...single,...(action==="end"?["effective_end_on","reason"]:[...terms,...(action==="revise"?["reason"]:[])])];
  const repeat=action==="end"?[]:repeated;
  if([...f.keys()].some(k=>!expected.includes(k)&&!repeat.includes(k))||!expected.every(k=>f.getAll(k).length===1))throw Error("Invalid fields");
  const end=f.get("effective_end_on")===""?null:civil(f.get("effective_end_on"));
  const reason=action==="create"?null:clean(f.get("reason"),500,true);
  if(action==="end"){
    if(!end||end>asOf)throw Error("Invalid termination date");
    return {end,reason};
  }
  const agreed=civil(f.get("agreed_on")),start=civil(f.get("effective_start_on"));
  if(agreed>asOf||(end&&end<start))throw Error("Invalid dates");
  const scope=clean(f.get("scope"),2000,true),agreement=clean(f.get("agreement_basis"),1000,true);
  const types=f.getAll("component_basis"),labels=f.getAll("component_label"),amounts=f.getAll("component_amount");
  if(types.length<1||types.length>50||labels.length!==types.length||amounts.length!==types.length)throw Error("Invalid components");
  const components=types.map((basis,i)=>{
    if(!bases.has(basis))throw Error("Invalid fee basis");
    return {basis,label:clean(labels[i],200),amount:positive(amounts[i])};
  });
  const fixedTotal=sumPaise(components.filter(c=>fixed.has(c.basis)).map(c=>c.amount));
  const dates=f.getAll("instalment_due"),payments=f.getAll("instalment_amount");
  if(dates.length>60||dates.length!==payments.length)throw Error("Invalid instalments");
  const instalments=dates.map((due,i)=>({due:civil(due),amount:positive(payments[i])}));
  let principal=null;
  if(instalments.length){
    if(components.some(c=>!fixed.has(c.basis))||instalments.some((x,i)=>i>0&&x.due<=instalments[i-1].due)||sumPaise(instalments.map(x=>x.amount))!==fixedTotal)throw Error("Invalid instalment schedule");
    principal=fixedTotal;
  }
  return {agreed,start,end,scope,agreement,reason,components,instalments,principal};
}
const stmt=(db,q,args=[])=>db.prepare(q).bind(...args);
export async function mutateFeeArrangement(db,p,access,raw,request,origin,action){
  if(!canPerformBillingAction(p,"fee.write")||!access||!p.email||access.email!==p.email||!idOK(access.issuer)||!idOK(access.subject)||!validRaw(raw))return {status:403};
  if(request.method!=="POST")return {status:405};
  if(!actions.has(action)||new URL(request.url).pathname!=="/office/billing/fees/"+action)return {status:403};
  const parsed=await privateFields(request,origin,65536);
  if(parsed.status!==200)return {status:parsed.status};
  const f=parsed.fields;
  if(!single.every(k=>f.getAll(k).length===1))return {status:400};
  const [target,revision,profile,matter]=["target_id","revision","profile_revision","matter_id"].map(k=>f.get(k));
  if(!targetOK(action,target,revision,profile,matter))return {status:400};
  const token=await verify(raw,action,target,revision,profile,matter,f.get("csrf"));
  if(!token)return {status:403};
  let t;try{t=parseFeeTerms(f,action);}catch{return {status:400};}
  const {nonce,exp}=token,create=action==="create",end=action==="end",id=create?nonce:target,kind="billing.fee."+action;
  const sessionHash=b64(await crypto.subtle.digest("SHA-256",encoder.encode(raw)));
  const live="EXISTS (SELECT 1 FROM portal_sessions s JOIN users u ON u.id=s.user_id JOIN staff_access_identities a ON a.user_id=u.id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND u.id=? AND u.status='active' AND u.role='owner' AND s.role=u.role AND s.email=? AND lower(trim(u.email))=s.email AND a.issuer=? AND a.subject=?) AND ?>unixepoch()";
  const liveArgs=[sessionHash,p.userId,p.email,access.issuer,access.subject,exp];
  const prior=create?"NOT EXISTS (SELECT 1 FROM fee_arrangement_current WHERE arrangement_id=?)":"EXISTS (SELECT 1 FROM fee_arrangement_current c JOIN fee_arrangement_versions v ON v.audit_id=c.version_id WHERE c.arrangement_id=? AND c.version_id=? AND v.status='active')";
  const priorArgs=create?[id]:[id,revision];
  const matched="EXISTS (SELECT 1 FROM audit_events WHERE id=? AND actor_id=? AND action=? AND resource_type='fee-arrangement' AND resource_id=?)";
  const matchedArgs=[nonce,p.userId,kind,id];
  const gate=matched+" AND "+prior;
  const gateArgs=[...matchedArgs,...priorArgs];
  const version="EXISTS (SELECT 1 FROM fee_arrangement_versions WHERE audit_id=? AND arrangement_id=? AND audit_action=? AND previous_version_id IS ?)";
  const versionArgs=[nonce,id,kind,revision||null];
  const writes=[];
  // The only entry point for a new operation is this guarded audit insert.
  // All remaining statements require that audit and the unadvanced pointer.
  // The entire batch runs transactionally; no pre-read TOCTOU.
  if(create){
    writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'fee-arrangement',? FROM clients c JOIN billing_profiles b ON b.client_id=c.id WHERE c.id=? AND c.status='active' AND b.version_id=? AND (? IS NULL OR EXISTS (SELECT 1 FROM matters m JOIN matter_clients mc ON mc.matter_id=m.id WHERE m.id=? AND m.status='active' AND mc.client_id=c.id)) AND NOT EXISTS (SELECT 1 FROM fee_arrangements WHERE id=?) AND "+prior+" AND "+live+" AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)",[nonce,p.userId,kind,id,target,profile,matter||null,matter||null,id,...priorArgs,...liveArgs,nonce]));
    writes.push(stmt(db,"INSERT INTO fee_arrangements(id,client_id,matter_id) SELECT ?,?,? WHERE "+gate+" AND NOT EXISTS (SELECT 1 FROM fee_arrangements WHERE id=?)",[id,target,matter||null,...gateArgs,id]));
  }else{
    const eligible=end?
      "EXISTS (SELECT 1 FROM fee_arrangement_versions v WHERE v.audit_id=? AND v.arrangement_id=a.id AND v.effective_start_on<=? AND (v.effective_end_on IS NULL OR v.effective_end_on>=?))":
      "EXISTS (SELECT 1 FROM clients c JOIN billing_profiles b ON b.client_id=c.id WHERE c.id=a.client_id AND c.status='active' AND b.version_id=?) AND (a.matter_id IS NULL OR EXISTS (SELECT 1 FROM matters m JOIN matter_clients mc ON mc.matter_id=m.id WHERE m.id=a.matter_id AND m.status='active' AND mc.client_id=a.client_id))";
    const eligibleArgs=end?[revision,t.end,t.end]:[profile];
    writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'fee-arrangement',a.id FROM fee_arrangements a WHERE a.id=? AND "+eligible+" AND "+prior+" AND "+live+" AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)",[nonce,p.userId,kind,id,...eligibleArgs,...priorArgs,...liveArgs,nonce]));
  }
  const columns="audit_id,arrangement_id,client_id,billing_profile_version_id,previous_version_id,audit_action,status,agreed_on,effective_start_on,effective_end_on,scope,agreement_basis,reason,schedule_principal_paise";
  if(end){
    writes.push(stmt(db,"INSERT INTO fee_arrangement_versions("+columns+") SELECT ?,arrangement_id,client_id,billing_profile_version_id,audit_id,?,'ended',agreed_on,effective_start_on,?,scope,agreement_basis,?,schedule_principal_paise FROM fee_arrangement_versions WHERE audit_id=? AND arrangement_id=? AND "+gate+" AND NOT EXISTS (SELECT 1 FROM fee_arrangement_versions WHERE audit_id=?)",[nonce,kind,t.end,t.reason,revision,id,...gateArgs,nonce]));
  }else{
    writes.push(stmt(db,"INSERT INTO fee_arrangement_versions("+columns+") SELECT ?,id,client_id,?,?,?,'active',?,?,?,?,?,?,? FROM fee_arrangements WHERE id=? AND "+gate+" AND NOT EXISTS (SELECT 1 FROM fee_arrangement_versions WHERE audit_id=?)",[nonce,profile,revision||null,kind,t.agreed,t.start,t.end,t.scope,t.agreement,t.reason,t.principal,id,...gateArgs,nonce]));
  }
  // JSON is generated from validated, bounded fields, never raw submitted
  // JSON. One statement per child set avoids per-row D1 binding limits.
  const childGate=gate+" AND "+version,childArgs=[...gateArgs,...versionArgs];
  if(end){
    writes.push(stmt(db,"INSERT INTO fee_arrangement_components(version_id,ordinal,basis,label,amount_paise) SELECT ?,ordinal,basis,label,amount_paise FROM fee_arrangement_components WHERE version_id=? AND "+childGate,[nonce,revision,...childArgs]));
    writes.push(stmt(db,"INSERT INTO fee_arrangement_instalments(version_id,ordinal,due_on,amount_paise) SELECT ?,ordinal,due_on,amount_paise FROM fee_arrangement_instalments WHERE version_id=? AND "+childGate,[nonce,revision,...childArgs]));
  }else{
    writes.push(stmt(db,"INSERT INTO fee_arrangement_components(version_id,ordinal,basis,label,amount_paise) SELECT ?,CAST(key AS INTEGER)+1,json_extract(value,'$.basis'),json_extract(value,'$.label'),json_extract(value,'$.amount') FROM json_each(?) WHERE "+childGate,[nonce,JSON.stringify(t.components),...childArgs]));
    writes.push(stmt(db,"INSERT INTO fee_arrangement_instalments(version_id,ordinal,due_on,amount_paise) SELECT ?,CAST(key AS INTEGER)+1,json_extract(value,'$.due'),json_extract(value,'$.amount') FROM json_each(?) WHERE "+childGate,[nonce,JSON.stringify(t.instalments),...childArgs]));
  }
  const complete=end?
    "(SELECT COUNT(*) FROM fee_arrangement_components WHERE version_id=?)>0 AND (SELECT COUNT(*) FROM fee_arrangement_components WHERE version_id=?)=(SELECT COUNT(*) FROM fee_arrangement_components WHERE version_id=?) AND (SELECT COUNT(*) FROM fee_arrangement_instalments WHERE version_id=?)=(SELECT COUNT(*) FROM fee_arrangement_instalments WHERE version_id=?)":
    "(SELECT COUNT(*) FROM fee_arrangement_components WHERE version_id=?)=? AND (SELECT COUNT(*) FROM fee_arrangement_instalments WHERE version_id=?)=?";
  const completeArgs=end?[nonce,nonce,revision,nonce,revision]:[nonce,t.components.length,nonce,t.instalments.length];
  if(create)writes.push(stmt(db,"INSERT INTO fee_arrangement_current(arrangement_id,version_id) SELECT ?,? WHERE "+childGate+" AND "+complete,[id,nonce,...childArgs,...completeArgs]));
  else writes.push(stmt(db,"UPDATE fee_arrangement_current SET version_id=? WHERE arrangement_id=? AND version_id=? AND "+childGate+" AND "+complete,[nonce,id,revision,...childArgs,...completeArgs]));
  // Independent NOT NULL sentinel: an admitted operation with missing
  // version or unadvanced pointer must roll back even on RAISE(IGNORE).
  // Completed replays retain their version but no longer meet prior.
  // Arbitrary privileged SQL modifying the sentinel is outside scope.
  writes.push(stmt(db,"UPDATE users SET id=NULL WHERE id=? AND "+matched+" AND (NOT "+version+" OR "+prior+")",[p.userId,...matchedArgs,...versionArgs,...priorArgs]));
  const result=await db.batch(writes),changes=result?.map(r=>r?.meta?.changes);
  if(changes?.length===writes.length&&changes.every(n=>n===0))return {status:409};
  const offset=create?3:2; // audit, optional identity, version, children, pointer, sentinel
  if(changes?.length===writes.length&&changes.slice(0,offset).every(n=>n===1)&&
    (end?Number.isInteger(changes[offset])&&changes[offset]>0&&Number.isInteger(changes[offset+1])&&changes[offset+1]>=0:changes[offset]===t.components.length&&changes[offset+1]===t.instalments.length)&&
    changes[offset+2]===1&&changes[offset+3]===0)return {status:303,id};
  throw Error("Fee arrangement mutation unavailable");
}
