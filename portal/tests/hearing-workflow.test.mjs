import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
import {workflowFormToken,mutateHearingWorkflow} from "../src/hearing-workflow.mjs";
const origin="https://portal-staging.chambersofak.in",issuer="https://synthetic.cloudflareaccess.com";
const actor=(id,role)=>({userId:id,role,status:"active",email:id+"@example.test"});
const owner=actor("owner","owner"),associate=actor("a1","associate");
const raw=p=>(p.role==="owner"?"a":"b").repeat(43);
const access=p=>({issuer,subject:p.userId+"-access",email:p.email});
const details={hearing_date:"2024-03-01",purpose:"Synthetic arguments",hearing_time:"10:30",courtroom:"Court 4",bench:"Synthetic bench",listing_type:"Final hearing",shared_notes:"Shared preparation"};
async function fixture(){
  const sql=new DatabaseSync(":memory:"),dir=new URL("../database/migrations/",import.meta.url);
  for(const file of readdirSync(dir).filter(n=>/^\d+_.*\.sql$/.test(n)).sort())sql.exec(readFileSync(new URL(file,dir),"utf8"));
  for(const p of [owner,associate]){
    sql.prepare("INSERT INTO users(id,issuer,subject,email,role,status,display_name) VALUES(?,'synthetic',?,?,?,?,?)").run(p.userId,p.userId,p.email,p.role,p.status,p.userId+" name");
    sql.prepare("INSERT INTO staff_access_identities VALUES(?,?,?)").run(p.userId,issuer,access(p).subject);
    const hash=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw(p)))).toString("base64url");
    sql.prepare("INSERT INTO portal_sessions VALUES(?,?,?,?,?)").run(hash,p.userId,p.email,p.role,Math.floor(Date.now()/1000)+600);
  }
  sql.exec("INSERT INTO matters(id,matter_code,title) VALUES('m1','MAT-1','Assigned'),('m2','MAT-2','Unassigned'); INSERT INTO matter_assignments VALUES('m1','a1'); INSERT INTO hearings(id,matter_id,hearing_date,internal_notes) VALUES('legacy','m1','2024-01-01','Existing Owner secret')");
  const db={prepare(query){return {bind(...args){return {first:async()=>sql.prepare(query).get(...args)||null,run:()=>sql.prepare(query).run(...args)}}}},async batch(writes){sql.exec("BEGIN");try{const r=writes.map(w=>({meta:{changes:Number(w.run().changes)}}));sql.exec("COMMIT");return r;}catch(e){sql.exec("ROLLBACK");throw e;}}};
  const get=id=>sql.prepare("SELECT * FROM hearings WHERE id=?").get(id);
  const form=async(p,action,id,fields)=>{const revision=action==="schedule"?sql.prepare("SELECT revision FROM matters WHERE id=?").get(id).revision:get(id).revision;return {id,revision,csrf:await workflowFormToken(raw(p),action,id,revision),...fields};};
  const post=(p,action,fields,headers={})=>mutateHearingWorkflow(db,p,access(p),raw(p),new Request(origin+"/office/hearings/workflow/"+action,{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded",...headers},body:new URLSearchParams(fields)}),origin,action);
  const count=()=>sql.prepare("SELECT COUNT(*) n FROM hearing_revision_history").get().n;
  return {sql,get,form,post,count};
}
test("P03D.7 assigned associate workflow preserves Owner notes and records complete revision history",async()=>{
  const f=await fixture();try{
    assert.equal(f.get("legacy").shared_notes,null);
    const revise=await f.form(associate,"revise","legacy",{...details,shared_notes:"Advocate shared note"});
    assert.equal((await f.post(associate,"revise",{...revise,internal_notes:"Forbidden"})).status,400);
    assert.equal((await f.post(associate,"revise",revise)).status,303);
    assert.equal((await f.post(associate,"revise",revise)).status,409);
    assert.equal(f.get("legacy").internal_notes,"Existing Owner secret");
    assert.equal(f.get("legacy").shared_notes,"Advocate shared note");
    assert.equal(f.get("legacy").hearing_time,"10:30");
    const history=f.sql.prepare("SELECT * FROM hearing_revision_history").get();
    assert.equal(JSON.parse(history.previous_snapshot).shared_notes,null);
    assert.equal(JSON.parse(history.resulting_snapshot).shared_notes,"Advocate shared note");
    assert.equal(JSON.parse(history.resulting_snapshot).internal_notes,"Existing Owner secret");
    assert.equal(history.actor_email,associate.email);
    const adjourn=await f.form(associate,"adjourn","legacy",{shared_notes:"Court was not available",outcome:"Adjourned"});
    assert.equal((await f.post(associate,"adjourn",adjourn)).status,303);
    assert.equal(f.get("legacy").status,"completed");
    assert.equal(f.get("legacy").disposition,"adjourned");
    const correction={...details,outcome:"Corrected order",cancellation_reason:"",reason:"Order sheet verified"};
    assert.equal((await f.post(associate,"correct",await f.form(associate,"correct","legacy",correction))).status,403);
    assert.equal((await f.post(owner,"correct",await f.form(owner,"correct","legacy",{...correction,internal_notes:"Owner correction"}))).status,303);
    assert.equal(f.get("legacy").disposition,"adjourned");
    assert.equal(f.get("legacy").internal_notes,"Owner correction");
    assert.equal(f.count(),3);
  }finally{f.sql.close();}
});
test("P03D.7 workflow rejects unassigned, revoked, closed records and malformed forms; invalidates legacy publication",async()=>{
  const f=await fixture();try{
    const unassigned=await f.form(associate,"schedule","m2",details);
    assert.equal((await f.post(associate,"schedule",unassigned)).status,409);
    const form=await f.form(associate,"schedule","m1",details);
    assert.equal((await f.post(associate,"schedule",{...form,hearing_time:"24:00"})).status,400);
    assert.equal((await f.post(associate,"schedule",{...form,shared_notes:"x".repeat(6001)})).status,400);
    assert.equal((await f.post(associate,"schedule",{...form,client_summary:"Forbidden"})).status,400);
    assert.equal((await f.post(associate,"schedule",form,{Origin:"null"})).status,403);
    f.sql.exec("DELETE FROM matter_assignments WHERE user_id='a1'");
    assert.equal((await f.post(associate,"schedule",form)).status,409);
    f.sql.exec("INSERT INTO matter_assignments VALUES('m1','a1'); UPDATE matters SET status='closed' WHERE id='m1'");
    assert.equal((await f.post(associate,"schedule",form)).status,409);
    f.sql.exec("UPDATE matters SET status='active' WHERE id='m1'");
    const r=await f.post(associate,"schedule",form);assert.equal(r.status,303);
    f.sql.prepare("UPDATE hearings SET client_summary='Approved',published_at=CURRENT_TIMESTAMP,published_by='owner' WHERE id=?").run(r.id);
    const edit=await f.form(associate,"revise",r.id,details);
    assert.equal((await f.post(associate,"revise",edit)).status,303);
    assert.equal(f.get(r.id).published_at,null);assert.equal(f.get(r.id).published_by,null);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM hearing_publication_withdrawals WHERE hearing_id=? AND publication_id IS NULL").get(r.id).n,1);
    assert.equal(f.count(),2);
  }finally{f.sql.close();}
});
test("P03D.7 full history and audit rollback; larger bounded multilingual notes",async()=>{
  const f=await fixture();try{
    const text="अ".repeat(3000);
    const form=await f.form(owner,"schedule","m1",{...details,shared_notes:text,internal_notes:"Confidential"});
    f.sql.exec("CREATE TRIGGER fail_workflow BEFORE INSERT ON hearing_revision_history BEGIN SELECT RAISE(IGNORE); END");
    await assert.rejects(f.post(owner,"schedule",form));assert.equal(f.count(),0);assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM hearings").get().n,1);assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM audit_events").get().n,0);
    f.sql.exec("DROP TRIGGER fail_workflow");
    f.sql.exec("CREATE TRIGGER fail_workflow BEFORE INSERT ON hearing_history BEGIN SELECT RAISE(IGNORE); END");
    await assert.rejects(f.post(owner,"schedule",form));
    assert.equal(f.count(),0);assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM hearings").get().n,1);assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM audit_events").get().n,0);
    f.sql.exec("DROP TRIGGER fail_workflow");
    const r=await f.post(owner,"schedule",form);assert.equal(r.status,303);assert.equal(f.get(r.id).shared_notes,text);
    const cancel=await f.form(associate,"cancel",r.id,{cancellation_reason:"Cancelled by court"});
    assert.equal((await f.post(associate,"cancel",cancel)).status,303);
    assert.equal(f.get(r.id).internal_notes,"Confidential");
    assert.equal(f.get(r.id).status,"cancelled");assert.equal(f.count(),2);
  }finally{f.sql.close();}
});
