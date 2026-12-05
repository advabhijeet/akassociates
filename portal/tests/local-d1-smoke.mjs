// Local-only D1 acceptance. Uses the Miniflare bundled with the explicitly
// installed Wrangler toolchain, not a Cloudflare account or the staging DB.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {clientFormToken,mutateClient} from "../src/client-mutations.mjs";
import {matterFormToken,mutateMatter} from "../src/matter-mutations.mjs";
import {assignmentFormToken,mutateAssignment} from "../src/assignment-mutations.mjs";
const tools=process.argv[2];
if(!tools)throw Error("Supply the isolated Wrangler installation directory");
const requireTool=createRequire(resolve(tools,"package.json"));
const requireWrangler=createRequire(requireTool.resolve("wrangler"));
const {Miniflare,convertV4MiniflareOptions}=requireWrangler("miniflare");
// Wrangler 4.171 bundles the config-based Miniflare API; use its official
// compatibility adapter, as Wrangler itself does for local D1 commands.
const mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:"export default { fetch() { return new Response('local synthetic only'); } }",compatibilityDate:"2026-12-01",d1Databases:{DB:"p03b-local-acceptance"}}));
const origin="https://portal-staging.chambersofak.in";
const p={userId:"synthetic-owner",role:"owner",status:"active",email:"owner@example.test"};
const access={issuer:"https://synthetic.cloudflareaccess.com",subject:"synthetic-access",email:p.email};
const raw="a".repeat(43);
try{
  const db=await mf.getD1Database("DB");
  const run=(sql,...args)=>db.prepare(sql).bind(...args).run();
  const first=(sql,...args)=>db.prepare(sql).bind(...args).first();
  async function migration(name){
    // These migration files contain ordinary semicolon-delimited SQL,
    // with only line comments and no triggers or semicolons in literals.
    const statements=readFileSync(new URL("../database/migrations/"+name,import.meta.url),"utf8")
      .replace(/^\s*--.*$/gm,"").split(";").map(s=>s.trim()).filter(Boolean)
      .filter(s=>!/^PRAGMA foreign_keys\s*=\s*ON$/i.test(s));
    await db.batch(statements.map(s=>db.prepare(s)));
  }
  for(const name of ["0001_foundation.sql","0002_authentication.sql","0003_auth_rate_windows.sql"])await migration(name);
  await run("INSERT INTO clients(id,client_code,display_name,client_type) VALUES(?,?,?,?)","existing","TEST-001","Synthetic existing","individual");
  await migration("0004_client_revision.sql");
  assert.equal((await first("SELECT revision FROM clients WHERE id=?","existing")).revision,"initial");
  assert.equal((await first("SELECT client_code FROM clients WHERE id=?","existing")).client_code,"TEST-001");
  await run("INSERT INTO users(id,issuer,subject,email,role,status) VALUES(?,?,?,?,?,?)",p.userId,"synthetic",p.userId,p.email,p.role,p.status);
  await run("INSERT INTO staff_access_identities(user_id,issuer,subject) VALUES(?,?,?)",p.userId,access.issuer,access.subject);
  const hash=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(raw))).toString("base64url");
  await run("INSERT INTO portal_sessions(token_hash,user_id,email,role,expires_at) VALUES(?,?,?,?,?)",hash,p.userId,p.email,p.role,Math.floor(Date.now()/1000)+600);
  const post=async(action,fields)=>mutateClient(db,p,access,raw,new Request(origin+"/office/clients/"+action,{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(fields)}),origin,action);
  const token=(action,id="",revision="")=>clientFormToken(raw,action,id,revision);
  const get=id=>first("SELECT * FROM clients WHERE id=?",id);
  const count=async()=>(await first("SELECT COUNT(*) AS n FROM audit_events")).n;
  const create={csrf:await token("create"),display_name:"Synthetic new client",client_type:"company"};
  const result=await post("create",create);
  assert.equal(result.status,303);
  assert.equal(await count(),1);
  assert.equal((await post("create",create)).status,409);
  const id=result.id,original=await get(id);
  const makeEdit=async name=>({csrf:await token("edit",id,original.revision),id,revision:original.revision,display_name:name,client_type:"company"});
  const edits=await Promise.all([makeEdit("Synthetic edit A"),makeEdit("Synthetic edit B")]);
  const competing=await Promise.all(edits.map(f=>post("edit",f)));
  assert.deepEqual(competing.map(r=>r.status).sort(),[303,409]);
  assert.equal(await count(),2);
  const updated=await get(id);
  assert.equal(updated.client_code,original.client_code);
  const archive={csrf:await token("archive",id,updated.revision),id,revision:updated.revision};
  await run("INSERT INTO matters(id,matter_code,title) VALUES(?,?,?)","synthetic-matter","M-TEST","Synthetic matter");
  await run("INSERT INTO matter_clients(matter_id,client_id) VALUES(?,?)","synthetic-matter",id);
  assert.equal((await post("archive",archive)).status,409);
  await run("UPDATE matters SET status='closed' WHERE id=?","synthetic-matter");
  // Force the second statement in the real D1 batch to fail. The first
  // statement must roll back, not merely report an error after committing.
  await run("CREATE TRIGGER synthetic_audit_failure BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END");
  await assert.rejects(post("archive",archive));
  assert.equal((await get(id)).revision,updated.revision);
  assert.equal((await get(id)).status,"active");
  assert.equal(await count(),2);
  await run("DROP TRIGGER synthetic_audit_failure");
  assert.equal((await post("archive",archive)).status,303);
  const archived=await get(id);
  assert.equal(archived.status,"archived");
  assert.equal((await post("restore",{csrf:await token("restore",id,archived.revision),id,revision:archived.revision})).status,303);
  assert.equal((await get(id)).status,"active");
  assert.equal((await get(id)).client_code,original.client_code);
  assert.equal(await count(),4);
  await run("DELETE FROM portal_sessions WHERE user_id=?",p.userId);
  assert.equal((await post("create",{...create,csrf:await token("create")})).status,409);
  assert.equal(await count(),4);
  // P03C.2 upgrade and multi-client transaction validation on actual local D1.
  await migration("0005_matter_revision.sql");
  assert.equal((await first("SELECT revision FROM matters WHERE id=?","synthetic-matter")).revision,"initial");
  await run("INSERT INTO portal_sessions(token_hash,user_id,email,role,expires_at) VALUES(?,?,?,?,?)",hash,p.userId,p.email,p.role,Math.floor(Date.now()/1000)+600);
  const matterDetails={title:"Synthetic multi-client matter",case_number:"",cnr_number:"",forum:"",jurisdiction:"",category:"",stage:""};
  const matterPost=async(action,fields,clients=[])=>{
    const body=new URLSearchParams(fields);for(const c of clients)body.append("client_id",c);
    return mutateMatter(db,p,access,raw,new Request(origin+"/office/matters/"+action,{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body}),origin,action);
  };
  const createMatter={...matterDetails,csrf:await matterFormToken(raw,"create")};
  const matterCounts=async()=>[(await first("SELECT COUNT(*) AS n FROM matters")).n,(await first("SELECT COUNT(*) AS n FROM matter_clients")).n,await count()];
  assert.deepEqual(await matterCounts(),[1,1,4]);
  await run("CREATE TRIGGER synthetic_link_failure BEFORE INSERT ON matter_clients WHEN NEW.client_id='existing' BEGIN SELECT RAISE(ABORT,'synthetic link failure'); END");
  await assert.rejects(matterPost("create",createMatter,[id,"existing"]));
  assert.deepEqual(await matterCounts(),[1,1,4]);
  await run("DROP TRIGGER synthetic_link_failure");
  await run("CREATE TRIGGER synthetic_audit_failure BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'synthetic matter audit failure'); END");
  await assert.rejects(matterPost("create",createMatter,[id,"existing"]));
  assert.deepEqual(await matterCounts(),[1,1,4]);
  await run("DROP TRIGGER synthetic_audit_failure");
  const createdMatter=await matterPost("create",createMatter,[id,"existing"]);
  assert.equal(createdMatter.status,303);assert.deepEqual(await matterCounts(),[2,3,5]);
  assert.equal((await matterPost("create",createMatter,[id,"existing"])).status,409);
  const m=await first("SELECT * FROM matters WHERE id=?",createdMatter.id);
  const editMatter=async title=>({...matterDetails,title,id:m.id,revision:m.revision,csrf:await matterFormToken(raw,"edit",m.id,m.revision)});
  const matterEdits=await Promise.all([editMatter("Synthetic edit A"),editMatter("Synthetic edit B")]);
  const matterResults=await Promise.all(matterEdits.map(f=>matterPost("edit",f)));
  assert.deepEqual(matterResults.map(r=>r.status).sort(),[303,409]);
  assert.deepEqual(await matterCounts(),[2,3,6]);
  assert.equal((await first("SELECT matter_code FROM matters WHERE id=?",m.id)).matter_code,m.matter_code);
  const archiveExisting={id:"existing",revision:"initial",csrf:await clientFormToken(raw,"archive","existing","initial")};
  assert.equal((await post("archive",archiveExisting)).status,409);
  console.log("P03C local D1 acceptance passed: upgrade, multi-client creation, link and audit rollback, replay, concurrent metadata edit and client archival guard.");
  // P03C.3 lifecycle and add-only association validation on actual local D1.
  const currentMatter=()=>first("SELECT * FROM matters WHERE id=?",m.id);
  const lifecycleForm=async action=>{const row=await currentMatter();return {id:row.id,revision:row.revision,csrf:await matterFormToken(raw,action,row.id,row.revision)};};
  await run("INSERT INTO clients(id,client_code,display_name,client_type) VALUES(?,?,?,?)","extra-client","TEST-EXTRA","Synthetic extra","individual");
  const add=await lifecycleForm("add-clients");
  await run("CREATE TRIGGER synthetic_link_failure BEFORE INSERT ON matter_clients WHEN NEW.client_id='extra-client' BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(matterPost("add-clients",add,["extra-client"]));
  assert.deepEqual(await matterCounts(),[2,3,6]);assert.equal((await currentMatter()).revision,add.revision);
  await run("DROP TRIGGER synthetic_link_failure");
  assert.equal((await matterPost("add-clients",add,["extra-client"])).status,303);
  assert.deepEqual(await matterCounts(),[2,4,7]);
  assert.equal((await matterPost("add-clients",add,["extra-client"])).status,409);
  const close=await lifecycleForm("close");
  await run("CREATE TRIGGER synthetic_audit_failure BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'synthetic lifecycle audit failure'); END");
  await assert.rejects(matterPost("close",close));assert.equal((await currentMatter()).status,"active");assert.equal((await currentMatter()).revision,close.revision);
  await run("DROP TRIGGER synthetic_audit_failure");
  assert.equal((await matterPost("close",close)).status,303);
  const extraArchive={id:"extra-client",revision:"initial",csrf:await clientFormToken(raw,"archive","extra-client","initial")};
  assert.equal((await post("archive",extraArchive)).status,303);
  const reopen=await lifecycleForm("reopen");
  assert.equal((await matterPost("reopen",reopen)).status,409);
  assert.equal((await matterPost("archive",await lifecycleForm("archive"))).status,303);
  assert.equal((await matterPost("restore",await lifecycleForm("restore"))).status,303);
  assert.equal((await currentMatter()).status,"closed");
  const extra=await first("SELECT revision FROM clients WHERE id=?","extra-client");
  assert.equal((await post("restore",{id:"extra-client",revision:extra.revision,csrf:await clientFormToken(raw,"restore","extra-client",extra.revision)})).status,303);
  assert.equal((await matterPost("reopen",await lifecycleForm("reopen"))).status,303);
  assert.equal((await currentMatter()).status,"active");assert.equal((await currentMatter()).matter_code,m.matter_code);
  assert.deepEqual(await matterCounts(),[2,4,13]);
  console.log("P03C lifecycle D1 acceptance passed: add-only associations, incomplete-link rollback, failed audit rollback, close/archive/restore/reopen and inactive client guard.");
  // P03D.1: actual D1 assignment history upgrade and transaction acceptance.
  await run("INSERT INTO users(id,issuer,subject,email,role,status) VALUES(?,?,?,?,?,?)","synthetic-associate","synthetic","synthetic-associate","associate@example.test","associate","active");
  await run("INSERT INTO staff_access_identities(user_id,issuer,subject) VALUES(?,?,?)","synthetic-associate",access.issuer,"associate-access");
  await run("INSERT INTO matter_assignments VALUES(?,?)","synthetic-matter","synthetic-associate");
  await migration("0006_assignment_history.sql");
  const assignmentCounts=async()=>[(await first("SELECT COUNT(*) n FROM matter_assignments")).n,(await first("SELECT COUNT(*) n FROM matter_assignment_history")).n,await count()];
  assert.deepEqual(await assignmentCounts(),[1,0,13]);
  const assignmentForm=async action=>{const row=await currentMatter(),user_id="synthetic-associate";return {id:row.id,revision:row.revision,user_id,csrf:await assignmentFormToken(raw,action,row.id,row.revision,user_id)};};
  const assignmentPost=(action,fields)=>mutateAssignment(db,p,access,raw,new Request(origin+"/office/matters/"+action,{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(fields)}),origin,action);
  const assign=await assignmentForm("assign");
  await run("CREATE TRIGGER synthetic_history_failure BEFORE INSERT ON matter_assignment_history BEGIN SELECT RAISE(ABORT,'synthetic history failure'); END");
  await assert.rejects(assignmentPost("assign",assign));assert.deepEqual(await assignmentCounts(),[1,0,13]);assert.equal((await currentMatter()).revision,assign.revision);
  await run("DROP TRIGGER synthetic_history_failure");
  await run("CREATE TRIGGER synthetic_history_failure BEFORE INSERT ON matter_assignment_history BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(assignmentPost("assign",assign));assert.deepEqual(await assignmentCounts(),[1,0,13]);assert.equal((await currentMatter()).revision,assign.revision);
  await run("DROP TRIGGER synthetic_history_failure");
  assert.equal((await assignmentPost("assign",assign)).status,303);assert.deepEqual(await assignmentCounts(),[2,1,14]);
  assert.equal((await assignmentPost("assign",assign)).status,409);
  const revoke=await assignmentForm("revoke");
  await run("CREATE TRIGGER synthetic_revoke_failure BEFORE DELETE ON matter_assignments WHEN OLD.matter_id='"+m.id+"' BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(assignmentPost("revoke",revoke));assert.deepEqual(await assignmentCounts(),[2,1,14]);assert.equal((await currentMatter()).revision,revoke.revision);
  await run("DROP TRIGGER synthetic_revoke_failure");
  assert.equal((await assignmentPost("revoke",revoke)).status,303);assert.deepEqual(await assignmentCounts(),[1,2,15]);
  assert.equal((await assignmentPost("revoke",revoke)).status,409);
  assert.equal((await first("SELECT COUNT(*) n FROM matter_assignment_history h JOIN audit_events a ON a.id=h.audit_id WHERE h.matter_id=? AND h.user_id=? AND a.actor_id=?",m.id,"synthetic-associate",p.userId)).n,2);
  console.log("P03D local D1 acceptance passed: existing link preservation, target-specific history, atomic assignment/revocation, replay and forced rollback.");
  const fk=await db.prepare("PRAGMA foreign_key_check").all();
  assert.deepEqual(fk.results,[]);
  console.log("Local D1 acceptance passed: additive migration preserves existing data; create/edit/archive/restore, replay, concurrent writes, dependency guard, atomic audit rollback, revoked session and foreign keys.");
}finally{await mf.dispose();}
