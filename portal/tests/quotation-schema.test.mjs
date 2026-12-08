import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
const dir=new URL("../database/migrations/",import.meta.url);
const apply=(db,n)=>db.exec(readFileSync(new URL(n,dir),"utf8"));
const oldTables=["users","clients","matters","matter_clients","audit_events","billing_profiles","billing_profile_versions","fee_arrangements","fee_arrangement_versions","fee_arrangement_current","fee_arrangement_components","fee_arrangement_instalments"];
const quoteTables=["fee_quotations","fee_quotation_versions","fee_quotation_current","fee_quotation_components","fee_quotation_instalments"];
const snapshot=(db,tables)=>Object.fromEntries(tables.map(t=>[t,db.prepare("SELECT * FROM "+t+" ORDER BY rowid").all()]));
function fixture(){
  const db=new DatabaseSync(":memory:");db.exec("PRAGMA foreign_keys=ON");
  for(const n of readdirSync(dir).filter(n=>/^00(?:0[1-9]|1[0-5])_.*\.sql$/.test(n)).sort())apply(db,n);
  db.exec("INSERT INTO users(id,issuer,subject,email,role,status) VALUES('o','test','o','owner@example.test','owner','active'); INSERT INTO clients(id,client_code,display_name,client_type) VALUES('a','A','Synthetic A','individual'),('b','B','Synthetic B','company'); INSERT INTO matters(id,matter_code,title) VALUES('m','M','Synthetic'); INSERT INTO matter_clients VALUES('m','a'); INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) VALUES('pa','o','billing.profile.create','billing-profile','a'),('pb','o','billing.profile.create','billing-profile','b'),('f1','o','billing.fee.create','fee-arrangement','f'); INSERT INTO billing_profile_versions(audit_id,client_id,audit_action,billing_name) VALUES('pa','a','billing.profile.create','A'),('pb','b','billing.profile.create','B'); INSERT INTO billing_profiles VALUES('a','pa'),('b','pb'); INSERT INTO fee_arrangements VALUES('f','a','m'); INSERT INTO fee_arrangement_versions(audit_id,arrangement_id,client_id,billing_profile_version_id,audit_action,status,agreed_on,effective_start_on,scope,agreement_basis) VALUES('f1','f','a','pa','billing.fee.create','active','2024-01-01','2024-01-01','Synthetic fee','Synthetic agreement'); INSERT INTO fee_arrangement_current VALUES('f','f1'); INSERT INTO fee_arrangement_components VALUES('f1',1,'fixed','Agreed fee',100);");
  const before=snapshot(db,oldTables);apply(db,"0016_fee_quotations.sql");assert.deepEqual(snapshot(db,oldTables),before);return db;
}
function audit(db,id,q,action="create",type="fee-quotation"){
  db.prepare("INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) VALUES(?,'o',?,?,?)").run(id,"billing.quote."+action,type,q);
}
function version(db,id,q,opts={}){
  const f={client:"a",profile:"pa",previous:null,previousStatus:null,action:"create",status:"draft",proposed:"2024-01-01",valid:null,scope:"Synthetic proposal",terms:null,reason:null,principal:null,...opts};
  db.prepare("INSERT INTO fee_quotation_versions(audit_id,quotation_id,client_id,billing_profile_version_id,previous_version_id,previous_status,audit_action,status,proposed_on,valid_until,scope,payment_terms,reason,schedule_principal_paise) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)").run(id,q,f.client,f.profile,f.previous,f.previousStatus,"billing.quote."+f.action,f.status,f.proposed,f.valid,f.scope,f.terms,f.reason,f.principal);
}
function root(db,q="q",id="q1",client="a",profile="pa",matter="m"){
  db.prepare("INSERT INTO fee_quotations VALUES(?,?,?)").run(q,client,matter);audit(db,id,q);version(db,id,q,{client,profile});db.prepare("INSERT INTO fee_quotation_current(quotation_id,version_id,status) VALUES(?,?,'draft')").run(q,id);
}
const fk=db=>assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(),[]);
test("P04.2E.1 additive quotation schema preserves existing fee and legal records",()=>{
  const db=fixture();try{for(const t of quoteTables)assert.equal(db.prepare("SELECT COUNT(*) n FROM "+t).get().n,0);fk(db);}finally{db.close();}
});
test("P04.2E.1 approval, replacement draft, explicit supersession and withdrawal preserve history",()=>{
  const db=fixture();try{
    root(db);audit(db,"q2","q","approve");version(db,"q2","q",{previous:"q1",previousStatus:"draft",action:"approve",status:"approved"});
    assert.throws(()=>db.exec("UPDATE fee_quotation_current SET version_id='q2',status='approved' WHERE quotation_id='q'"));
    db.exec("UPDATE fee_quotation_current SET version_id='q2',status='approved',approved_version_id='q2' WHERE quotation_id='q'");
    audit(db,"q3","q","reopen");version(db,"q3","q",{previous:"q2",previousStatus:"approved",action:"reopen",reason:"New proposal",scope:"Revised proposal"});
    db.exec("UPDATE fee_quotation_current SET version_id='q3',status='draft' WHERE quotation_id='q'");
    assert.equal(db.prepare("SELECT approved_version_id FROM fee_quotation_current WHERE quotation_id='q'").get().approved_version_id,"q2");
    assert.throws(()=>db.exec("UPDATE fee_quotation_current SET approved_version_id='q3' WHERE quotation_id='q'"));
    audit(db,"q4","q","approve");version(db,"q4","q",{previous:"q3",previousStatus:"draft",action:"approve",status:"approved",scope:"Revised proposal"});
    db.exec("UPDATE fee_quotation_current SET version_id='q4',status='approved',approved_version_id='q4' WHERE quotation_id='q'");
    audit(db,"q5","q","withdraw");version(db,"q5","q",{previous:"q4",previousStatus:"approved",action:"withdraw",status:"withdrawn",reason:"Withdraw"});
    assert.throws(()=>db.exec("UPDATE fee_quotation_current SET version_id='q5',status='withdrawn' WHERE quotation_id='q'"));
    db.exec("UPDATE fee_quotation_current SET version_id='q5',status='withdrawn',approved_version_id=NULL WHERE quotation_id='q'");
    audit(db,"q6","q","reopen");assert.throws(()=>version(db,"q6","q",{previous:"q5",previousStatus:"approved",action:"reopen",reason:"Restart"}));
    assert.equal(db.prepare("SELECT scope FROM fee_quotation_versions WHERE audit_id='q2'").get().scope,"Synthetic proposal");
    assert.equal(db.prepare("SELECT COUNT(*) n FROM fee_arrangements").get().n,1);fk(db);
  }finally{db.close();}
});
test("P04.2E.1 quotation rejects invalid transitions, mismatched audit/profile and malformed terms",()=>{
  const db=fixture();try{
    root(db);root(db,"other","other1","b","pb",null);
    audit(db,"bad","q","revise");
    const rev={previous:"q1",previousStatus:"draft",action:"revise",reason:"Correction"};
    for(const o of [{...rev,profile:"pb"},{...rev,client:"b",profile:"pb"},{...rev,previous:"other1"},{...rev,previousStatus:null},{...rev,reason:null},{...rev,status:"approved"},{...rev,valid:"2023-12-31"},{...rev,proposed:"2024-02-30"},{...rev,scope:" "},{...rev,principal:1.5}])assert.throws(()=>version(db,"bad","q",o));
    audit(db,"wrong","other","revise");assert.throws(()=>version(db,"wrong","q",rev));
    version(db,"bad","q",rev);
    audit(db,"fork","q","revise");assert.throws(()=>version(db,"fork","q",rev));
    audit(db,"second-root","q");assert.throws(()=>version(db,"second-root","q"));
    assert.throws(()=>db.exec("UPDATE fee_quotation_current SET version_id='other1' WHERE quotation_id='q'"));
    assert.throws(()=>db.exec("INSERT INTO fee_quotation_components VALUES('q1',1,'fixed','Fee',0)"));
    assert.throws(()=>db.exec("INSERT INTO fee_quotation_components VALUES('q1',1,'contingent','Fee',100)"));
    assert.throws(()=>db.exec("INSERT INTO fee_quotation_instalments VALUES('q1',1,'2024-02-30',100)"));
    assert.throws(()=>db.exec("INSERT INTO fee_quotation_components VALUES('q1',51,'fixed','Fee',100)"));
    db.exec("INSERT INTO fee_quotation_components VALUES('q1',1,'fixed','Fee',100)");
    assert.throws(()=>db.exec("DELETE FROM audit_events WHERE id='q1'"));
    db.exec("UPDATE clients SET status='archived' WHERE id='a'; UPDATE matters SET status='closed' WHERE id='m'; DELETE FROM matter_clients WHERE matter_id='m' AND client_id='a'");fk(db);
  }finally{db.close();}
});
test("P04.2E.1 failed child write rolls back quotation identity, audit, snapshot and pointer",()=>{
  const db=fixture();try{const before=snapshot(db,[...oldTables,...quoteTables]);db.exec("BEGIN");try{
    root(db);db.exec("INSERT INTO fee_quotation_components VALUES('q1',1,'fixed','Fee',100)");
    assert.throws(()=>db.exec("INSERT INTO fee_quotation_instalments VALUES('q1',1,'2024-01-01',0)"));
  }finally{db.exec("ROLLBACK");}assert.deepEqual(snapshot(db,[...oldTables,...quoteTables]),before);fk(db);}finally{db.close();}
});
