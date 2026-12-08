import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
import {feeArrangementToken,mutateFeeArrangement,parseFeeTerms} from "../src/fee-arrangement-mutations.mjs";
const dir=new URL("../database/migrations/",import.meta.url);
const origin="https://portal-staging.chambersofak.in";
const principal={userId:"o",role:"owner",status:"active",email:"owner@example.test"};
const access={issuer:"https://synthetic.cloudflareaccess.com",subject:"owner-access",email:principal.email};
const raw="a".repeat(43);
const defaultTerms={agreed_on:"2024-01-01",effective_start_on:"2024-01-01",effective_end_on:"",scope:"Synthetic scope",agreement_basis:"Synthetic agreement"};
const rows=[["fixed","Drafting","100.00"],["stage","Filing","50.00"]];
const instalments=[["2024-01-01","75"],["2024-02-01","75"]];
function body(fields,components=rows,schedule=instalments){
  const b=new URLSearchParams(fields);
  for(const [basis,label,amount] of components){b.append("component_basis",basis);b.append("component_label",label);b.append("component_amount",amount);}
  for(const [due,amount] of schedule){b.append("instalment_due",due);b.append("instalment_amount",amount);}
  return b;
}
async function fixture(){
  const sql=new DatabaseSync(":memory:");
  sql.exec("PRAGMA foreign_keys=ON");
  for(const n of readdirSync(dir).filter(n=>/^00(?:0[1-9]|1[0-5])_.*\.sql$/.test(n)).sort())sql.exec(readFileSync(new URL(n,dir),"utf8"));
  sql.exec("INSERT INTO users(id,issuer,subject,email,role,status) VALUES('o','test','o','owner@example.test','owner','active'); INSERT INTO staff_access_identities VALUES('o','https://synthetic.cloudflareaccess.com','owner-access'); INSERT INTO clients(id,client_code,display_name,client_type) VALUES('a','A','Synthetic A','company'),('b','B','Synthetic B','individual'); INSERT INTO matters(id,matter_code,title) VALUES('m','M','Synthetic'),('other','O','Other'); INSERT INTO matter_clients VALUES('m','a'),('other','b'); INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) VALUES('pa','o','billing.profile.create','billing-profile','a'),('pb','o','billing.profile.create','billing-profile','b'); INSERT INTO billing_profile_versions(audit_id,client_id,audit_action,billing_name) VALUES('pa','a','billing.profile.create','A'),('pb','b','billing.profile.create','B'); INSERT INTO billing_profiles VALUES('a','pa'),('b','pb');");
  const hash=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw))).toString("base64url");
  sql.prepare("INSERT INTO portal_sessions VALUES(?,?,?,?,?)").run(hash,"o",principal.email,"owner",Math.floor(Date.now()/1000)+600);
  const db={prepare(q){return {bind(...args){return {run:()=>sql.prepare(q).run(...args)}}}},async batch(writes){
    sql.exec("BEGIN");try{const results=writes.map(w=>({meta:{changes:Number(w.run().changes)}}));sql.exec("COMMIT");return results;}catch(e){sql.exec("ROLLBACK");throw e;}
  }};
  const form=async(action="create",id="a",revision="",profile=action==="end"?"":"pa",matter=action==="create"?"m":"",overrides={},components=rows,schedule=instalments)=>{
    const fields={csrf:await feeArrangementToken(raw,action,id,revision,profile,matter),target_id:id,revision,profile_revision:profile,matter_id:matter,...(action==="end"?{effective_end_on:"2024-03-01",reason:"Synthetic end"}:{...defaultTerms,...(action==="revise"?{reason:"Synthetic revision"}:{})}),...overrides};
    return action==="end"?new URLSearchParams(fields):body(fields,components,schedule);
  };
  const post=(action,f,opts={})=>mutateFeeArrangement(db,opts.p??principal,opts.access??access,opts.raw??raw,new Request(origin+"/office/billing/fees/"+action+(opts.query??""),{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded",...opts.headers},body:f}),origin,action);
  const tables=["fee_arrangements","fee_arrangement_versions","fee_arrangement_current","fee_arrangement_components","fee_arrangement_instalments","audit_events","billing_profiles","billing_profile_versions","clients","matters","matter_clients"];
  const snapshot=()=>Object.fromEntries(tables.map(t=>[t,sql.prepare("SELECT * FROM "+t+" ORDER BY rowid").all()]));
  const pointer=id=>sql.prepare("SELECT version_id FROM fee_arrangement_current WHERE arrangement_id=?").get(id)?.version_id;
  return {sql,form,post,snapshot,pointer};
}
test("P04.2C exact fixed schedules, hybrid rates, bounds and civil dates",()=>{
  const f={csrf:"synthetic",target_id:"a",revision:"",profile_revision:"pa",matter_id:"m",...defaultTerms};
  const parse=(b)=>parseFeeTerms(b,"create","2026-12-08");
  assert.equal(parse(body(f)).principal,15000);
  assert.equal(parse(body(f,[...rows,["hourly","Rate","3.33"]],[])).principal,null);
  for(const b of [body(f,rows,[["2024-01-01","149.99"]]),body(f,[...rows,["hourly","Rate","3.33"]]),body(f,rows,[["2024-02-01","75"],["2024-01-01","75"]]),body(f,[["fixed","Zero","0"]],[]),body(f,[["fixed","Overflow","90071992547409.91"],["fixed","Extra","0.01"]],[]),body(f,[["fixed","Fee","1.001"]],[]),body({...f,agreed_on:"2027-01-01"}),body({...f,effective_start_on:"2025-02-29"}),body(f,[],[]),body({...f,extra:"x"})])assert.throws(()=>parse(b));
  const dup=body(f);dup.append("scope","duplicate");assert.throws(()=>parse(dup));
});
test("P04.2C create revise end copy history and deny stale/replayed operations",async()=>{
  const f=await fixture();try{
    const create=await f.form(),res=await f.post("create",create);assert.equal(res.status,303);
    const id=res.id,first=f.pointer(id);assert.equal(id,first);assert.equal((await f.post("create",create)).status,409);
    const a=await f.form("revise",id,first,"pa","",{scope:"Revised"},rows,instalments);
    const b=await f.form("revise",id,first,"pa","",{scope:"Competing"},rows,instalments);
    const results=await Promise.all([f.post("revise",a),f.post("revise",b)]);assert.deepEqual(results.map(x=>x.status).sort(),[303,409]);
    const next=f.pointer(id),before=f.sql.prepare("SELECT * FROM fee_arrangement_versions WHERE audit_id=?").get(next);
    assert.equal((await f.post("create",create)).status,409);
    assert.equal((await f.post("revise",a)).status,409);
    f.sql.exec("UPDATE clients SET status='archived' WHERE id='a'; UPDATE matters SET status='closed' WHERE id='m'");
    const end=await f.form("end",id,next,"","");assert.equal((await f.post("end",end)).status,303);
    const last=f.pointer(id),ended=f.sql.prepare("SELECT * FROM fee_arrangement_versions WHERE audit_id=?").get(last);
    assert.equal(ended.status,"ended");assert.equal(ended.previous_version_id,next);assert.equal(ended.scope,before.scope);assert.equal(ended.agreement_basis,before.agreement_basis);assert.equal(ended.schedule_principal_paise,15000);
    for(const table of ["fee_arrangement_components","fee_arrangement_instalments"]){
      const child=id=>f.sql.prepare("SELECT * FROM "+table+" WHERE version_id=? ORDER BY ordinal").all(id).map(({version_id,...r})=>r);
      assert.deepEqual(child(last),child(next));
    }
    assert.equal((await f.post("end",end)).status,409);
    f.sql.exec("UPDATE clients SET status='active' WHERE id='a'; UPDATE matters SET status='active' WHERE id='m'");
    assert.equal((await f.post("revise",await f.form("revise",id,last))).status,409);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM audit_events WHERE action LIKE 'billing.fee.%'").get().n,3);
    assert.deepEqual(f.sql.prepare("PRAGMA foreign_key_check").all(),[]);
  }finally{f.sql.close();}
});
test("P04.2C denies roles, tampered tokens, origin, stale identity and association",async()=>{
  const f=await fixture();try{
    const before=f.snapshot(),create=await f.form();
    for(const role of ["accounts","associate","client"])assert.equal((await f.post("create",create,{p:{...principal,role}})).status,403);
    assert.equal((await f.post("create",create,{headers:{Origin:"https://evil.example"}})).status,403);
    assert.equal((await f.post("create",create,{query:"?x=1"})).status,403);
    assert.equal((await f.post("create",create,{raw:"b".repeat(43)})).status,403);
    const altered=new URLSearchParams(create);altered.set("matter_id","other");assert.equal((await f.post("create",altered)).status,403);
    assert.equal((await f.post("create",await f.form("create","a","","pa","other"))).status,409);
    assert.equal((await f.post("create",await f.form("create","a","","pb","m"))).status,409);
    assert.equal((await f.post("create",create,{access:{...access,subject:"wrong"}})).status,409);
    f.sql.exec("UPDATE users SET role='accounts' WHERE id='o'");assert.equal((await f.post("create",create)).status,409);
    f.sql.exec("UPDATE users SET role='owner' WHERE id='o'; UPDATE clients SET status='archived' WHERE id='a'");assert.equal((await f.post("create",create)).status,409);
    f.sql.exec("UPDATE clients SET status='active' WHERE id='a'; UPDATE matters SET status='closed' WHERE id='m'");assert.equal((await f.post("create",create)).status,409);
    f.sql.exec("UPDATE matters SET status='active' WHERE id='m'; UPDATE portal_sessions SET expires_at=0");assert.equal((await f.post("create",create)).status,409);
    assert.deepEqual(f.snapshot(),before);
  }finally{f.sql.close();}
});
test("P04.2C every suppressed/failed creation write rolls back; partial child suppression is detected",async()=>{
  const f=await fixture();try{
    const create=await f.form(),before=f.snapshot();
    for(const table of ["audit_events","fee_arrangements","fee_arrangement_versions","fee_arrangement_components","fee_arrangement_instalments","fee_arrangement_current"]){
      for(const fault of ["IGNORE","ABORT,'synthetic failure'"]){
        const when=table==="fee_arrangement_components"?" WHEN NEW.ordinal=2":"";
        f.sql.exec("CREATE TRIGGER fail BEFORE INSERT ON "+table+when+" BEGIN SELECT RAISE("+fault+"); END");
        if(table==="audit_events"&&fault==="IGNORE")assert.equal((await f.post("create",create)).status,409);
        else await assert.rejects(f.post("create",create));
        assert.deepEqual(f.snapshot(),before);f.sql.exec("DROP TRIGGER fail");
      }
    }
    const res=await f.post("create",create);assert.equal(res.status,303);
    const id=res.id,first=f.pointer(id),rev=await f.form("revise",id,first),after=f.snapshot();
    f.sql.exec("CREATE TRIGGER fail BEFORE UPDATE ON fee_arrangement_current BEGIN SELECT RAISE(IGNORE); END");
    await assert.rejects(f.post("revise",rev));assert.deepEqual(f.snapshot(),after);
    f.sql.exec("DROP TRIGGER fail");
    assert.equal((await f.post("revise",rev)).status,303);
    const next=f.pointer(id),end=await f.form("end",id,next,"",""),prior=f.snapshot();
    f.sql.exec("CREATE TRIGGER fail BEFORE INSERT ON fee_arrangement_instalments WHEN NEW.ordinal=2 BEGIN SELECT RAISE(IGNORE); END");
    await assert.rejects(f.post("end",end));assert.deepEqual(f.snapshot(),prior);
    f.sql.exec("DROP TRIGGER fail");assert.equal((await f.post("end",end)).status,303);
    assert.deepEqual(f.sql.prepare("PRAGMA foreign_key_check").all(),[]);
  }finally{f.sql.close();}
});
