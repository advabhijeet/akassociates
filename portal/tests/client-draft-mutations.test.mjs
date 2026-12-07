import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
import {draftFormToken,draftRevision,mutateDraft} from "../src/client-draft-mutations.mjs";
import {approvalFormToken,approveDraft} from "../src/draft-approval.mjs";
import {clientHearingData} from "../src/client-hearings.mjs";
import {workflowFormToken,mutateHearingWorkflow} from "../src/hearing-workflow.mjs";
const origin="https://portal-staging.chambersofak.in",issuer="https://synthetic.cloudflareaccess.com";
const actor=(id,role)=>({userId:id,role,status:"active",email:id+"@example.test"});
const owner=actor("owner","owner"),associate=actor("a1","associate");
const raw=p=>(p.role==="owner"?"a":"b").repeat(43);
const access=p=>({issuer,subject:p.userId+"-access",email:p.email});
const details={summary:"Client-safe <summary>",case_title:"Approved case label",case_number:"CASE/123",forum:"Patna High Court"};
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
  const db={prepare(query){return {bind(...args){return {first:async()=>sql.prepare(query).get(...args)||null,all:async()=>({results:sql.prepare(query).all(...args)}),run:()=>sql.prepare(query).run(...args)}}}},async batch(writes){sql.exec("BEGIN");try{const r=writes.map(w=>({meta:{changes:Number(w.run().changes)}}));sql.exec("COMMIT");return r;}catch(e){sql.exec("ROLLBACK");throw e;}}};
  sql.exec("INSERT INTO users(id,issuer,subject,email,role,status) VALUES('client','synthetic','client','client@example.test','client','active'); INSERT INTO clients(id,client_code,display_name,client_type) VALUES('c1','C1','Synthetic client','individual'); INSERT INTO client_memberships(client_id,user_id) VALUES('c1','client'); INSERT INTO matter_clients VALUES('m1','c1'); INSERT INTO hearings(id,matter_id,hearing_date,internal_notes) VALUES('other','m2','2024-01-01','Other secret')");
  const form=async(p,id,fields=details)=>{const row=sql.prepare("SELECT h.revision hr,m.revision mr,d.version_id dr FROM hearings h JOIN matters m ON m.id=h.matter_id LEFT JOIN hearing_client_drafts d ON d.hearing_id=h.id WHERE h.id=?").get(id);const revision=draftRevision(row.hr,row.mr,row.dr);return {id,revision,csrf:await draftFormToken(raw(p),"save-draft",id,revision),...fields};};
  const post=(p,fields,headers={})=>mutateDraft(db,p,access(p),raw(p),new Request(origin+"/office/hearings/save-draft",{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded",...headers},body:new URLSearchParams(fields)}),origin);
  const counts=()=>["hearing_client_drafts","hearing_client_draft_versions","audit_events"].map(t=>sql.prepare("SELECT COUNT(*) n FROM "+t).get().n);
  const approval=async(p,id)=>{const row=sql.prepare("SELECT h.revision hr,m.revision mr,d.version_id dr FROM hearings h JOIN matters m ON m.id=h.matter_id LEFT JOIN hearing_client_drafts d ON d.hearing_id=h.id WHERE h.id=?").get(id);const revision=draftRevision(row.hr,row.mr,row.dr);return {id,revision,csrf:await approvalFormToken(raw(p),"approve-draft",id,revision),approve:"yes"};};
  const publish=(p,fields,clients=["c1"])=>{const body=new URLSearchParams(fields);for(const id of clients)body.append("client_id",id);return approveDraft(db,p,access(p),raw(p),new Request(origin+"/office/hearings/approve-draft",{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body}),origin);};
  const read=()=>clientHearingData(db,actor("client","client"),new URL(origin+"/api/client/hearings"));
  const reviseForm=async(p,action,id,fields)=>{const revision=sql.prepare("SELECT revision FROM hearings WHERE id=?").get(id).revision;return {id,revision,csrf:await workflowFormToken(raw(p),action,id,revision),...fields};};
  const revise=(p,action,fields)=>mutateHearingWorkflow(db,p,access(p),raw(p),new Request(origin+"/office/hearings/workflow/"+action,{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(fields)}),origin,action);
  return {sql,form,post,counts,approval,publish,read,reviseForm,revise};
}
test("P03D.8 draft versions retain explicit context, actor and separate approval boundary",async()=>{
  const f=await fixture();try{
    const first=await f.form(associate,"legacy"),before=f.sql.prepare("SELECT * FROM hearings WHERE id='legacy'").get();
    assert.equal((await f.post(associate,first)).status,303);
    assert.equal((await f.post(associate,first)).status,409);
    const current=f.sql.prepare("SELECT v.* FROM hearing_client_drafts d JOIN hearing_client_draft_versions v ON v.audit_id=d.version_id").get();
    assert.equal(current.summary,details.summary);assert.equal(current.case_title,details.case_title);assert.equal(current.actor_email,associate.email);
    assert.deepEqual(f.sql.prepare("SELECT * FROM hearings WHERE id='legacy'").get(),before);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM hearing_publications").get().n,0);
    const ownerReview=await f.form(owner,"legacy",{...details,summary:"Owner revised draft"});
    const stale=await f.form(associate,"legacy");
    assert.equal((await f.post(owner,ownerReview)).status,303);
    assert.equal((await f.post(associate,stale)).status,409);
    assert.equal(f.sql.prepare("SELECT summary FROM hearing_client_draft_versions WHERE audit_id=?").get(current.audit_id).summary,details.summary);
    assert.deepEqual(f.counts(),[1,2,2]);
  }finally{f.sql.close();}
});
test("P03D.8 drafts reject stale matter/hearing revisions, unrelated access and publication fields",async()=>{
  const f=await fixture();try{
    const form=await f.form(associate,"legacy");
    assert.equal((await f.post(associate,{...form,approve:"yes"})).status,400);
    assert.equal((await f.post(associate,{...form,client_id:"c1"})).status,400);
    assert.equal((await f.post(associate,{...form,internal_notes:"Forbidden"})).status,400);
    assert.equal((await f.post(associate,{...form,case_title:" "})).status,400);
    assert.equal((await f.post(associate,form,{Origin:"null"})).status,403);
    assert.equal((await f.post(associate,await f.form(associate,"other"))).status,409);
    f.sql.exec("UPDATE matters SET revision='00000000-0000-4000-8000-000000000001' WHERE id='m1'");
    assert.equal((await f.post(associate,form)).status,409);
    const fresh=await f.form(associate,"legacy");
    f.sql.exec("UPDATE hearings SET revision='00000000-0000-4000-8000-000000000002' WHERE id='legacy'");
    assert.equal((await f.post(associate,fresh)).status,409);
    const latest=await f.form(associate,"legacy");
    f.sql.exec("DELETE FROM matter_assignments WHERE user_id='a1'");
    assert.equal((await f.post(associate,latest)).status,409);
    f.sql.exec("INSERT INTO matter_assignments VALUES('m1','a1'); UPDATE matters SET status='closed' WHERE id='m1'");
    assert.equal((await f.post(associate,latest)).status,409);
    assert.deepEqual(f.counts(),[0,0,0]);
  }finally{f.sql.close();}
});
test("P03D.8 draft versions and pointer roll back on silently ignored writes",async()=>{
  const f=await fixture();try{
    const form=await f.form(owner,"legacy");
    for(const table of ["hearing_client_draft_versions","hearing_client_drafts"]){
      f.sql.exec("CREATE TRIGGER draft_fail BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(IGNORE); END");
      await assert.rejects(f.post(owner,form));assert.deepEqual(f.counts(),[0,0,0]);
      f.sql.exec("DROP TRIGGER draft_fail");
    }
    assert.equal((await f.post(owner,form)).status,303);
    const old=f.sql.prepare("SELECT * FROM hearing_client_drafts").get(),next=await f.form(owner,"legacy",{...details,summary:"A".repeat(4000)});
    f.sql.exec("CREATE TRIGGER draft_fail BEFORE UPDATE ON hearing_client_drafts BEGIN SELECT RAISE(IGNORE); END");
    await assert.rejects(f.post(owner,next));assert.deepEqual(f.counts(),[1,1,1]);assert.deepEqual(f.sql.prepare("SELECT * FROM hearing_client_drafts").get(),old);
    f.sql.exec("DROP TRIGGER draft_fail");
    assert.equal((await f.post(owner,next)).status,303);assert.deepEqual(f.counts(),[1,2,2]);
  }finally{f.sql.close();}
});

test("P03D.8 approval uses exact current draft and immutable approved case context",async()=>{
  const f=await fixture();try{
    assert.equal((await f.post(associate,await f.form(associate,"legacy"))).status,303);
    const old=await f.approval(owner,"legacy");
    assert.equal((await f.publish(associate,await f.approval(associate,"legacy"))).status,403);
    assert.deepEqual((await f.read()).body.hearings,[]);
    assert.equal((await f.post(associate,await f.form(associate,"legacy",{...details,summary:"Latest approved text"}))).status,303);
    assert.equal((await f.publish(owner,old)).status,409);
    const stale=await f.approval(owner,"legacy");
    f.sql.exec("UPDATE matters SET revision='00000000-0000-4000-8000-000000000001' WHERE id='m1'");
    assert.equal((await f.publish(owner,stale)).status,409);
    assert.equal((await f.post(associate,await f.form(associate,"legacy",{...details,summary:"Reviewed text"}))).status,303);
    const current=await f.approval(owner,"legacy");
    assert.equal((await f.publish(owner,{...current,summary:"tamper"})).status,400);
    assert.equal((await f.publish(owner,current,["missing"])).status,409);
    assert.equal((await f.publish(owner,current,["c1","c1"])).status,400);
    assert.equal((await f.publish(owner,current)).status,303);
    assert.equal((await f.publish(owner,current)).status,409);
    const published=(await f.read()).body.hearings[0];assert.equal(published.summary,"Reviewed text");assert.equal(published.case_title,details.case_title);assert.equal(published.case_number,details.case_number);assert.equal(published.forum,details.forum);
    assert.doesNotMatch(JSON.stringify(published),/Existing Owner secret|actor_email|draft_version_id/);
    assert.equal((await f.post(associate,await f.form(associate,"legacy",{...details,summary:"Unapproved later draft"}))).status,303);
    assert.equal((await f.read()).body.hearings[0].summary,"Reviewed text");
  }finally{f.sql.close();}
});
test("P03D.8 approval rolls back flags, snapshot, audience and audit on failed writes",async()=>{
  const f=await fixture();try{
    assert.equal((await f.post(owner,await f.form(owner,"legacy"))).status,303);
    const form=await f.approval(owner,"legacy"),before=f.sql.prepare("SELECT * FROM hearings WHERE id='legacy'").get();
    for(const table of ["hearing_publications","hearing_publication_clients"]){
      f.sql.exec("CREATE TRIGGER approval_fail BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(IGNORE); END");
      await assert.rejects(f.publish(owner,form));assert.deepEqual(f.sql.prepare("SELECT * FROM hearings WHERE id='legacy'").get(),before);assert.deepEqual(f.counts(),[1,1,1]);assert.deepEqual((await f.read()).body.hearings,[]);
      f.sql.exec("DROP TRIGGER approval_fail");
    }
    assert.equal((await f.publish(owner,form)).status,303);assert.deepEqual(f.counts(),[1,1,2]);
  }finally{f.sql.close();}
});

test("P03D.8 hearing changes invalidate approved updates atomically and require fresh approval",async()=>{
  const f=await fixture();try{
    assert.equal((await f.post(associate,await f.form(associate,"legacy"))).status,303);
    assert.equal((await f.publish(owner,await f.approval(owner,"legacy"))).status,303);
    const before=f.sql.prepare("SELECT * FROM hearings WHERE id='legacy'").get(),publishedVersion=before.revision;
    const pending=await f.form(associate,"legacy",{...details,summary:"Pending revised draft"});
    assert.equal((await f.post(associate,pending)).status,303);
    const oldApproval=await f.approval(owner,"legacy");
    const edit=await f.reviseForm(associate,"revise","legacy",{hearing_date:"2024-03-02",purpose:"Revised hearing",hearing_time:"11:00",courtroom:"Court 2",bench:"",listing_type:"Arguments",shared_notes:"Private shared note"});
    f.sql.exec("DELETE FROM matter_assignments WHERE user_id='a1'");
    assert.equal((await f.revise(associate,"revise",edit)).status,409);assert.equal((await f.read()).body.hearings.length,1);
    f.sql.exec("INSERT INTO matter_assignments VALUES('m1','a1')");
    const counts=f.counts();
    for(const table of ["hearing_publication_withdrawals","hearing_revision_history"]){
      f.sql.exec("CREATE TRIGGER invalidation_fail BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(IGNORE); END");
      await assert.rejects(f.revise(associate,"revise",edit));assert.deepEqual(f.sql.prepare("SELECT * FROM hearings WHERE id='legacy'").get(),before);assert.deepEqual(f.counts(),counts);assert.equal((await f.read()).body.hearings.length,1);
      f.sql.exec("DROP TRIGGER invalidation_fail");
    }
    assert.equal((await f.revise(associate,"revise",edit)).status,303);
    assert.equal((await f.revise(associate,"revise",edit)).status,409);
    assert.deepEqual((await f.read()).body.hearings,[]);
    assert.equal((await f.publish(owner,oldApproval)).status,409);
    assert.equal((await f.publish(owner,await f.approval(owner,"legacy"))).status,409);
    const withdrawn=f.sql.prepare("SELECT w.publication_id,a.action,a.actor_id FROM hearing_publication_withdrawals w JOIN audit_events a ON a.id=w.audit_id").get();
    assert.equal(withdrawn.publication_id,publishedVersion);assert.equal(withdrawn.action,"hearing.invalidate-publication");assert.equal(withdrawn.actor_id,"a1");
    assert.equal(f.sql.prepare("SELECT summary FROM hearing_publications WHERE audit_id=?").get(publishedVersion).summary,details.summary);
    assert.equal((await f.post(associate,await f.form(associate,"legacy",{...details,summary:"Fresh reviewed summary"}))).status,303);
    assert.equal((await f.publish(owner,await f.approval(owner,"legacy"))).status,303);
    const next=(await f.read()).body.hearings[0];assert.equal(next.summary,"Fresh reviewed summary");assert.equal(next.hearing_date,"2024-03-02");assert.equal(next.hearing_time,"11:00");
    assert.doesNotMatch(JSON.stringify(next),/Private shared note|Existing Owner secret/);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM hearing_publications").get().n,2);
  }finally{f.sql.close();}
});
test("P03D.8 client history retains closed approved updates but hides archived and revoked access",async()=>{
  const f=await fixture();try{
    assert.equal((await f.post(owner,await f.form(owner,"legacy"))).status,303);
    assert.equal((await f.publish(owner,await f.approval(owner,"legacy"))).status,303);
    f.sql.exec("UPDATE matters SET status='closed' WHERE id='m1'");
    assert.equal((await f.read()).body.hearings.length,1);
    f.sql.exec("UPDATE matters SET status='archived' WHERE id='m1'");
    assert.deepEqual((await f.read()).body.hearings,[]);
    f.sql.exec("UPDATE matters SET status='closed' WHERE id='m1'");
    assert.equal((await f.read()).body.hearings.length,1);
    f.sql.exec("UPDATE client_memberships SET status='revoked' WHERE user_id='client'");
    assert.deepEqual((await f.read()).body.hearings,[]);
    f.sql.exec("UPDATE client_memberships SET status='active' WHERE user_id='client'; UPDATE clients SET status='archived' WHERE id='c1'");
    assert.deepEqual((await f.read()).body.hearings,[]);
  }finally{f.sql.close();}
});
