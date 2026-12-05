import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {hearingFormToken,mutateHearing,todayIST,validHearingDate} from "../src/hearing-mutations.mjs";
import {matterFormToken} from "../src/matter-mutations.mjs";
const origin="https://portal-staging.chambersofak.in";
const p={userId:"owner",role:"owner",status:"active",email:"owner@example.test"};
const access={issuer:"https://synthetic.cloudflareaccess.com",subject:"owner-access",email:p.email};
const raw="a".repeat(43);
const details={hearing_date:"2024-02-29",purpose:"Synthetic admission",internal_notes:"Private <note>\r\nSecond line"};
async function fixture(){
  const sql=new DatabaseSync(":memory:");
  for(const name of ["0001_foundation.sql","0002_authentication.sql","0003_auth_rate_windows.sql","0004_client_revision.sql","0005_matter_revision.sql","0006_assignment_history.sql","0007_hearing_lifecycle.sql"])sql.exec(readFileSync(new URL("../database/migrations/"+name,import.meta.url),"utf8"));
  sql.exec("INSERT INTO users(id,issuer,subject,email,role,status) VALUES('owner','synthetic','owner','owner@example.test','owner','active'); INSERT INTO staff_access_identities VALUES('owner','https://synthetic.cloudflareaccess.com','owner-access'); INSERT INTO matters(id,matter_code,title,stage) VALUES('m1','MAT-1','Synthetic','Admission'),('m2','MAT-2','Other','Evidence')");
  const hash=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw))).toString("base64url");
  sql.prepare("INSERT INTO portal_sessions VALUES(?,?,?,?,?)").run(hash,p.userId,p.email,p.role,Math.floor(Date.now()/1000)+600);
  const db={prepare(query){return {bind(...args){return {first:async()=>sql.prepare(query).get(...args)||null,run:()=>sql.prepare(query).run(...args)}}}},async batch(writes){sql.exec("BEGIN");try{const r=writes.map(w=>({meta:{changes:Number(w.run().changes)}}));sql.exec("COMMIT");return r;}catch(e){sql.exec("ROLLBACK");throw e;}}};
  const get=id=>sql.prepare("SELECT * FROM hearings WHERE id=?").get(id);
  const form=async(action,id,fields={})=>{const revision=action==="create"?sql.prepare("SELECT revision FROM matters WHERE id=?").get(id).revision:get(id).revision;return {id,revision,csrf:await hearingFormToken(raw,action,id,revision),...fields};};
  const post=(action,fields,opts={})=>mutateHearing(db,opts.principal??p,opts.access??access,raw,new Request(origin+"/office/hearings/"+action,{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded",...opts.headers},body:new URLSearchParams(fields)}),origin,action);
  const counts=()=>["hearings","hearing_history","audit_events"].map(t=>sql.prepare("SELECT COUNT(*) n FROM "+t).get().n);
  return {sql,get,form,post,counts};
}
test("P03D hearing civil dates validate leap years and IST midnight",()=>{
  for(const date of ["2024-02-29","2000-02-29","1900-01-01","2099-12-31"])assert.equal(validHearingDate(date),true,date);
  for(const date of ["2025-02-29","1900-02-29","2026-04-31","2026-00-01","2026-12-00","2026-1-01","2100-01-01","1899-12-31","2026-12-01T00:00:00Z"])assert.equal(validHearingDate(date),false,date);
  assert.equal(todayIST(new Date("2026-12-04T18:29:59Z")),"2026-12-04");
  assert.equal(todayIST(new Date("2026-12-04T18:30:00Z")),"2026-12-05");
});
test("P03D hearing rescheduling, completion and cancellation retain history without publication",async()=>{
  const f=await fixture();try{
    const create=await f.form("create","m1",details);
    const r=await f.post("create",create);assert.equal(r.status,303);assert.equal(r.matterId,"m1");
    assert.equal((await f.post("create",create)).status,409);
    const original=f.get(r.id);assert.equal(original.status,"scheduled");assert.equal(original.internal_notes,"Private <note>\nSecond line");
    const edit=await f.form("edit",r.id,{...details,hearing_date:"2024-03-01"});
    const stale=await f.form("edit",r.id,details);
    assert.equal((await f.post("edit",edit)).status,303);assert.equal((await f.post("edit",stale)).status,409);
    assert.equal((await f.post("complete",await f.form("complete",r.id,{internal_notes:"Synthetic outcome"}))).status,303);
    const done=f.get(r.id);assert.equal(done.status,"completed");assert.equal(done.hearing_date,"2024-03-01");assert.equal(done.internal_notes,"Synthetic outcome");assert.equal(done.purpose,original.purpose);
    assert.equal((await f.post("edit",await f.form("edit",r.id,details))).status,409);
    const second=await f.post("create",await f.form("create","m1",{...details,hearing_date:"2099-12-31"}));
    assert.equal(second.status,303);
    assert.equal((await f.post("complete",await f.form("complete",second.id,{internal_notes:"too early"}))).status,409);
    assert.equal((await f.post("cancel",await f.form("cancel",second.id,{cancellation_reason:"Synthetic cancellation"}))).status,303);
    assert.equal(f.get(second.id).cancellation_reason,"Synthetic cancellation");
    assert.equal(f.get(second.id).internal_notes,original.internal_notes);
    assert.equal(f.get(second.id).status,"cancelled");
    for(const id of [r.id,second.id]){const h=f.get(id);assert.equal(h.client_summary,null);assert.equal(h.published_at,null);assert.equal(h.published_by,null);}
    assert.equal(f.sql.prepare("SELECT stage FROM matters WHERE id='m1'").get().stage,"Admission");
    assert.deepEqual(f.counts(),[2,5,5]);
    const history=f.sql.prepare("SELECT a.action,h.previous_date,h.previous_status,h.resulting_date,h.resulting_status FROM hearing_history h JOIN audit_events a ON a.id=h.audit_id WHERE h.hearing_id=? ORDER BY a.rowid").all(r.id).map(x=>Object.values(x));
    assert.deepEqual(history,[["hearing.create",null,null,"2024-02-29","scheduled"],["hearing.reschedule","2024-02-29","scheduled","2024-03-01","scheduled"],["hearing.complete","2024-03-01","scheduled","2024-03-01","completed"]]);
  }finally{f.sql.close();}
});
test("P03D hearing forms reject invalid inputs, unauthorized roles and published records",async()=>{
  const f=await fixture();try{
    const create=await f.form("create","m1",details);
    for(const extra of [{hearing_date:"2026-02-30"},{purpose:"a".repeat(201)},{internal_notes:"x".repeat(2001)},{internal_notes:"a\u0000b"},{client_summary:"unapproved"},{status:"completed"}])assert.equal((await f.post("create",{...create,...extra})).status,400);
    assert.equal((await f.post("create",{...create,id:"m2"})).status,403);
    assert.equal((await f.post("create",{...create,csrf:await matterFormToken(raw,"edit","m1","initial")})).status,403);
    assert.equal((await f.post("create",create,{headers:{Origin:"null"}})).status,403);
    for(const role of ["associate","accounts","client"])assert.equal((await f.post("create",create,{principal:{...p,role}})).status,403);
    f.sql.exec("UPDATE matters SET status='closed' WHERE id='m1'");
    assert.equal((await f.post("create",create)).status,409);
    f.sql.exec("UPDATE matters SET status='active' WHERE id='m1'");
    const r=await f.post("create",create);assert.equal(r.status,303);
    const edit=await f.form("edit",r.id,details);
    f.sql.exec("UPDATE matters SET status='archived' WHERE id='m1'");
    assert.equal((await f.post("edit",edit)).status,409);
    f.sql.exec("UPDATE matters SET status='active' WHERE id='m1'");
    f.sql.prepare("UPDATE hearings SET client_summary='Approved synthetic',published_at=CURRENT_TIMESTAMP,published_by='owner' WHERE id=?").run(r.id);
    assert.equal((await f.post("edit",edit)).status,409);
    assert.equal((await f.post("cancel",await f.form("cancel",r.id,{cancellation_reason:"Not allowed"}))).status,409);
    assert.equal(f.get(r.id).client_summary,"Approved synthetic");
    f.sql.exec("DELETE FROM portal_sessions");
    assert.equal((await f.post("create",await f.form("create","m2",details))).status,409);
    assert.deepEqual(f.counts(),[1,1,1]);
  }finally{f.sql.close();}
});
test("P03D hearing write and history failures roll back and preserve old state",async()=>{
  const f=await fixture();try{
    const create=await f.form("create","m1",details);
    for(const [table,raise] of [["audit_events","RAISE(ABORT,'synthetic')"],["hearing_history","RAISE(ABORT,'synthetic')"],["hearing_history","RAISE(IGNORE)"]]){
      f.sql.exec("CREATE TRIGGER synthetic_failure BEFORE INSERT ON "+table+" BEGIN SELECT "+raise+"; END;");
      await assert.rejects(f.post("create",create));assert.deepEqual(f.counts(),[0,0,0]);
      f.sql.exec("DROP TRIGGER synthetic_failure");
    }
    const r=await f.post("create",create);assert.equal(r.status,303);
    const before=f.get(r.id),edit=await f.form("edit",r.id,{...details,hearing_date:"2024-03-01"});
    f.sql.exec("CREATE TRIGGER synthetic_failure BEFORE INSERT ON hearing_history BEGIN SELECT RAISE(IGNORE); END;");
    await assert.rejects(f.post("edit",edit));assert.deepEqual(f.get(r.id),before);assert.deepEqual(f.counts(),[1,1,1]);
    f.sql.exec("DROP TRIGGER synthetic_failure");
    assert.equal((await f.post("edit",edit)).status,303);
    assert.equal((await f.post("cancel",await f.form("cancel",r.id,{cancellation_reason:" "}))).status,400);
    assert.deepEqual(f.counts(),[1,2,2]);
  }finally{f.sql.close();}
});
