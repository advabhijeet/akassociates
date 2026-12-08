// P04.2E.2: backend-only quotation operations. Call only with verified
// server-derived principal and Access identity. No invoice/payment posting.
import {privateFields,validId} from "./private-read.mjs";
import {canPerformBillingAction} from "./billing-policy.mjs";
import {parseFeeTerms} from "./fee-arrangement-mutations.mjs";
const actions=new Set(["create","revise","reopen","approve","withdraw"]);
const encoder=new TextEncoder();
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const validRaw=raw=>typeof raw==="string"&&/^[A-Za-z0-9_-]{43}$/.test(raw);
const now=()=>Math.floor(Date.now()/1000);
const today=()=>new Date(Date.now()+330*60000).toISOString().slice(0,10);
const idOK=v=>validId(v)&&v.trim()===v;
const targetOK=(action,id,revision,profile,matter)=>actions.has(action)&&idOK(id)&&(
  action==="create"?revision===""&&idOK(profile)&&(matter===""||idOK(matter)):
  idOK(revision)&&matter===""&&(["reopen","withdraw"].includes(action)?profile==="":idOK(profile)));
const key=raw=>crypto.subtle.importKey("raw",encoder.encode(raw),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
const payload=(action,id,revision,profile,matter,nonce,exp)=>encoder.encode(JSON.stringify(["ak-fee-quotation-v1",action,id,revision,profile,matter,nonce,exp]));
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("");
const b64=b=>btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
export async function quotationToken(raw,action,id,revision="",profile="",matter=""){
  if(!validRaw(raw)||!targetOK(action,id,revision,profile,matter))throw Error("Invalid quotation target");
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
const single=["csrf","target_id","revision","profile_revision","matter_id"];
const draftActions=new Set(["create","revise"]);
const fields=["proposed_on","valid_until","scope","payment_terms"];
const repeated=["component_basis","component_label","component_amount","instalment_due","instalment_amount"];
const needsReason=a=>["revise","reopen","withdraw"].includes(a);
export function parseQuotationTerms(f,action,asOf=today()){
  if(!actions.has(action))throw Error("Invalid action");
  const edit=draftActions.has(action),expected=[...single,...(edit?fields:[]),...(needsReason(action)?["reason"]:[])];
  if([...f.keys()].some(k=>!expected.includes(k)&&!(edit&&repeated.includes(k)))||!expected.every(k=>f.getAll(k).length===1))throw Error("Invalid fields");
  const reason=needsReason(action)?clean(f.get("reason"),500,true):null;
  if(!edit)return {reason};
  const payment=f.get("payment_terms"),paymentTerms=payment.trim()===""?null:clean(payment,1000,true);
  // Reuse the exact fee-component and schedule validator without treating
  // the quotation as agreed terms. No submitted agreement fields accepted.
  const terms=new URLSearchParams();
  for(const k of [...single,...repeated])for(const v of f.getAll(k))terms.append(k,v);
  terms.set("agreed_on",f.get("proposed_on"));
  terms.set("effective_start_on",f.get("proposed_on"));
  terms.set("effective_end_on",f.get("valid_until"));
  terms.set("scope",f.get("scope"));
  terms.set("agreement_basis","Quotation validation only");
  if(reason)terms.set("reason",reason);
  const t=parseFeeTerms(terms,action,asOf);
  return {proposed:t.agreed,valid:t.end,scope:t.scope,paymentTerms,reason,components:t.components,instalments:t.instalments,principal:t.principal};
}
const stmt=(db,q,args=[])=>db.prepare(q).bind(...args);
export async function mutateQuotation(db,p,access,raw,request,origin,action){
  const edit=draftActions.has(action),create=action==="create",approve=action==="approve",withdraw=action==="withdraw",reopen=action==="reopen";
  if(!actions.has(action)||!canPerformBillingAction(p,edit?"quotation.draft":"quotation.approve")||!access||!p.email||access.email!==p.email||!idOK(access.issuer)||!idOK(access.subject)||!validRaw(raw))return {status:403};
  if(request.method!=="POST")return {status:405};
  if(new URL(request.url).pathname!=="/office/billing/quotations/"+action)return {status:403};
  const parsed=await privateFields(request,origin,65536);if(parsed.status!==200)return {status:parsed.status};
  const f=parsed.fields;if(!single.every(k=>f.getAll(k).length===1))return {status:400};
  const [target,revision,profile,matter]=["target_id","revision","profile_revision","matter_id"].map(k=>f.get(k));
  if(!targetOK(action,target,revision,profile,matter))return {status:400};
  const token=await verify(raw,action,target,revision,profile,matter,f.get("csrf"));if(!token)return {status:403};
  let t;try{t=parseQuotationTerms(f,action);}catch{return {status:400};}
  const {nonce,exp}=token,id=create?nonce:target,kind="billing.quote."+action,status=approve?"approved":withdraw?"withdrawn":"draft";
  const sessionHash=b64(await crypto.subtle.digest("SHA-256",encoder.encode(raw)));
  const live="EXISTS (SELECT 1 FROM portal_sessions s JOIN users u ON u.id=s.user_id JOIN staff_access_identities a ON a.user_id=u.id WHERE s.token_hash=? AND s.expires_at>unixepoch() AND u.id=? AND u.status='active' AND u.role=? AND s.role=u.role AND s.email=? AND lower(trim(u.email))=s.email AND a.issuer=? AND a.subject=?) AND ?>unixepoch()";
  const liveArgs=[sessionHash,p.userId,p.role,p.email,access.issuer,access.subject,exp];
  const requiredPrior=withdraw?"c.status IN ('draft','approved')":reopen?"c.status='approved'":"c.status='draft'";
  const prior=create?"NOT EXISTS (SELECT 1 FROM fee_quotation_current WHERE quotation_id=?)":"EXISTS (SELECT 1 FROM fee_quotation_current c WHERE c.quotation_id=? AND c.version_id=? AND "+requiredPrior+")";
  const priorArgs=create?[id]:[id,revision];
  const matched="EXISTS (SELECT 1 FROM audit_events WHERE id=? AND actor_id=? AND action=? AND resource_type='fee-quotation' AND resource_id=?)";
  const matchedArgs=[nonce,p.userId,kind,id],gate=matched+" AND "+prior,gateArgs=[...matchedArgs,...priorArgs];
  const version="EXISTS (SELECT 1 FROM fee_quotation_versions WHERE audit_id=? AND quotation_id=? AND audit_action=? AND previous_version_id IS ? AND status=?)";
  const versionArgs=[nonce,id,kind,revision||null,status];
  const writes=[];
  if(create){
    writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'fee-quotation',? FROM clients c JOIN billing_profiles b ON b.client_id=c.id WHERE c.id=? AND c.status='active' AND b.version_id=? AND (? IS NULL OR EXISTS (SELECT 1 FROM matters m JOIN matter_clients mc ON mc.matter_id=m.id WHERE m.id=? AND m.status='active' AND mc.client_id=c.id)) AND NOT EXISTS (SELECT 1 FROM fee_quotations WHERE id=?) AND "+prior+" AND "+live+" AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)",[nonce,p.userId,kind,id,target,profile,matter||null,matter||null,id,...priorArgs,...liveArgs,nonce]));
    writes.push(stmt(db,"INSERT INTO fee_quotations(id,client_id,matter_id) SELECT ?,?,? WHERE "+gate+" AND NOT EXISTS (SELECT 1 FROM fee_quotations WHERE id=?)",[id,target,matter||null,...gateArgs,id]));
  }else{
    // Withdraw is allowed even when client/matter becomes inactive. Reopen
    // copies historical profile; a later revision can refresh it. Approval
    // checks the draft's exact current registered profile and IST validity.
    let eligible=withdraw?"1=1":"EXISTS (SELECT 1 FROM clients c JOIN billing_profiles b ON b.client_id=c.id WHERE c.id=q.client_id AND c.status='active'"+(reopen?"":" AND b.version_id=?")+") AND (q.matter_id IS NULL OR EXISTS (SELECT 1 FROM matters m JOIN matter_clients mc ON mc.matter_id=m.id WHERE m.id=q.matter_id AND m.status='active' AND mc.client_id=q.client_id))";
    const eligibleArgs=withdraw||reopen?[]:[profile];
    if(approve){
      eligible+=" AND EXISTS (SELECT 1 FROM fee_quotation_versions v WHERE v.audit_id=? AND v.quotation_id=q.id AND v.billing_profile_version_id=? AND v.proposed_on<=date('now','+330 minutes') AND (v.valid_until IS NULL OR v.valid_until>=date('now','+330 minutes')))";
      eligibleArgs.push(revision,profile);
    }
    writes.push(stmt(db,"INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT ?,?,?,'fee-quotation',q.id FROM fee_quotations q WHERE q.id=? AND "+eligible+" AND "+prior+" AND "+live+" AND NOT EXISTS (SELECT 1 FROM audit_events WHERE id=?)",[nonce,p.userId,kind,id,...eligibleArgs,...priorArgs,...liveArgs,nonce]));
  }
  const columns="audit_id,quotation_id,client_id,billing_profile_version_id,previous_version_id,previous_status,audit_action,status,proposed_on,valid_until,scope,payment_terms,reason,schedule_principal_paise";
  if(edit){
    writes.push(stmt(db,"INSERT INTO fee_quotation_versions("+columns+") SELECT ?,id,client_id,?,?,?,?,?,?,?,?,?,?,? FROM fee_quotations WHERE id=? AND "+gate+" AND NOT EXISTS (SELECT 1 FROM fee_quotation_versions WHERE audit_id=?)",[nonce,profile,revision||null,create?null:"draft",kind,status,t.proposed,t.valid,t.scope,t.paymentTerms,t.reason,t.principal,id,...gateArgs,nonce]));
  }else{
    writes.push(stmt(db,"INSERT INTO fee_quotation_versions("+columns+") SELECT ?,quotation_id,client_id,billing_profile_version_id,audit_id,status,?,?,proposed_on,valid_until,scope,payment_terms,?,schedule_principal_paise FROM fee_quotation_versions WHERE audit_id=? AND quotation_id=? AND "+gate+" AND NOT EXISTS (SELECT 1 FROM fee_quotation_versions WHERE audit_id=?)",[nonce,kind,status,t.reason,revision,id,...gateArgs,nonce]));
  }
  const childGate=gate+" AND "+version,childArgs=[...gateArgs,...versionArgs];
  if(edit){
    writes.push(stmt(db,"INSERT INTO fee_quotation_components(version_id,ordinal,basis,label,amount_paise) SELECT ?,CAST(key AS INTEGER)+1,json_extract(value,'$.basis'),json_extract(value,'$.label'),json_extract(value,'$.amount') FROM json_each(?) WHERE "+childGate,[nonce,JSON.stringify(t.components),...childArgs]));
    writes.push(stmt(db,"INSERT INTO fee_quotation_instalments(version_id,ordinal,due_on,amount_paise) SELECT ?,CAST(key AS INTEGER)+1,json_extract(value,'$.due'),json_extract(value,'$.amount') FROM json_each(?) WHERE "+childGate,[nonce,JSON.stringify(t.instalments),...childArgs]));
  }else{
    writes.push(stmt(db,"INSERT INTO fee_quotation_components(version_id,ordinal,basis,label,amount_paise) SELECT ?,ordinal,basis,label,amount_paise FROM fee_quotation_components WHERE version_id=? AND "+childGate,[nonce,revision,...childArgs]));
    writes.push(stmt(db,"INSERT INTO fee_quotation_instalments(version_id,ordinal,due_on,amount_paise) SELECT ?,ordinal,due_on,amount_paise FROM fee_quotation_instalments WHERE version_id=? AND "+childGate,[nonce,revision,...childArgs]));
  }
  const complete=edit?
    "(SELECT COUNT(*) FROM fee_quotation_components WHERE version_id=?)=? AND (SELECT COUNT(*) FROM fee_quotation_instalments WHERE version_id=?)=?":
    "(SELECT COUNT(*) FROM fee_quotation_components WHERE version_id=?)>0 AND (SELECT COUNT(*) FROM fee_quotation_components WHERE version_id=?)=(SELECT COUNT(*) FROM fee_quotation_components WHERE version_id=?) AND (SELECT COUNT(*) FROM fee_quotation_instalments WHERE version_id=?)=(SELECT COUNT(*) FROM fee_quotation_instalments WHERE version_id=?)";
  const completeArgs=edit?[nonce,t.components.length,nonce,t.instalments.length]:[nonce,nonce,revision,nonce,revision];
  if(create)writes.push(stmt(db,"INSERT INTO fee_quotation_current(quotation_id,version_id,status) SELECT ?,?,'draft' WHERE "+childGate+" AND "+complete,[id,nonce,...childArgs,...completeArgs]));
  else writes.push(stmt(db,"UPDATE fee_quotation_current SET version_id=?,status=?,approved_version_id="+(approve?"?":withdraw?"NULL":"approved_version_id")+" WHERE quotation_id=? AND version_id=? AND "+childGate+" AND "+complete,[nonce,status,...(approve?[nonce]:[]),id,revision,...childArgs,...completeArgs]));
  // A matching audit with incomplete version/pointer must abort inside
  // the D1 batch, including ignored writes. Historical replays are no-op.
  writes.push(stmt(db,"UPDATE users SET id=NULL WHERE id=? AND "+matched+" AND (NOT "+version+" OR "+prior+")",[p.userId,...matchedArgs,...versionArgs,...priorArgs]));
  const result=await db.batch(writes),changes=result?.map(r=>r?.meta?.changes);
  if(changes?.length===writes.length&&changes.every(n=>n===0))return {status:409};
  const offset=create?3:2;
  if(changes?.length===writes.length&&changes.slice(0,offset).every(n=>n===1)&&
    (edit?changes[offset]===t.components.length&&changes[offset+1]===t.instalments.length:Number.isInteger(changes[offset])&&changes[offset]>0&&Number.isInteger(changes[offset+1])&&changes[offset+1]>=0)&&
    changes[offset+2]===1&&changes[offset+3]===0)return {status:303,id};
  throw Error("Quotation mutation unavailable");
}
