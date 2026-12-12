import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
import {createHash} from "node:crypto";
import {followupUpdateToken,mutateFollowupUpdate,parseFollowupUpdate,validFollowupChronology,followupActionToken,mutateFollowupAction,reviseFollowupListing} from "../src/hearing-followup-update.mjs";
import {todayIST} from "../src/hearing-mutations.mjs";
import {hearingOperationalPage,hearingMatterOverview,parseHearingOperationalQuery,HEARING_FILTERS} from "../src/hearing-operational-read.mjs";

const origin="https://portal-staging.chambersofak.in",raw="a".repeat(43);
const date=offset=>todayIST(new Date(Date.now()+offset*86400000));
const fields={csrf:"placeholder",id:"source",revision:"initial",matter_revision:"initial",followup_revision:"initial",disposition:"heard",outcome:"Arguments heard",next_kind:"date_awaited"};
const parse=(f,owner=true)=>parseFollowupUpdate(new URLSearchParams(f),owner);
const migrations=new URL("../database/migrations/",import.meta.url);
function fixture(role="owner"){
  const sql=new DatabaseSync(":memory:");
  sql.exec("PRAGMA foreign_keys=ON");
  for(const n of readdirSync(migrations).filter(n=>/^\d{4}_.*\.sql$/.test(n)).sort())sql.exec(readFileSync(new URL(n,migrations),"utf8"));
  const p={userId:"staff",email:"staff@example.test",role,status:"active"},access={issuer:"synthetic",subject:"access",email:p.email};
  sql.prepare("INSERT INTO users(id,issuer,subject,email,role,status) VALUES('staff','synthetic','staff',?,?,'active')").run(p.email,role);
  sql.exec("INSERT INTO staff_access_identities(user_id,issuer,subject) VALUES('staff','synthetic','access'); INSERT INTO matters(id,matter_code,title) VALUES('m','M','Synthetic'),('other','O','Other'); INSERT INTO matter_assignments VALUES('m','staff');");
  sql.prepare("INSERT INTO portal_sessions(token_hash,user_id,email,role,expires_at) VALUES(?,'staff',?,?,?)").run(createHash("sha256").update(raw).digest("base64url"),p.email,role,Math.floor(Date.now()/1000)+600);
  for(const [id,m,d,purpose] of [["source","m",date(-1),"Arguments"],["target","m",date(2),"Next arguments"],["foreign","other",date(2),"Next arguments"],["future","m",date(4),"Future listing"]])sql.prepare("INSERT INTO hearings(id,matter_id,hearing_date,purpose,internal_notes) VALUES(?,?,?,?,?)").run(id,m,d,purpose,id==="source"?"PRIVATE":null);
  let beforeBatch=null;
  const db={prepare(query){return {bind(...args){return {async first(){return sql.prepare(query).get(...args)??null},async all(){return {results:sql.prepare(query).all(...args)}},run(){return sql.prepare(query).run(...args)}}}}},async batch(writes){if(beforeBatch){const fn=beforeBatch;beforeBatch=null;fn();}sql.exec("BEGIN");try{const out=writes.map(w=>({meta:{changes:Number(w.run().changes)}}));sql.exec("COMMIT");return out;}catch(e){sql.exec("ROLLBACK");throw e;}}};
  const form=async(overrides={})=>{const f={...fields,...overrides};f.csrf=await followupUpdateToken(raw,f.id,f.revision,f.matter_revision,f.followup_revision);return f;};
  const post=f=>mutateFollowupUpdate(db,p,access,raw,new Request(origin+"/office/hearings/workflow/update",{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(f)}),origin);
  const get=(q,...a)=>sql.prepare(q).get(...a);
  const state=()=>Object.fromEntries(["hearings","hearing_history","hearing_revision_history","hearing_followups","hearing_followup_history","audit_events","hearing_publications","hearing_publication_withdrawals","hearing_client_drafts","hearing_client_draft_versions","matters"].map(t=>[t,sql.prepare("SELECT * FROM "+t+" ORDER BY rowid").all()]));
  const actionForm=async(action,overrides={})=>{
    const h=get("SELECT * FROM hearings WHERE id=?",overrides.id??"source");
    const current=get("SELECT * FROM hearing_followups WHERE source_hearing_id=?",h.id);
    const f={id:h.id,revision:h.revision,matter_revision:"initial",followup_revision:current?.revision_audit_id??"initial",disposition:h.disposition??(h.status==="cancelled"?"cancelled":"heard"),next_kind:"date_fixed",successor_mode:"link",successor_id:"target",successor_revision:"initial",reason:"Court communication verified",fact_date:date(-1),...(current?.reason_code?{reason_code:current.reason_code}:{}),...overrides};
    f.csrf=await followupActionToken(raw,action,f.id,f.revision,f.matter_revision,f.followup_revision);return f;
  };
  const actionPost=(action,f)=>mutateFollowupAction(db,p,access,raw,new Request(origin+"/office/hearings/workflow/"+action,{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(f)}),origin,action);
  const reviseForm=async(overrides={})=>{
    const h=get("SELECT * FROM hearings WHERE id=?",overrides.id??"target");
    const link=get("SELECT f.*,p.revision parent_revision FROM hearing_followups f JOIN hearings p ON p.id=f.source_hearing_id WHERE f.successor_hearing_id=?",h.id);
    const f={id:h.id,revision:h.revision,matter_revision:"initial",followup_revision:link?.revision_audit_id??"initial",hearing_date:date(5),hearing_time:"10:30",reason:"Court listing corrected",...(link?{predecessor_revision:link.parent_revision}:{}),...overrides};
    f.csrf=await followupActionToken(raw,"revise-listing",f.id,f.revision,f.matter_revision,f.followup_revision);return f;
  };
  const revisePost=f=>reviseFollowupListing(db,p,access,raw,new Request(origin+"/office/hearings/workflow/revise-listing",{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(f)}),origin);
  return {sql,db,p,form,post,get,state,actionForm,actionPost,reviseForm,revisePost,before:fn=>{beforeBatch=fn;}};
}
test("HW-02B.2 strict disposition and action matrix, duplicate fields and Owner-only notes",()=>{
  for(const disposition of ["heard","adjourned","cancelled"])for(const next_kind of ["date_fixed","date_awaited","order_awaited","disposed"]){
    const f={...fields,disposition,next_kind};
    if(disposition==="adjourned")f.reason_code="other";
    if(disposition==="cancelled"){delete f.outcome;f.reason_code="administrative";f.cancellation_reason="Official cancellation";}
    if(next_kind==="date_fixed")Object.assign(f,{successor_mode:"create",next_hearing_date:date(2)});
    if(next_kind==="order_awaited")Object.assign(f,{successor_mode:"none",next_note:"Order reserved"});
    assert.equal(!!parse(f),disposition==="heard"||["date_fixed","date_awaited"].includes(next_kind),JSON.stringify(f));
  }
  for(const f of [{...fields,reason_code:"other"},{...fields,outcome:" "},{...fields,outcome:"x".repeat(4001)},{...fields,unknown:"x"},{...fields,next_kind:"date_fixed"},{...fields,next_kind:"order_awaited",successor_mode:"none"},{...fields,next_kind:"date_fixed",successor_mode:"create",next_hearing_date:"2026-02-29"},{...fields,next_kind:"date_fixed",successor_mode:"create",next_hearing_date:date(2),next_hearing_time:"24:00"}])assert.equal(parse(f),null);
  assert.equal(parse({...fields,internal_notes:""},false),null);
  const duplicate=new URLSearchParams(fields);duplicate.append("outcome","another");assert.equal(parseFollowupUpdate(duplicate,true),null);
});
test("HW-02B.2 IST chronology, earlier cancellation exception and explicit confirmations",()=>{
  const base={disposition:"heard",same:false,earlier:null,past:false};
  assert.equal(validFollowupChronology(base,"2026-12-13",null,"2026-12-12"),false);
  assert.equal(validFollowupChronology(base,"2026-12-12","2026-12-12","2026-12-12"),false);
  assert.equal(validFollowupChronology({...base,same:true},"2026-12-12","2026-12-12","2026-12-12"),true);
  assert.equal(validFollowupChronology({...base,past:true},"2026-12-01","2026-12-02","2026-12-12"),true);
  assert.equal(validFollowupChronology({...base,disposition:"cancelled",earlier:"New list"},"2026-12-15","2026-12-13","2026-12-12"),true);
  assert.equal(validFollowupChronology({...base,disposition:"cancelled",earlier:"New list",past:true},"2026-12-15","2026-12-11","2026-12-12"),false);
});
test("HW-02B.2 atomic create, private history, no copied notes, replay and no matter closure",async()=>{
  const f=fixture();try{
    const form=await f.form({next_kind:"date_fixed",successor_mode:"create",next_hearing_date:date(3),next_purpose:"Fresh listing",shared_notes:"Office note"});
    const result=await f.post(form);assert.equal(result.status,303);
    const child=f.get("SELECT * FROM hearings WHERE id=?",result.successorId),source=f.get("SELECT * FROM hearings WHERE id='source'");
    assert.equal(source.status,"completed");assert.equal(source.disposition,"heard");assert.equal(source.internal_notes,"PRIVATE");
    assert.equal(child.status,"scheduled");assert.equal(child.internal_notes,null);assert.equal(child.shared_notes,null);assert.equal(child.client_summary,null);
    assert.equal(f.get("SELECT successor_hearing_id FROM hearing_followups").successor_hearing_id,child.id);
    assert.equal(f.get("SELECT COUNT(*) n FROM hearing_revision_history").n,2);
    assert.equal(f.get("SELECT status FROM matters WHERE id='m'").status,"active");
    const before=f.state();assert.equal((await f.post(form)).status,409);assert.deepEqual(f.state(),before);
    assert.deepEqual(f.sql.prepare("PRAGMA foreign_key_check").all(),[]);
  }finally{f.sql.close();}
});
test("HW-02B.2 linking is explicit, cross-matter and stale target denied, duplicate candidate requires reason",async()=>{
  const f=fixture();try{
    const link={next_kind:"date_fixed",successor_mode:"link",successor_revision:"initial"};
    const initial=f.state();
    assert.equal((await f.post(await f.form({...link,successor_id:"foreign"}))).status,409);
    assert.equal((await f.post(await f.form({...link,successor_id:"target",successor_revision:crypto.randomUUID()}))).status,409);
    const create={next_kind:"date_fixed",successor_mode:"create",next_hearing_date:date(2),next_purpose:"Next arguments"};
    assert.equal((await f.post(await f.form(create))).status,409);assert.deepEqual(f.state(),initial);
    const target=f.get("SELECT * FROM hearings WHERE id='target'");
    assert.equal((await f.post(await f.form({...link,successor_id:"target"}))).status,303);
    assert.deepEqual(f.get("SELECT * FROM hearings WHERE id='target'"),target);
    assert.equal(f.get("SELECT successor_hearing_id FROM hearing_followups").successor_hearing_id,"target");
  }finally{f.sql.close();}
});
test("HW-02B.2 distinct candidate with factual reason and competing source requests",async()=>{
  const f=fixture();try{
    const create={next_kind:"date_fixed",successor_mode:"create",next_hearing_date:date(2),next_purpose:"Next arguments",distinct_reason:"Separate application listed"};
    const forms=await Promise.all([f.form(create),f.form(create)]);
    const results=await Promise.all(forms.map(f.post));assert.deepEqual(results.map(x=>x.status).sort(),[303,409]);
    assert.equal(f.get("SELECT COUNT(*) n FROM hearing_followups").n,1);
    assert.equal(f.get("SELECT COUNT(*) n FROM hearings WHERE matter_id='m' AND hearing_date=?",date(2)).n,2);
    assert.equal(f.get("SELECT reason FROM hearing_followup_history").reason,create.distinct_reason);
  }finally{f.sql.close();}
});
test("HW-02B.2 revoked assignment, matter revision and session changes at write time fail closed",async()=>{
  for(const revoke of ["DELETE FROM matter_assignments","UPDATE matters SET revision='changed' WHERE id='m'","UPDATE portal_sessions SET expires_at=0","UPDATE users SET role='accounts' WHERE id='staff'"]){
    const f=fixture("associate");try{
      const form=await f.form();f.before(()=>f.sql.exec(revoke));
      assert.equal((await f.post(form)).status,409);
      assert.equal(f.get("SELECT status FROM hearings WHERE id='source'").status,"scheduled");
      assert.equal(f.get("SELECT COUNT(*) n FROM audit_events").n,0);
    }finally{f.sql.close();}
  }
});
test("HW-02B.2 suppressed or failed dependent writes roll back source, child and audit",async()=>{
  for(const [table,raise] of [["hearing_followups","IGNORE"],["hearing_revision_history","IGNORE"],["hearing_followup_history","IGNORE"],["hearing_followups","ABORT,'synthetic failure'"],["hearings","IGNORE"]]){
    const f=fixture();try{
      const predicate=table==="hearings"?" WHEN NEW.id NOT IN ('source','target','foreign','future')":"";
      f.sql.exec("CREATE TRIGGER injected BEFORE INSERT ON "+table+predicate+" BEGIN SELECT RAISE("+raise+"); END");
      const before=f.state(),form=await f.form({next_kind:"date_fixed",successor_mode:"create",next_hearing_date:date(3)});
      await assert.rejects(f.post(form));assert.deepEqual(f.state(),before);
    }finally{f.sql.close();}
  }
});
test("HW-02B.2 published source withdrawal preserves exact approval and stale draft snapshot",async()=>{
  const f=fixture();try{
    const pub=crypto.randomUUID(),draft=crypto.randomUUID();
    const a=f.sql.prepare("INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) VALUES(?,'staff',?,'hearing','source')");
    a.run(draft,"hearing.save-draft");a.run(pub,"hearing.publish");
    f.sql.prepare("INSERT INTO hearing_client_draft_versions(audit_id,hearing_id,hearing_revision,matter_revision,summary,case_title,actor_email) VALUES(?,'source','initial','initial','Approved','Synthetic','staff@example.test')").run(draft);
    f.sql.prepare("INSERT INTO hearing_client_drafts(hearing_id,version_id) VALUES('source',?)").run(draft);
    f.sql.prepare("INSERT INTO hearing_publications(audit_id,hearing_id,summary,hearing_date,hearing_status,case_title,draft_version_id) VALUES(?,'source','Approved',?,'scheduled','Synthetic',?)").run(pub,date(-1),draft);
    f.sql.prepare("UPDATE hearings SET revision=?,client_summary='Approved',published_at=CURRENT_TIMESTAMP,published_by='staff' WHERE id='source'").run(pub);
    const before=f.state();
    assert.equal((await f.post(await f.form({revision:pub,next_kind:"disposed"}))).status,303);
    assert.deepEqual(f.state().hearing_publications,before.hearing_publications);
    assert.deepEqual(f.state().hearing_client_draft_versions,before.hearing_client_draft_versions);
    assert.equal(f.get("SELECT published_at FROM hearings WHERE id='source'").published_at,null);
    assert.equal(f.get("SELECT publication_id FROM hearing_publication_withdrawals").publication_id,pub);
    assert.equal(f.get("SELECT status FROM matters WHERE id='m'").status,"active");
  }finally{f.sql.close();}
});

test("HW-02B.2 assigned Associate resolves a listing without modifying Owner notes; revoked and inactive scopes denied",async()=>{
  const f=fixture("associate");try{
    const unauthorized=await f.form({internal_notes:"Attempt to overwrite"});
    assert.equal((await f.post(unauthorized)).status,400);
    const request=await f.form({disposition:"adjourned",reason_code:"court_direction",outcome:"Procedural appearance only",shared_notes:"Shared office note"});
    for(const status of ["closed","archived"]){
      f.sql.prepare("UPDATE matters SET status=? WHERE id='m'").run(status);
      const before=f.state();assert.equal((await f.post(request)).status,409);assert.deepEqual(f.state(),before);
    }
    f.sql.exec("UPDATE matters SET status='active' WHERE id='m'");
    assert.equal((await f.post(request)).status,303);
    const source=f.get("SELECT * FROM hearings WHERE id='source'");
    assert.equal(source.internal_notes,"PRIVATE");assert.equal(source.shared_notes,"Shared office note");assert.equal(source.disposition,"adjourned");
    assert.equal(f.get("SELECT reason_code FROM hearing_followups").reason_code,"court_direction");
  }finally{f.sql.close();}
});
test("HW-02B.2 current successor ownership prevents competing claims and back-links, while permitting forward chain",async()=>{
  const f=fixture();try{
    f.sql.prepare("INSERT INTO hearings(id,matter_id,hearing_date) VALUES('parallel','m',?)").run(date(-1));
    const link={next_kind:"date_fixed",successor_mode:"link",successor_id:"target",successor_revision:"initial"};
    const forms=await Promise.all([f.form(link),f.form({...link,id:"parallel"})]);
    const results=await Promise.all(forms.map(f.post));
    assert.deepEqual(results.map(x=>x.status).sort(),[303,409]);
    const winner=results.find(x=>x.status===303).id;
    assert.equal(f.get("SELECT COUNT(*) n FROM hearing_followups WHERE successor_hearing_id='target'").n,1);
    // Cancellation of the already-linked future listing is valid, but it cannot
    // link back to its now-resolved predecessor or claim itself.
    const cancellation={id:"target",disposition:"cancelled",reason_code:"court_not_sitting",cancellation_reason:"Official cancellation",next_kind:"date_fixed",successor_mode:"link",successor_revision:"initial"};
    delete cancellation.outcome;
    const cancelForm=async successor=>{const form=await f.form({...cancellation,successor_id:successor});delete form.outcome;return form;};
    const before=f.state();
    assert.equal((await f.post(await cancelForm(winner))).status,409);
    assert.equal((await f.post(await cancelForm("target"))).status,400);
    assert.deepEqual(f.state(),before);
    const next=await cancelForm("future");
    assert.equal((await f.post(next)).status,303);
    assert.equal(f.get("SELECT successor_hearing_id FROM hearing_followups WHERE source_hearing_id='target'").successor_hearing_id,"future");
    assert.equal(f.get("SELECT successor_hearing_id FROM hearing_followups WHERE source_hearing_id=?",winner).successor_hearing_id,"target");
  }finally{f.sql.close();}
});
test("HW-02B.2 target revision and duplicate candidate are rechecked within the atomic write",async()=>{
  const f=fixture();try{
    const link=await f.form({next_kind:"date_fixed",successor_mode:"link",successor_id:"target",successor_revision:"initial"});
    f.before(()=>f.sql.prepare("UPDATE hearings SET revision=? WHERE id='target'").run(crypto.randomUUID()));
    assert.equal((await f.post(link)).status,409);
    const create=await f.form({next_kind:"date_fixed",successor_mode:"create",next_hearing_date:date(3),next_purpose:"Concurrent listing"});
    f.before(()=>f.sql.prepare("INSERT INTO hearings(id,matter_id,hearing_date,purpose) VALUES('race','m',?,'Concurrent listing')").run(date(3)));
    assert.equal((await f.post(create)).status,409);
    assert.equal(f.get("SELECT status FROM hearings WHERE id='source'").status,"scheduled");
    assert.equal(f.get("SELECT COUNT(*) n FROM audit_events").n,0);
  }finally{f.sql.close();}
});
test("HW-02B.2 signed form rejects tampering and stale source revision without mutation",async()=>{
  const f=fixture();try{
    const form=await f.form();
    const before=f.state();
    assert.equal((await f.post({...form,id:"future"})).status,403);
    assert.equal((await f.post({...form,matter_revision:crypto.randomUUID()})).status,403);
    assert.deepEqual(f.state(),before);
    f.sql.prepare("UPDATE hearings SET revision=? WHERE id='source'").run(crypto.randomUUID());
    const stale=f.state();assert.equal((await f.post(form)).status,409);assert.deepEqual(f.state(),stale);
  }finally{f.sql.close();}
});

test("HW-02B.3 awaited date resolution appends exact previous history and rejects stale/replayed forms",async()=>{
  const f=fixture("associate");try{
    assert.equal((await f.post(await f.form())).status,303);
    const initial=f.state(),form=await f.actionForm("resolve-followup");
    assert.equal((await f.actionPost("resolve-followup",form)).status,303);
    const after=f.state(),current=f.get("SELECT * FROM hearing_followups");
    assert.equal(current.successor_hearing_id,"target");
    assert.equal(after.hearing_followup_history.length,2);
    assert.equal(after.hearing_followup_history[1].previous_snapshot,initial.hearing_followup_history[0].resulting_snapshot);
    assert.equal(after.hearing_followup_history[1].previous_revision_audit_id,initial.hearing_followups[0].revision_audit_id);
    assert.equal(f.get("SELECT outcome FROM hearings WHERE id='source'").outcome,"Arguments heard");
    assert.equal((await f.actionPost("resolve-followup",form)).status,409);assert.deepEqual(f.state(),after);
  }finally{f.sql.close();}
});
test("HW-02B.3 reserved order receipt can record disposal without inventing a hearing or closing matter",async()=>{
  const f=fixture();try{
    assert.equal((await f.post(await f.form({next_kind:"order_awaited",successor_mode:"none",next_note:"Judgment reserved"}))).status,303);
    const form=await f.actionForm("resolve-followup",{next_kind:"disposed",reason:"Final order received"});
    for(const k of ["successor_mode","successor_id","successor_revision"])delete form[k];
    assert.equal((await f.actionPost("resolve-followup",form)).status,303);
    assert.equal(f.get("SELECT next_kind FROM hearing_followups").next_kind,"disposed");
    assert.equal(f.get("SELECT COUNT(*) n FROM hearings").n,4);
    assert.equal(f.get("SELECT status FROM matters WHERE id='m'").status,"active");
    const snap=JSON.parse(f.state().hearing_followup_history[1].resulting_snapshot);
    assert.equal(snap.fact_date,date(-1));assert.equal(snap.action_reason,"Final order received");
  }finally{f.sql.close();}
});
test("HW-02B.3 Owner-only explicit legacy classification and enrichment preserves before snapshot",async()=>{
  const f=fixture();try{
    f.sql.exec("UPDATE hearings SET status='completed' WHERE id='source'");
    const form=await f.actionForm("enrich-followup",{legacy_outcome:"Verified substantive arguments"});
    assert.equal((await f.actionPost("enrich-followup",form)).status,303);
    assert.equal(f.get("SELECT disposition FROM hearings WHERE id='source'").disposition,"heard");
    assert.equal(JSON.parse(f.get("SELECT previous_snapshot FROM hearing_revision_history").previous_snapshot).disposition,null);
    assert.equal(f.get("SELECT audit_action FROM hearing_followup_history").audit_action,"hearing.followup.enrich");
  }finally{f.sql.close();}
  const a=fixture("associate");try{
    a.sql.exec("UPDATE hearings SET status='completed' WHERE id='source'");
    const form=await a.actionForm("enrich-followup",{legacy_outcome:"Verified facts"});
    const before=a.state();assert.equal((await a.actionPost("enrich-followup",form)).status,403);assert.deepEqual(a.state(),before);
  }finally{a.sql.close();}
});
test("HW-02B.3 Owner relink preserves old target and immutable history; rollback on suppressed pointer",async()=>{
  const f=fixture();try{
    assert.equal((await f.post(await f.form({next_kind:"date_fixed",successor_mode:"link",successor_id:"target",successor_revision:"initial"}))).status,303);
    const old=f.get("SELECT * FROM hearings WHERE id='target'"),before=f.state();
    const form=await f.actionForm("correct-followup",{old_successor_revision:"initial",successor_id:"future",reason:"Incorrect linked listing"});
    f.sql.exec("CREATE TRIGGER suppress BEFORE UPDATE ON hearing_followups BEGIN SELECT RAISE(IGNORE); END");
    await assert.rejects(f.actionPost("correct-followup",form));assert.deepEqual(f.state(),before);
    f.sql.exec("DROP TRIGGER suppress");
    assert.equal((await f.actionPost("correct-followup",form)).status,303);
    assert.deepEqual(f.get("SELECT * FROM hearings WHERE id='target'"),old);
    assert.equal(f.get("SELECT successor_hearing_id FROM hearing_followups").successor_hearing_id,"future");
    assert.equal(f.state().hearing_followup_history[0].resulting_snapshot,before.hearing_followup_history[0].resulting_snapshot);
  }finally{f.sql.close();}
});
test("HW-02B.3 invalid transitions and revoked write-time authorization do not mutate",async()=>{
  const f=fixture("associate");try{
    assert.equal((await f.post(await f.form())).status,303);
    const before=f.state(),bad=await f.actionForm("resolve-followup",{next_kind:"disposed"});
    for(const k of ["successor_mode","successor_id","successor_revision"])delete bad[k];
    assert.equal((await f.actionPost("resolve-followup",bad)).status,400);assert.deepEqual(f.state(),before);
    const form=await f.actionForm("resolve-followup");
    f.before(()=>f.sql.exec("DELETE FROM matter_assignments"));
    assert.equal((await f.actionPost("resolve-followup",form)).status,409);assert.deepEqual(f.state(),before);
  }finally{f.sql.close();}
});

test("HW-02B.3 linked listing date/time correction withdraws predecessor publication and preserves both histories",async()=>{
  const f=fixture();try{
    assert.equal((await f.post(await f.form({next_kind:"date_fixed",successor_mode:"link",successor_id:"target",successor_revision:"initial"}))).status,303);
    const prior=f.get("SELECT revision FROM hearings WHERE id='source'").revision,pub=crypto.randomUUID(),draft=crypto.randomUUID();
    const a=f.sql.prepare("INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) VALUES(?,'staff',?,'hearing','source')");
    a.run(draft,"hearing.save-draft");a.run(pub,"hearing.publish");
    f.sql.prepare("INSERT INTO hearing_client_draft_versions(audit_id,hearing_id,hearing_revision,matter_revision,summary,case_title,actor_email) VALUES(?,'source',?,'initial','Approved next date','Synthetic','staff@example.test')").run(draft,prior);
    f.sql.prepare("INSERT INTO hearing_client_drafts(hearing_id,version_id) VALUES('source',?)").run(draft);
    f.sql.prepare("INSERT INTO hearing_publications(audit_id,hearing_id,summary,hearing_date,hearing_status,case_title,draft_version_id) VALUES(?,'source','Approved next date',?,'completed','Synthetic',?)").run(pub,date(-1),draft);
    f.sql.prepare("UPDATE hearings SET revision=?,client_summary='Approved next date',published_at=CURRENT_TIMESTAMP,published_by='staff' WHERE id='source'").run(pub);
    const before=f.state(),form=await f.reviseForm();
    for(const table of ["hearing_followup_history","hearing_publication_withdrawals"]){
      f.sql.exec("CREATE TRIGGER suppress BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(IGNORE); END");
      await assert.rejects(f.revisePost(form));assert.deepEqual(f.state(),before);
      f.sql.exec("DROP TRIGGER suppress");
    }
    assert.equal((await f.revisePost(form)).status,303);
    const after=f.state();
    assert.deepEqual(after.hearing_publications,before.hearing_publications);
    assert.deepEqual(after.hearing_client_draft_versions,before.hearing_client_draft_versions);
    assert.equal(f.get("SELECT published_at FROM hearings WHERE id='source'").published_at,null);
    assert.equal(f.get("SELECT publication_id FROM hearing_publication_withdrawals").publication_id,pub);
    assert.equal(f.get("SELECT hearing_date FROM hearings WHERE id='target'").hearing_date,date(5));
    assert.equal(f.get("SELECT hearing_time FROM hearings WHERE id='target'").hearing_time,"10:30");
    assert.equal(after.hearing_followup_history[1].previous_snapshot,before.hearing_followup_history[0].resulting_snapshot);
    assert.equal(JSON.parse(after.hearing_followup_history[1].resulting_snapshot).successor_date,date(5));
    assert.equal((await f.revisePost(form)).status,409);assert.deepEqual(f.state(),after);
  }finally{f.sql.close();}
});
test("HW-02B.3 correction requires explicit past-listing confirmation and checks both predecessor revisions",async()=>{
  const f=fixture();try{
    assert.equal((await f.revisePost(await f.reviseForm({id:"source"}))).status,400);
    assert.equal((await f.revisePost(await f.reviseForm({id:"source",no_proceedings:"yes"}))).status,303);
  }finally{f.sql.close();}
  const a=fixture("associate");try{
    assert.equal((await a.post(await a.form({next_kind:"date_fixed",successor_mode:"link",successor_id:"target",successor_revision:"initial"}))).status,303);
    const form=await a.reviseForm(),before=a.state();
    a.before(()=>a.sql.prepare("UPDATE hearings SET revision=? WHERE id='source'").run(crypto.randomUUID()));
    assert.equal((await a.revisePost(form)).status,409);
    assert.equal(a.get("SELECT hearing_date FROM hearings WHERE id='target'").hearing_date,date(2));
    assert.deepEqual(a.state().hearing_followup_history,before.hearing_followup_history);
    const fresh=await a.reviseForm();assert.equal((await a.revisePost(fresh)).status,303);
  }finally{a.sql.close();}
});

test("HW-02B.3 audit suppression cannot suppress the rollback assertion itself",async()=>{
  const f=fixture();try{
    const form=await f.form(),before=f.state();
    f.sql.exec("CREATE TRIGGER ignore_audit BEFORE INSERT ON audit_events BEGIN SELECT RAISE(IGNORE); END");
    await assert.rejects(f.post(form));assert.deepEqual(f.state(),before);
    f.sql.exec("DROP TRIGGER ignore_audit");
    assert.equal((await f.post(form)).status,303);
    const terminal=await f.actionForm("resolve-followup"),initial=f.state();
    f.sql.exec("CREATE TRIGGER ignore_audit BEFORE INSERT ON audit_events BEGIN SELECT RAISE(IGNORE); END");
    await assert.rejects(f.actionPost("resolve-followup",terminal));assert.deepEqual(f.state(),initial);
    f.sql.exec("DROP TRIGGER ignore_audit");
    assert.equal((await f.actionPost("resolve-followup",terminal)).status,303);
    const correction=await f.reviseForm(),linked=f.state();
    f.sql.exec("CREATE TRIGGER ignore_audit BEFORE INSERT ON audit_events BEGIN SELECT RAISE(IGNORE); END");
    await assert.rejects(f.revisePost(correction));assert.deepEqual(f.state(),linked);
  }finally{f.sql.close();}
});
test("HW-02B.3 successor correction retains communication provenance and explicit listing acknowledgments",async()=>{
  const f=fixture();try{
    assert.equal((await f.post(await f.form())).status,303);
    const resolution=await f.actionForm("resolve-followup");
    assert.equal((await f.actionPost("resolve-followup",resolution)).status,303);
    const prev=JSON.parse(f.get("SELECT resulting_snapshot FROM hearing_followup_history WHERE audit_id=(SELECT revision_audit_id FROM hearing_followups WHERE source_hearing_id='source')").resulting_snapshot);
    const correction=await f.reviseForm({distinct_reason:"Independent additional application"});
    assert.equal((await f.revisePost(correction)).status,303);
    const current=JSON.parse(f.get("SELECT resulting_snapshot FROM hearing_followup_history WHERE audit_id=(SELECT revision_audit_id FROM hearing_followups WHERE source_hearing_id='source')").resulting_snapshot);
    assert.equal(current.fact_date,prev.fact_date);assert.equal(current.action_reason,prev.action_reason);
    assert.equal(current.successor_correction_date,date(0));assert.equal(current.successor_correction_reason,correction.reason);
    assert.equal(current.successor_correction_distinct_reason,correction.distinct_reason);
    const independent=await f.reviseForm({id:"future",hearing_date:date(6),distinct_reason:"Separate listing"});
    assert.equal((await f.revisePost(independent)).status,303);
    const audit=JSON.parse(f.get("SELECT resulting_snapshot FROM hearing_revision_history WHERE hearing_id='future'").resulting_snapshot);
    assert.deepEqual(audit.listing_correction,{no_proceedings_confirmed:false,distinct_reason:"Separate listing",correction_date:date(0)});
  }finally{f.sql.close();}
});


// HW-02B.4 projections use the actual accepted mutation engine as well as
// deliberately malformed legacy records; no live route or real data is used.
const read=(f,options={})=>hearingOperationalPage(f.db,f.p,{day:date(0),...options});
const seedListing=(f,id,offset,{matter="m",status="scheduled",disposition=null,time=null}={})=>f.sql.prepare("INSERT INTO hearings(id,matter_id,hearing_date,status,disposition,hearing_time,purpose,internal_notes,shared_notes,outcome,client_summary) VALUES(?,?,?,?,?,?,?,'OWNER_SECRET','SHARED_SECRET','OUTCOME_SECRET','APPROVED_SECRET')").run(id,matter,date(offset),status,disposition,time,id);
test("HW-02B.4 default week, IST day, seven-day exclusive end, pending alias and legacy filters",async()=>{
  const f=fixture();try{
    seedListing(f,"today-late",0,{time:"23:59"});seedListing(f,"today-early",0,{time:"00:01"});seedListing(f,"day-six",6);seedListing(f,"day-seven",7);
    seedListing(f,"legacy",-3,{status:"completed"});seedListing(f,"legacy-heard",-4,{status:"completed",disposition:"heard"});seedListing(f,"legacy-adjourned",-5,{status:"completed",disposition:"adjourned"});seedListing(f,"legacy-cancelled",-6,{status:"cancelled"});
    const all=await read(f,{matterId:"m",status:"all"}),week=await read(f,{matterId:"m"}),today=await read(f,{matterId:"m",status:"today"}),overdue=await read(f,{matterId:"m",status:"overdue"}),alias=await read(f,{matterId:"m",status:"pending-update"});
    assert.equal(week.status,"week");assert.equal(week.weekEnd,date(7));assert.equal(week.total,5);
    assert.deepEqual(today.records.map(x=>x.id),["today-early","today-late"]);assert.equal(today.total,2);
    assert.equal(overdue.total,1);assert.deepEqual(overdue.records,alias.records);assert.equal(alias.counts["pending-update"],1);assert.equal(overdue.records[0].label,"Pending Update");
    assert.equal(all.counts.upcoming,6);assert.equal(all.counts.completed,3);assert.equal(all.counts.heard,1);assert.equal(all.counts.adjourned,1);assert.equal(all.counts.cancelled,1);
    assert.equal(all.diagnostics.legacy_unknown,4);assert.equal(all.records.find(x=>x.id==="legacy").label,"Completed (legacy)");
    assert.equal(all.records.find(x=>x.id==="legacy-heard").followup_label,"Next action not recorded");assert.equal(all.counts["date-awaited"],0);
    assert.equal(all.nextListing.id,"today-early");
    for(const status of Object.keys(HEARING_FILTERS)){const page=await read(f,{matterId:"m",status});assert.equal(page.total,all.counts[status]);}
  }finally{f.sql.close();}
});
test("HW-02B.4 parallel date/order-awaited and disposal tracks remain independent and no private text leaks",async()=>{
  const f=fixture();try{
    for(const id of ["reserve","disposed","adjourned"])seedListing(f,id,-1);
    assert.equal((await f.post(await f.form())).status,303);
    assert.equal((await f.post(await f.form({id:"reserve",next_kind:"order_awaited",successor_mode:"none",next_note:"PRIVATE_NEXT_NOTE"}))).status,303);
    assert.equal((await f.post(await f.form({id:"disposed",next_kind:"disposed"}))).status,303);
    assert.equal((await f.post(await f.form({id:"adjourned",disposition:"adjourned",reason_code:"court_direction"}))).status,303);
    const before=f.state(),overview=await hearingMatterOverview(f.db,f.p,"m",{day:date(0)});
    assert.equal(overview.matter.status,"active");assert.equal(overview.counts.date_awaited,2);assert.equal(overview.counts.order_awaited,1);assert.equal(overview.counts.disposed,1);assert.equal(overview.nextListing.id,"target");
    const page=await read(f,{matterId:"m",status:"date-awaited"});assert.equal(page.total,2);assert.ok(page.records.every(r=>r.operational_queue==="date-awaited"));
    const output=JSON.stringify([page,overview,await read(f,{status:"all"})]);
    for(const secret of ["OWNER_SECRET","SHARED_SECRET","OUTCOME_SECRET","APPROVED_SECRET","PRIVATE_NEXT_NOTE","internal_notes","resulting_snapshot","actor_email","client_summary"])assert.ok(!output.includes(secret),secret);
    assert.deepEqual(f.state(),before);
  }finally{f.sql.close();}
});
test("HW-02B.4 linked pronouncement is scheduled context, not undated queue; child resolution moves the head",async()=>{
  const f=fixture();try{
    assert.equal((await f.post(await f.form({next_kind:"order_awaited",successor_mode:"link",successor_id:"target",successor_revision:"initial",next_note:"Reserved order"}))).status,303);
    let all=await read(f,{matterId:"m",status:"all"});
    assert.equal(all.counts["order-awaited"],0);assert.equal(all.diagnostics.reserved_listing,1);
    let parent=all.records.find(r=>r.id==="source"),child=all.records.find(r=>r.id==="target");
    assert.equal(parent.successor_id,"target");assert.equal(parent.successor_date,date(2));assert.equal(parent.followup_label,"Order awaited · listing fixed");assert.equal(child.predecessor_id,"source");assert.equal(child.reserved_listing,1);
    // Cancel the already-linked future listing, leaving its own next date awaited.
    const form=await f.form({id:"target",disposition:"cancelled",reason_code:"court_not_sitting",cancellation_reason:"Official cancellation"});delete form.outcome;
    assert.equal((await f.post(form)).status,303);
    all=await read(f,{matterId:"m",status:"all"});parent=all.records.find(r=>r.id==="source");child=all.records.find(r=>r.id==="target");
    assert.equal(all.diagnostics.reserved_listing,0);assert.equal(all.counts["order-awaited"],0);assert.equal(all.counts["date-awaited"],1);
    assert.equal(parent.followup_label,"Order awaited · listing resolved");assert.equal(child.operational_queue,"date-awaited");assert.equal(parent.operational_queue,null);
  }finally{f.sql.close();}
});
test("HW-02B.4 terminal resolution and linked correction update read model without stale queue entries",async()=>{
  const f=fixture();try{
    assert.equal((await f.post(await f.form())).status,303);
    assert.equal((await read(f,{status:"date-awaited"})).total,1);
    assert.equal((await f.actionPost("resolve-followup",await f.actionForm("resolve-followup"))).status,303);
    assert.equal((await read(f,{status:"date-awaited"})).total,0);
    assert.equal((await f.revisePost(await f.reviseForm())).status,303);
    const page=await read(f,{matterId:"m",status:"all"}),parent=page.records.find(r=>r.id==="source");
    assert.equal(parent.successor_date,date(5));assert.equal(parent.successor_time,"10:30");assert.equal(parent.followup_state,"recorded");
    assert.equal(page.nextListing.id,"future");
  }finally{f.sql.close();}
});
test("HW-02B.4 role and assignment scope, closed/archived history, reopen and empty matter",async()=>{
  const f=fixture("associate");try{
    assert.equal((await f.post(await f.form())).status,303);
    const all=await read(f,{status:"all"});assert.ok(all.records.every(r=>r.matter_id==="m"));assert.equal(all.counts["date-awaited"],1);
    assert.equal(await read(f,{matterId:"other",status:"all"}),null);assert.equal(await read(f,{matterId:"missing",status:"all"}),null);
    f.sql.exec("UPDATE matters SET status='closed' WHERE id='m'");
    let closed=await hearingMatterOverview(f.db,f.p,"m",{day:date(0)});assert.equal(closed.matter.status,"closed");assert.equal(closed.counts.date_awaited,0);assert.equal(closed.nextListing,null);
    const history=await read(f,{matterId:"m",status:"all"});assert.equal(history.total,3);assert.ok(history.records.every(r=>r.operational_queue===null));
    f.sql.exec("UPDATE matters SET status='archived' WHERE id='m'");assert.equal(await read(f,{matterId:"m",status:"all"}),null);
    f.sql.exec("UPDATE matters SET status='active' WHERE id='m'");assert.equal((await read(f,{status:"date-awaited"})).total,1);
    f.sql.exec("DELETE FROM matter_assignments");assert.equal((await read(f,{status:"all"})).total,0);
    f.sql.exec("INSERT INTO matter_assignments VALUES('m','staff'); DELETE FROM staff_access_identities");assert.equal((await read(f,{status:"all"})).total,0);
    for(const role of ["accounts","client"])await assert.rejects(hearingOperationalPage(f.db,{...f.p,role}));
  }finally{f.sql.close();}
  const o=fixture();try{
    o.sql.exec("UPDATE matters SET status='archived' WHERE id='m'; INSERT INTO matters(id,matter_code,title) VALUES('empty','E','Empty matter')");
    assert.equal((await read(o,{matterId:"m",status:"all"})).total,3);assert.equal((await read(o,{matterId:"m",status:"week"})).total,0);
    const empty=await hearingMatterOverview(o.db,o.p,"empty",{day:date(0)});assert.equal(empty.matter.status,"active");assert.equal(empty.nextListing,null);assert.equal(empty.counts.upcoming,0);
    o.sql.exec("UPDATE users SET status='suspended'");assert.equal((await read(o,{status:"all"})).total,0);
  }finally{o.sql.close();}
});
test("HW-02B.4 bounded deterministic pagination and strict canonical query parsing",async()=>{
  const f=fixture();try{
    for(let i=0;i<52;i++)seedListing(f,"page-"+String(i).padStart(3,"0"),1,{time:i%2===0?"09:00":null});
    const one=await read(f,{matterId:"m",status:"upcoming"}),two=await read(f,{matterId:"m",status:"upcoming",page:2}),three=await read(f,{matterId:"m",status:"upcoming",page:9999999});
    assert.equal(one.total,54);assert.equal(one.pages,3);assert.equal(one.records.length,25);assert.equal(two.records.length,25);assert.equal(three.page,3);assert.equal(three.records.length,4);
    const ids=[...one.records,...two.records,...three.records].map(r=>r.id);assert.equal(new Set(ids).size,54);assert.equal(ids[0],"page-000");assert.equal(ids.at(-1),"future");
    const parse=q=>parseHearingOperationalQuery(new URL("https://portal-staging.chambersofak.in/office/hearings"+q));
    assert.deepEqual(parse(""),{status:"week",matterId:null,page:1});
    assert.deepEqual(parse("?status=overdue&matter_id=m&page=2"),{status:"overdue",matterId:"m",page:2});
    for(const q of ["?status=__proto__","?status=all&status=week","?page=0","?page=01","?page=10000000","?matter_id=","?private_notes=yes","?matter_id=m&matter_id=other"])assert.equal(parse(q),null,q);
    await assert.rejects(read(f,{status:"__proto__"}));await assert.rejects(read(f,{page:0}));await assert.rejects(read(f,{day:"2026-02-29"}));
  }finally{f.sql.close();}
});
test("HW-02B.4 inconsistent current snapshot and malformed legacy combinations fail closed in operational queues",async()=>{
  const f=fixture();try{
    assert.equal((await f.post(await f.form())).status,303);
    f.sql.exec("UPDATE hearing_followups SET next_note='Unexpected alteration' WHERE source_hearing_id='source'");
    seedListing(f,"invalid-status",-1,{status:"cancelled",disposition:"heard"});
    f.sql.exec("INSERT INTO hearings(id,matter_id,hearing_date) VALUES('invalid-date','m','2026-02-30')");
    const all=await read(f,{matterId:"m",status:"all"});
    assert.equal(all.counts["date-awaited"],0);assert.equal(all.counts.overdue,0);assert.equal(all.diagnostics.inconsistent,3);
    assert.equal(all.records.find(r=>r.id==="source").followup_state,"inconsistent");
    assert.equal(all.records.find(r=>r.id==="invalid-status").listing_status,"inconsistent");
    assert.equal(all.records.find(r=>r.id==="invalid-date").listing_status,"inconsistent");
  }finally{f.sql.close();}
});

test("HW-02B.4 incomplete canonical snapshot does not qualify as an awaited action",async()=>{
  const f=fixture();try{
    assert.equal((await f.post(await f.form())).status,303);
    const before=await read(f,{matterId:"m",status:"date-awaited"});assert.equal(before.total,1);
    f.sql.exec("UPDATE hearing_followup_history SET resulting_snapshot=json_remove(resulting_snapshot,'$.successor_time') WHERE source_hearing_id='source'");
    const page=await read(f,{matterId:"m",status:"all"});
    assert.equal(page.counts["date-awaited"],0);assert.equal(page.diagnostics.inconsistent,1);
    assert.equal(page.records.find(r=>r.id==="source").followup_state,"inconsistent");
  }finally{f.sql.close();}
});
test("HW-02B.4 impossible edge chronology or successor lifecycle is not projected as a valid link",async()=>{
  const f=fixture();try{
    assert.equal((await f.post(await f.form({next_kind:"date_fixed",successor_mode:"link",successor_id:"target",successor_revision:"initial"}))).status,303);
    const show=async()=>{const page=await read(f,{matterId:"m",status:"all"});return page.records.find(r=>r.id==="source");};
    assert.equal((await show()).successor_id,"target");
    f.sql.exec("UPDATE hearings SET status='cancelled',disposition='heard' WHERE id='target'");
    assert.equal((await show()).followup_state,"inconsistent");assert.equal((await show()).successor_id,null);
    f.sql.exec("UPDATE hearings SET status='scheduled',disposition=NULL WHERE id='target'");
    assert.equal((await show()).followup_state,"recorded");
    const earlier=date(-2);
    f.sql.prepare("UPDATE hearings SET hearing_date=? WHERE id='target'").run(earlier);
    f.sql.prepare("UPDATE hearing_followup_history SET resulting_snapshot=json_set(resulting_snapshot,'$.successor_date',?) WHERE source_hearing_id='source'").run(earlier);
    assert.equal((await show()).followup_state,"inconsistent");
    assert.equal((await show()).successor_id,null);
    const invalid=await read(f,{matterId:"m",status:"all"});
    assert.equal(invalid.records.find(r=>r.id==="target").predecessor_id,null);
  }finally{f.sql.close();}
});
