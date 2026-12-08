import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
import {billingProfileToken,mutateBillingProfile} from "../src/billing-profile-mutations.mjs";
const dir=new URL("../database/migrations/",import.meta.url);
const origin="https://portal-staging.chambersofak.in";
const principal={userId:"owner",role:"owner",status:"active",email:"owner@example.test"};
const access={issuer:"https://synthetic.cloudflareaccess.com",subject:"owner-access",email:principal.email};
const raw="a".repeat(43);
async function fixture(){
  const sql=new DatabaseSync(":memory:");
  sql.exec("PRAGMA foreign_keys=ON");
  for(const name of readdirSync(dir).filter(n=>/^00(?:0[1-9]|1[0-4])_.*\.sql$/.test(n)).sort())sql.exec(readFileSync(new URL(name,dir),"utf8"));
  sql.exec("INSERT INTO users(id,issuer,subject,email,role,status) VALUES('owner','test','owner','owner@example.test','owner','active'); INSERT INTO staff_access_identities VALUES('owner','https://synthetic.cloudflareaccess.com','owner-access'); INSERT INTO clients(id,client_code,display_name,client_type) VALUES('a','A','Synthetic A','company'),('b','B','Synthetic B','individual');");
  const hash=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw))).toString("base64url");
  sql.prepare("INSERT INTO portal_sessions VALUES(?,?,?,?,?)").run(hash,principal.userId,principal.email,principal.role,Math.floor(Date.now()/1000)+600);
  const db={prepare(query){return {bind(...args){return {run:()=>sql.prepare(query).run(...args)}}}},async batch(writes){
    sql.exec("BEGIN");try{const results=writes.map(w=>({meta:{changes:Number(w.run().changes)}}));sql.exec("COMMIT");return results;}catch(e){sql.exec("ROLLBACK");throw e;}
  }};
  const form=async(action="create",id="a",revision="",overrides={})=>({csrf:await billingProfileToken(raw,action,id,revision),client_id:id,revision,billing_name:"Synthetic Billing",billing_address:"Line 1\r\nLine 2",...(action==="revise"?{reason:"Synthetic correction"}:{}),...overrides});
  const post=(action,fields,opts={})=>mutateBillingProfile(db,opts.p??principal,opts.access??access,opts.raw??raw,new Request(origin+"/office/billing/profiles/"+action+(opts.query??""),{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded",...opts.headers},body:opts.body??new URLSearchParams(fields)}),origin,action);
  const pointer=id=>sql.prepare("SELECT version_id FROM billing_profiles WHERE client_id=?").get(id)?.version_id;
  const counts=()=>["billing_profiles","billing_profile_versions","audit_events"].map(t=>sql.prepare("SELECT COUNT(*) n FROM "+t).get().n);
  return {sql,form,post,pointer,counts};
}
test("P04.1C create and revise billing profile with exact audit chain and replay denial",async()=>{
  const f=await fixture();try{
    const create=await f.form();
    assert.equal((await f.post("create",create)).status,303);
    const first=f.pointer("a");
    assert.equal(first,create.csrf.split(".")[0]);
    assert.equal((await f.post("create",create)).status,409);
    const a=await f.form("revise","a",first,{billing_name:"Updated Billing"}),b=await f.form("revise","a",first);
    const result=await Promise.all([f.post("revise",a),f.post("revise",b)]);
    assert.deepEqual(result.map(r=>r.status).sort(),[303,409]);
    const next=f.pointer("a");
    assert.notEqual(first,next);
    assert.equal((await f.post("create",create)).status,409);
    assert.equal((await f.post("revise",a)).status,409);
    assert.equal((await f.post("revise",b)).status,409);
    assert.deepEqual(f.counts(),[1,2,2]);
    const versions=f.sql.prepare("SELECT v.*,a.actor_id FROM billing_profile_versions v JOIN audit_events a ON a.id=v.audit_id ORDER BY v.rowid").all();
    assert.equal(versions[0].billing_name,"Synthetic Billing");
    assert.equal(versions[0].billing_address,"Line 1\nLine 2");
    assert.equal(versions[1].previous_version_id,first);
    assert.equal(versions[1].reason,"Synthetic correction");
    assert.ok(versions.every(v=>v.actor_id==="owner"&&v.client_id==="a"));
    assert.equal(f.pointer("b"),undefined);
    assert.deepEqual(f.sql.prepare("PRAGMA foreign_key_check").all(),[]);
  }finally{f.sql.close();}
});
test("P04.1C rejects roles, forged targets, origin, duplicate and malformed inputs",async()=>{
  const f=await fixture();try{
    const create=await f.form();
    for(const role of ["accounts","associate","client"])assert.equal((await f.post("create",create,{p:{...principal,role}})).status,403);
    for(const Origin of ["null","https://evil.example",""])assert.equal((await f.post("create",create,{headers:{Origin}})).status,403);
    assert.equal((await f.post("create",create,{query:"?x=1"})).status,403);
    assert.equal((await f.post("create",create,{raw:"b".repeat(43)})).status,403);
    assert.equal((await f.post("create",{...create,client_id:"b"})).status,403);
    assert.equal((await f.post("create",{...create,csrf:create.csrf.slice(0,-1)+(create.csrf.endsWith("0")?"1":"0")})).status,403);
    for(const bad of [{billing_name:" "},{billing_name:"x".repeat(201)},{billing_address:"x".repeat(2001)},{billing_address:"bad\u0000"},{extra:"unexpected"}])
      assert.equal((await f.post("create",{...create,...bad})).status,400);
    assert.equal((await f.post("create",create,{body:new URLSearchParams(create)+"&billing_name=duplicate"})).status,400);
    assert.equal((await f.post("create",create,{body:"x=%ZZ"})).status,400);
    assert.equal((await f.post("create",create,{body:"x="+"a".repeat(32768)})).status,400);
    assert.deepEqual(f.counts(),[0,0,0]);
  }finally{f.sql.close();}
});
test("P04.1C transaction-time role, Access, session and client-state guards",async()=>{
  const f=await fixture();try{
    const create=await f.form();
    assert.equal((await f.post("create",create,{access:{...access,subject:"wrong"}})).status,409);
    f.sql.exec("UPDATE users SET role='accounts' WHERE id='owner'");
    assert.equal((await f.post("create",create)).status,409);
    f.sql.exec("UPDATE users SET role='owner',status='suspended' WHERE id='owner'");
    assert.equal((await f.post("create",create)).status,409);
    f.sql.exec("UPDATE users SET status='active' WHERE id='owner'; UPDATE clients SET status='archived' WHERE id='a'");
    assert.equal((await f.post("create",create)).status,409);
    f.sql.exec("UPDATE clients SET status='active' WHERE id='a'; UPDATE portal_sessions SET expires_at=0");
    assert.equal((await f.post("create",create)).status,409);
    assert.deepEqual(f.counts(),[0,0,0]);
  }finally{f.sql.close();}
});
test("P04.1C ignored and failed audit, version and pointer writes cannot partially commit",async()=>{
  const f=await fixture();try{
    const create=await f.form();
    for(const [table,event] of [["audit_events","INSERT"],["billing_profile_versions","INSERT"],["billing_profiles","INSERT"]]){
      for(const fault of ["IGNORE","ABORT,'synthetic failure'"]){
        f.sql.exec("CREATE TRIGGER fail BEFORE "+event+" ON "+table+" BEGIN SELECT RAISE("+fault+"); END");
        if(table==="audit_events"&&fault==="IGNORE")assert.equal((await f.post("create",create)).status,409);
        else await assert.rejects(f.post("create",create));
        assert.deepEqual(f.counts(),[0,0,0]);f.sql.exec("DROP TRIGGER fail");
      }
    }
    assert.equal((await f.post("create",create)).status,303);
    const first=f.pointer("a"),revise=await f.form("revise","a",first);
    f.sql.exec("CREATE TRIGGER fail BEFORE UPDATE ON billing_profiles BEGIN SELECT RAISE(IGNORE); END");
    await assert.rejects(f.post("revise",revise));
    assert.equal(f.pointer("a"),first);assert.deepEqual(f.counts(),[1,1,1]);
    f.sql.exec("DROP TRIGGER fail; UPDATE clients SET status='archived' WHERE id='a'");
    assert.equal((await f.post("revise",revise)).status,409);
    f.sql.exec("UPDATE clients SET status='active' WHERE id='a'");
    assert.equal((await f.post("revise",revise)).status,303);
    assert.deepEqual(f.counts(),[1,2,2]);
    assert.deepEqual(f.sql.prepare("PRAGMA foreign_key_check").all(),[]);
  }finally{f.sql.close();}
});
