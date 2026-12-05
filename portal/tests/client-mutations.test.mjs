import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {clientFormToken,mutateClient} from "../src/client-mutations.mjs";
const origin="https://portal-staging.chambersofak.in";
const p={userId:"owner",role:"owner",status:"active",email:"owner@example.test"};
const access={issuer:"https://synthetic.cloudflareaccess.com",subject:"owner-access",email:p.email};
const raw="a".repeat(43),other="b".repeat(43);
async function fixture(){
  const sql=new DatabaseSync(":memory:");
  for(const name of ["0001_foundation.sql","0002_authentication.sql","0003_auth_rate_windows.sql","0004_client_revision.sql"])sql.exec(readFileSync(new URL("../database/migrations/"+name,import.meta.url),"utf8"));
  sql.exec("INSERT INTO users(id,issuer,subject,email,role,status) VALUES('owner','test','owner','owner@example.test','owner','active'),('member','test','member','member@example.test','client','active'); INSERT INTO staff_access_identities VALUES('owner','https://synthetic.cloudflareaccess.com','owner-access'); INSERT INTO clients(id,client_code,display_name,client_type) VALUES('existing','TEST-001','Synthetic','individual');");
  const hash=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw))).toString("base64url");
  sql.prepare("INSERT INTO portal_sessions VALUES(?,?,?,?,?)").run(hash,p.userId,p.email,p.role,Math.floor(Date.now()/1000)+600);
  const db={prepare(query){return {bind(...args){return {run:()=>sql.prepare(query).run(...args)}}}},async batch(writes){
    sql.exec("BEGIN");try{const results=writes.map(w=>({meta:{changes:Number(w.run().changes)}}));sql.exec("COMMIT");return results;}catch(e){sql.exec("ROLLBACK");throw e;}
  }};
  const get=id=>sql.prepare("SELECT * FROM clients WHERE id=?").get(id);
  const audit=()=>sql.prepare("SELECT actor_id,action,resource_id FROM audit_events ORDER BY rowid").all().map(r=>({...r}));
  const token=(action,id="",revision="")=>clientFormToken(raw,action,id,revision);
  const post=async(action,fields,opts={})=>{
    const request=new Request(origin+"/office/clients/"+action,{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded",...opts.headers},body:opts.body??new URLSearchParams(fields).toString()});
    return mutateClient(db,opts.principal??p,opts.identity??access,opts.raw??raw,request,origin,action);
  };
  return {sql,db,get,audit,token,post};
}
test("create, edit, archive, restore use stable codes and one audit per mutation",async()=>{
  const f=await fixture();try{
    const csrf=await f.token("create"),fields={csrf,display_name:" Synthetic Organisation ",client_type:"company"};
    const created=await f.post("create",fields);
    assert.equal(created.status,303);
    const row=f.get(created.id);assert.match(row.client_code,/^AK-[A-F0-9]{12}$/);
    assert.equal(row.display_name,"Synthetic Organisation");
    assert.equal((await f.post("create",fields)).status,409);
    const editToken=await f.token("edit",row.id,row.revision);
    const staleToken=await f.token("edit",row.id,row.revision);
    const edited=await f.post("edit",{csrf:editToken,id:row.id,revision:row.revision,display_name:"Updated",client_type:"partnership"});
    assert.equal(edited.status,303);
    assert.equal((await f.post("edit",{csrf:staleToken,id:row.id,revision:row.revision,display_name:"Stale",client_type:"other"})).status,409);
    const next=f.get(row.id);assert.equal(next.client_code,row.client_code);assert.equal(next.display_name,"Updated");
    assert.equal((await f.post("archive",{csrf:await f.token("archive",row.id,next.revision),id:row.id,revision:next.revision})).status,303);
    const archived=f.get(row.id);assert.equal(archived.status,"archived");
    assert.equal((await f.post("restore",{csrf:await f.token("restore",row.id,archived.revision),id:row.id,revision:archived.revision})).status,303);
    assert.equal(f.get(row.id).status,"active");assert.equal(f.get(row.id).client_code,row.client_code);
    assert.equal(f.get("existing").client_code,"TEST-001");
    assert.deepEqual(f.audit(),["create","edit","archive","restore"].map(action=>({actor_id:"owner",action:"client."+action,resource_id:row.id})));
  }finally{f.sql.close();}
});
test("archive dependency guards, failed writes and audit rollback",async()=>{
  const f=await fixture();try{
    const fields={csrf:await f.token("archive","existing","initial"),id:"existing",revision:"initial"};
    f.sql.exec("INSERT INTO client_memberships(client_id,user_id) VALUES('existing','member')");
    assert.equal((await f.post("archive",fields)).status,409);
    f.sql.exec("UPDATE client_memberships SET status='revoked'; INSERT INTO matters(id,matter_code,title) VALUES('m','M-1','Synthetic'); INSERT INTO matter_clients VALUES('m','existing')");
    assert.equal((await f.post("archive",fields)).status,409);
    f.sql.exec("UPDATE matters SET status='closed'; CREATE TRIGGER audit_failure BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END;");
    await assert.rejects(f.post("archive",fields));
    assert.equal(f.get("existing").status,"active");
    assert.equal(f.get("existing").revision,"initial");assert.deepEqual(f.audit(),[]);
    f.sql.exec("DROP TRIGGER audit_failure; CREATE TRIGGER audit_failure BEFORE INSERT ON audit_events BEGIN SELECT RAISE(IGNORE); END;");
    await assert.rejects(f.post("archive",fields));
    assert.equal(f.get("existing").status,"active");assert.equal(f.get("existing").revision,"initial");assert.deepEqual(f.audit(),[]);
    const create={csrf:await f.token("create"),display_name:"Synthetic ignored audit",client_type:"individual"};
    await assert.rejects(f.post("create",create));
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM clients").get().n,1);assert.deepEqual(f.audit(),[]);
    f.sql.exec("DROP TRIGGER audit_failure");
    assert.equal((await f.post("archive",fields)).status,303);
    assert.equal(f.get("existing").status,"archived");assert.equal(f.audit().length,1);
    assert.equal((await f.post("archive",fields)).status,409);assert.equal(f.audit().length,1);
  }finally{f.sql.close();}
});
test("mutation rejects forged tokens, roles, foreign origins, malformed fields and revoked sessions",async()=>{
  const f=await fixture();try{
    const csrf=await f.token("create"),fields={csrf,display_name:"Synthetic",client_type:"individual"};
    for(const role of ["associate","accounts","client"])assert.equal((await f.post("create",fields,{principal:{...p,role}})).status,403);
    for(const bad of ["null","https://evil.example",""])assert.equal((await f.post("create",fields,{headers:{Origin:bad}})).status,403);
    assert.equal((await f.post("create",fields,{raw:other})).status,403);
    assert.equal((await f.post("create",{...fields,csrf:csrf.slice(0,-1)+(csrf.endsWith("0")?"1":"0")})).status,403);
    assert.equal((await f.post("create",{...fields,csrf:""})).status,403);
    assert.equal((await f.post("create",{...fields,client_type:"admin"})).status,400);
    assert.equal((await f.post("create",{...fields,display_name:"a".repeat(201)})).status,400);
    assert.equal((await f.post("create",{...fields,extra:"x"})).status,400);
    assert.equal((await f.post("create",fields,{body:new URLSearchParams(fields)+"&display_name=duplicate"})).status,400);
    assert.equal((await f.post("create",fields,{body:"csrf=%ZZ&display_name=Synthetic&client_type=individual"})).status,400);
    assert.equal((await f.post("create",fields,{body:"a=".padEnd(8193,"a")})).status,400);
    assert.equal((await f.post("create",fields,{headers:{"Content-Type":"application/json"}})).status,400);
    assert.equal((await f.post("archive",{csrf,id:"existing",revision:"initial"})).status,403);
    const edit=await f.token("edit","existing","initial");
    assert.equal((await f.post("edit",{csrf:edit,id:"other",revision:"initial",display_name:"X",client_type:"other"})).status,403);
    assert.equal((await f.post("create",fields,{identity:{...access,subject:"wrong"}})).status,409);
    f.sql.exec("DELETE FROM portal_sessions");
    assert.equal((await f.post("create",fields)).status,409);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM clients").get().n,1);assert.deepEqual(f.audit(),[]);
  }finally{f.sql.close();}
});
