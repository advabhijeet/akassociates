// Local-only D1 acceptance. Uses the Miniflare bundled with the explicitly
// installed Wrangler toolchain, not a Cloudflare account or the staging DB.
import assert from "node:assert/strict";
import worker from "../src/worker.mjs";
import {followupUpdateToken,mutateFollowupUpdate,followupActionToken,mutateFollowupAction,reviseFollowupListing,editFollowupParticulars} from "../src/hearing-followup-update.mjs";
import {todayIST} from "../src/hearing-mutations.mjs";
import {hearingWorkspaceV2} from "../src/hearing-workspace-v2.mjs";
import {hearingOperationalPage,hearingMatterOverview,hearingOperationalDetail} from "../src/hearing-operational-read.mjs";
import {quotationToken,mutateQuotation} from "../src/quotation-mutations.mjs";
import {feeArrangementToken,mutateFeeArrangement} from "../src/fee-arrangement-mutations.mjs";
import {billingProfileToken,mutateBillingProfile} from "../src/billing-profile-mutations.mjs";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {clientFormToken,mutateClient} from "../src/client-mutations.mjs";
import {matterFormToken,mutateMatter} from "../src/matter-mutations.mjs";
import {assignmentFormToken,mutateAssignment} from "../src/assignment-mutations.mjs";
import {hearingFormToken,mutateHearing} from "../src/hearing-mutations.mjs";
import {publicationFormToken,mutatePublication} from "../src/publication-mutations.mjs";
import {staffFormToken,mutateStaff} from "../src/staff-mutations.mjs";
import {onboardingFormToken,mutateOnboarding} from "../src/onboarding-mutations.mjs";
import {associateMatterToken,mutateAssociateMatter} from "../src/associate-matter-mutations.mjs";
import {workflowFormToken,mutateHearingWorkflow} from "../src/hearing-workflow.mjs";
import {draftFormToken,draftRevision,mutateDraft} from "../src/client-draft-mutations.mjs";
import {approvalFormToken,approveDraft} from "../src/draft-approval.mjs";
import {legacyClientHearingData as clientHearingData,clientHearingData as approvedClientHearingData} from "../src/client-hearings.mjs";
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
  await run("CREATE TRIGGER synthetic_audit_failure BEFORE INSERT ON audit_events BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(post("archive",archive));assert.deepEqual(await get(id),updated);assert.equal(await count(),2);
  const ignoredCreate={...create,csrf:await token("create")};
  await assert.rejects(post("create",ignoredCreate));assert.equal(await get(ignoredCreate.csrf.split(".")[0]),null);assert.equal(await count(),2);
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
  await run("CREATE TRIGGER synthetic_audit_failure BEFORE INSERT ON audit_events BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(matterPost("create",createMatter,[id,"existing"]));assert.deepEqual(await matterCounts(),[1,1,4]);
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
  await run("CREATE TRIGGER synthetic_audit_failure BEFORE INSERT ON audit_events BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(matterPost("add-clients",add,["extra-client"]));assert.deepEqual(await matterCounts(),[2,3,6]);assert.equal((await currentMatter()).revision,add.revision);
  await run("DROP TRIGGER synthetic_audit_failure");
  assert.equal((await matterPost("add-clients",add,["extra-client"])).status,303);
  assert.deepEqual(await matterCounts(),[2,4,7]);
  assert.equal((await matterPost("add-clients",add,["extra-client"])).status,409);
  const close=await lifecycleForm("close");
  await run("CREATE TRIGGER synthetic_audit_failure BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'synthetic lifecycle audit failure'); END");
  await assert.rejects(matterPost("close",close));assert.equal((await currentMatter()).status,"active");assert.equal((await currentMatter()).revision,close.revision);
  await run("DROP TRIGGER synthetic_audit_failure");
  await run("CREATE TRIGGER synthetic_audit_failure BEFORE INSERT ON audit_events BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(matterPost("close",close));assert.equal((await currentMatter()).status,"active");assert.equal((await currentMatter()).revision,close.revision);assert.equal(await count(),7);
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
  // P03D.3: upgrade preserves existing hearing and publication data.
  await run("INSERT INTO hearings(id,matter_id,hearing_date,purpose,internal_notes,client_summary,published_at,published_by) VALUES(?,?,?,?,?,?,CURRENT_TIMESTAMP,?)","legacy-hearing",m.id,"2024-01-01","Synthetic legacy purpose","Synthetic private note","Synthetic approved summary",p.userId);
  await migration("0007_hearing_lifecycle.sql");
  const legacy=await first("SELECT * FROM hearings WHERE id=?","legacy-hearing");
  assert.equal(legacy.status,"scheduled");assert.equal(legacy.revision,"initial");assert.equal(legacy.client_summary,"Synthetic approved summary");assert.equal(legacy.internal_notes,"Synthetic private note");assert.equal(legacy.published_by,p.userId);
  const hearingCounts=async()=>[(await first("SELECT COUNT(*) n FROM hearings")).n,(await first("SELECT COUNT(*) n FROM hearing_history")).n,await count()];
  assert.deepEqual(await hearingCounts(),[1,0,15]);
  const hearingPost=(action,fields)=>mutateHearing(db,p,access,raw,new Request(origin+"/office/hearings/"+action,{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(fields)}),origin,action);
  const hearingDetails={hearing_date:"2024-02-29",purpose:"Synthetic purpose",internal_notes:"Synthetic internal notes"};
  const hr=(await currentMatter()).revision;
  const createHearing={id:m.id,revision:hr,csrf:await hearingFormToken(raw,"create",m.id,hr),...hearingDetails};
  await run("CREATE TRIGGER synthetic_hearing_failure BEFORE INSERT ON hearing_history BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(hearingPost("create",createHearing));assert.deepEqual(await hearingCounts(),[1,0,15]);
  await run("DROP TRIGGER synthetic_hearing_failure");
  const h=await hearingPost("create",createHearing);assert.equal(h.status,303);
  assert.equal((await hearingPost("create",createHearing)).status,409);
  const getHearing=()=>first("SELECT * FROM hearings WHERE id=?",h.id);
  const hearingForm=async(action,fields)=>{const row=await getHearing();return {id:row.id,revision:row.revision,csrf:await hearingFormToken(raw,action,row.id,row.revision),...fields};};
  const hearingEditForms=await Promise.all([hearingForm("edit",{...hearingDetails,hearing_date:"2024-03-01"}),hearingForm("edit",{...hearingDetails,hearing_date:"2024-03-02"})]);
  const hearingEdits=await Promise.all(hearingEditForms.map(f=>hearingPost("edit",f)));assert.deepEqual(hearingEdits.map(r=>r.status).sort(),[303,409]);
  const beforeComplete=await getHearing(),complete=await hearingForm("complete",{internal_notes:"Synthetic outcome"});
  await run("CREATE TRIGGER synthetic_hearing_failure BEFORE INSERT ON audit_events BEGIN SELECT RAISE(ABORT,'synthetic audit failure'); END");
  await assert.rejects(hearingPost("complete",complete));assert.deepEqual(await getHearing(),beforeComplete);assert.deepEqual(await hearingCounts(),[2,2,17]);
  await run("DROP TRIGGER synthetic_hearing_failure");
  assert.equal((await hearingPost("complete",complete)).status,303);
  assert.equal((await getHearing()).status,"completed");assert.equal((await getHearing()).published_at,null);
  const legacyEdit={id:"legacy-hearing",revision:"initial",csrf:await hearingFormToken(raw,"edit","legacy-hearing","initial"),...hearingDetails};
  assert.equal((await hearingPost("edit",legacyEdit)).status,409);
  assert.deepEqual(await hearingCounts(),[2,3,18]);
  console.log("P03D hearing D1 acceptance passed: additive upgrade, unpublished lifecycle, date history, concurrent edit, replay and atomic rollback.");
  // P03D.4: explicitly approved audience snapshots on actual D1.
  await migration("0008_hearing_publication.sql");
  assert.equal((await first("SELECT client_summary FROM hearings WHERE id=?","legacy-hearing")).client_summary,"Synthetic approved summary");
  await run("INSERT INTO users(id,issuer,subject,email,role,status) VALUES(?,?,?,?,?,?)","publication-client","synthetic","publication-client","publication@example.test","client","active");
  await run("INSERT INTO client_memberships(client_id,user_id) VALUES(?,?)","existing","publication-client");
  const publicationPrincipal={userId:"publication-client",role:"client",status:"active",email:"publication@example.test"};
  const clientRead=()=>clientHearingData(db,publicationPrincipal,new URL(origin+"/api/client/hearings"));
  assert.deepEqual((await clientRead()).body.hearings,[]);
  const publicationCounts=async()=>[(await first("SELECT COUNT(*) n FROM hearing_publications")).n,(await first("SELECT COUNT(*) n FROM hearing_publication_clients")).n,(await first("SELECT COUNT(*) n FROM hearing_publication_withdrawals")).n,await count()];
  const publicationForm=async(action,fields)=>{const row=await getHearing();return {id:row.id,revision:row.revision,csrf:await publicationFormToken(raw,action,row.id,row.revision),...fields};};
  const publicationPost=(action,fields,clients=[])=>{const body=new URLSearchParams(fields);for(const client of clients)body.append("client_id",client);return mutatePublication(db,p,access,raw,new Request(origin+"/office/hearings/"+action,{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body}),origin,action);};
  const publishForm=await publicationForm("publish",{summary:"Synthetic client-approved update",approve:"yes"}),beforePublication=await getHearing();
  await run("CREATE TRIGGER synthetic_publication_failure BEFORE INSERT ON hearing_publication_clients BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(publicationPost("publish",publishForm,["existing"]));assert.deepEqual(await publicationCounts(),[0,0,0,18]);assert.deepEqual(await getHearing(),beforePublication);
  await run("DROP TRIGGER synthetic_publication_failure");
  assert.equal((await publicationPost("publish",publishForm,["existing"])).status,303);
  assert.deepEqual(await publicationCounts(),[1,1,0,19]);
  const visible=(await clientRead()).body.hearings;assert.equal(visible.length,1);assert.equal(visible[0].hearing_id,h.id);assert.equal(visible[0].summary,"Synthetic client-approved update");assert.doesNotMatch(JSON.stringify(visible),/Synthetic outcome|Synthetic private note|Synthetic approved summary/);
  assert.equal((await publicationPost("publish",publishForm,["existing"])).status,409);
  await run("UPDATE client_memberships SET status='revoked' WHERE user_id=?","publication-client");
  assert.deepEqual((await clientRead()).body.hearings,[]);
  await run("UPDATE client_memberships SET status='active' WHERE user_id=?","publication-client");
  const beforeWithdrawal=await getHearing(),withdrawForm=await publicationForm("withdraw",{reason:"Synthetic correction"});
  await run("CREATE TRIGGER synthetic_publication_failure BEFORE INSERT ON hearing_publication_withdrawals BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(publicationPost("withdraw",withdrawForm));assert.deepEqual(await getHearing(),beforeWithdrawal);assert.deepEqual(await publicationCounts(),[1,1,0,19]);
  await run("DROP TRIGGER synthetic_publication_failure");
  assert.equal((await publicationPost("withdraw",withdrawForm)).status,303);assert.deepEqual((await clientRead()).body.hearings,[]);
  assert.equal((await publicationPost("withdraw",withdrawForm)).status,409);
  assert.equal((await publicationPost("publish",await publicationForm("publish",{summary:"Synthetic revised approved update",approve:"yes"}),["existing"])).status,303);
  assert.deepEqual(await publicationCounts(),[2,2,1,21]);
  assert.equal((await clientRead()).body.hearings[0].summary,"Synthetic revised approved update");
  assert.equal((await first("SELECT summary FROM hearing_publications WHERE audit_id=?",beforeWithdrawal.revision)).summary,"Synthetic client-approved update");
  console.log("P03D publication D1 acceptance passed: explicit audience, membership revocation, immutable versions, withdrawal and atomic rollback.");
  // P03D.5: verified staff profiles and state changes on actual D1.
  await migration("0009_staff_profiles.sql");
  await migration("0010_staff_onboarding.sql");
  const staffId="synthetic-associate";
  const staffRow=()=>first("SELECT * FROM users WHERE id=?",staffId);
  const staffBefore=await staffRow();
  assert.equal(staffBefore.staff_revision,"initial");assert.equal(staffBefore.display_name,null);assert.equal(staffBefore.status,"active");
  const staffSessionCount=async()=>(await first("SELECT COUNT(*) n FROM portal_sessions WHERE user_id=?",staffId)).n;
  await run("INSERT INTO portal_sessions(token_hash,user_id,email,role,expires_at) VALUES(?,?,?,?,?)","synthetic-staff-session",staffId,staffBefore.email,staffBefore.role,Math.floor(Date.now()/1000)+600);
  const staffForm=async(action,fields)=>{const record=await staffRow();return {id:record.id,revision:record.staff_revision,csrf:await staffFormToken(raw,action,record.id,record.staff_revision),...fields};};
  const staffPost=(action,fields)=>mutateStaff(db,p,access,raw,new Request(origin+"/office/staff/"+action,{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(fields)}),origin,action);
  const staffCounts=async()=>[(await first("SELECT COUNT(*) n FROM staff_profile_history")).n,await count()];
  const staffEdit=await staffForm("edit-profile",{display_name:"Synthetic Advocate"});
  assert.equal((await staffPost("edit-profile",staffEdit)).status,303);assert.equal((await staffRow()).display_name,"Synthetic Advocate");assert.equal(await staffSessionCount(),1);
  const beforeSuspend=await staffRow(),staffSuspend=await staffForm("suspend",{reason:"Synthetic leave"});
  for(const [table,operation] of [["staff_profile_history","INSERT"],["portal_sessions","DELETE"]]){
    await run("CREATE TRIGGER synthetic_staff_failure BEFORE "+operation+" ON "+table+" BEGIN SELECT RAISE(IGNORE); END");
    await assert.rejects(staffPost("suspend",staffSuspend));assert.deepEqual(await staffRow(),beforeSuspend);assert.equal(await staffSessionCount(),1);assert.deepEqual(await staffCounts(),[1,22]);
    await run("DROP TRIGGER synthetic_staff_failure");
  }
  assert.equal((await staffPost("suspend",staffSuspend)).status,303);assert.equal((await staffRow()).status,"suspended");assert.equal(await staffSessionCount(),0);
  assert.equal((await staffPost("suspend",staffSuspend)).status,409);
  assert.equal((await first("SELECT COUNT(*) n FROM matter_assignments WHERE user_id=?",staffId)).n,1);
  assert.equal((await staffPost("change-role",await staffForm("change-role",{role:"accounts",reason:"Synthetic change"}))).status,409);
  assert.equal((await staffPost("activate",await staffForm("activate",{reason:"Synthetic return"}))).status,303);
  assert.equal((await staffRow()).status,"active");assert.equal(await staffSessionCount(),0);assert.deepEqual(await staffCounts(),[3,24]);
  assert.equal((await staffRow()).subject,staffBefore.subject);assert.equal((await staffRow()).email,staffBefore.email);
  console.log("P03D staff D1 acceptance passed: additive profile upgrade, audit history, suspension/session revocation, existing links, reactivation and rollback.");
  // P03D.5: a request is not an identity; explicit linkage and activation.
  const onboardingCfg={origin,auth0Issuer:"https://synthetic.jp.auth0.com/",accessIssuer:access.issuer};
  const onboardingPost=(action,fields)=>mutateOnboarding(db,p,access,raw,new Request(origin+"/office/staff/onboarding/"+action,{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(fields)}),onboardingCfg,action);
  const onboardingRequest={id:"new",revision:"initial",csrf:await onboardingFormToken(raw,"request","new","initial"),display_name:"Synthetic New Advocate",email:"new-staff@example.test",role:"associate"};
  const onboardingCounts=async()=>[(await first("SELECT COUNT(*) n FROM staff_onboarding")).n,(await first("SELECT COUNT(*) n FROM staff_onboarding_history")).n,await count()];
  await run("CREATE TRIGGER synthetic_onboarding_failure BEFORE INSERT ON staff_onboarding_history BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(onboardingPost("request",onboardingRequest));assert.deepEqual(await onboardingCounts(),[0,0,24]);
  await run("DROP TRIGGER synthetic_onboarding_failure");
  const onboarded=await onboardingPost("request",onboardingRequest);assert.equal(onboarded.status,303);assert.equal((await onboardingPost("request",onboardingRequest)).status,409);
  assert.equal((await first("SELECT COUNT(*) n FROM users WHERE email=?","new-staff@example.test")).n,0);
  await run("INSERT INTO users(id,issuer,subject,email,role,status,display_name) VALUES(?,?,?,?,?,?,?)","new-staff",onboardingCfg.auth0Issuer,"synthetic-new","new-staff@example.test","associate","invited","Synthetic New Advocate");
  await run("INSERT INTO staff_access_identities VALUES(?,?,?)","new-staff",access.issuer,"synthetic-new-access");
  const newActivation={id:"new-staff",revision:"initial",csrf:await staffFormToken(raw,"activate","new-staff","initial"),reason:"Synthetic activation"};
  assert.equal((await staffPost("activate",newActivation)).status,409);
  const pendingOnboarding=await first("SELECT * FROM staff_onboarding WHERE id=?",onboarded.id);
  const onboardingLink={id:onboarded.id,revision:pendingOnboarding.revision,csrf:await onboardingFormToken(raw,"link",onboarded.id,pendingOnboarding.revision),user_id:"new-staff",confirm:"yes",reason:"Synthetic independent verification"};
  await run("CREATE TRIGGER synthetic_onboarding_failure BEFORE INSERT ON staff_onboarding_history BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(onboardingPost("link",onboardingLink));assert.deepEqual(await first("SELECT * FROM staff_onboarding WHERE id=?",onboarded.id),pendingOnboarding);assert.deepEqual(await onboardingCounts(),[1,1,25]);
  await run("DROP TRIGGER synthetic_onboarding_failure");
  assert.equal((await onboardingPost("link",onboardingLink)).status,303);assert.equal((await onboardingPost("link",onboardingLink)).status,409);
  assert.equal((await first("SELECT status FROM users WHERE id=?","new-staff")).status,"invited");
  assert.equal((await staffPost("activate",newActivation)).status,303);
  assert.equal((await first("SELECT status FROM users WHERE id=?","new-staff")).status,"active");assert.deepEqual(await onboardingCounts(),[1,2,27]);
  console.log("P03D onboarding D1 acceptance passed: no implicit account creation, explicit verified link, activation gate, replay and rollback.");
  // P03D.6: delegated case fields, actual D1 authorization and history.
  await migration("0011_associate_matter_edits.sql");
  const delegate={userId:"new-staff",role:"associate",status:"active",email:"new-staff@example.test"};
  const delegateAccess={issuer:access.issuer,subject:"synthetic-new-access",email:delegate.email};
  const delegateRaw="b".repeat(43),delegateHash=Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(delegateRaw))).toString("base64url");
  await run("INSERT INTO portal_sessions(token_hash,user_id,email,role,expires_at) VALUES(?,?,?,?,?)",delegateHash,delegate.userId,delegate.email,delegate.role,Math.floor(Date.now()/1000)+600);
  await run("INSERT INTO matter_assignments VALUES(?,?)",m.id,delegate.userId);
  const delegateBefore=await currentMatter();
  const delegateForm=async()=>{const rec=await currentMatter();return {id:rec.id,revision:rec.revision,csrf:await associateMatterToken(delegateRaw,"associate-edit",rec.id,rec.revision),case_number:"Synthetic 123/2026",cnr_number:"brpt010000012026",forum:"Synthetic Court",jurisdiction:"Bihar",stage:"Arguments"};};
  const delegatePost=fields=>mutateAssociateMatter(db,delegate,delegateAccess,delegateRaw,new Request(origin+"/office/matters/associate-edit",{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(fields)}),origin);
  const delegated=await delegateForm();
  await run("CREATE TRIGGER synthetic_delegate_failure BEFORE INSERT ON associate_matter_edit_history BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(delegatePost(delegated));assert.deepEqual(await currentMatter(),delegateBefore);assert.equal(await count(),27);
  await run("DROP TRIGGER synthetic_delegate_failure");
  assert.equal((await delegatePost(delegated)).status,303);assert.equal((await delegatePost(delegated)).status,409);
  const delegateUpdated=await currentMatter();assert.equal(delegateUpdated.stage,"Arguments");assert.equal(delegateUpdated.cnr_number,"BRPT010000012026");assert.equal(delegateUpdated.title,delegateBefore.title);assert.equal(delegateUpdated.matter_code,delegateBefore.matter_code);
  const delegateHistory=await first("SELECT h.resulting_stage,a.actor_id,a.action FROM associate_matter_edit_history h JOIN audit_events a ON a.id=h.audit_id WHERE h.matter_id=?",m.id);
  assert.equal(delegateHistory.resulting_stage,"Arguments");assert.equal(delegateHistory.actor_id,delegate.userId);assert.equal(delegateHistory.action,"matter.associate-edit");
  const delegateStale=await delegateForm();
  await run("DELETE FROM matter_assignments WHERE matter_id=? AND user_id=?",m.id,delegate.userId);
  assert.equal((await delegatePost(delegateStale)).status,409);assert.equal(await count(),28);
  console.log("P03D delegated edit D1 acceptance passed: field whitelist, assignment guard, replay and atomic history rollback.");
  // P03D.7: additive note separation and enhanced hearing workflow.
  await migration("0012_hearing_workflow.sql");
  const legacyWorkflow=await first("SELECT internal_notes,shared_notes,client_summary FROM hearings WHERE id=?","legacy-hearing");
  assert.equal(legacyWorkflow.internal_notes,"Synthetic private note");assert.equal(legacyWorkflow.shared_notes,null);assert.equal(legacyWorkflow.client_summary,"Synthetic approved summary");
  await run("INSERT INTO matter_assignments VALUES(?,?)",m.id,delegate.userId);
  const workflowDetails={hearing_date:"2024-03-01",purpose:"Synthetic hearing",hearing_time:"10:30",courtroom:"Court 4",bench:"Synthetic bench",listing_type:"Arguments",shared_notes:"Synthetic shared note"};
  const workflowPost=(principal,identity,session,action,fields)=>mutateHearingWorkflow(db,principal,identity,session,new Request(origin+"/office/hearings/workflow/"+action,{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(fields)}),origin,action);
  const workflowCreateRevision=(await currentMatter()).revision;
  const workflowCreate={id:m.id,revision:workflowCreateRevision,csrf:await workflowFormToken(raw,"schedule",m.id,workflowCreateRevision),...workflowDetails,internal_notes:"Synthetic Owner-only note"};
  await run("CREATE TRIGGER synthetic_workflow_failure BEFORE INSERT ON hearing_revision_history BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(workflowPost(p,access,raw,"schedule",workflowCreate));assert.equal(await count(),28);
  await run("DROP TRIGGER synthetic_workflow_failure");
  await run("CREATE TRIGGER synthetic_workflow_failure BEFORE INSERT ON hearing_history BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(workflowPost(p,access,raw,"schedule",workflowCreate));assert.equal(await count(),28);
  assert.equal((await first("SELECT COUNT(*) n FROM hearings WHERE revision=?",workflowCreate.csrf.split(".")[0])).n,0);
  await run("DROP TRIGGER synthetic_workflow_failure");
  const workflowHearing=await workflowPost(p,access,raw,"schedule",workflowCreate);assert.equal(workflowHearing.status,303);
  const workflowRow=()=>first("SELECT * FROM hearings WHERE id=?",workflowHearing.id);
  const workflowFields=async(session,action,fields)=>{const rec=await workflowRow();return {id:rec.id,revision:rec.revision,csrf:await workflowFormToken(session,action,rec.id,rec.revision),...fields};};
  const workflowEdit=await workflowFields(delegateRaw,"revise",{...workflowDetails,shared_notes:"Associate shared note"});
  assert.equal((await workflowPost(delegate,delegateAccess,delegateRaw,"revise",{...workflowEdit,internal_notes:"Forbidden"})).status,400);
  assert.equal((await workflowPost(delegate,delegateAccess,delegateRaw,"revise",workflowEdit)).status,303);
  assert.equal((await workflowRow()).internal_notes,"Synthetic Owner-only note");assert.equal((await workflowRow()).shared_notes,"Associate shared note");
  const workflowAdjourn=await workflowFields(delegateRaw,"adjourn",{outcome:"Adjourned by court",shared_notes:"Shared outcome note"});
  await run("DELETE FROM matter_assignments WHERE matter_id=? AND user_id=?",m.id,delegate.userId);
  assert.equal((await workflowPost(delegate,delegateAccess,delegateRaw,"adjourn",workflowAdjourn)).status,409);
  await run("INSERT INTO matter_assignments VALUES(?,?)",m.id,delegate.userId);
  assert.equal((await workflowPost(delegate,delegateAccess,delegateRaw,"adjourn",workflowAdjourn)).status,303);assert.equal((await workflowRow()).disposition,"adjourned");
  const workflowCorrection=await workflowFields(raw,"correct",{...workflowDetails,outcome:"Corrected adjournment record",cancellation_reason:"",reason:"Verified order",internal_notes:"Corrected confidential note"});
  assert.equal((await workflowPost(p,access,raw,"correct",workflowCorrection)).status,303);
  assert.equal((await workflowRow()).status,"completed");assert.equal((await workflowRow()).disposition,"adjourned");
  assert.equal((await first("SELECT COUNT(*) n FROM hearing_revision_history WHERE hearing_id=?",workflowHearing.id)).n,4);assert.equal(await count(),32);
  const workflowSnapshot=await first("SELECT previous_snapshot,resulting_snapshot FROM hearing_revision_history WHERE hearing_id=? AND reason=?",workflowHearing.id,"Verified order");
  assert.equal(JSON.parse(workflowSnapshot.previous_snapshot).internal_notes,"Synthetic Owner-only note");assert.equal(JSON.parse(workflowSnapshot.resulting_snapshot).internal_notes,"Corrected confidential note");
  console.log("P03D enhanced hearing D1 acceptance passed: legacy privacy, scoped shared notes, adjournment, Owner correction and atomic full history.");
  // P03D.8: versioned draft remains separate from client-approved publication.
  await migration("0013_client_publication_drafts.sql");
  const draftDetails={summary:"Synthetic client-safe draft",case_title:"Synthetic approved label",case_number:"CASE/123",forum:"Synthetic Court"};
  const draftRecord=()=>first("SELECT d.version_id,v.summary,v.case_title,v.actor_email FROM hearing_client_drafts d JOIN hearing_client_draft_versions v ON v.audit_id=d.version_id WHERE d.hearing_id=?",workflowHearing.id);
  const draftForm=async(session,fields)=>{const revision=draftRevision((await workflowRow()).revision,(await currentMatter()).revision,(await draftRecord())?.version_id);return {id:workflowHearing.id,revision,csrf:await draftFormToken(session,"save-draft",workflowHearing.id,revision),...fields};};
  const draftPost=(principal,identity,session,fields)=>mutateDraft(db,principal,identity,session,new Request(origin+"/office/hearings/save-draft",{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(fields)}),origin);
  const draftFirst=await draftForm(delegateRaw,draftDetails),draftHearingBefore=await workflowRow();
  await run("CREATE TRIGGER synthetic_draft_failure BEFORE INSERT ON hearing_client_drafts BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(draftPost(delegate,delegateAccess,delegateRaw,draftFirst));assert.equal(await count(),32);assert.equal((await first("SELECT COUNT(*) n FROM hearing_client_draft_versions")).n,0);
  await run("DROP TRIGGER synthetic_draft_failure");
  assert.equal((await draftPost(delegate,delegateAccess,delegateRaw,draftFirst)).status,303);
  assert.equal((await draftPost(delegate,delegateAccess,delegateRaw,draftFirst)).status,409);
  assert.deepEqual(await workflowRow(),draftHearingBefore);
  const draftPrevious=await draftRecord();
  assert.equal(draftPrevious.actor_email,delegate.email);
  const draftOwner=await draftForm(raw,{...draftDetails,summary:"Reviewed synthetic draft"}),draftStale=await draftForm(delegateRaw,draftDetails);
  assert.equal((await draftPost(p,access,raw,draftOwner)).status,303);
  assert.equal((await draftPost(delegate,delegateAccess,delegateRaw,draftStale)).status,409);
  assert.equal((await draftRecord()).summary,"Reviewed synthetic draft");
  assert.equal((await first("SELECT summary FROM hearing_client_draft_versions WHERE audit_id=?",draftPrevious.version_id)).summary,draftDetails.summary);
  assert.equal((await first("SELECT COUNT(*) n FROM hearing_publications WHERE hearing_id=?",workflowHearing.id)).n,0);
  const draftRevoked=await draftForm(delegateRaw,draftDetails);
  await run("DELETE FROM matter_assignments WHERE matter_id=? AND user_id=?",m.id,delegate.userId);
  assert.equal((await draftPost(delegate,delegateAccess,delegateRaw,draftRevoked)).status,409);
  assert.equal((await first("SELECT COUNT(*) n FROM hearing_client_draft_versions")).n,2);assert.equal(await count(),34);
  console.log("P03D client draft D1 acceptance passed: separate version history, scoped assignment, stale revision and atomic rollback.");
  const approvalRevision=draftRevision((await workflowRow()).revision,(await currentMatter()).revision,(await draftRecord()).version_id);
  const approvalFields={id:workflowHearing.id,revision:approvalRevision,csrf:await approvalFormToken(raw,"approve-draft",workflowHearing.id,approvalRevision),approve:"yes",client_id:"existing"};
  const approvalPost=()=>approveDraft(db,p,access,raw,new Request(origin+"/office/hearings/approve-draft",{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(approvalFields)}),origin);
  const beforeApproval=await workflowRow();
  await run("CREATE TRIGGER synthetic_approval_failure BEFORE INSERT ON hearing_publication_clients BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(approvalPost());assert.deepEqual(await workflowRow(),beforeApproval);assert.equal(await count(),34);
  await run("DROP TRIGGER synthetic_approval_failure");
  assert.equal((await approvalPost()).status,303);assert.equal((await approvalPost()).status,409);
  const approvedProjection=await approvedClientHearingData(db,publicationPrincipal,new URL(origin+"/api/client/hearings"));
  const approvedEntry=approvedProjection.body.hearings.find(x=>x.hearing_id===workflowHearing.id);
  assert.equal(approvedEntry.summary,"Reviewed synthetic draft");assert.equal(approvedEntry.case_title,draftDetails.case_title);assert.equal(approvedEntry.case_number,draftDetails.case_number);assert.equal(approvedEntry.forum,draftDetails.forum);assert.equal(approvedEntry.hearing_time,"10:30");
  assert.doesNotMatch(JSON.stringify(approvedEntry),/Corrected confidential note|actor_email|draft_version_id/);assert.equal(await count(),35);
  console.log("P03D draft approval D1 acceptance passed: exact version, explicit audience, approved context and atomic rollback.");
  // P03D.8 invalidation and historical client visibility.
  const readApprovedWorkflow=async()=>(await approvedClientHearingData(db,publicationPrincipal,new URL(origin+"/api/client/hearings"))).body.hearings.find(x=>x.hearing_id===workflowHearing.id);
  await run("UPDATE matters SET status='closed' WHERE id=?",m.id);assert.ok(await readApprovedWorkflow());
  await run("UPDATE matters SET status='archived' WHERE id=?",m.id);assert.equal(await readApprovedWorkflow(),undefined);
  await run("UPDATE matters SET status='closed' WHERE id=?",m.id);assert.ok(await readApprovedWorkflow());
  await run("UPDATE matters SET status='active' WHERE id=?",m.id);
  const beforeInvalidation=await workflowRow();
  const invalidateForm=await workflowFields(raw,"correct",{...workflowDetails,outcome:"Corrected after publication",cancellation_reason:"",reason:"Synthetic corrected order",internal_notes:"Corrected confidential note"});
  await run("CREATE TRIGGER synthetic_invalidation_failure BEFORE INSERT ON hearing_publication_withdrawals BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(workflowPost(p,access,raw,"correct",invalidateForm));assert.deepEqual(await workflowRow(),beforeInvalidation);assert.equal(await count(),35);assert.ok(await readApprovedWorkflow());
  await run("DROP TRIGGER synthetic_invalidation_failure");
  await run("CREATE TRIGGER synthetic_invalidation_failure BEFORE INSERT ON hearing_history BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(workflowPost(p,access,raw,"correct",invalidateForm));assert.deepEqual(await workflowRow(),beforeInvalidation);assert.equal(await count(),35);assert.ok(await readApprovedWorkflow());
  await run("DROP TRIGGER synthetic_invalidation_failure");
  assert.equal((await workflowPost(p,access,raw,"correct",invalidateForm)).status,303);assert.equal((await workflowPost(p,access,raw,"correct",invalidateForm)).status,409);
  assert.equal(await readApprovedWorkflow(),undefined);assert.equal(await count(),37);
  const invalidationAudit=await first("SELECT w.publication_id,a.action FROM hearing_publication_withdrawals w JOIN audit_events a ON a.id=w.audit_id WHERE w.hearing_id=?",workflowHearing.id);
  assert.equal(invalidationAudit.publication_id,beforeInvalidation.revision);assert.equal(invalidationAudit.action,"hearing.invalidate-publication");
  assert.equal((await first("SELECT summary FROM hearing_publications WHERE audit_id=?",beforeInvalidation.revision)).summary,"Reviewed synthetic draft");
  const staleReviewRevision=draftRevision((await workflowRow()).revision,(await currentMatter()).revision,(await draftRecord()).version_id);
  const approveWorkflow=async(revision)=>approveDraft(db,p,access,raw,new Request(origin+"/office/hearings/approve-draft",{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({id:workflowHearing.id,revision,csrf:await approvalFormToken(raw,"approve-draft",workflowHearing.id,revision),approve:"yes",client_id:"existing"})}),origin);
  assert.equal((await approveWorkflow(staleReviewRevision)).status,409);
  assert.equal((await draftPost(p,access,raw,await draftForm(raw,{...draftDetails,summary:"Fresh corrected summary"}))).status,303);
  assert.equal((await approveWorkflow(draftRevision((await workflowRow()).revision,(await currentMatter()).revision,(await draftRecord()).version_id))).status,303);
  assert.equal((await readApprovedWorkflow()).summary,"Fresh corrected summary");assert.equal(await count(),39);
  console.log("P03D publication invalidation D1 acceptance passed: closed/archived scope, atomic withdrawal, historical retention and fresh approval.");
  // P04.1B additive schema on the same populated local D1 fixture.
  const billingLegacySnapshot=async()=>Object.fromEntries(await Promise.all(
    ["users","clients","matters","matter_clients","hearings","audit_events"].map(async t=>
      [t,(await db.prepare("SELECT * FROM "+t+" ORDER BY rowid").all()).results])));
  const billingBefore=await billingLegacySnapshot();
  await migration("0014_billing_profiles.sql");
  assert.deepEqual(await billingLegacySnapshot(),billingBefore);
  assert.equal((await first("SELECT COUNT(*) n FROM billing_profiles")).n,0);
  assert.equal((await first("SELECT COUNT(*) n FROM billing_profile_versions")).n,0);
  const billingAudit=(event,client,action)=>db.prepare("INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) VALUES(?,?,?,'billing-profile',?)").bind(event,p.userId,action,client);
  const billingVersion=(event,client,previous,action,name,reason)=>db.prepare("INSERT INTO billing_profile_versions(audit_id,client_id,previous_version_id,audit_action,billing_name,reason) VALUES(?,?,?,?,?,?)").bind(event,client,previous,action,name,reason);
  const profileCreate="billing.profile.create",profileRevise="billing.profile.revise";
  await db.batch([billingAudit("synthetic-bill-v1","existing",profileCreate),
    billingVersion("synthetic-bill-v1","existing",null,profileCreate,"Synthetic billing",null),
    db.prepare("INSERT INTO billing_profiles VALUES(?,?)").bind("existing","synthetic-bill-v1")]);
  const billingCounts=async()=>[(await first("SELECT COUNT(*) n FROM billing_profiles")).n,
    (await first("SELECT COUNT(*) n FROM billing_profile_versions")).n,await count()];
  assert.deepEqual(await billingCounts(),[1,1,40]);
  await assert.rejects(db.batch([billingAudit("synthetic-bill-bad","existing",profileRevise),
    billingVersion("synthetic-bill-bad","existing","synthetic-bill-v1",profileRevise,"Synthetic failed","Test rollback"),
    db.prepare("UPDATE billing_profiles SET version_id=? WHERE client_id=?").bind("missing","existing")]));
  assert.deepEqual(await billingCounts(),[1,1,40]);
  assert.equal((await first("SELECT version_id FROM billing_profiles WHERE client_id='existing'")).version_id,"synthetic-bill-v1");
  await assert.rejects(db.batch([billingAudit("synthetic-bill-wrong",id,profileRevise),
    billingVersion("synthetic-bill-wrong","existing","synthetic-bill-v1",profileRevise,"Wrong audit client","Test mismatch")]));
  assert.deepEqual(await billingCounts(),[1,1,40]);
  await db.batch([billingAudit("synthetic-bill-v2","existing",profileRevise),
    billingVersion("synthetic-bill-v2","existing","synthetic-bill-v1",profileRevise,"Synthetic revised","Correct billing name"),
    db.prepare("UPDATE billing_profiles SET version_id=? WHERE client_id=? AND version_id=?").bind("synthetic-bill-v2","existing","synthetic-bill-v1")]);
  assert.deepEqual(await billingCounts(),[1,2,41]);
  assert.equal((await first("SELECT billing_name FROM billing_profile_versions WHERE audit_id='synthetic-bill-v1'")).billing_name,"Synthetic billing");
  assert.equal((await first("SELECT version_id FROM billing_profiles WHERE client_id='existing'")).version_id,"synthetic-bill-v2");
  console.log("P04.1B local D1 acceptance passed: additive billing profile schema, matched audit references, revision preservation and transaction rollback.");
  // P04.1C exercise the actual engine, not just individual SQL statements.
  const profileForm=async(action,clientId,revision="",extra={})=>({csrf:await billingProfileToken(raw,action,clientId,revision),client_id:clientId,revision,billing_name:"Synthetic engine profile",billing_address:"Synthetic address",...(action==="revise"?{reason:"Synthetic revision"}:{}),...extra});
  const profilePost=(action,fields,principal=p,identity=access)=>mutateBillingProfile(db,principal,identity,raw,new Request(origin+"/office/billing/profiles/"+action,{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(fields)}),origin,action);
  // Separate active synthetic client, with no previously seeded profile.
  await run("INSERT INTO clients(id,client_code,display_name,client_type) VALUES('synthetic-profile-client','SYN-BILL','Synthetic billing engine','individual')");
  const engineClient="synthetic-profile-client",engineCreate=await profileForm("create",engineClient);
  const enginePointer=async()=>(await first("SELECT version_id FROM billing_profiles WHERE client_id=?",engineClient))?.version_id;
  for(const table of ["billing_profile_versions","billing_profiles"]){
    await run("CREATE TRIGGER synthetic_profile_fail BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(IGNORE); END");
    await assert.rejects(profilePost("create",engineCreate));assert.deepEqual(await billingCounts(),[1,2,41]);
    await run("DROP TRIGGER synthetic_profile_fail");
  }
  await run("CREATE TRIGGER synthetic_profile_fail BEFORE INSERT ON audit_events BEGIN SELECT RAISE(IGNORE); END");
  assert.equal((await profilePost("create",engineCreate)).status,409);assert.deepEqual(await billingCounts(),[1,2,41]);
  await run("DROP TRIGGER synthetic_profile_fail");
  assert.equal((await profilePost("create",engineCreate,{...p,role:"accounts"})).status,403);
  assert.equal((await profilePost("create",engineCreate)).status,303);
  assert.equal((await profilePost("create",engineCreate)).status,409);
  const engineFirst=await enginePointer(),engineRevise=await profileForm("revise",engineClient,engineFirst);
  const competingProfile=await profileForm("revise",engineClient,engineFirst,{billing_name:"Competing revision"});
  await run("CREATE TRIGGER synthetic_profile_fail BEFORE UPDATE ON billing_profiles BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(profilePost("revise",engineRevise));assert.equal(await enginePointer(),engineFirst);assert.deepEqual(await billingCounts(),[2,3,42]);
  await run("DROP TRIGGER synthetic_profile_fail");
  const profileResults=await Promise.all([profilePost("revise",engineRevise),profilePost("revise",competingProfile)]);
  assert.deepEqual(profileResults.map(x=>x.status).sort(),[303,409]);
  assert.equal((await profilePost("create",engineCreate)).status,409);
  assert.deepEqual(await billingCounts(),[2,4,43]);
  console.log("P04.1C local D1 billing profile engine passed: Owner-only, replay, concurrent revision and suppressed-write rollback.");
  // P04.2B: upgrade the populated billing fixture; no runtime fee routes.
  const feeLegacy=async()=>Object.fromEntries(await Promise.all(
    ["users","clients","matters","matter_clients","hearings","audit_events","billing_profiles","billing_profile_versions"].map(async t=>
      [t,(await db.prepare("SELECT * FROM "+t+" ORDER BY rowid").all()).results])));
  const feeBefore=await feeLegacy();
  await migration("0015_fee_arrangements.sql");
  assert.deepEqual(await feeLegacy(),feeBefore);
  const feeTables=["fee_arrangements","fee_arrangement_versions","fee_arrangement_current","fee_arrangement_components","fee_arrangement_instalments"];
  const feeCounts=async()=>Promise.all(feeTables.map(async t=>(await first("SELECT COUNT(*) n FROM "+t)).n));
  assert.deepEqual(await feeCounts(),[0,0,0,0,0]);
  const feeAudit=(event,action)=>db.prepare("INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) VALUES(?,?,?,'fee-arrangement','synthetic-fee')").bind(event,p.userId,action);
  const feeVersion=(event,previous,action,status,reason,end=null)=>db.prepare("INSERT INTO fee_arrangement_versions(audit_id,arrangement_id,client_id,billing_profile_version_id,previous_version_id,audit_action,status,agreed_on,effective_start_on,effective_end_on,scope,agreement_basis,reason,schedule_principal_paise) VALUES(?,'synthetic-fee','existing','synthetic-bill-v2',?,?,?,'2026-12-08','2026-12-08',?,'Synthetic scope','Synthetic agreement',?,300)").bind(event,previous,action,status,end,reason);
  const feeComponent=(event,amount)=>db.prepare("INSERT INTO fee_arrangement_components VALUES(?,1,'fixed','Synthetic fixed fee',?)").bind(event,amount);
  const feeInst=(event,amount)=>db.prepare("INSERT INTO fee_arrangement_instalments VALUES(?,1,'2026-12-09',?)").bind(event,amount);
  const feeCreateBatch=amount=>[db.prepare("INSERT INTO fee_arrangements VALUES('synthetic-fee','existing',NULL)"),feeAudit("fee-v1","billing.fee.create"),feeVersion("fee-v1",null,"billing.fee.create","active",null),feeComponent("fee-v1",300),feeInst("fee-v1",amount),db.prepare("INSERT INTO fee_arrangement_current VALUES('synthetic-fee','fee-v1')")];
  await assert.rejects(db.batch(feeCreateBatch(0)));
  assert.deepEqual(await feeCounts(),[0,0,0,0,0]);assert.deepEqual(await feeLegacy(),feeBefore);
  await db.batch(feeCreateBatch(300));
  assert.deepEqual(await feeCounts(),[1,1,1,1,1]);assert.equal(await count(),44);
  const feeReviseBatch=amount=>[feeAudit("fee-v2","billing.fee.revise"),feeVersion("fee-v2","fee-v1","billing.fee.revise","active","Synthetic correction"),feeComponent("fee-v2",amount),feeInst("fee-v2",300),db.prepare("UPDATE fee_arrangement_current SET version_id='fee-v2' WHERE arrangement_id='synthetic-fee'")];
  await assert.rejects(db.batch(feeReviseBatch(0)));
  assert.deepEqual(await feeCounts(),[1,1,1,1,1]);assert.equal(await count(),44);
  await db.batch(feeReviseBatch(300));
  assert.deepEqual(await feeCounts(),[1,2,1,2,2]);assert.equal(await count(),45);
  await db.batch([feeAudit("fee-v3","billing.fee.end"),feeVersion("fee-v3","fee-v2","billing.fee.end","ended","Synthetic end","2026-12-31"),feeComponent("fee-v3",300),feeInst("fee-v3",300),db.prepare("UPDATE fee_arrangement_current SET version_id='fee-v3' WHERE arrangement_id='synthetic-fee'")]);
  await assert.rejects(db.batch([feeAudit("fee-v4","billing.fee.revise"),feeVersion("fee-v4","fee-v3","billing.fee.revise","active","Forbidden restart")]));
  assert.deepEqual(await feeCounts(),[1,3,1,3,3]);assert.equal(await count(),46);
  assert.equal((await first("SELECT version_id FROM fee_arrangement_current WHERE arrangement_id='synthetic-fee'")).version_id,"fee-v3");
  assert.equal((await first("SELECT previous_version_id FROM fee_arrangement_versions WHERE audit_id='fee-v3'")).previous_version_id,"fee-v2");
  assert.deepEqual(await billingCounts(),[2,4,46]);
  console.log("P04.2B local D1 acceptance passed: populated upgrade, version linkage, terminal state, child-write rollback.");
  // P04.2C exercise the isolated engine against actual local D1.
  // Fresh profile client from P04.1C, not the raw schema fixture.
  const currentFeeProfile=await enginePointer();
  const feeForm=async(action,target,revision="",overrides={})=>{
    const profile=action==="end"?"":currentFeeProfile;
    const f=new URLSearchParams({csrf:await feeArrangementToken(raw,action,target,revision,profile,""),target_id:target,revision,profile_revision:profile,matter_id:"",...(action==="end"?{effective_end_on:"2024-03-01",reason:"Synthetic closure"}:{agreed_on:"2024-01-01",effective_start_on:"2024-01-01",effective_end_on:"",scope:"Synthetic engine fee",agreement_basis:"Synthetic agreement",...(action==="revise"?{reason:"Synthetic correction"}:{})}),...overrides});
    if(action!=="end"){
      for(const [basis,label,amount] of [["fixed","Drafting","100"],["stage","Filing","50"]]){f.append("component_basis",basis);f.append("component_label",label);f.append("component_amount",amount);}
      for(const [due,amount] of [["2024-01-01","75"],["2024-02-01","75"]]){f.append("instalment_due",due);f.append("instalment_amount",amount);}
    }
    return f;
  };
  const engineFeePost=(action,fields,principal=p,identity=access)=>mutateFeeArrangement(db,principal,identity,raw,new Request(origin+"/office/billing/fees/"+action,{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:fields}),origin,action);
  const engineFeeCreate=await feeForm("create",engineClient),feeBase=await feeCounts();
  const feeBaseline=await feeLegacy();
  for(const table of ["audit_events","fee_arrangements","fee_arrangement_versions","fee_arrangement_components","fee_arrangement_instalments","fee_arrangement_current"]){
    const when=table==="fee_arrangement_components"?" WHEN NEW.ordinal=2":"";
    await run("CREATE TRIGGER synthetic_fee_fail BEFORE INSERT ON "+table+when+" BEGIN SELECT RAISE(IGNORE); END");
    if(table==="audit_events")assert.equal((await engineFeePost("create",engineFeeCreate)).status,409);
    else await assert.rejects(engineFeePost("create",engineFeeCreate));
    assert.deepEqual(await feeCounts(),feeBase);assert.deepEqual(await feeLegacy(),feeBaseline);
    await run("DROP TRIGGER synthetic_fee_fail");
  }
  assert.equal((await engineFeePost("create",engineFeeCreate,{...p,role:"accounts"})).status,403);
  assert.equal((await engineFeePost("create",engineFeeCreate,p,{...access,subject:"wrong"})).status,409);
  const feeCreated=await engineFeePost("create",engineFeeCreate);assert.equal(feeCreated.status,303);
  const engineFeeId=feeCreated.id,feePointer=async()=>(await first("SELECT version_id FROM fee_arrangement_current WHERE arrangement_id=?",engineFeeId)).version_id;
  const firstFeeVersion=await feePointer();
  assert.deepEqual(await feeCounts(),[2,4,2,5,5]);assert.equal(await count(),47);
  assert.equal((await engineFeePost("create",engineFeeCreate)).status,409);
  const revA=await feeForm("revise",engineFeeId,firstFeeVersion,{scope:"Revised A"}),revB=await feeForm("revise",engineFeeId,firstFeeVersion,{scope:"Revised B"});
  await run("CREATE TRIGGER synthetic_fee_fail BEFORE UPDATE ON fee_arrangement_current BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(engineFeePost("revise",revA));assert.equal(await feePointer(),firstFeeVersion);assert.equal(await count(),47);
  await run("DROP TRIGGER synthetic_fee_fail");
  const engineFeeResults=await Promise.all([engineFeePost("revise",revA),engineFeePost("revise",revB)]);
  assert.deepEqual(engineFeeResults.map(r=>r.status).sort(),[303,409]);
  const secondFeeVersion=await feePointer(),engineFeeEnd=await feeForm("end",engineFeeId,secondFeeVersion);
  await run("CREATE TRIGGER synthetic_fee_fail BEFORE INSERT ON fee_arrangement_instalments WHEN NEW.ordinal=2 BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(engineFeePost("end",engineFeeEnd));assert.equal(await feePointer(),secondFeeVersion);assert.equal(await count(),48);
  await run("DROP TRIGGER synthetic_fee_fail");
  await run("UPDATE clients SET status='archived' WHERE id=?",engineClient);
  assert.equal((await engineFeePost("end",engineFeeEnd)).status,303);
  assert.equal((await engineFeePost("end",engineFeeEnd)).status,409);
  const endedFeeVersion=await feePointer();
  assert.equal((await first("SELECT status FROM fee_arrangement_versions WHERE audit_id=?",endedFeeVersion)).status,"ended");
  assert.equal((await first("SELECT SUM(amount_paise) n FROM fee_arrangement_instalments WHERE version_id=?",endedFeeVersion)).n,15000);
  assert.deepEqual(await feeCounts(),[2,6,2,9,9]);assert.equal(await count(),49);
  assert.equal((await first("SELECT scope FROM fee_arrangement_versions WHERE audit_id=?",firstFeeVersion)).scope,"Synthetic engine fee");
  console.log("P04.2C local D1 engine passed: guarded create/revise/end, exact schedules, replay/concurrency and suppressed-write rollback.");
  // P04.2E.1: additive quotation schema on populated fee/billing fixture.
  const quoteLegacy=async()=>Object.fromEntries(await Promise.all(
    ["users","clients","matters","matter_clients","hearings","audit_events","billing_profiles","billing_profile_versions",...feeTables].map(async t=>[t,(await db.prepare("SELECT * FROM "+t+" ORDER BY rowid").all()).results])));
  const quoteBefore=await quoteLegacy();
  await migration("0016_fee_quotations.sql");
  assert.deepEqual(await quoteLegacy(),quoteBefore);
  const quoteTables=["fee_quotations","fee_quotation_versions","fee_quotation_current","fee_quotation_components","fee_quotation_instalments"];
  const quoteCounts=async()=>Promise.all(quoteTables.map(async t=>(await first("SELECT COUNT(*) n FROM "+t)).n));
  assert.deepEqual(await quoteCounts(),[0,0,0,0,0]);
  const quoteAudit=(event,action)=>db.prepare("INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) VALUES(?,?,?,'fee-quotation','synthetic-quote')").bind(event,p.userId,"billing.quote."+action);
  const quoteVersion=(event,previous,priorStatus,action,status,reason,scope="Synthetic proposal")=>db.prepare("INSERT INTO fee_quotation_versions(audit_id,quotation_id,client_id,billing_profile_version_id,previous_version_id,previous_status,audit_action,status,proposed_on,scope,reason,schedule_principal_paise) VALUES(?,'synthetic-quote','existing','synthetic-bill-v2',?,?,?,?,'2024-01-01',?,?,300)").bind(event,previous,priorStatus,"billing.quote."+action,status,scope,reason);
  const quoteChildren=(event,amount)=>[db.prepare("INSERT INTO fee_quotation_components VALUES(?,1,'fixed','Synthetic fee',300)").bind(event),db.prepare("INSERT INTO fee_quotation_instalments VALUES(?,1,'2024-01-02',?)").bind(event,amount)];
  const quoteCreate=amount=>[db.prepare("INSERT INTO fee_quotations VALUES('synthetic-quote','existing',NULL)"),quoteAudit("quote-v1","create"),quoteVersion("quote-v1",null,null,"create","draft",null),...quoteChildren("quote-v1",amount),db.prepare("INSERT INTO fee_quotation_current(quotation_id,version_id,status) VALUES('synthetic-quote','quote-v1','draft')")];
  await assert.rejects(db.batch(quoteCreate(0)));assert.deepEqual(await quoteCounts(),[0,0,0,0,0]);assert.deepEqual(await quoteLegacy(),quoteBefore);
  await db.batch(quoteCreate(300));
  const quoteTransition=(event,previous,priorStatus,action,status,reason,approved,scope)=>[quoteAudit(event,action),quoteVersion(event,previous,priorStatus,action,status,reason,scope),...quoteChildren(event,300),db.prepare("UPDATE fee_quotation_current SET version_id=?,status=?,approved_version_id=? WHERE quotation_id='synthetic-quote'").bind(event,status,approved)];
  await db.batch(quoteTransition("quote-v2","quote-v1","draft","approve","approved",null,"quote-v2"));
  await db.batch(quoteTransition("quote-v3","quote-v2","approved","reopen","draft","Replacement draft","quote-v2","Revised proposal"));
  assert.equal((await first("SELECT approved_version_id FROM fee_quotation_current WHERE quotation_id='synthetic-quote'")).approved_version_id,"quote-v2");
  await assert.rejects(db.batch(quoteTransition("quote-v4","quote-v3","draft","approve","approved",null,"quote-v2","Revised proposal")));
  assert.deepEqual(await quoteCounts(),[1,3,1,3,3]);assert.equal(await count(),52);
  await db.batch(quoteTransition("quote-v4","quote-v3","draft","approve","approved",null,"quote-v4","Revised proposal"));
  await db.batch(quoteTransition("quote-v5","quote-v4","approved","withdraw","withdrawn","Withdraw proposal",null,"Revised proposal"));
  assert.equal((await first("SELECT approved_version_id FROM fee_quotation_current WHERE quotation_id='synthetic-quote'")).approved_version_id,null);
  assert.equal((await first("SELECT scope FROM fee_quotation_versions WHERE audit_id='quote-v2'")).scope,"Synthetic proposal");
  assert.deepEqual(await quoteCounts(),[1,5,1,5,5]);assert.deepEqual(await feeCounts(),[2,6,2,9,9]);assert.equal(await count(),54);
  console.log("P04.2E.1 local D1 quotation schema passed: populated upgrade, independent approval pointer, historical snapshots and batch rollback.");
  // P04.2E.2 actual local D1 engine: use the synthetic profile fixture.
  await run("UPDATE clients SET status='active' WHERE id=?",engineClient);
  const liveQuoteProfile=await enginePointer();
  const qform=async(action,target,revision="",overrides={})=>{
    const profile=["reopen","withdraw"].includes(action)?"":liveQuoteProfile;
    const editing=["create","revise"].includes(action);
    const f=new URLSearchParams({csrf:await quotationToken(raw,action,target,revision,profile,""),target_id:target,revision,profile_revision:profile,matter_id:"",...(editing?{proposed_on:"2024-01-01",valid_until:"",scope:"Synthetic engine quotation",payment_terms:"Synthetic payment terms",...(action==="revise"?{reason:"Replacement terms"}:{})}:action==="approve"?{}:{reason:"Synthetic decision"}),...overrides});
    if(editing){
      for(const [basis,label,amount] of [["fixed","Drafting","100"],["stage","Filing","50"]]){f.append("component_basis",basis);f.append("component_label",label);f.append("component_amount",amount);}
      for(const [due,amount] of [["2024-01-01","75"],["2024-02-01","75"]]){f.append("instalment_due",due);f.append("instalment_amount",amount);}
    }
    return f;
  };
  const qpost=(action,fields,principal=p,identity=access)=>mutateQuotation(db,principal,identity,raw,new Request(origin+"/office/billing/quotations/"+action,{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:fields}),origin,action);
  const qcreate=await qform("create",engineClient),qbase=await quoteCounts(),qbefore=await quoteLegacy();
  for(const table of ["audit_events","fee_quotations","fee_quotation_versions","fee_quotation_components","fee_quotation_instalments","fee_quotation_current"]){
    const when=table==="fee_quotation_components"?" WHEN NEW.ordinal=2":"";
    await run("CREATE TRIGGER synthetic_quote_fail BEFORE INSERT ON "+table+when+" BEGIN SELECT RAISE(IGNORE); END");
    if(table==="audit_events")assert.equal((await qpost("create",qcreate)).status,409);
    else await assert.rejects(qpost("create",qcreate));
    assert.deepEqual(await quoteCounts(),qbase);assert.deepEqual(await quoteLegacy(),qbefore);
    await run("DROP TRIGGER synthetic_quote_fail");
  }
  // Same synthetic account with a deliberately changed live role/session,
  // then restored; this is an isolated local test, never a remote change.
  await run("UPDATE users SET role='accounts' WHERE id=?",p.userId);
  await run("UPDATE portal_sessions SET role='accounts' WHERE user_id=?",p.userId);
  const qp={...p,role:"accounts"};
  const qc=await qpost("create",qcreate,qp);assert.equal(qc.status,303);
  const qid=qc.id,qptr=()=>first("SELECT * FROM fee_quotation_current WHERE quotation_id=?",qid),qfirst=(await qptr()).version_id;
  assert.equal((await qpost("create",qcreate,qp)).status,409);
  const qa=await qform("approve",qid,qfirst);
  assert.equal((await qpost("approve",qa,qp)).status,403);
  assert.equal((await qpost("approve",qa)).status,409);
  await run("UPDATE users SET role='owner' WHERE id=?",p.userId);
  await run("UPDATE portal_sessions SET role='owner' WHERE user_id=?",p.userId);
  await run("CREATE TRIGGER synthetic_quote_fail BEFORE UPDATE ON fee_quotation_current BEGIN SELECT RAISE(IGNORE); END");
  await assert.rejects(qpost("approve",qa));assert.equal((await qptr()).version_id,qfirst);assert.equal(await count(),55);
  await run("DROP TRIGGER synthetic_quote_fail");
  assert.equal((await qpost("approve",qa)).status,303);
  const qapproved=(await qptr()).approved_version_id;
  assert.equal((await qpost("reopen",await qform("reopen",qid,qapproved))).status,303);
  const qreplacement=(await qptr()).version_id;assert.equal((await qptr()).approved_version_id,qapproved);
  const qrevA=await qform("revise",qid,qreplacement,{scope:"Replacement A"}),qrevB=await qform("revise",qid,qreplacement,{scope:"Replacement B"});
  assert.deepEqual((await Promise.all([qpost("revise",qrevA),qpost("revise",qrevB)])).map(x=>x.status).sort(),[303,409]);
  const qnewDraft=(await qptr()).version_id;
  assert.equal((await qptr()).approved_version_id,qapproved);
  assert.equal((await qpost("approve",await qform("approve",qid,qnewDraft))).status,303);
  const qnewApproval=(await qptr()).approved_version_id;
  assert.notEqual(qnewApproval,qapproved);
  assert.equal((await first("SELECT scope FROM fee_quotation_versions WHERE audit_id=?",qapproved)).scope,"Synthetic engine quotation");
  await run("UPDATE clients SET status='archived' WHERE id=?",engineClient);
  const qw=await qform("withdraw",qid,qnewApproval);
  assert.equal((await qpost("withdraw",qw)).status,303);
  assert.equal((await qpost("withdraw",qw)).status,409);
  assert.equal((await qptr()).status,"withdrawn");assert.equal((await qptr()).approved_version_id,null);
  assert.deepEqual(await quoteCounts(),[2,11,2,17,17]);assert.deepEqual(await feeCounts(),[2,6,2,9,9]);assert.equal(await count(),60);
  console.log("P04.2E.2 local D1 quotation engine passed: Accounts draft, Owner approval, replacement history, concurrency and rollback.");
  // HW-02B.1: apply additive, inactive schema to the populated D1 fixture.
  // Compare every pre-existing application table, including publications and drafts.
  const oldNames=(await db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND substr(name,1,7)<>'sqlite_' AND substr(name,1,4)<>'_cf_' ORDER BY name").all()).results.map(r=>r.name);
  assert.ok(oldNames.includes("hearings")&&oldNames.includes("hearing_publications")&&oldNames.includes("hearing_client_draft_versions")&&oldNames.includes("fee_quotations"));
  const capture=async names=>Object.fromEntries(await Promise.all(names.map(async n=>[n,(await db.prepare('SELECT * FROM "'+n.replace(/"/g,'""')+'" ORDER BY rowid').all()).results])));
  const followupBefore=await capture(oldNames);
  await migration("0017_hearing_followups.sql");
  assert.deepEqual(await capture(oldNames),followupBefore);
  const followupTables=["hearing_followup_history","hearing_followups"];
  const followupCounts=async()=>Promise.all(followupTables.map(async t=>(await first("SELECT COUNT(*) n FROM "+t)).n));
  assert.deepEqual(await followupCounts(),[0,0]);
  // Explicitly synthetic test rows in this isolated database only.
  const source="hw02-source",child="hw02-child",otherSource="hw02-other-source",foreignChild="hw02-foreign-child",matter="hw02-matter",foreignMatter="hw02-foreign-matter";
  await run("INSERT INTO matters(id,matter_code,title) VALUES(?,?,?),(?,?,?)",matter,"HW02-M","Synthetic follow-up matter",foreignMatter,"HW02-F","Synthetic foreign matter");
  await run("INSERT INTO hearings(id,matter_id,hearing_date,status,disposition) VALUES(?,?,?,'completed','adjourned'),(?,?,?,'scheduled',NULL),(?,?,?,'completed','heard'),(?,?,?,'scheduled',NULL)",source,matter,"2026-12-01",child,matter,"2026-12-14",otherSource,matter,"2026-12-02",foreignChild,foreignMatter,"2026-12-14");
  const hfa=(id,source,action)=>db.prepare("INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) VALUES(?,?,?,'hearing',?)").bind(id,p.userId,"hearing.followup."+action,source);
  const hfh=(id,source,action,previous,before,after,reason)=>db.prepare("INSERT INTO hearing_followup_history(audit_id,source_hearing_id,matter_id,previous_revision_audit_id,audit_action,previous_snapshot,resulting_snapshot,actor_email,reason) VALUES(?,?,?,?,?,?,?,?,?)").bind(id,source,matter,previous,"hearing.followup."+action,before,after,p.email,reason);
  const hfc=(id,source,kind,successor)=>db.prepare("INSERT INTO hearing_followups(source_hearing_id,matter_id,revision_audit_id,next_kind,successor_hearing_id) VALUES(?,?,?,?,?)").bind(source,matter,id,kind,successor);
  const pending=JSON.stringify({next_kind:"date_awaited",successor_hearing_id:null});
  const fixed=JSON.stringify({next_kind:"date_fixed",successor_hearing_id:child});
  const initialState=await capture([...oldNames,...followupTables]);
  await assert.rejects(db.batch([hfa("hw02-a",source,"update"),hfh("hw02-a",source,"update",null,null,pending,null),hfc("hw02-a",source,"date_fixed",foreignChild)]));
  assert.deepEqual(await capture([...oldNames,...followupTables]),initialState);
  await db.batch([hfa("hw02-a",source,"update"),hfh("hw02-a",source,"update",null,null,pending,null),hfc("hw02-a",source,"date_awaited",null)]);
  const resolve=[hfa("hw02-b",source,"resolve"),hfh("hw02-b",source,"resolve","hw02-a",pending,fixed,"Date communicated"),db.prepare("UPDATE hearing_followups SET revision_audit_id=?,next_kind='date_fixed',successor_hearing_id=? WHERE source_hearing_id=?").bind("hw02-b",child,source)];
  await db.batch(resolve);
  assert.equal((await first("SELECT resulting_snapshot FROM hearing_followup_history WHERE audit_id='hw02-a'")).resulting_snapshot,pending);
  assert.equal((await first("SELECT successor_hearing_id FROM hearing_followups WHERE source_hearing_id=?",source)).successor_hearing_id,child);
  const resolvedState=await capture([...oldNames,...followupTables]);
  await assert.rejects(db.batch([hfa("hw02-c",otherSource,"update"),hfh("hw02-c",otherSource,"update",null,null,fixed,null),hfc("hw02-c",otherSource,"date_fixed",child)]));
  assert.deepEqual(await capture([...oldNames,...followupTables]),resolvedState);
  assert.deepEqual(await followupCounts(),[2,1]);
  console.log("HW-02B.1 local D1 schema passed: populated upgrade, source-specific history, cross-matter and duplicate link denial, batch rollback.");
  // HW-02B.2 actual local D1 mutation service: no Worker route activation.
  {
    const sid="hw02-engine-source",mid="hw02-engine-matter",tid="hw02-engine-target";
    const today=todayIST(),later=todayIST(new Date(Date.now()+3*86400000));
    await run("INSERT INTO matters(id,matter_code,title) VALUES(?,?,?)",mid,"HW02-ENGINE","Synthetic workflow engine matter");
    await run("INSERT INTO hearings(id,matter_id,hearing_date,internal_notes) VALUES(?,?,?,?),(?,?,?,NULL)",sid,mid,today,"PRIVATE SOURCE",tid,mid,later);
    const form=async extras=>({csrf:await followupUpdateToken(raw,sid,"initial","initial"),id:sid,revision:"initial",matter_revision:"initial",followup_revision:"initial",disposition:"heard",outcome:"Synthetic directions",next_kind:"date_fixed",successor_mode:"create",next_hearing_date:later,next_purpose:"Separate listing",...extras});
    const post=f=>mutateFollowupUpdate(db,p,access,raw,new Request(origin+"/office/hearings/workflow/update",{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(f)}),origin);
    const names=[...oldNames,...followupTables],baseline=await capture(names),candidate=await form({});
    for(const table of ["hearing_followups","hearing_followup_history","hearing_revision_history"]){
      await run("CREATE TRIGGER synthetic_followup_fail BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(IGNORE); END");
      await assert.rejects(post(candidate));assert.deepEqual(await capture(names),baseline);
      await run("DROP TRIGGER synthetic_followup_fail");
    }
    await run("CREATE TRIGGER synthetic_followup_fail BEFORE INSERT ON hearing_followups BEGIN SELECT RAISE(ABORT,'synthetic failure'); END");
    await assert.rejects(post(candidate));assert.deepEqual(await capture(names),baseline);
    await run("DROP TRIGGER synthetic_followup_fail");
    const competing=await Promise.all([candidate,await form({})].map(post));
    assert.deepEqual(competing.map(x=>x.status).sort(),[303,409]);
    const created=competing.find(x=>x.status===303).successorId;
    assert.equal((await first("SELECT disposition FROM hearings WHERE id=?",sid)).disposition,"heard");
    assert.equal((await first("SELECT internal_notes FROM hearings WHERE id=?",created)).internal_notes,null);
    assert.equal((await first("SELECT successor_hearing_id FROM hearing_followups WHERE source_hearing_id=?",sid)).successor_hearing_id,created);
    const committed=await capture(names);
    assert.equal((await post(candidate)).status,409);assert.deepEqual(await capture(names),committed);
    assert.equal((await first("SELECT status FROM matters WHERE id=?",mid)).status,"active");
    console.log("HW-02B.2 local D1 update service passed: atomic successor, failure and suppression rollback, concurrency and replay.");
    // Resolve a separate source by explicitly linking the previously untouched target.
    // Seed a real immutable publication + audience and ensure withdrawal is atomic.
    const publishedSource="hw02-engine-published",pub=crypto.randomUUID(),draft=crypto.randomUUID();
    await run("INSERT INTO hearings(id,matter_id,hearing_date) VALUES(?,?,?)",publishedSource,mid,today);
    await run("INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) VALUES(?,?,'hearing.save-draft','hearing',?),(?,?,'hearing.publish','hearing',?)",draft,p.userId,publishedSource,pub,p.userId,publishedSource);
    await run("INSERT INTO hearing_client_draft_versions(audit_id,hearing_id,hearing_revision,matter_revision,summary,case_title,actor_email) VALUES(?,?,'initial','initial','Approved synthetic update','Synthetic matter',?)",draft,publishedSource,p.email);
    await run("INSERT INTO hearing_client_drafts(hearing_id,version_id) VALUES(?,?)",publishedSource,draft);
    await run("INSERT INTO hearing_publications(audit_id,hearing_id,summary,hearing_date,hearing_status,case_title,draft_version_id) VALUES(?,?,'Approved synthetic update',?,'scheduled','Synthetic matter',?)",pub,publishedSource,today,draft);
    await run("INSERT INTO hearing_publication_clients(publication_id,client_id) VALUES(?,?)",pub,"existing");
    await run("UPDATE hearings SET revision=?,client_summary='Approved synthetic update',published_at=CURRENT_TIMESTAMP,published_by=? WHERE id=?",pub,p.userId,publishedSource);
    const link={csrf:await followupUpdateToken(raw,publishedSource,pub,"initial"),id:publishedSource,revision:pub,matter_revision:"initial",followup_revision:"initial",disposition:"adjourned",reason_code:"court_direction",outcome:"Synthetic adjournment",next_kind:"date_fixed",successor_mode:"link",successor_id:tid,successor_revision:"initial"};
    const beforeLink=await capture(names),untouchedTarget=await first("SELECT * FROM hearings WHERE id=?",tid);
    await run("CREATE TRIGGER synthetic_followup_fail BEFORE INSERT ON hearing_publication_withdrawals BEGIN SELECT RAISE(IGNORE); END");
    await assert.rejects(post(link));assert.deepEqual(await capture(names),beforeLink);
    await run("DROP TRIGGER synthetic_followup_fail");
    assert.equal((await post(link)).status,303);
    const linkedState=await capture(names);
    assert.deepEqual(linkedState.hearing_publications,beforeLink.hearing_publications);
    assert.deepEqual(linkedState.hearing_publication_clients,beforeLink.hearing_publication_clients);
    assert.deepEqual(linkedState.hearing_client_draft_versions,beforeLink.hearing_client_draft_versions);
    assert.deepEqual(await first("SELECT * FROM hearings WHERE id=?",tid),untouchedTarget);
    assert.equal((await first("SELECT publication_id FROM hearing_publication_withdrawals WHERE hearing_id=?",publishedSource)).publication_id,pub);
    assert.equal((await first("SELECT published_at FROM hearings WHERE id=?",publishedSource)).published_at,null);
    assert.equal((await post(link)).status,409);assert.deepEqual(await capture(names),linkedState);
    console.log("HW-02B.2 local D1 existing-target linking and publication withdrawal passed, including suppression rollback.");

    // HW-02B.3: resolve an undated reserved order without inventing a listing.
    const reserved="hw03-engine-reserved";
    await run("INSERT INTO hearings(id,matter_id,hearing_date) VALUES(?,?,?)",reserved,mid,today);
    const reserve={csrf:await followupUpdateToken(raw,reserved,"initial","initial"),id:reserved,revision:"initial",matter_revision:"initial",followup_revision:"initial",disposition:"heard",outcome:"Synthetic arguments heard",next_kind:"order_awaited",successor_mode:"none",next_note:"Order reserved"};
    assert.equal((await post(reserve)).status,303);
    const reservedRow=await first("SELECT * FROM hearings WHERE id=?",reserved),reservedFollow=await first("SELECT * FROM hearing_followups WHERE source_hearing_id=?",reserved);
    const resolveAction="resolve-followup";
    const resolution={csrf:await followupActionToken(raw,resolveAction,reserved,reservedRow.revision,"initial",reservedFollow.revision_audit_id),id:reserved,revision:reservedRow.revision,matter_revision:"initial",followup_revision:reservedFollow.revision_audit_id,disposition:"heard",next_kind:"disposed",fact_date:today,reason:"Final order received"};
    const terminalPost=(action,f)=>mutateFollowupAction(db,p,access,raw,new Request(origin+"/office/hearings/workflow/"+action,{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(f)}),origin,action);
    const beforeResolution=await capture(names);
    await run("CREATE TRIGGER synthetic_followup_fail BEFORE UPDATE ON hearing_followups BEGIN SELECT RAISE(IGNORE); END");
    await assert.rejects(terminalPost(resolveAction,resolution));assert.deepEqual(await capture(names),beforeResolution);
    await run("DROP TRIGGER synthetic_followup_fail");
    assert.equal((await terminalPost(resolveAction,resolution)).status,303);
    assert.equal((await first("SELECT next_kind FROM hearing_followups WHERE source_hearing_id=?",reserved)).next_kind,"disposed");
    assert.equal((await first("SELECT status FROM matters WHERE id=?",mid)).status,"active");
    const resolved=await capture(names);assert.equal((await terminalPost(resolveAction,resolution)).status,409);assert.deepEqual(await capture(names),resolved);
    // Correct the previously linked scheduled hearing; re-publish a synthetic
    // predecessor snapshot first so withdrawal is exercised in the same batch.
    const parentRow=await first("SELECT * FROM hearings WHERE id=?",publishedSource),parentFollow=await first("SELECT * FROM hearing_followups WHERE source_hearing_id=?",publishedSource);
    const repub=crypto.randomUUID(),redraft=crypto.randomUUID();
    await run("INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) VALUES(?,?,'hearing.save-draft','hearing',?),(?,?,'hearing.publish','hearing',?)",redraft,p.userId,publishedSource,repub,p.userId,publishedSource);
    await run("INSERT INTO hearing_client_draft_versions(audit_id,hearing_id,hearing_revision,matter_revision,summary,case_title,actor_email) VALUES(?,?,?,'initial','Approved next listing','Synthetic matter',?)",redraft,publishedSource,parentRow.revision,p.email);
    await run("UPDATE hearing_client_drafts SET version_id=? WHERE hearing_id=?",redraft,publishedSource);
    await run("INSERT INTO hearing_publications(audit_id,hearing_id,summary,hearing_date,hearing_status,case_title,draft_version_id) VALUES(?,?,'Approved next listing',?,'completed','Synthetic matter',?)",repub,publishedSource,today,redraft);
    await run("INSERT INTO hearing_publication_clients(publication_id,client_id) VALUES(?,?)",repub,"existing");
    await run("UPDATE hearings SET revision=?,client_summary='Approved next listing',published_at=CURRENT_TIMESTAMP,published_by=? WHERE id=?",repub,p.userId,publishedSource);
    const revisedDate=todayIST(new Date(Date.now()+6*86400000));
    const correction={csrf:await followupActionToken(raw,"revise-listing",tid,"initial","initial",parentFollow.revision_audit_id),id:tid,revision:"initial",matter_revision:"initial",followup_revision:parentFollow.revision_audit_id,predecessor_revision:repub,hearing_date:revisedDate,hearing_time:"11:00",reason:"Corrected court listing"};
    const revisePost=f=>reviseFollowupListing(db,p,access,raw,new Request(origin+"/office/hearings/workflow/revise-listing",{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(f)}),origin);
    const beforeCorrection=await capture(names);
    await run("CREATE TRIGGER synthetic_followup_fail BEFORE INSERT ON hearing_publication_withdrawals BEGIN SELECT RAISE(IGNORE); END");
    await assert.rejects(revisePost(correction));assert.deepEqual(await capture(names),beforeCorrection);
    await run("DROP TRIGGER synthetic_followup_fail");
    await run("CREATE TRIGGER synthetic_followup_fail BEFORE INSERT ON audit_events BEGIN SELECT RAISE(IGNORE); END");
    await assert.rejects(revisePost(correction));assert.deepEqual(await capture(names),beforeCorrection);
    await run("DROP TRIGGER synthetic_followup_fail");
    assert.equal((await revisePost(correction)).status,303);
    const corrected=await capture(names);
    assert.deepEqual(corrected.hearing_publications,beforeCorrection.hearing_publications);
    assert.deepEqual(corrected.hearing_publication_clients,beforeCorrection.hearing_publication_clients);
    assert.equal((await first("SELECT hearing_date FROM hearings WHERE id=?",tid)).hearing_date,revisedDate);
    assert.equal((await first("SELECT published_at FROM hearings WHERE id=?",publishedSource)).published_at,null);
    assert.equal((await first("SELECT COUNT(*) n FROM hearing_publication_withdrawals WHERE publication_id=?",repub)).n,1);
    assert.equal((await revisePost(correction)).status,409);assert.deepEqual(await capture(names),corrected);
    console.log("HW-02B.3 local D1 terminal resolution and linked correction passed, including atomic predecessor withdrawal and rollback.");

    // HW-02B.4: exercise the exact read model against the populated, mutated
    // local D1 fixture. Independent tracks and administrative lifecycle remain distinct.
    const past=todayIST(new Date(Date.now()-2*86400000)),waiting="hw04-engine-waiting",pending="hw04-engine-pending",orderWaiting="hw04-engine-order";
    await run("INSERT INTO hearings(id,matter_id,hearing_date,internal_notes) VALUES(?,?,?,'PRIVATE READ NOTE'),(?,?,?,NULL),(?,?,?,NULL)",waiting,mid,past,pending,mid,past,orderWaiting,mid,past);
    const pendingDate={csrf:await followupUpdateToken(raw,waiting,"initial","initial"),id:waiting,revision:"initial",matter_revision:"initial",followup_revision:"initial",disposition:"heard",outcome:"Verified proceedings",next_kind:"date_awaited"};
    const pendingOrder={...pendingDate,id:orderWaiting,csrf:await followupUpdateToken(raw,orderWaiting,"initial","initial"),next_kind:"order_awaited",successor_mode:"none",next_note:"PRIVATE RESERVED NOTE"};
    assert.equal((await post(pendingDate)).status,303);assert.equal((await post(pendingOrder)).status,303);
    const readBase={matterId:mid,day:today},read=(status,principal=p)=>hearingOperationalPage(db,principal,{...readBase,status});
    const readBefore=await capture(names),overview=await hearingMatterOverview(db,p,mid,{day:today}),all=await read("all");
    assert.equal(overview.counts.pending_update,1);assert.equal(overview.counts.date_awaited,1);assert.equal(overview.counts.order_awaited,1);assert.equal(overview.counts.disposed,1);assert.equal(overview.counts.upcoming,2);
    assert.equal(all.total,8);assert.equal(all.counts.heard,4);assert.equal(all.counts.adjourned,1);
    assert.deepEqual((await read("overdue")).records,(await read("pending-update")).records);
    assert.deepEqual((await read("date-awaited")).records.map(x=>x.id),[waiting]);
    assert.deepEqual((await read("order-awaited")).records.map(x=>x.id),[orderWaiting]);
    assert.equal(all.records.find(x=>x.id===publishedSource).successor_date,revisedDate);
    assert.equal(all.records.find(x=>x.id===publishedSource).followup_state,"recorded");
    assert.ok(!JSON.stringify(all).includes("PRIVATE READ NOTE"));assert.ok(!JSON.stringify(all).includes("PRIVATE RESERVED NOTE"));assert.ok(!JSON.stringify(all).includes("resulting_snapshot"));assert.deepEqual(await capture(names),readBefore);
    const reader={userId:"hw04-reader",role:"associate",status:"active",email:"hw04-reader@example.test"};
    await run("INSERT INTO users(id,issuer,subject,email,role,status) VALUES(?,?,?,?,?,?)",reader.userId,"synthetic",reader.userId,reader.email,reader.role,reader.status);
    await run("INSERT INTO staff_access_identities(user_id,issuer,subject) VALUES(?,?,?)",reader.userId,"synthetic",reader.userId);
    assert.equal(await read("all",reader),null);
    await run("INSERT INTO matter_assignments(matter_id,user_id) VALUES(?,?)",mid,reader.userId);
    assert.equal((await read("all",reader)).total,8);
    await run("UPDATE matters SET status='closed' WHERE id=?",mid);
    assert.equal((await read("all",reader)).total,8);assert.equal((await read("date-awaited",reader)).total,0);
    await run("UPDATE matters SET status='archived' WHERE id=?",mid);
    assert.equal(await read("all",reader),null);assert.equal((await read("all")).total,8);
    await run("UPDATE matters SET status='active' WHERE id=?",mid);
    assert.equal((await read("order-awaited",reader)).total,1);
    await run("DELETE FROM matter_assignments WHERE matter_id=? AND user_id=?",mid,reader.userId);
    assert.equal(await read("all",reader),null);
    // Missing nullable JSON keys must not be treated as an explicit recorded null.
    // Only corrupt synthetic local data, then restore the exact original snapshot.
    const savedSnapshot=await first("SELECT v.audit_id,v.resulting_snapshot FROM hearing_followups f JOIN hearing_followup_history v ON v.audit_id=f.revision_audit_id WHERE f.source_hearing_id=?",waiting);
    await run("UPDATE hearing_followup_history SET resulting_snapshot=json_remove(resulting_snapshot,'$.successor_time') WHERE audit_id=?",savedSnapshot.audit_id);
    assert.equal((await read("date-awaited")).total,0);
    const invalidRead=await read("all");
    assert.equal(invalidRead.records.find(x=>x.id===waiting).followup_state,"inconsistent");
    await run("UPDATE hearing_followup_history SET resulting_snapshot=? WHERE audit_id=?",savedSnapshot.resulting_snapshot,savedSnapshot.audit_id);
    assert.equal((await read("date-awaited")).total,1);
    console.log("HW-02B.4 local D1 incomplete snapshot fail-closed rehearsal passed.");
    console.log("HW-02B.4 local D1 operational read passed: parallel queues, corrected successor, immutable reads, scope and matter lifecycle.");

    // UI-02B.3B: render a real signed form and submit the exact hidden fields
    // through the same engine that the authenticated route dispatches to.
    const view=(q,principal=p)=>hearingWorkspaceV2(db,principal,new URL(origin+"/office/hearings"+q),raw);
    function emitted(v,action){
      const m=[...v.html.matchAll(/<form\b[^>]*action="([^"]+)"[^>]*>([\s\S]*?)<\/form>/g)].find(m=>m[1]==="/office/hearings/workflow/"+action);
      assert.ok(m,"Expected form "+action);
      return Object.fromEntries([...m[2].matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map(m=>[m[1],m[2]]));
    }
    const directory=await view("?matter_id="+mid+"&status=date-awaited");
    assert.equal(directory.status,200);assert.match(directory.html,/Next Date Awaited/);assert.doesNotMatch(directory.html,/PRIVATE READ NOTE/);
    const detail=await view("/detail?id="+waiting);assert.equal(detail.postForms,false);assert.match(detail.html,/Hearing particulars/);
    const history=await view("/detail?id="+waiting+"&tab=history");assert.match(history.html,/Follow-up history/);assert.match(history.html,/Publication history/);assert.equal(history.postForms,false);
    const resolveView=await view("/detail?id="+waiting+"&tab=proceedings&op=resolve-followup&next=date_fixed&mode=create");
    const formFromUI={...emitted(resolveView,"resolve-followup"),fact_date:today,reason:"Verified synthetic communication",next_note:"",next_hearing_date:todayIST(new Date(Date.now()+9*86400000)),next_hearing_time:"",next_purpose:"UI-created listing",next_courtroom:"",next_bench:"",next_listing_type:""};
    const beforeUI=await capture(names);
    await run("CREATE TRIGGER synthetic_ui_fail BEFORE INSERT ON hearing_followup_history BEGIN SELECT RAISE(IGNORE); END");
    await assert.rejects(terminalPost("resolve-followup",formFromUI));assert.deepEqual(await capture(names),beforeUI);
    await run("DROP TRIGGER synthetic_ui_fail");
    assert.equal((await terminalPost("resolve-followup",formFromUI)).status,303);
    assert.match((await view("/detail?id="+waiting)).html,/Next linked listing/);
    const metadata=await view("/detail?id="+tid+"&tab=proceedings&op=edit-particulars");
    const metadataForm={...emitted(metadata,"edit-particulars"),purpose:"Updated synthetic purpose",courtroom:"Court 2",bench:"",listing_type:"Arguments",shared_notes:"",internal_notes:"",reason:"Correct particulars"};
    const metadataPost=f=>editFollowupParticulars(db,p,access,raw,new Request(origin+"/office/hearings/workflow/edit-particulars",{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(f)}),origin,"edit-particulars");
    const beforeMetadata=await capture(names);
    await run("CREATE TRIGGER synthetic_ui_fail BEFORE INSERT ON hearing_revision_history BEGIN SELECT RAISE(IGNORE); END");
    await assert.rejects(metadataPost(metadataForm));assert.deepEqual(await capture(names),beforeMetadata);
    await run("DROP TRIGGER synthetic_ui_fail");
    assert.equal((await metadataPost(metadataForm)).status,303);
    assert.equal((await first("SELECT purpose FROM hearings WHERE id=?",tid)).purpose,"Updated synthetic purpose");
    assert.deepEqual((await capture(names)).hearing_followups,beforeMetadata.hearing_followups);
    await run("INSERT INTO matter_assignments(matter_id,user_id) VALUES(?,?)",mid,reader.userId);
    const assocView=await view("/detail?id="+waiting,reader);assert.equal(assocView.status,200);assert.doesNotMatch(assocView.html,/PRIVATE READ NOTE|Owner-confidential notes|>History</);
    assert.equal((await view("/detail?id="+waiting+"&tab=history",reader)).status,400);
    await run("DELETE FROM matter_assignments WHERE matter_id=? AND user_id=?",mid,reader.userId);
    assert.equal((await view("/detail?id="+waiting,reader)).status,404);
    console.log("UI-02B.3B local D1 rendered-form acceptance passed: scoped tabs, signed resolution, metadata and rollback.");

    // Linked historical temporal correction on a separate actual D1 track.
    const historyIds=["ui-history-parent","ui-history-middle","ui-history-child"];
    const historyDates=[-5,-3,-1].map(n=>todayIST(new Date(Date.now()+n*86400000)));
    for(let i=0;i<3;i++)await run("INSERT INTO hearings(id,matter_id,hearing_date,purpose) VALUES(?,?,?,'Historical synthetic listing')",historyIds[i],mid,historyDates[i]);
    for(let i=0;i<2;i++){
      const form={csrf:await followupUpdateToken(raw,historyIds[i],"initial","initial"),id:historyIds[i],revision:"initial",matter_revision:"initial",followup_revision:"initial",disposition:"heard",outcome:"Verified historical proceedings",next_kind:"date_fixed",successor_mode:"link",successor_id:historyIds[i+1],successor_revision:"initial",past_confirmed:"yes"};
      assert.equal((await post(form)).status,303);
    }
    const middleView=await view("/detail?id="+historyIds[1]+"&tab=proceedings&op=correct-record");
    const correctedHistoricalDate=todayIST(new Date(Date.now()-2*86400000));
    const historicalForm={...emitted(middleView,"correct-record"),purpose:"Historical synthetic listing",courtroom:"",bench:"",listing_type:"",shared_notes:"",internal_notes:"",outcome:"Verified corrected historical proceedings",reason:"Correct date from original order",hearing_date:correctedHistoricalDate,hearing_time:"09:30"};
    const historicalPost=f=>editFollowupParticulars(db,p,access,raw,new Request(origin+"/office/hearings/workflow/correct-record",{method:"POST",headers:{Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(f)}),origin,"correct-record");
    const beforeHistorical=await capture(names),historicalChild=await first("SELECT * FROM hearings WHERE id=?",historyIds[2]);
    await run("CREATE TRIGGER synthetic_ui_fail BEFORE UPDATE ON hearing_followups BEGIN SELECT RAISE(IGNORE); END");
    await assert.rejects(historicalPost(historicalForm));assert.deepEqual(await capture(names),beforeHistorical);
    await run("DROP TRIGGER synthetic_ui_fail");
    assert.equal((await historicalPost(historicalForm)).status,303);
    const historicalAfter=await capture(names);
    assert.equal(historicalAfter.hearing_followup_history.length,beforeHistorical.hearing_followup_history.length+2);
    assert.deepEqual(await first("SELECT * FROM hearings WHERE id=?",historyIds[2]),historicalChild);
    const historicalRead=await read("all");
    assert.equal(historicalRead.records.find(x=>x.id===historyIds[0]).successor_date,correctedHistoricalDate);
    assert.equal(historicalRead.records.find(x=>x.id===historyIds[0]).successor_time,"09:30");
    assert.equal(historicalRead.records.find(x=>x.id===historyIds[1]).followup_state,"recorded");
    assert.equal((await historicalPost(historicalForm)).status,409);assert.deepEqual(await capture(names),historicalAfter);
    console.log("UI-02B.3B local D1 linked historical correction passed: both incident edges, rollback and replay.");

    // UI-05 representative synthetic high-volume read rehearsal; actual
    // Miniflare D1, never the remote database. 200 matters x 50 hearings.
    // Every matter has 10 pending, 20 future, and 20 completed hearings.
    await run("WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<200) INSERT INTO matters(id,matter_code,title) SELECT 'scale-m-'||i,'SCALE-'||i,'Synthetic scale matter '||i FROM n");
    await run("WITH RECURSIVE m(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM m WHERE i<200), h(j) AS (VALUES(1) UNION ALL SELECT j+1 FROM h WHERE j<50) INSERT INTO hearings(id,matter_id,hearing_date,status,disposition,purpose) SELECT 'scale-h-'||i||'-'||j,'scale-m-'||i,CASE WHEN j<=10 OR j>30 THEN ? ELSE ? END,CASE WHEN j>30 THEN 'completed' ELSE 'scheduled' END,CASE WHEN j>30 THEN 'heard' ELSE NULL END,'Synthetic hearing '||j FROM m CROSS JOIN h",past,today);
    await run("WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<200) INSERT INTO audit_events(id,actor_id,action,resource_type,resource_id) SELECT 'scale-a-'||i,?,'hearing.followup.update','hearing','scale-h-'||i||'-31' FROM n",p.userId);
    const scaleSnapshot=JSON.stringify({reason_code:null,next_kind:"date_awaited",successor_hearing_id:null,next_note:null,same_day_confirmed:0,earlier_date_reason:null,past_confirmed:false,distinct_reason:null,source_status:"completed",source_disposition:"heard",successor_date:null,successor_time:null});
    await run("WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<200) INSERT INTO hearing_followup_history(audit_id,source_hearing_id,matter_id,audit_action,resulting_snapshot,actor_email) SELECT 'scale-a-'||i,'scale-h-'||i||'-31','scale-m-'||i,'hearing.followup.update',?,? FROM n",scaleSnapshot,p.email);
    await run("WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<200) INSERT INTO hearing_followups(source_hearing_id,matter_id,revision_audit_id,next_kind) SELECT 'scale-h-'||i||'-31','scale-m-'||i,'scale-a-'||i,'date_awaited' FROM n");
    await run("INSERT INTO matter_assignments(matter_id,user_id) VALUES('scale-m-1',?)",reader.userId);
    const sample=async(label,fn)=>{
      const times=[];let result;
      for(let i=0;i<3;i++){const t=performance.now();result=await fn();times.push(performance.now()-t);}
      times.sort((a,b)=>a-b);
      console.log("UI-05 local D1 scale "+label+" median_ms="+times[1].toFixed(1)+" max_ms="+times[2].toFixed(1));
      assert.ok(times[2]<5000,"Synthetic local read exceeded 5s guard: "+label);
      return result;
    };
    const scaleOwner=await sample("owner 10000 hearings",()=>hearingOperationalPage(db,p,{status:"all",day:today,page:999999}));
    assert.ok(scaleOwner.total>=10000);assert.ok(scaleOwner.records.length<=25);
    const scaleAssociate=await sample("assigned 50 hearings",()=>hearingOperationalPage(db,reader,{status:"all",day:today}));
    assert.equal(scaleAssociate.total,50);assert.equal(scaleAssociate.counts.overdue,10);assert.equal(scaleAssociate.counts.today,20);assert.equal(scaleAssociate.counts.heard,20);assert.equal(scaleAssociate.counts["date-awaited"],1);
    const scaleMatter=await sample("single matter",()=>hearingMatterOverview(db,p,"scale-m-200",{day:today}));
    assert.equal(scaleMatter.counts.pending_update,10);assert.equal(scaleMatter.counts.date_awaited,1);
    const scaleDetail=await sample("single hearing",()=>hearingOperationalDetail(db,p,"scale-h-200-31",{day:today}));
    assert.equal(scaleDetail.followup_state,"recorded");assert.equal(scaleDetail.operational_queue,"date-awaited");
    assert.equal(await hearingOperationalDetail(db,reader,"scale-h-200-31",{day:today}),null);
    console.log("UI-05 actual local D1 scale acceptance passed: 200 matters, 10000 hearings, 200 follow-ups, scoped counts and bounded page.");






  }
  // HW-02C.1: actual isolated D1; maintenance must preserve even expired
  // sessions until normal scheduled cleanup resumes.
  const maintenanceHash="synthetic-maintenance-expired-session";
  await run("INSERT INTO portal_sessions(token_hash,user_id,email,role,expires_at) VALUES(?,?,?,?,?)",
    maintenanceHash,p.userId,p.email,p.role,1);
  const maintenanceEnv={DB:db,PORTAL_MAINTENANCE_MODE:"true",PORTAL_AUTH_ENABLED:"true",PORTAL_STAFF_ACCESS_ENABLED:"true"};
  const snapshot=async()=>Object.fromEntries(await Promise.all(
    ["portal_sessions","auth_attempts","auth_rate_windows","audit_events","hearings","hearing_followups"].map(async name=>
      [name,(await db.prepare("SELECT * FROM "+name).all()).results.map(row=>JSON.stringify(row)).sort()])));
  const maintenanceBefore=await snapshot();
  for(const [path,method] of [["/login","GET"],["/auth/callback","GET"],["/logout","POST"],
    ["/office","GET"],["/office/hearings/workflow/update","POST"],["/api/client/session","GET"]]){
    const response=await worker.fetch(new Request(origin+path,{method}),maintenanceEnv);
    assert.equal(response.status,503);
    assert.equal(response.headers.get("retry-after"),"300");
  }
  assert.equal((await worker.fetch(new Request(origin+"/health"),maintenanceEnv)).status,200);
  await worker.scheduled({},maintenanceEnv);
  assert.deepEqual(await snapshot(),maintenanceBefore);
  assert.ok(await first("SELECT token_hash FROM portal_sessions WHERE token_hash=?",maintenanceHash));
  await worker.scheduled({},{...maintenanceEnv,PORTAL_MAINTENANCE_MODE:"false"});
  assert.equal(await first("SELECT token_hash FROM portal_sessions WHERE token_hash=?",maintenanceHash),null);
  console.log("HW-02C.1 local D1 maintenance acceptance passed: writes blocked, scheduled cleanup paused and resumed.");
  const fk=await db.prepare("PRAGMA foreign_key_check").all();
  assert.deepEqual(fk.results,[]);
  console.log("Local D1 acceptance passed: additive migration preserves existing data; create/edit/archive/restore, replay, concurrent writes, dependency guard, atomic audit rollback, revoked session and foreign keys.");
}finally{await mf.dispose();}
