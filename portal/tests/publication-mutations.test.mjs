import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {publicationFormToken,mutatePublication} from "../src/publication-mutations.mjs";
import {legacyClientHearingData as clientHearingData} from "../src/client-hearings.mjs";
import {hearingFormToken,mutateHearing} from "../src/hearing-mutations.mjs";
const origin="https://portal-staging.chambersofak.in";
const owner={userId:"owner",role:"owner",status:"active",email:"owner@example.test"};
const access={issuer:"https://synthetic.cloudflareaccess.com",subject:"owner-access",email:owner.email};
const raw="a".repeat(43);
const principal=id=>({userId:id,role:"client",status:"active",email:id+"@example.test"});
async function fixture(){
  const sql=new DatabaseSync(":memory:");
  for(const name of ["0001_foundation.sql","0002_authentication.sql","0003_auth_rate_windows.sql","0004_client_revision.sql","0005_matter_revision.sql","0006_assignment_history.sql","0007_hearing_lifecycle.sql","0008_hearing_publication.sql"])sql.exec(readFileSync(new URL("../database/migrations/"+name,import.meta.url),"utf8"));
  sql.exec("INSERT INTO users(id,issuer,subject,email,role,status) VALUES('owner','synthetic','owner','owner@example.test','owner','active'),('u1','synthetic','u1','u1@example.test','client','active'),('u2','synthetic','u2','u2@example.test','client','active'),('u3','synthetic','u3','u3@example.test','client','active'); INSERT INTO staff_access_identities VALUES('owner','https://synthetic.cloudflareaccess.com','owner-access'); INSERT INTO clients(id,client_code,display_name,client_type) VALUES('c1','C1','Client one','individual'),('c2','C2','Client two','company'),('c3','C3','Unrelated','individual'); INSERT INTO client_memberships(client_id,user_id) VALUES('c1','u1'),('c2','u2'),('c3','u3'); INSERT INTO matters(id,matter_code,title) VALUES('m1','MAT-1','Private matter title'),('m2','MAT-2','Other matter'); INSERT INTO matter_clients VALUES('m1','c1'),('m1','c2'),('m2','c3'); INSERT INTO hearings(id,matter_id,hearing_date,purpose,internal_notes) VALUES('h1','m1','2026-12-05','PRIVATE PURPOSE','PRIVATE NOTE'),('h2','m2','2026-12-06','OTHER PURPOSE','OTHER NOTE');");
  const hash=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw))).toString("base64url");
  sql.prepare("INSERT INTO portal_sessions VALUES(?,?,?,?,?)").run(hash,owner.userId,owner.email,owner.role,Math.floor(Date.now()/1000)+600);
  const db={prepare(query){return {bind(...args){return {first:async()=>sql.prepare(query).get(...args)||null,all:async()=>({results:sql.prepare(query).all(...args)}),run:()=>sql.prepare(query).run(...args)}}}},async batch(writes){sql.exec("BEGIN");try{const r=writes.map(w=>({meta:{changes:Number(w.run().changes)}}));sql.exec("COMMIT");return r;}catch(e){sql.exec("ROLLBACK");throw e;}}};
  const get=id=>sql.prepare("SELECT * FROM hearings WHERE id=?").get(id);
  const form=async(action,id="h1",fields={})=>{const revision=get(id).revision;return {id,revision,csrf:await publicationFormToken(raw,action,id,revision),...fields};};
  const post=(action,fields,clients=[],opts={})=>{const body=new URLSearchParams(fields);for(const id of clients)body.append("client_id",id);return mutatePublication(db,opts.principal??owner,opts.access??access,raw,new Request(origin+"/office/hearings/"+action,{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded",...opts.headers},body}),origin,action);};
  const read=(id,path="/api/client/hearings")=>clientHearingData(db,principal(id),new URL(origin+path));
  const counts=()=>["hearing_publications","hearing_publication_clients","hearing_publication_withdrawals","audit_events"].map(t=>sql.prepare("SELECT COUNT(*) n FROM "+t).get().n);
  return {sql,db,get,form,post,read,counts};
}
const approved={summary:"Approved <summary>\nNext steps",approve:"yes"};
test("P03D publication grants only explicitly approved client audiences and keeps private fields out",async()=>{
  const f=await fixture();try{
    assert.deepEqual((await f.read("u1")).body.hearings,[]);
    const publish=await f.form("publish","h1",approved);
    assert.equal((await f.post("publish",publish,["c1"])).status,303);
    assert.equal((await f.post("publish",publish,["c1"])).status,409);
    const result=await f.read("u1");assert.equal(result.status,200);assert.equal(result.body.hearings.length,1);
    const record=result.body.hearings[0];
    assert.deepEqual(Object.keys(record),["hearing_id","matter_code","hearing_date","status","summary","published_at"]);
    assert.equal(record.summary,approved.summary);assert.equal(record.matter_code,"MAT-1");assert.doesNotMatch(JSON.stringify(record),/PRIVATE|Private matter title|owner@example/);
    for(const id of ["u2","u3"]){assert.deepEqual((await f.read(id)).body.hearings,[]);assert.equal((await f.read(id,"/api/client/hearings/detail?id=h1")).status,404);}
    f.sql.exec("INSERT INTO matter_clients VALUES('m1','c3')");
    assert.deepEqual((await f.read("u3")).body.hearings,[]);
    f.sql.exec("UPDATE client_memberships SET status='revoked' WHERE user_id='u1'");
    assert.equal((await f.read("u1","/api/client/hearings/detail?id=h1")).status,404);
    f.sql.exec("UPDATE client_memberships SET status='active' WHERE user_id='u1'; UPDATE clients SET status='archived' WHERE id='c1'");
    assert.deepEqual((await f.read("u1")).body.hearings,[]);
    f.sql.exec("UPDATE clients SET status='active' WHERE id='c1'; UPDATE matters SET status='closed' WHERE id='m1'");
    assert.deepEqual((await f.read("u1")).body.hearings,[]);
    f.sql.exec("UPDATE matters SET status='active' WHERE id='m1'; UPDATE users SET status='suspended' WHERE id='u1'");
    assert.deepEqual((await f.read("u1")).body.hearings,[]);
    assert.deepEqual(f.counts(),[1,1,0,1]);
  }finally{f.sql.close();}
});
test("P03D withdrawal and republication preserve versions and require fresh approval",async()=>{
  const f=await fixture();try{
    const old=await f.form("publish","h1",approved);
    assert.equal((await f.post("publish",old,["c1","c2"])).status,303);
    const version=f.get("h1").revision;
    const edit={id:"h1",revision:version,csrf:await hearingFormToken(raw,"edit","h1",version),hearing_date:"2026-12-07",purpose:"changed",internal_notes:"private"};
    const req=new Request(origin+"/office/hearings/edit",{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(edit)});
    assert.equal((await mutateHearing(f.db,owner,access,raw,req,origin,"edit")).status,409);
    f.sql.exec("UPDATE matters SET status='archived' WHERE id='m1'");
    const withdrawal=await f.form("withdraw","h1",{reason:"Correction required"});
    assert.equal((await f.post("withdraw",withdrawal)).status,303);
    assert.equal((await f.post("withdraw",withdrawal)).status,409);
    assert.equal(f.get("h1").published_at,null);assert.equal(f.get("h1").published_by,null);
    assert.equal(f.get("h1").internal_notes,"PRIVATE NOTE");
    assert.equal(f.sql.prepare("SELECT publication_id FROM hearing_publication_withdrawals").get().publication_id,version);
    f.sql.exec("UPDATE matters SET status='active' WHERE id='m1'");
    assert.deepEqual((await f.read("u1")).body.hearings,[]);
    assert.equal((await f.post("publish",old,["c1"])).status,409);
    const next=await f.form("publish","h1",{summary:"Corrected approved summary",approve:"yes"});
    assert.equal((await f.post("publish",next,["c2"])).status,303);
    assert.deepEqual((await f.read("u1")).body.hearings,[]);
    assert.equal((await f.read("u2")).body.hearings[0].summary,"Corrected approved summary");
    assert.equal(f.sql.prepare("SELECT summary FROM hearing_publications WHERE audit_id=?").get(version).summary,approved.summary);
    assert.deepEqual(f.counts(),[2,3,1,3]);
  }finally{f.sql.close();}
});
test("P03D publication rejects invalid approval, ineligible audiences, stale authority and legacy implicit sharing",async()=>{
  const f=await fixture();try{
    const publish=await f.form("publish","h1",approved);
    for(const [fields,clients,status] of [[{...publish,approve:"no"},["c1"],400],[{...publish,summary:" "},["c1"],400],[publish,[],400],[publish,["c1","c1"],400],[publish,["c3"],409],[{...publish,internal_notes:"leak"},["c1"],400],[{...publish,id:"h2"},["c1"],403]])assert.equal((await f.post("publish",fields,clients)).status,status);
    for(const role of ["associate","accounts","client"])assert.equal((await f.post("publish",publish,["c1"],{principal:{...owner,role}})).status,403);
    assert.equal((await f.post("publish",publish,["c1"],{headers:{Origin:"null"}})).status,403);
    f.sql.exec("UPDATE clients SET status='archived' WHERE id='c1'");
    assert.equal((await f.post("publish",publish,["c1"])).status,409);
    f.sql.exec("UPDATE clients SET status='active' WHERE id='c1'; UPDATE hearings SET client_summary='Legacy summary',published_at=CURRENT_TIMESTAMP,published_by='owner' WHERE id='h1'");
    assert.deepEqual((await f.read("u1")).body.hearings,[]);
    assert.equal((await f.post("withdraw",await f.form("withdraw","h1",{reason:"Review legacy approval"}))).status,303);
    assert.equal(f.sql.prepare("SELECT publication_id FROM hearing_publication_withdrawals").get().publication_id,null);
    for(const path of ["/api/client/hearings?page=0","/api/client/hearings?page=1&page=2","/api/client/hearings?q=secret","/api/client/hearings/detail?id=h1&id=h2"])assert.equal((await f.read("u1",path)).status,400);
    f.sql.exec("DELETE FROM portal_sessions");
    assert.equal((await f.post("publish",await f.form("publish","h1",approved),["c1"])).status,409);
    assert.deepEqual(f.counts(),[0,0,1,1]);
  }finally{f.sql.close();}
});
test("P03D publication audience or withdrawal history failures roll back all changes",async()=>{
  const f=await fixture();try{
    const form=await f.form("publish","h1",approved),before=f.get("h1");
    for(const [table,raise] of [["audit_events","RAISE(ABORT,'synthetic')"],["hearing_publications","RAISE(IGNORE)"],["hearing_publication_clients","RAISE(IGNORE)"]]){
      f.sql.exec("CREATE TRIGGER fail BEFORE INSERT ON "+table+" BEGIN SELECT "+raise+"; END;");
      await assert.rejects(f.post("publish",form,["c1","c2"]));assert.deepEqual(f.get("h1"),before);assert.deepEqual(f.counts(),[0,0,0,0]);
      f.sql.exec("DROP TRIGGER fail");
    }
    assert.equal((await f.post("publish",form,["c1","c2"])).status,303);
    const previous=f.get("h1"),withdraw=await f.form("withdraw","h1",{reason:"Synthetic reason"});
    f.sql.exec("CREATE TRIGGER fail BEFORE INSERT ON hearing_publication_withdrawals BEGIN SELECT RAISE(IGNORE); END;");
    await assert.rejects(f.post("withdraw",withdraw));assert.deepEqual(f.get("h1"),previous);assert.deepEqual(f.counts(),[1,2,0,1]);
    f.sql.exec("DROP TRIGGER fail");
    assert.equal((await f.post("withdraw",withdraw)).status,303);assert.deepEqual(f.counts(),[1,2,1,2]);
  }finally{f.sql.close();}
});
