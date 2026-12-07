import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {assignmentFormToken,mutateAssignment} from "../src/assignment-mutations.mjs";
import {matterFormToken} from "../src/matter-mutations.mjs";
const origin="https://portal-staging.chambersofak.in";
const p={userId:"owner",role:"owner",status:"active",email:"owner@example.test"};
const access={issuer:"https://synthetic.cloudflareaccess.com",subject:"owner-access",email:p.email};
const raw="a".repeat(43);
async function fixture(){
  const sql=new DatabaseSync(":memory:");
  for(const name of ["0001_foundation.sql","0002_authentication.sql","0003_auth_rate_windows.sql","0004_client_revision.sql","0005_matter_revision.sql","0006_assignment_history.sql"])sql.exec(readFileSync(new URL("../database/migrations/"+name,import.meta.url),"utf8"));
  const user=sql.prepare("INSERT INTO users(id,issuer,subject,email,role,status) VALUES(?,'synthetic',?,?,?,?)");
  const identity=sql.prepare("INSERT INTO staff_access_identities(user_id,issuer,subject) VALUES(?,?,?)");
  for(const [id,role,status,mapped] of [["owner","owner","active",true],["a1","associate","active",true],["a2","associate","active",true],["suspended","associate","suspended",true],["unmapped","associate","active",false],["accounts","accounts","active",true],["client","client","active",false]]){
    user.run(id,id,id+"@example.test",role,status);if(mapped)identity.run(id,access.issuer,id+"-access");
  }
  sql.exec("INSERT INTO matters(id,matter_code,title) VALUES('m1','MAT-1','Synthetic matter'),('m2','MAT-2','Other matter')");
  const hash=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw))).toString("base64url");
  sql.prepare("INSERT INTO portal_sessions VALUES(?,?,?,?,?)").run(hash,p.userId,p.email,p.role,Math.floor(Date.now()/1000)+600);
  const db={prepare(query){return {bind(...args){return {run:()=>sql.prepare(query).run(...args)}}}},async batch(writes){sql.exec("BEGIN");try{const r=writes.map(w=>({meta:{changes:Number(w.run().changes)}}));sql.exec("COMMIT");return r;}catch(e){sql.exec("ROLLBACK");throw e;}}};
  const revision=()=>sql.prepare("SELECT revision FROM matters WHERE id='m1'").get().revision;
  const form=async(action,target)=>{const rev=revision();return {id:"m1",revision:rev,user_id:target,csrf:await assignmentFormToken(raw,action,"m1",rev,target)};};
  const post=(action,fields,opts={})=>mutateAssignment(db,opts.principal??p,opts.access??access,raw,new Request(origin+"/office/matters/"+action,{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded",...opts.headers},body:new URLSearchParams(fields)}),origin,action);
  const counts=()=>["matter_assignments","matter_assignment_history","audit_events"].map(t=>sql.prepare("SELECT COUNT(*) n FROM "+t).get().n);
  return {sql,revision,form,post,counts};
}
test("P03D assignment and revocation preserve target-specific audit history",async()=>{
  const f=await fixture();try{
    const assign=await f.form("assign","a1"),stale=await f.form("assign","a2");
    assert.equal((await f.post("assign",assign)).status,303);
    assert.equal((await f.post("assign",assign)).status,409);
    assert.equal((await f.post("assign",stale)).status,409);
    assert.equal((await f.post("assign",await f.form("assign","a1"))).status,409);
    assert.deepEqual(f.counts(),[1,1,1]);
    f.sql.exec("UPDATE matters SET status='archived' WHERE id='m1'; UPDATE users SET status='suspended' WHERE id='a1'");
    const revoke=await f.form("revoke","a1");
    assert.equal((await f.post("revoke",revoke)).status,303);
    assert.equal((await f.post("revoke",revoke)).status,409);
    assert.deepEqual(f.counts(),[0,2,2]);
    assert.deepEqual(f.sql.prepare("SELECT h.user_id,h.action,a.actor_id,a.resource_id FROM matter_assignment_history h JOIN audit_events a ON a.id=h.audit_id ORDER BY a.rowid").all().map(r=>[r.user_id,r.action,r.actor_id,r.resource_id]),[["a1","assign","owner","m1"],["a1","revoke","owner","m1"]]);
    assert.equal(f.sql.prepare("SELECT status FROM matters WHERE id='m1'").get().status,"archived");
  }finally{f.sql.close();}
});
test("P03D rejects ineligible targets and forged or stale authority",async()=>{
  const f=await fixture();try{
    for(const target of ["owner","suspended","unmapped","accounts","client","missing"])assert.equal((await f.post("assign",await f.form("assign",target))).status,409);
    const assign=await f.form("assign","a1");
    assert.equal((await f.post("assign",{...assign,user_id:"a2"})).status,403);
    assert.equal((await f.post("assign",{...assign,id:"m2"})).status,403);
    assert.equal((await f.post("assign",{...assign,csrf:await matterFormToken(raw,"edit","m1","initial")})).status,403);
    assert.equal((await f.post("assign",assign,{headers:{Origin:"null"}})).status,403);
    for(const role of ["associate","accounts","client"])assert.equal((await f.post("assign",assign,{principal:{...p,role}})).status,403);
    f.sql.exec("UPDATE matters SET status='closed' WHERE id='m1'");
    assert.equal((await f.post("assign",assign)).status,409);
    f.sql.exec("UPDATE matters SET status='active' WHERE id='m1'; DELETE FROM staff_access_identities WHERE user_id='a1'");
    assert.equal((await f.post("assign",assign)).status,409);
    f.sql.exec("INSERT INTO staff_access_identities VALUES('a1','https://synthetic.cloudflareaccess.com','a1-access'); DELETE FROM portal_sessions");
    assert.equal((await f.post("assign",assign)).status,409);
    assert.deepEqual(f.counts(),[0,0,0]);assert.equal(f.revision(),"initial");
  }finally{f.sql.close();}
});
test("P03D failed effective link, audit and history writes roll back",async()=>{
  const f=await fixture();try{
    const assign=await f.form("assign","a1");
    for(const [table,raise] of [["matter_assignments","RAISE(IGNORE)"],["audit_events","RAISE(ABORT,'synthetic')"],["matter_assignment_history","RAISE(ABORT,'synthetic')"],["matter_assignment_history","RAISE(IGNORE)"]]){
      f.sql.exec("CREATE TRIGGER synthetic_failure BEFORE INSERT ON "+table+" BEGIN SELECT "+raise+"; END;");
      await assert.rejects(f.post("assign",assign));assert.deepEqual(f.counts(),[0,0,0]);assert.equal(f.revision(),"initial");
      f.sql.exec("DROP TRIGGER synthetic_failure");
    }
    assert.equal((await f.post("assign",assign)).status,303);
    const rev=f.revision(),revoke=await f.form("revoke","a1");
    f.sql.exec("CREATE TRIGGER synthetic_failure BEFORE DELETE ON matter_assignments BEGIN SELECT RAISE(IGNORE); END;");
    await assert.rejects(f.post("revoke",revoke));assert.deepEqual(f.counts(),[1,1,1]);assert.equal(f.revision(),rev);
    f.sql.exec("DROP TRIGGER synthetic_failure");
    assert.equal((await f.post("revoke",revoke)).status,303);assert.deepEqual(f.counts(),[0,2,2]);
  }finally{f.sql.close();}
});
