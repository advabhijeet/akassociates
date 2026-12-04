import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {matterFormToken,mutateMatter} from "../src/matter-mutations.mjs";
import {clientFormToken} from "../src/client-mutations.mjs";
const origin="https://portal-staging.chambersofak.in";
const p={userId:"owner",role:"owner",status:"active",email:"owner@example.test"};
const access={issuer:"https://synthetic.cloudflareaccess.com",subject:"owner-access",email:p.email};
const raw="a".repeat(43);
const details={title:"Synthetic matter",case_number:"",cnr_number:"",forum:"",jurisdiction:"",category:"",stage:""};
async function fixture(){
  const sql=new DatabaseSync(":memory:");
  for(const name of ["0001_foundation.sql","0002_authentication.sql","0003_auth_rate_windows.sql","0004_client_revision.sql","0005_matter_revision.sql"])sql.exec(readFileSync(new URL("../database/migrations/"+name,import.meta.url),"utf8"));
  sql.exec("INSERT INTO users(id,issuer,subject,email,role,status) VALUES('owner','synthetic','owner','owner@example.test','owner','active'); INSERT INTO staff_access_identities VALUES('owner','https://synthetic.cloudflareaccess.com','owner-access'); INSERT INTO clients(id,client_code,display_name,client_type,status) VALUES('c1','TEST-001','Synthetic one','individual','active'),('c2','TEST-002','Synthetic two','company','active'),('c3','TEST-003','Synthetic archived','other','archived');");
  const hash=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw))).toString("base64url");
  sql.prepare("INSERT INTO portal_sessions VALUES(?,?,?,?,?)").run(hash,p.userId,p.email,p.role,Math.floor(Date.now()/1000)+600);
  const db={prepare(query){return {bind(...args){return {run:()=>sql.prepare(query).run(...args)}}}},async batch(writes){
    sql.exec("BEGIN");try{const r=writes.map(w=>({meta:{changes:Number(w.run().changes)}}));sql.exec("COMMIT");return r;}catch(e){sql.exec("ROLLBACK");throw e;}
  }};
  const token=(action,id="",revision="")=>matterFormToken(raw,action,id,revision);
  const post=async(action,fields,clients=[],opts={})=>{
    const body=new URLSearchParams(fields);for(const c of clients)body.append("client_id",c);
    const req=new Request(origin+"/office/matters/"+action+(opts.query??""),{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded",...opts.headers},body:opts.body??body});
    return mutateMatter(db,opts.principal??p,opts.identity??access,opts.raw??raw,req,origin,action);
  };
  const get=id=>sql.prepare("SELECT * FROM matters WHERE id=?").get(id);
  const links=id=>sql.prepare("SELECT client_id FROM matter_clients WHERE matter_id=? ORDER BY client_id").all(id).map(r=>r.client_id);
  const counts=()=>["matters","matter_clients","audit_events","client_memberships","matter_assignments"].map(t=>sql.prepare("SELECT COUNT(*) AS n FROM "+t).get().n);
  return {sql,token,post,get,links,counts};
}
test("P03C multi-client registration and metadata edit preserve links and codes",async()=>{
  const f=await fixture();try{
    const create={...details,csrf:await f.token("create"),title:" Synthetic <matter> ",cnr_number:"brpt010000012026"};
    const r=await f.post("create",create,["c1","c2"]);assert.equal(r.status,303);
    const m=f.get(r.id);assert.match(m.matter_code,/^MAT-[A-F0-9]{12}$/);assert.equal(m.title,"Synthetic <matter>");assert.equal(m.cnr_number,"BRPT010000012026");assert.equal(m.case_number,null);
    assert.deepEqual(f.links(r.id),["c1","c2"]);assert.deepEqual(f.counts(),[1,2,1,0,0]);
    assert.equal((await f.post("create",create,["c1","c2"])).status,409);
    const fields={...details,id:r.id,revision:m.revision,csrf:await f.token("edit",r.id,m.revision),case_number:"123/2026",title:"Updated"};
    const stale={...fields,csrf:await f.token("edit",r.id,m.revision),title:"Stale"};
    assert.equal((await f.post("edit",fields)).status,303);
    assert.equal((await f.post("edit",stale)).status,409);
    assert.equal(f.get(r.id).matter_code,m.matter_code);assert.equal(f.get(r.id).title,"Updated");assert.deepEqual(f.links(r.id),["c1","c2"]);
    assert.deepEqual(f.counts(),[1,2,2,0,0]);
    assert.deepEqual(f.sql.prepare("SELECT action FROM audit_events ORDER BY rowid").all().map(r=>r.action),["matter.create","matter.edit"]);
    f.sql.exec("UPDATE matters SET status='closed'");
    const current=f.get(r.id);assert.equal((await f.post("edit",{...fields,revision:current.revision,csrf:await f.token("edit",r.id,current.revision)})).status,409);
    assert.deepEqual(f.counts(),[1,2,2,0,0]);
  }finally{f.sql.close();}
});
test("P03C association failures and audit failures roll back all writes",async()=>{
  const f=await fixture();try{
    const fields={...details,csrf:await f.token("create")};
    for(const clients of [["c1","c3"],["c1","missing"]])assert.equal((await f.post("create",fields,clients)).status,409);
    assert.deepEqual(f.counts(),[0,0,0,0,0]);
    for(const kind of ["ABORT","IGNORE"]){
      const expression=kind==="ABORT"?"RAISE(ABORT,'synthetic link failure')":"RAISE(IGNORE)";
      f.sql.exec("CREATE TRIGGER link_failure BEFORE INSERT ON matter_clients WHEN NEW.client_id='c2' BEGIN SELECT "+expression+"; END;");
      await assert.rejects(f.post("create",fields,["c1","c2"]));assert.deepEqual(f.counts(),[0,0,0,0,0]);
      f.sql.exec("DROP TRIGGER link_failure");
    }
    f.sql.exec("CREATE TRIGGER audit_failure BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END;");
    await assert.rejects(f.post("create",fields,["c1","c2"]));assert.deepEqual(f.counts(),[0,0,0,0,0]);
    f.sql.exec("DROP TRIGGER audit_failure");
    assert.equal((await f.post("create",fields,["c1","c2"])).status,303);assert.deepEqual(f.counts(),[1,2,1,0,0]);
  }finally{f.sql.close();}
});
test("P03C rejects malformed matter forms and cross-domain tokens",async()=>{
  const f=await fixture();try{
    const fields={...details,csrf:await f.token("create")};
    for(const clients of [[],["c1","c1"],Array.from({length:11},(_,i)=>"c"+i),["x".repeat(129)]])assert.equal((await f.post("create",fields,clients)).status,400);
    for(const changes of [{title:" "},{title:"x".repeat(201)},{cnr_number:"short"},{cnr_number:"ß123456789012345"},{forum:"a\u0000b"},{status:"active"},{revision:"initial"}])assert.equal((await f.post("create",{...fields,...changes},["c1"])).status,400);
    assert.equal((await f.post("create",{...fields,csrf:await clientFormToken(raw,"create")},["c1"])).status,403);
    assert.equal((await f.post("create",fields,["c1"],{raw:"b".repeat(43)})).status,403);
    assert.equal((await f.post("create",fields,["c1"],{query:"?x=1"})).status,403);
    for(const role of ["associate","accounts","client"])assert.equal((await f.post("create",fields,["c1"],{principal:{...p,role}})).status,403);
    for(const Origin of ["null","https://evil.example",""])assert.equal((await f.post("create",fields,["c1"],{headers:{Origin}})).status,403);
    assert.equal((await f.post("create",fields,["c1"],{body:"csrf=%ZZ"})).status,400);
    assert.equal((await f.post("create",fields,["c1"],{body:"x=".padEnd(32769,"x")})).status,400);
    assert.equal((await f.post("create",fields,["c1"],{identity:{...access,subject:"wrong"}})).status,409);
    f.sql.exec("DELETE FROM portal_sessions");
    assert.equal((await f.post("create",fields,["c1"])).status,409);
    assert.deepEqual(f.counts(),[0,0,0,0,0]);
  }finally{f.sql.close();}
});
