import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
import {quotationToken,mutateQuotation,parseQuotationTerms} from "../src/quotation-mutations.mjs";
const dir=new URL("../database/migrations/",import.meta.url);
const origin="https://portal-staging.chambersofak.in";
const principal={userId:"o",role:"owner",status:"active",email:"owner@example.test"};
const access={issuer:"https://synthetic.cloudflareaccess.com",subject:"owner-access",email:principal.email};
const raw="a".repeat(43);
const defaultTerms={proposed_on:"2024-01-01",valid_until:"",scope:"Synthetic proposal",payment_terms:"Synthetic terms"};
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
  for(const n of readdirSync(dir).filter(n=>/^00(?:0[1-9]|1[0-6])_.*\.sql$/.test(n)).sort())sql.exec(readFileSync(new URL(n,dir),"utf8"));
  sql.exec("INSERT INTO users(id,issuer,subject,email,role,status) VALUES('o','test','o','owner@example.test','owner','active'); INSERT INTO staff_access_identities VALUES('o','https://synthetic.cloudflareaccess.com','owner-access'); INSERT INTO clients(id,client_code,display_name,client_type) VALUES('a','A','Synthetic A','company'),('b','B','Synthetic B','individual'); INSERT INTO matters(id,matter_code,title) VALUES('m','M','Synthetic'),('other','O','Other'); INSERT INTO matter_clients VALUES('m','a'),('other','b'); INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) VALUES('pa','o','billing.profile.create','billing-profile','a'),('pb','o','billing.profile.create','billing-profile','b'); INSERT INTO billing_profile_versions(audit_id,client_id,audit_action,billing_name) VALUES('pa','a','billing.profile.create','A'),('pb','b','billing.profile.create','B'); INSERT INTO billing_profiles VALUES('a','pa'),('b','pb');");
  const hash=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw))).toString("base64url");
  sql.prepare("INSERT INTO portal_sessions VALUES(?,?,?,?,?)").run(hash,"o",principal.email,"owner",Math.floor(Date.now()/1000)+600);
  const db={prepare(q){return {bind(...args){return {run:()=>sql.prepare(q).run(...args)}}}},async batch(writes){
    sql.exec("BEGIN");try{const results=writes.map(w=>({meta:{changes:Number(w.run().changes)}}));sql.exec("COMMIT");return results;}catch(e){sql.exec("ROLLBACK");throw e;}
  }};
  const form=async(action="create",id="a",revision="",profile=["withdraw","reopen"].includes(action)?"":"pa",matter=action==="create"?"m":"",overrides={},components=rows,schedule=instalments)=>{
    const fields={csrf:await quotationToken(raw,action,id,revision,profile,matter),target_id:id,revision,profile_revision:profile,matter_id:matter,...(["create","revise"].includes(action)?{...defaultTerms,...(action==="revise"?{reason:"Synthetic revision"}:{})}:action==="approve"?{}:{reason:"Synthetic reason"}),...overrides};
    return ["create","revise"].includes(action)?body(fields,components,schedule):new URLSearchParams(fields);
  };
  const post=(action,f,opts={})=>mutateQuotation(db,opts.p??principal,opts.access??access,opts.raw??raw,new Request(origin+"/office/billing/quotations/"+action+(opts.query??""),{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded",...opts.headers},body:f}),origin,action);
  const tables=["fee_quotations","fee_quotation_versions","fee_quotation_current","fee_quotation_components","fee_quotation_instalments","fee_arrangements","fee_arrangement_versions","audit_events","billing_profiles","billing_profile_versions","clients","matters","matter_clients"];
  const snapshot=()=>Object.fromEntries(tables.map(t=>[t,sql.prepare("SELECT * FROM "+t+" ORDER BY rowid").all()]));
  const pointer=id=>sql.prepare("SELECT version_id FROM fee_quotation_current WHERE quotation_id=?").get(id)?.version_id;
  return {sql,form,post,snapshot,pointer};
}
test("P04.2E.2 exact quotation terms, optional validity and strict lifecycle fields",()=>{
  const f={csrf:"synthetic",target_id:"a",revision:"",profile_revision:"pa",matter_id:"m",...defaultTerms};
  const parse=b=>parseQuotationTerms(b,"create","2026-12-08");
  assert.equal(parse(body(f)).principal,15000);
  assert.equal(parse(body({...f,payment_terms:""})).paymentTerms,null);
  assert.equal(parse(body(f,[...rows,["hourly","Rate","3.33"]],[])).principal,null);
  for(const b of [body({...f,valid_until:"2023-12-31"}),body({...f,proposed_on:"2027-01-01"}),body({...f,proposed_on:"2025-02-29"}),body({...f,payment_terms:"x".repeat(1001)}),body({...f,agreement_basis:"forged"}),body(f,rows,[["2024-01-01","149.99"]]),body(f,[...rows,["hourly","Rate","3"]]),body(f,[],[]),body(f,[["fixed","Zero","0"]],[])])assert.throws(()=>parse(b));
  assert.throws(()=>parseQuotationTerms(body(f),"approve","2026-12-08"));
});
test("P04.2E.2 Accounts draft, Owner approval, retained approval during replacement, supersession and terminal withdrawal",async()=>{
  const f=await fixture();try{
    const role=r=>f.sql.exec("UPDATE users SET role='"+r+"' WHERE id='o'; UPDATE portal_sessions SET role='"+r+"'");
    const accounts={...principal,role:"accounts"};role("accounts");
    const create=await f.form(),res=await f.post("create",create,{p:accounts});assert.equal(res.status,303);
    const id=res.id,first=f.pointer(id);
    assert.equal((await f.post("create",create,{p:accounts})).status,409);
    const revision=await f.form("revise",id,first,"pa","",{scope:"Accounts revised"});
    assert.equal((await f.post("revise",revision,{p:accounts})).status,303);
    const draft=f.pointer(id),approval=await f.form("approve",id,draft);
    assert.equal((await f.post("approve",approval,{p:accounts})).status,403);
    assert.equal((await f.post("approve",approval)).status,409);
    role("owner");assert.equal((await f.post("approve",approval)).status,303);
    const approved=f.pointer(id),ptr=()=>f.sql.prepare("SELECT * FROM fee_quotation_current WHERE quotation_id=?").get(id);
    assert.equal(ptr().approved_version_id,approved);
    const content=v=>f.sql.prepare("SELECT billing_profile_version_id,proposed_on,valid_until,scope,payment_terms,schedule_principal_paise FROM fee_quotation_versions WHERE audit_id=?").get(v);
    assert.deepEqual(content(approved),content(draft));
    for(const t of ["fee_quotation_components","fee_quotation_instalments"]){
      const child=v=>f.sql.prepare("SELECT * FROM "+t+" WHERE version_id=? ORDER BY ordinal").all(v).map(({version_id,...r})=>r);
      assert.deepEqual(child(approved),child(draft));
    }
    assert.equal((await f.post("approve",approval)).status,409);
    const reopen=await f.form("reopen",id,approved);
    assert.equal((await f.post("reopen",reopen)).status,303);
    assert.equal(ptr().approved_version_id,approved);assert.deepEqual(content(f.pointer(id)),content(approved));
    const replacement=f.pointer(id);role("accounts");
    assert.equal((await f.post("revise",await f.form("revise",id,replacement,"pa","",{scope:"Replacement"}),{p:accounts})).status,303);
    assert.equal(ptr().approved_version_id,approved);role("owner");
    const fresh=await f.form("approve",id,f.pointer(id));assert.equal((await f.post("approve",fresh)).status,303);
    const newApproved=f.pointer(id);assert.notEqual(newApproved,approved);assert.equal(ptr().approved_version_id,newApproved);assert.equal(content(approved).scope,"Accounts revised");
    f.sql.exec("UPDATE clients SET status='archived' WHERE id='a'; UPDATE matters SET status='closed' WHERE id='m'");
    const end=await f.form("withdraw",id,newApproved);assert.equal((await f.post("withdraw",end)).status,303);
    assert.equal(ptr().approved_version_id,null);assert.equal(ptr().status,"withdrawn");
    assert.equal((await f.post("withdraw",end)).status,409);
    assert.equal((await f.post("reopen",await f.form("reopen",id,f.pointer(id)))).status,409);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM fee_arrangements").get().n,0);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM audit_events WHERE action LIKE 'billing.quote.%'").get().n,7);
    assert.deepEqual(f.sql.prepare("PRAGMA foreign_key_check").all(),[]);
  }finally{f.sql.close();}
});
test("P04.2E.2 denied roles, stale profile and association, expired approval, session and token guards",async()=>{
  const f=await fixture();try{
    const create=await f.form();
    for(const role of ["associate","client"])assert.equal((await f.post("create",create,{p:{...principal,role}})).status,403);
    assert.equal((await f.post("create",create,{headers:{Origin:"https://evil.example"}})).status,403);
    assert.equal((await f.post("create",create,{query:"?x=1"})).status,403);
    assert.equal((await f.post("create",create,{raw:"b".repeat(43)})).status,403);
    const altered=new URLSearchParams(create);altered.set("matter_id","other");assert.equal((await f.post("create",altered)).status,403);
    assert.equal((await f.post("create",await f.form("create","a","","pa","other"))).status,409);
    assert.equal((await f.post("create",await f.form("create","a","","pb","m"))).status,409);
    assert.equal((await f.post("create",create,{access:{...access,subject:"wrong"}})).status,409);
    f.sql.exec("UPDATE portal_sessions SET expires_at=0");assert.equal((await f.post("create",create)).status,409);
    f.sql.prepare("UPDATE portal_sessions SET expires_at=?").run(Math.floor(Date.now()/1000)+600);
    const expired=await f.post("create",await f.form("create","a","","pa","m",{valid_until:"2024-01-01"}));assert.equal(expired.status,303);
    assert.equal((await f.post("approve",await f.form("approve",expired.id,f.pointer(expired.id)))).status,409);
    const ok=await f.post("create",create);assert.equal(ok.status,303);
    const approval=await f.form("approve",ok.id,f.pointer(ok.id));
    f.sql.exec("UPDATE matters SET status='closed' WHERE id='m'");assert.equal((await f.post("approve",approval)).status,409);
    f.sql.exec("UPDATE matters SET status='active' WHERE id='m'; INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) VALUES('pa2','o','billing.profile.revise','billing-profile','a'); INSERT INTO billing_profile_versions(audit_id,client_id,previous_version_id,audit_action,billing_name,reason) VALUES('pa2','a','pa','billing.profile.revise','Updated','Correction'); UPDATE billing_profiles SET version_id='pa2' WHERE client_id='a'");
    assert.equal((await f.post("approve",approval)).status,409);
    assert.equal((await f.post("revise",await f.form("revise",ok.id,f.pointer(ok.id),"pa2"))).status,303);
    assert.equal((await f.post("approve",await f.form("approve",ok.id,f.pointer(ok.id),"pa2"))).status,303);
  }finally{f.sql.close();}
});
test("P04.2E.2 atomic fault rollback and concurrent approval versus revision",async()=>{
  const f=await fixture();try{
    const create=await f.form(),before=f.snapshot();
    for(const table of ["audit_events","fee_quotations","fee_quotation_versions","fee_quotation_components","fee_quotation_instalments","fee_quotation_current"]){
      for(const fault of ["IGNORE","ABORT,'synthetic failure'"]){
        const when=table==="fee_quotation_components"?" WHEN NEW.ordinal=2":"";
        f.sql.exec("CREATE TRIGGER fail BEFORE INSERT ON "+table+when+" BEGIN SELECT RAISE("+fault+"); END");
        if(table==="audit_events"&&fault==="IGNORE")assert.equal((await f.post("create",create)).status,409);
        else await assert.rejects(f.post("create",create));
        assert.deepEqual(f.snapshot(),before);f.sql.exec("DROP TRIGGER fail");
      }
    }
    const res=await f.post("create",create);assert.equal(res.status,303);
    const id=res.id,draft=f.pointer(id),approval=await f.form("approve",id,draft),after=f.snapshot();
    for(const [table,event] of [["fee_quotation_instalments","INSERT"],["fee_quotation_current","UPDATE"]]){
      f.sql.exec("CREATE TRIGGER fail BEFORE "+event+" ON "+table+" BEGIN SELECT RAISE(IGNORE); END");
      await assert.rejects(f.post("approve",approval));assert.deepEqual(f.snapshot(),after);f.sql.exec("DROP TRIGGER fail");
    }
    const rev=await f.form("revise",id,draft);
    const results=await Promise.all([f.post("approve",approval),f.post("revise",rev)]);
    assert.deepEqual(results.map(r=>r.status).sort(),[303,409]);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM fee_quotation_versions").get().n,2);
    assert.deepEqual(f.sql.prepare("PRAGMA foreign_key_check").all(),[]);
  }finally{f.sql.close();}
});
