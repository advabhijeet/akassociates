import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {staffFormToken,mutateStaff} from "../src/staff-mutations.mjs";
const origin="https://portal-staging.chambersofak.in",raw="a".repeat(43);
const p={userId:"owner",role:"owner",status:"active",email:"owner@example.test"};
const access={issuer:"https://synthetic.cloudflareaccess.com",subject:"owner-access",email:p.email};
async function fixture(){
  const sql=new DatabaseSync(":memory:");
  for(const name of ["0001_foundation.sql","0002_authentication.sql","0003_auth_rate_windows.sql","0004_client_revision.sql","0005_matter_revision.sql","0006_assignment_history.sql","0007_hearing_lifecycle.sql","0008_hearing_publication.sql","0009_staff_profiles.sql","0010_staff_onboarding.sql"])sql.exec(readFileSync(new URL("../database/migrations/"+name,import.meta.url),"utf8"));
  const user=sql.prepare("INSERT INTO users(id,issuer,subject,email,role,status) VALUES(?,'synthetic',?,?,?,?)");
  const identity=sql.prepare("INSERT INTO staff_access_identities VALUES(?,?,?)");
  for(const [id,role,status,mapped] of [["owner","owner","active",true],["other-owner","owner","active",true],["a1","associate","active",true],["a2","associate","invited",true],["unmapped","associate","invited",false],["accounts","accounts","suspended",true],["client","client","active",false]]){
    user.run(id,id,id+"@example.test",role,status);if(mapped)identity.run(id,access.issuer,id+"-access");
  }
  const hash=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw))).toString("base64url");
  const session=sql.prepare("INSERT INTO portal_sessions VALUES(?,?,?,?,?)");
  session.run(hash,p.userId,p.email,p.role,Math.floor(Date.now()/1000)+600);
  session.run("synthetic-session-a1","a1","a1@example.test","associate",Math.floor(Date.now()/1000)+600);
  sql.exec("INSERT INTO matters(id,matter_code,title) VALUES('m1','MAT-1','Synthetic matter'); INSERT INTO matter_assignments VALUES('m1','a1')");
  const db={prepare(query){return {bind(...args){return {first:async()=>sql.prepare(query).get(...args)||null,run:()=>sql.prepare(query).run(...args)}}}},async batch(writes){sql.exec("BEGIN");try{const r=writes.map(w=>({meta:{changes:Number(w.run().changes)}}));sql.exec("COMMIT");return r;}catch(e){sql.exec("ROLLBACK");throw e;}}};
  const get=id=>sql.prepare("SELECT * FROM users WHERE id=?").get(id);
  const form=async(action,id,fields)=>{const revision=get(id).staff_revision;return {id,revision,csrf:await staffFormToken(raw,action,id,revision),...fields};};
  const post=(action,fields,opts={})=>mutateStaff(db,opts.principal??p,access,raw,new Request(origin+"/office/staff/"+action,{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded",...opts.headers},body:new URLSearchParams(fields)}),origin,action);
  const sessions=id=>sql.prepare("SELECT COUNT(*) n FROM portal_sessions WHERE user_id=?").get(id).n;
  const counts=()=>["staff_profile_history","audit_events"].map(t=>sql.prepare("SELECT COUNT(*) n FROM "+t).get().n);
  return {sql,get,form,post,sessions,counts};
}
test("P03D.5 staff profile updates preserve verified identities and historical names",async()=>{
  const f=await fixture();try{
    const original=f.get("a1"),form=await f.form("edit-profile","a1",{display_name:" Advocate <Synthetic> "});
    assert.equal((await f.post("edit-profile",form)).status,303);
    assert.equal((await f.post("edit-profile",form)).status,409);
    const updated=f.get("a1");assert.equal(updated.display_name,"Advocate <Synthetic>");for(const key of ["issuer","subject","email","role","status","created_at"])assert.equal(updated[key],original[key]);
    assert.equal(f.sessions("a1"),1);
    assert.equal((await f.post("edit-profile",await f.form("edit-profile","a1",{display_name:"New name"}))).status,303);
    assert.deepEqual(f.sql.prepare("SELECT previous_name,resulting_name,target_email,actor_email FROM staff_profile_history h JOIN audit_events a ON a.id=h.audit_id ORDER BY a.rowid").all().map(r=>Object.values(r)),[[null,"Advocate <Synthetic>","a1@example.test","owner@example.test"],["Advocate <Synthetic>","New name","a1@example.test","owner@example.test"]]);
    assert.equal((await f.post("edit-profile",await f.form("edit-profile","owner",{display_name:"Synthetic Owner"}))).status,303);
    assert.equal(f.sessions("owner"),1);
    assert.deepEqual(f.counts(),[3,3]);
  }finally{f.sql.close();}
});
test("P03D.5 suspension invalidates sessions, preserves assignments and protects Owner accounts",async()=>{
  const f=await fixture();try{
    const suspend=await f.form("suspend","a1",{reason:"Synthetic leave"});
    assert.equal((await f.post("suspend",suspend)).status,303);
    assert.equal(f.get("a1").status,"suspended");assert.equal(f.sessions("a1"),0);assert.equal(f.sessions("owner"),1);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM matter_assignments WHERE user_id='a1'").get().n,1);
    assert.equal((await f.post("suspend",suspend)).status,409);
    assert.equal((await f.post("change-role",await f.form("change-role","a1",{role:"accounts",reason:"Change"}))).status,409);
    assert.equal((await f.post("activate",await f.form("activate","a1",{reason:"Return"}))).status,303);
    assert.equal(f.get("a1").status,"active");assert.equal(f.sessions("a1"),0);
    for(const id of ["owner","other-owner"])assert.equal((await f.post("suspend",await f.form("suspend",id,{reason:"No"}))).status,403);
    assert.equal((await f.post("edit-profile",await f.form("edit-profile","other-owner",{display_name:"No"}))).status,403);
    assert.equal((await f.post("activate",await f.form("activate","unmapped",{reason:"No mapping"}))).status,409);
    assert.equal((await f.post("activate",await f.form("activate","a2",{reason:"Verified mapping"}))).status,303);
    assert.equal((await f.post("change-role",await f.form("change-role","accounts",{role:"associate",reason:"Verified reassignment"}))).status,303);
    assert.equal(f.get("accounts").role,"associate");assert.equal(f.get("accounts").status,"suspended");
    assert.equal((await f.post("change-role",await f.form("change-role","accounts",{role:"owner",reason:"No"}))).status,400);
    assert.deepEqual(f.counts(),[4,4]);
  }finally{f.sql.close();}
});
test("P03D.5 staff forms deny forged identity, roles and stale session authority",async()=>{
  const f=await fixture();try{
    const form=await f.form("edit-profile","a1",{display_name:"Synthetic"});
    assert.equal((await f.post("edit-profile",{...form,id:"a2"})).status,403);
    assert.equal((await f.post("edit-profile",{...form,email:"other@example.test"})).status,400);
    assert.equal((await f.post("edit-profile",{...form,display_name:"a".repeat(161)})).status,400);
    assert.equal((await f.post("edit-profile",form,{headers:{Origin:"null"}})).status,403);
    for(const role of ["associate","accounts","client"])assert.equal((await f.post("edit-profile",form,{principal:{...p,role}})).status,403);
    assert.equal((await f.post("edit-profile",await f.form("edit-profile","client",{display_name:"No"}))).status,409);
    f.sql.exec("DELETE FROM portal_sessions WHERE user_id='owner'");
    assert.equal((await f.post("edit-profile",form)).status,409);
    assert.deepEqual(f.counts(),[0,0]);
  }finally{f.sql.close();}
});
test("P03D.5 failed audit history or session deletion rolls back suspension",async()=>{
  const f=await fixture();try{
    const original=f.get("a1"),form=await f.form("suspend","a1",{reason:"Synthetic suspension"});
    for(const [table,operation,raise] of [["audit_events","INSERT","RAISE(ABORT,'synthetic')"],["staff_profile_history","INSERT","RAISE(IGNORE)"],["portal_sessions","DELETE","RAISE(IGNORE)"]]){
      f.sql.exec("CREATE TRIGGER failure BEFORE "+operation+" ON "+table+" BEGIN SELECT "+raise+"; END;");
      await assert.rejects(f.post("suspend",form));assert.deepEqual(f.get("a1"),original);assert.equal(f.sessions("a1"),1);assert.deepEqual(f.counts(),[0,0]);
      f.sql.exec("DROP TRIGGER failure");
    }
    assert.equal((await f.post("suspend",form)).status,303);assert.equal(f.sessions("a1"),0);assert.deepEqual(f.counts(),[1,1]);
  }finally{f.sql.close();}
});
