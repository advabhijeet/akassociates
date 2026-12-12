import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
const dir=new URL("../database/migrations/",import.meta.url);
const migration="0017_hearing_followups.sql";
const apply=(db,n)=>db.exec(readFileSync(new URL(n,dir),"utf8"));
const legacyNames=readdirSync(dir).filter(n=>/^00(?:0[1-9]|1[0-6])_.*\.sql$/.test(n)).sort();
const tables=db=>db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND substr(name,1,7)<>'sqlite_' ORDER BY name").all().map(r=>r.name);
const snapshot=(db,names)=>Object.fromEntries(names.map(n=>[n,db.prepare('SELECT * FROM "'+n+'" ORDER BY rowid').all()]));
const fk=db=>assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(),[]);
function fixture(){
  const db=new DatabaseSync(":memory:");db.exec("PRAGMA foreign_keys=ON");
  assert.equal(legacyNames.length,16);
  for(const name of legacyNames)apply(db,name);
  db.exec("INSERT INTO users(id,issuer,subject,email,role,status) VALUES('owner','test','owner','owner@example.test','owner','active'),('client','test','client','client@example.test','client','active'); INSERT INTO clients(id,client_code,display_name,client_type) VALUES('c','C','Synthetic client','individual'); INSERT INTO client_memberships(client_id,user_id) VALUES('c','client'); INSERT INTO matters(id,matter_code,title) VALUES('m','M','Synthetic matter'),('other','OTHER','Other matter'); INSERT INTO matter_clients VALUES('m','c');");
  db.exec("INSERT INTO hearings(id,matter_id,hearing_date,status,disposition,purpose,internal_notes,shared_notes,outcome,cancellation_reason) VALUES('source','m','2026-12-01','completed','adjourned','Arguments','PRIVATE OWNER NOTE','Shared synthetic note','Adjourned by Court',NULL),('heard','m','2026-12-02','completed','heard','Arguments',NULL,NULL,'Arguments heard',NULL),('cancelled','m','2026-12-03','cancelled',NULL,'Listing',NULL,NULL,NULL,'Court not sitting'),('legacy','m','2026-11-30','completed',NULL,'Legacy listing',NULL,NULL,NULL,NULL),('next','m','2026-12-14','scheduled',NULL,'Further arguments',NULL,NULL,NULL,NULL),('next2','m','2026-12-21','scheduled',NULL,'Further arguments',NULL,NULL,NULL,NULL),('foreign','other','2026-12-14','scheduled',NULL,'Other listing',NULL,NULL,NULL,NULL);");
  db.exec("INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) VALUES('draft','owner','hearing.save-draft','hearing','source'),('pub','owner','hearing.publish','hearing','source'); INSERT INTO hearing_client_draft_versions(audit_id,hearing_id,hearing_revision,matter_revision,summary,case_title,actor_email) VALUES('draft','source','initial','initial','Approved synthetic update','Synthetic matter','owner@example.test'); INSERT INTO hearing_client_drafts(hearing_id,version_id) VALUES('source','draft'); UPDATE hearings SET revision='pub',client_summary='Approved synthetic update',published_at='2026-12-01 12:00:00',published_by='owner' WHERE id='source'; INSERT INTO hearing_publications(audit_id,hearing_id,summary,hearing_date,hearing_status,case_title,draft_version_id) VALUES('pub','source','Approved synthetic update','2026-12-01','completed','Synthetic matter','draft'); INSERT INTO hearing_publication_clients VALUES('pub','c');");
  const names=tables(db),before=snapshot(db,names);
  const oldSchema=db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all();
  apply(db,migration);
  assert.deepEqual(snapshot(db,names),before);
  for(const old of oldSchema)assert.deepEqual(db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name=?").get(old.name),old);
  assert.deepEqual(tables(db).filter(t=>!names.includes(t)),["hearing_followup_history","hearing_followups"]);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM hearing_followups").get().n,0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM hearing_followup_history").get().n,0);
  fk(db);return db;
}
const snap=(kind="date_awaited",successor=null)=>JSON.stringify({next_kind:kind,successor_hearing_id:successor});
function audit(db,id,source,action="update",type="hearing"){
  db.prepare("INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) VALUES(?,'owner',?,?,?)").run(id,"hearing.followup."+action,type,source);
}
function history(db,id,source="source",opts={}){
  const f={matter:"m",previous:null,action:"update",before:null,after:snap(),email:"owner@example.test",name:"Synthetic Owner",reason:null,...opts};
  db.prepare("INSERT INTO hearing_followup_history(audit_id,source_hearing_id,matter_id,previous_revision_audit_id,audit_action,previous_snapshot,resulting_snapshot,actor_email,actor_name,reason) VALUES(?,?,?,?,?,?,?,?,?,?)").run(id,source,f.matter,f.previous,"hearing.followup."+f.action,f.before,f.after,f.email,f.name,f.reason);
}
function current(db,id,source="source",opts={}){
  const f={matter:"m",reasonCode:"court_direction",kind:"date_awaited",successor:null,note:null,sameDay:0,earlier:null,...opts};
  db.prepare("INSERT INTO hearing_followups(source_hearing_id,matter_id,revision_audit_id,reason_code,next_kind,successor_hearing_id,next_note,same_day_confirmed,earlier_date_reason) VALUES(?,?,?,?,?,?,?,?,?)").run(source,f.matter,id,f.reasonCode,f.kind,f.successor,f.note,f.sameDay,f.earlier);
}
function root(db,id="a",source="source",opts={}){
  audit(db,id,source);history(db,id,source,{after:snap(opts.kind,opts.successor)});current(db,id,source,opts);
}
test("HW-02B.1 additive migration preserves every existing table and approved publication, without seeding follow-ups",()=>{
  const db=fixture();try{
    const p=db.prepare("SELECT h.revision,h.published_at,p.summary,p.draft_version_id FROM hearings h JOIN hearing_publications p ON p.audit_id=h.revision WHERE h.id='source'").get();
    assert.equal(p.revision,"pub");assert.equal(p.published_at,"2026-12-01 12:00:00");assert.equal(p.summary,"Approved synthetic update");assert.equal(p.draft_version_id,"draft");
    assert.equal(db.prepare("SELECT disposition FROM hearings WHERE id='legacy'").get().disposition,null);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM hearing_publication_clients").get().n,1);
    fk(db);
  }finally{db.close();}
});
test("HW-02B.1 explicit next actions and linear history preserve source identity and independent revision",()=>{
  const db=fixture();try{
    root(db);
    audit(db,"b","source","resolve");history(db,"b","source",{previous:"a",action:"resolve",before:snap(),after:snap("date_fixed","next"),reason:"Date communicated"});
    db.exec("UPDATE hearing_followups SET revision_audit_id='b',next_kind='date_fixed',successor_hearing_id='next' WHERE source_hearing_id='source'");
    assert.equal(db.prepare("SELECT revision FROM hearings WHERE id='source'").get().revision,"pub");
    assert.equal(db.prepare("SELECT resulting_snapshot FROM hearing_followup_history WHERE audit_id='a'").get().resulting_snapshot,snap());
    root(db,"reserved","heard",{reasonCode:null,kind:"order_awaited"});
    root(db,"cancel","cancelled",{reasonCode:"court_not_sitting",kind:"date_fixed",successor:"next2"});
    audit(db,"enrich","legacy","enrich");history(db,"enrich","legacy",{action:"enrich",reason:"Verified legacy facts",after:snap("disposed")});
    current(db,"enrich","legacy",{reasonCode:null,kind:"disposed"});
    assert.equal(db.prepare("SELECT COUNT(*) n FROM hearing_followups").get().n,4);fk(db);
  }finally{db.close();}
});
test("HW-02B.1 constraints reject malformed actions, missing successors, cross-matter and duplicate links",()=>{
  const db=fixture();try{
    audit(db,"a","source");history(db,"a");
    for(const opts of [{kind:"unknown"},{kind:"date_fixed"},{kind:"date_fixed",successor:"source"},{kind:"date_fixed",successor:"foreign"},{kind:"date_fixed",successor:"missing"},{kind:"date_awaited",successor:"next"},{kind:"disposed",successor:"next"},{sameDay:1},{earlier:"Earlier"},{sameDay:2},{reasonCode:"unknown"},{note:" "},{note:"x".repeat(501)},{kind:"date_fixed",successor:"next",sameDay:1,earlier:"Earlier"},{kind:"date_fixed",successor:"next",earlier:" "},{matter:"other"}]){
      assert.throws(()=>current(db,"a","source",opts),JSON.stringify(opts));
    }
    current(db,"a","source",{kind:"date_fixed",successor:"next"});
    audit(db,"other-a","heard");history(db,"other-a","heard");
    assert.throws(()=>current(db,"other-a","heard",{reasonCode:null,kind:"date_fixed",successor:"next"}));
    current(db,"other-a","heard",{reasonCode:null,kind:"order_awaited",successor:"next2"});
    assert.throws(()=>db.exec("UPDATE hearing_followups SET revision_audit_id='other-a' WHERE source_hearing_id='source'"));
    assert.throws(()=>db.exec("UPDATE hearing_followups SET successor_hearing_id='foreign' WHERE source_hearing_id='source'"));
    fk(db);
  }finally{db.close();}
});
test("HW-02B.1 history links require matching audit resource, valid JSON, single root and nonforking predecessor",()=>{
  const db=fixture();try{
    audit(db,"a","source");history(db,"a");current(db,"a");
    audit(db,"other-a","heard");history(db,"other-a","heard");
    audit(db,"wrong-resource","heard");assert.throws(()=>history(db,"wrong-resource","source"));
    audit(db,"wrong-type","source","update","matter");assert.throws(()=>history(db,"wrong-type"));
    audit(db,"root2","source");assert.throws(()=>history(db,"root2"));
    audit(db,"b","source","correct");
    const correction={previous:"a",action:"correct",before:snap(),after:snap("date_awaited"),reason:"Correction"};
    for(const bad of [{...correction,previous:"other-a"},{...correction,previous:"b"},{...correction,previous:"missing"},{...correction,reason:null},{...correction,before:null},{...correction,after:"["},{...correction,after:"[]"},{...correction,email:" "},{...correction,reason:"x".repeat(501)}])assert.throws(()=>history(db,"b","source",bad));
    history(db,"b","source",correction);
    audit(db,"fork","source","correct");assert.throws(()=>history(db,"fork","source",correction));
    db.exec("UPDATE hearing_followups SET revision_audit_id='b' WHERE source_hearing_id='source'");
    assert.throws(()=>db.exec("DELETE FROM hearing_followup_history WHERE audit_id='a'"));
    assert.throws(()=>db.exec("DELETE FROM audit_events WHERE id='b'"));
    assert.equal(db.prepare("SELECT COUNT(*) n FROM hearing_followup_history WHERE source_hearing_id='source'").get().n,2);fk(db);
  }finally{db.close();}
});
test("HW-02B.1 failed follow-up link rolls back synthetic source, successor and audit writes",()=>{
  const db=fixture();try{
    const names=tables(db),before=snapshot(db,names);
    db.exec("BEGIN");
    try{
      db.exec("UPDATE hearings SET revision='new' WHERE id='source'; INSERT INTO hearings(id,matter_id,hearing_date) VALUES('new-child','m','2026-12-30')");
      audit(db,"a","source");history(db,"a");current(db,"a","source",{kind:"date_fixed",successor:"new-child"});
      audit(db,"b","heard");history(db,"b","heard");
      assert.throws(()=>current(db,"b","heard",{reasonCode:null,kind:"date_fixed",successor:"new-child"}));
    }finally{db.exec("ROLLBACK");}
    assert.deepEqual(snapshot(db,names),before);fk(db);
  }finally{db.close();}
});
