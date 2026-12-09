import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
const dir=new URL("../database/migrations/",import.meta.url);
function fixture(){
  const db=new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  for(const name of readdirSync(dir).filter(n=>/^00(?:0[1-9]|1[0-3])_.*\.sql$/.test(n)).sort())
    db.exec(readFileSync(new URL(name,dir),"utf8"));
  db.exec("INSERT INTO users(id,issuer,subject,email,role,status) VALUES('o','synthetic','o','owner@example.test','owner','active'); INSERT INTO clients(id,client_code,display_name,client_type) VALUES('a','A','Synthetic A','company'),('b','B','Synthetic B','individual'); INSERT INTO matters(id,matter_code,title) VALUES('m','M','Synthetic'); INSERT INTO matter_clients VALUES('m','a'); INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) VALUES('old','o','client.create','client','a');");
  const before=snapshot(db);
  db.exec(readFileSync(new URL("0014_billing_profiles.sql",dir),"utf8"));
  assert.deepEqual(snapshot(db),before);
  return db;
}
function snapshot(db){
  return Object.fromEntries(["users","clients","matters","matter_clients","audit_events"].map(t=>[t,db.prepare("SELECT * FROM "+t+" ORDER BY rowid").all()]));
}
function audit(db,id,client,action="billing.profile.create",type="billing-profile"){
  db.prepare("INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) VALUES(?,'o',?,?,?)").run(id,action,type,client);
}
function version(db,id,client,previous=null,name="Synthetic billing",address=null,reason=null,action=previous===null?"billing.profile.create":"billing.profile.revise"){
  db.prepare("INSERT INTO billing_profile_versions(audit_id,client_id,previous_version_id,audit_action,billing_name,billing_address,reason) VALUES(?,?,?,?,?,?,?)").run(id,client,previous,action,name,address,reason);
}
test("P04.1B additive upgrade preserves existing records and creates no financial profiles",()=>{
  const db=fixture();try{
    assert.equal(db.prepare("SELECT COUNT(*) n FROM billing_profiles").get().n,0);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM billing_profile_versions").get().n,0);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(),[]);
  }finally{db.close();}
});
test("P04.1B profile revision chain and current version remain client-specific",()=>{
  const db=fixture();try{
    audit(db,"a1","a");version(db,"a1","a");
    db.exec("INSERT INTO billing_profiles VALUES('a','a1')");
    audit(db,"a2","a","billing.profile.revise");version(db,"a2","a","a1","Updated synthetic",null,"Correct billing name");
    db.exec("UPDATE billing_profiles SET version_id='a2' WHERE client_id='a'");
    assert.equal(db.prepare("SELECT billing_name FROM billing_profile_versions WHERE audit_id='a1'").get().billing_name,"Synthetic billing");
    assert.equal(db.prepare("SELECT version_id FROM billing_profiles WHERE client_id='a'").get().version_id,"a2");
    audit(db,"b1","b");version(db,"b1","b");
    assert.throws(()=>db.exec("UPDATE billing_profiles SET version_id='b1' WHERE client_id='a'"));
    audit(db,"fork","a","billing.profile.revise");assert.throws(()=>version(db,"fork","a","a1","Fork",null,"Reason"));
    audit(db,"cross","a","billing.profile.revise");assert.throws(()=>version(db,"cross","a","b1","Cross",null,"Reason"));
    audit(db,"root2","a");assert.throws(()=>version(db,"root2","a"));
    assert.throws(()=>db.exec("DELETE FROM billing_profile_versions WHERE audit_id='a2'"));
    assert.throws(()=>db.exec("DELETE FROM audit_events WHERE id='a1'"));
    db.exec("UPDATE clients SET status='archived' WHERE id='a'");
    assert.equal(db.prepare("SELECT version_id FROM billing_profiles WHERE client_id='a'").get().version_id,"a2");
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(),[]);
  }finally{db.close();}
});
test("P04.1B profile audit identity, valid fields and failed transaction rollback",()=>{
  const db=fixture();try{
    assert.throws(()=>version(db,"missing","a"));
    audit(db,"wrong-client","b");assert.throws(()=>version(db,"wrong-client","a"));
    audit(db,"wrong-action","a","client.edit");assert.throws(()=>version(db,"wrong-action","a"));
    audit(db,"wrong-type","a","billing.profile.create","client");assert.throws(()=>version(db,"wrong-type","a"));
    audit(db,"root","a");
    for(const [name,address] of [[" ",null],["x".repeat(201),null],["Valid"," "],["Valid","x".repeat(2001)]])
      assert.throws(()=>version(db,"root","a",null,name,address));
    version(db,"root","a");
    db.exec("INSERT INTO billing_profiles VALUES('a','root')");
    audit(db,"rev","a","billing.profile.revise");
    assert.throws(()=>version(db,"rev","a","root","Valid",null,null));
    const before=snapshot(db);
    db.exec("BEGIN");
    try{
      audit(db,"rollback","a","billing.profile.revise");version(db,"rollback","a","root","Updated",null,"Correction");
      assert.throws(()=>db.exec("UPDATE billing_profiles SET version_id='missing' WHERE client_id='a'"));
    }finally{db.exec("ROLLBACK");}
    assert.deepEqual(snapshot(db),before);
    assert.equal(db.prepare("SELECT COUNT(*) n FROM billing_profile_versions").get().n,1);
    assert.equal(db.prepare("SELECT version_id FROM billing_profiles WHERE client_id='a'").get().version_id,"root");
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(),[]);
  }finally{db.close();}
});
