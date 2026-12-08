import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync} from "node:fs";
const dir=new URL("../database/migrations/",import.meta.url);
const apply=(db,n)=>db.exec(readFileSync(new URL(n,dir),"utf8"));
const all=(db,t)=>db.prepare("SELECT * FROM "+t+" ORDER BY rowid").all();
const oldTables=["users","clients","matters","matter_clients","audit_events","billing_profiles","billing_profile_versions"];
const newTables=["fee_arrangements","fee_arrangement_versions","fee_arrangement_current","fee_arrangement_components","fee_arrangement_instalments"];
const snapshot=(db,tables)=>Object.fromEntries(tables.map(t=>[t,all(db,t)]));
function fixture(){
  const db=new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys=ON");
  for(const n of readdirSync(dir).filter(n=>/^00(?:0[1-9]|1[0-4])_.*\.sql$/.test(n)).sort())apply(db,n);
  db.exec(`INSERT INTO users(id,issuer,subject,email,role,status) VALUES('o','synthetic','o','owner@example.test','owner','active');
    INSERT INTO clients(id,client_code,display_name,client_type) VALUES('a','A','Synthetic A','individual'),('b','B','Synthetic B','company');
    INSERT INTO matters(id,matter_code,title) VALUES('m','M','Synthetic');
    INSERT INTO matter_clients VALUES('m','a');
    INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) VALUES('pa','o','billing.profile.create','billing-profile','a'),('pb','o','billing.profile.create','billing-profile','b');
    INSERT INTO billing_profile_versions(audit_id,client_id,audit_action,billing_name) VALUES('pa','a','billing.profile.create','A'),('pb','b','billing.profile.create','B');
    INSERT INTO billing_profiles VALUES('a','pa'),('b','pb');`);
  const before=snapshot(db,oldTables);
  apply(db,"0015_fee_arrangements.sql");
  assert.deepEqual(snapshot(db,oldTables),before);
  return db;
}
function audit(db,id,arr,action="billing.fee.create",type="fee-arrangement"){
  db.prepare("INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) VALUES(?,'o',?,?,?)").run(id,action,type,arr);
}
function version(db,id,arr,options={}){
  const f={client:"a",profile:"pa",previous:null,action:"billing.fee.create",status:"active",agreed:"2026-12-08",start:"2026-12-08",end:null,scope:"Synthetic professional services",basis:"Synthetic agreement",reason:null,principal:null,currency:"INR",...options};
  db.prepare("INSERT INTO fee_arrangement_versions(audit_id,arrangement_id,client_id,billing_profile_version_id,previous_version_id,audit_action,status,agreed_on,effective_start_on,effective_end_on,scope,agreement_basis,reason,schedule_principal_paise,currency) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .run(id,arr,f.client,f.profile,f.previous,f.action,f.status,f.agreed,f.start,f.end,f.scope,f.basis,f.reason,f.principal,f.currency);
}
function root(db,arr="f",id="v1",client="a",profile="pa",matter="m"){
  db.prepare("INSERT INTO fee_arrangements VALUES(?,?,?)").run(arr,client,matter);
  audit(db,id,arr);version(db,id,arr,{client,profile});
  db.prepare("INSERT INTO fee_arrangement_current VALUES(?,?)").run(arr,id);
}
const fk=db=>assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(),[]);
test("P04.2B additive upgrade retains P04.1 profiles and legal data without seeding arrangements",()=>{
  const db=fixture();try{for(const t of newTables)assert.equal(all(db,t).length,0);fk(db);}finally{db.close();}
});
test("P04.2B fee version identity, audit linkage, linear chain and terminal status",()=>{
  const db=fixture();try{
    root(db);root(db,"other","other-v","b","pb",null);
    assert.throws(()=>db.exec("UPDATE fee_arrangement_current SET version_id='other-v' WHERE arrangement_id='f'"));
    audit(db,"root2","f");assert.throws(()=>version(db,"root2","f"));
    audit(db,"wrong","other","billing.fee.revise");
    assert.throws(()=>version(db,"wrong","f",{previous:"v1",action:"billing.fee.revise",reason:"Correction"}));
    audit(db,"v2","f","billing.fee.revise");
    const rev={previous:"v1",action:"billing.fee.revise",reason:"Correction"};
    assert.throws(()=>version(db,"v2","f",{...rev,profile:"pb"}));
    assert.throws(()=>version(db,"v2","f",{...rev,client:"b",profile:"pb"}));
    assert.throws(()=>version(db,"v2","f",{...rev,previous:"other-v"}));
    assert.throws(()=>version(db,"v2","f",{...rev,reason:null}));
    version(db,"v2","f",{...rev,scope:"Revised terms"});
    db.exec("UPDATE fee_arrangement_current SET version_id='v2' WHERE arrangement_id='f'");
    audit(db,"fork","f","billing.fee.revise");assert.throws(()=>version(db,"fork","f",rev));
    audit(db,"v3","f","billing.fee.end");
    const end={previous:"v2",action:"billing.fee.end",status:"ended",reason:"Engagement ended"};
    assert.throws(()=>version(db,"v3","f",end));
    version(db,"v3","f",{...end,end:"2026-12-31"});
    db.exec("UPDATE fee_arrangement_current SET version_id='v3' WHERE arrangement_id='f'");
    audit(db,"restart","f","billing.fee.revise");assert.throws(()=>version(db,"restart","f",{...rev,previous:"v3"}));
    assert.equal(db.prepare("SELECT scope FROM fee_arrangement_versions WHERE audit_id='v1'").get().scope,"Synthetic professional services");
    assert.throws(()=>db.exec("DELETE FROM audit_events WHERE id='v1'"));
    db.exec("UPDATE clients SET status='archived' WHERE id='a'; UPDATE matters SET status='closed' WHERE id='m'; DELETE FROM matter_clients WHERE matter_id='m' AND client_id='a'");
    assert.equal(db.prepare("SELECT version_id FROM fee_arrangement_current WHERE arrangement_id='f'").get().version_id,"v3");fk(db);
  }finally{db.close();}
});
test("P04.2B fee dates, field bounds, money and child identity",()=>{
  const db=fixture();try{
    db.exec("INSERT INTO fee_arrangements VALUES('f','a',NULL)");audit(db,"v1","f");
    for(const bad of [{agreed:"2026-02-30"},{start:"2026-2-01"},{start:"2025-02-29"},{end:"2026-12-07"},{scope:" "},{basis:"x".repeat(1001)},{currency:"USD"},{principal:0},{principal:1.5}]){
      assert.throws(()=>version(db,"v1","f",bad));
    }
    version(db,"v1","f",{agreed:"2024-02-29",principal:300});
    const component=db.prepare("INSERT INTO fee_arrangement_components VALUES(?,?,?,?,?)");
    for(const [id,n,basis,label,amount] of [["missing",1,"fixed","Fee",100],["v1",0,"fixed","Fee",100],["v1",51,"fixed","Fee",100],["v1",1,"contingent","Fee",100],["v1",1,"fixed"," ",100],["v1",1,"fixed","Fee",0],["v1",1,"fixed","Fee",1.25],["v1",1,"fixed","Fee",9007199254740992]])assert.throws(()=>component.run(id,n,basis,label,amount));
    component.run("v1",1,"fixed","Fee",300);
    assert.throws(()=>component.run("v1",1,"fixed","Duplicate",100));
    const inst=db.prepare("INSERT INTO fee_arrangement_instalments VALUES(?,?,?,?)");
    for(const [id,n,due,amt] of [["missing",1,"2026-12-09",100],["v1",61,"2026-12-09",100],["v1",1,"2026-02-30",100],["v1",1,"2026-12-09",-100]])assert.throws(()=>inst.run(id,n,due,amt));
    inst.run("v1",1,"2026-12-09",100);inst.run("v1",2,"2026-12-10",200);
    assert.equal(db.prepare("SELECT SUM(amount_paise) n FROM fee_arrangement_instalments").get().n,300);fk(db);
  }finally{db.close();}
});
test("P04.2B failed child write rolls back arrangement, audit and version transaction",()=>{
  const db=fixture();try{
    const before=snapshot(db,[...oldTables,...newTables]);
    db.exec("BEGIN");
    try{
      root(db);
      db.exec("INSERT INTO fee_arrangement_components VALUES('v1',1,'fixed','Fee',100)");
      assert.throws(()=>db.exec("INSERT INTO fee_arrangement_instalments VALUES('v1',1,'2026-12-09',0)"));
    }finally{db.exec("ROLLBACK");}
    assert.deepEqual(snapshot(db,[...oldTables,...newTables]),before);fk(db);
  }finally{db.close();}
});
