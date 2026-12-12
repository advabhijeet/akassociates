import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {createHash} from "node:crypto";
import {createAuthHandler, exchange} from "../src/auth.mjs";
import {ATTEMPT_CAP, AUTH_LIMITS, checkAuthLimit, cleanupExpired} from "../src/auth-safeguards.mjs";
import worker from "../src/worker.mjs";
// Allow only the independently pinned, exact preference script in office HTML.
const expectedSidebarScript="(()=>{const control=document.getElementById(\"sidebar-collapsed\");if(!control)return;const key=\"ak-office-sidebar-collapsed-v1\";const restore=()=>{try{control.checked=localStorage.getItem(key)===\"1\"}catch{}};restore();control.addEventListener(\"change\",()=>{try{localStorage.setItem(key,control.checked?\"1\":\"0\")}catch{}});window.addEventListener(\"pageshow\",restore)})();;(()=>{const toggle=document.getElementById(\"mobile-menu-open\"),drawer=document.getElementById(\"office-navigation\"),sidebar=document.querySelector(\".sidebar\"),workspace=document.querySelector(\".workspace\"),skip=document.querySelector(\".skip\");if(!toggle||!drawer||!sidebar||!workspace||!skip)return;const narrow=window.matchMedia(\"(max-width:600px)\");const sync=()=>{if(!narrow.matches)toggle.checked=false;const open=narrow.matches&&toggle.checked;workspace.inert=open;skip.inert=open;drawer.inert=narrow.matches&&!open;if(open){sidebar.setAttribute(\"role\",\"dialog\");sidebar.setAttribute(\"aria-modal\",\"true\");sidebar.setAttribute(\"aria-label\",\"Office navigation\")}else{sidebar.removeAttribute(\"role\");sidebar.removeAttribute(\"aria-modal\");sidebar.removeAttribute(\"aria-label\")}};const reset=()=>{toggle.checked=false;sync()};toggle.addEventListener(\"change\",()=>{sync();toggle.focus({preventScroll:true})});sidebar.addEventListener(\"keydown\",event=>{if(!narrow.matches||!toggle.checked)return;if(event.key===\"Escape\"){event.preventDefault();reset();toggle.focus({preventScroll:true});return}if(event.key!==\"Tab\")return;const targets=Array.from(sidebar.querySelectorAll(\"a[href],input:not([disabled])\")).filter(node=>node.getClientRects().length);if(!targets.length)return;const first=targets[0],last=targets[targets.length-1];if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus()}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus()}});narrow.addEventListener(\"change\",reset);window.addEventListener(\"pageshow\",reset);reset()})();";
const withoutOfficePreference=html=>html.replace("<script>"+expectedSidebarScript+"</script>","");
const origin="https://portal-staging.chambersofak.in";
const issuer="https://synthetic.jp.auth0.com/";
const accessIssuer="https://synthetic.cloudflareaccess.com";
const headers={"Cache-Control":"no-store","Referrer-Policy":"no-referrer"};
const json=(body,status,extra={})=>new Response(JSON.stringify(body),{status,headers:{...headers,...extra}});
function fixture(overrides={}){
  const sql=new DatabaseSync(":memory:");
  for(const name of ["0001_foundation.sql","0002_authentication.sql","0003_auth_rate_windows.sql","0004_client_revision.sql","0005_matter_revision.sql","0006_assignment_history.sql","0007_hearing_lifecycle.sql","0008_hearing_publication.sql","0009_staff_profiles.sql","0010_staff_onboarding.sql","0011_associate_matter_edits.sql","0012_hearing_workflow.sql","0013_client_publication_drafts.sql","0014_billing_profiles.sql","0015_fee_arrangements.sql","0016_fee_quotations.sql","0017_hearing_followups.sql"]) sql.exec(readFileSync(new URL("../database/migrations/"+name,import.meta.url),"utf8"));
  for(const [id,role] of [["staff","owner"],["client","client"],["suspended","client"]]){
    sql.prepare("INSERT INTO users(id,issuer,subject,email,role,status) VALUES(?,?,?,?,?,?)").run(id,issuer,id,id+"@example.test",role,id==="suspended"?"suspended":"active");
  }
  sql.exec("INSERT INTO clients(id,client_code,display_name,client_type) VALUES('c1','TEST','Synthetic','individual'); INSERT INTO client_memberships(client_id,user_id) VALUES('c1','client');");
  sql.prepare("INSERT INTO staff_access_identities(user_id,issuer,subject) VALUES(?,?,?)").run("staff",accessIssuer,"access-staff");
  const db={prepare(query){return {bind(...args){return {async first(){return sql.prepare(query).get(...args)||null},async all(){return {results:sql.prepare(query).all(...args)}},run(){return sql.prepare(query).run(...args)}}}}},async batch(writes){sql.exec("BEGIN");try{const results=writes.map(w=>({meta:{changes:Number(w.run().changes)}}));sql.exec("COMMIT");return results;}catch(e){sql.exec("ROLLBACK");throw e}}};
  const env={DB:db,PORTAL_AUTH_ENABLED:"true",PORTAL_STAFF_ACCESS_ENABLED:"true",PORTAL_ORIGIN:origin,AUTH0_CLIENT_SECRET:"synthetic-only",PORTAL_RATE_LIMIT_KEY:"a".repeat(43),AUTH0_DOMAIN:"synthetic.jp.auth0.com",AUTH0_CLIENT_ID:"synthetic-client-id",CF_ACCESS_TEAM_DOMAIN:"synthetic.cloudflareaccess.com",CF_ACCESS_AUD:"a".repeat(64)};
  const seen=[];
  const allow={async limit(input){seen.push(input.key);return {success:true}}};
  env.LOGIN_LIMITER=allow;
  env.CALLBACK_LIMITER=allow;
  let exchanges=0;
  const handler=createAuthHandler({exchange:async code=>{exchanges++;return code},verifyId:async code=>({issuer,subject:code,email:code+"@example.test"}),
    verifyAccess:async token=>{if(!["valid","wrong-sub","wrong-email"].includes(token))throw Error("deny");return {issuer:accessIssuer,subject:token==="wrong-sub"?"other":"access-staff",email:token==="wrong-email"?"other@example.test":"staff@example.test"}},...overrides});
  const req=(path,opts={})=>handler(new Request(origin+path,{...opts,headers:{"CF-Connecting-IP":"192.0.2.10",...opts.headers}}),env,json,headers);
  const start=async area=>{const r=await req("/login?area="+area);assert.equal(r.status,303);const u=new URL(r.headers.get("location"));assert.equal(u.searchParams.get("code_challenge_method"),"S256");return {state:u.searchParams.get("state"),cookie:r.headers.get("set-cookie").split(";")[0]}};
  const callback=(a,code,c=a.cookie)=>req("/auth/callback?state="+a.state+"&code="+code,{headers:{Cookie:c}});
  const login=async(area,code)=>{const a=await start(area);const r=await callback(a,code);assert.equal(r.status,303);assert.match(r.headers.get("set-cookie"),/Secure; HttpOnly; SameSite=Lax/);return {attempt:a,cookie:r.headers.get("set-cookie").split(";")[0]}};
  return {sql,env,req,start,callback,login,seen,count:()=>exchanges};
}
test("one-time state, browser binding, PKCE and unknown/suspended accounts",async()=>{
  const f=fixture(),a=await f.start("client");
  assert.equal((await f.callback(a,"client","")).status,403);
  assert.equal(f.count(),0);
  assert.equal((await f.callback(a,"client")).status,303);
  assert.equal((await f.callback(a,"client")).status,403);
  assert.equal(f.count(),1);
  assert.equal((await f.callback(await f.start("client"),"unknown")).status,403);
  assert.equal((await f.callback(await f.start("client"),"suspended")).status,403);
  assert.equal((await f.callback(await f.start("office"),"client")).status,403);
  f.sql.close();
});
test("staff session is insufficient without matched Access identity on each request",async()=>{
  const f=fixture(),s=await f.login("office","staff");
  const opts=token=>({headers:{Cookie:s.cookie,...(token?{"Cf-Access-Jwt-Assertion":token}:{})}});
  for(const path of ["/office","/api/office/session","/integrations/google/callback"]){
    assert.equal((await f.req(path,opts())).status,403);
    assert.equal((await f.req(path,opts("wrong-sub"))).status,403);
    assert.equal((await f.req(path,opts("wrong-email"))).status,403);
  }
  assert.equal((await f.req("/api/office/session",opts("valid"))).status,200);
  assert.equal((await f.req("/integrations/google/callback",opts("valid"))).status,503);
  assert.equal((await f.req("/api/client/session",opts("valid"))).status,403);
  f.sql.exec("UPDATE users SET status='suspended' WHERE id='staff'");
  assert.equal((await f.req("/api/office/session",opts("valid"))).status,401);
  f.sql.close();
});
test("client membership, session expiry, role changes and same-origin logout",async()=>{
  const f=fixture(),s=await f.login("client","client");
  const opts={headers:{Cookie:s.cookie}};
  assert.equal((await f.req("/api/client/session",opts)).status,200);
  assert.equal((await f.req("/api/office/session",{headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"}})).status,403);
  f.sql.exec("UPDATE client_memberships SET status='revoked'");
  assert.equal((await f.req("/api/client/session",opts)).status,403);
  f.sql.exec("UPDATE client_memberships SET status='active'");
  assert.equal((await f.req("/logout",{method:"POST",headers:{Cookie:s.cookie,Origin:"https://evil.example"}})).status,403);
  assert.equal((await f.req("/api/client/session",opts)).status,200);
  assert.equal((await f.req("/logout",{method:"POST",headers:{Cookie:s.cookie,Origin:origin}})).status,303);
  assert.equal((await f.req("/api/client/session",opts)).status,401);
  const next=await f.login("client","client");
  f.sql.exec("UPDATE portal_sessions SET expires_at=0");
  assert.equal((await f.req("/api/client/session",{headers:{Cookie:next.cookie}})).status,401);
  f.sql.close();
});
test("staff kill switch and missing configuration fail closed",async()=>{
  const f=fixture();
  f.env.PORTAL_STAFF_ACCESS_ENABLED="false";
  assert.equal((await f.req("/office")).status,503);
  assert.equal((await f.req("/login?area=office")).status,503);
  delete f.env.AUTH0_CLIENT_SECRET;
  assert.equal(await f.req("/login"),null);
  f.sql.close();
});

test("login limiter blocks before database writes; separate callback limiter preserves attempt",async()=>{
  const f=fixture();
  const allow=f.env.LOGIN_LIMITER;
  f.env.LOGIN_LIMITER={async limit(){return {success:false}}};
  const denied=await f.req("/login");
  assert.equal(denied.status,429);
  assert.equal(denied.headers.get("retry-after"),"60");
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM auth_attempts").get().n,0);
  f.env.LOGIN_LIMITER=allow;
  const a=await f.start("client");
  f.env.CALLBACK_LIMITER={async limit(){return {success:false}}};
  assert.equal((await f.callback(a,"client")).status,429);
  assert.equal(f.count(),0);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM auth_attempts").get().n,1);
  f.env.CALLBACK_LIMITER=allow;
  assert.equal((await f.callback(a,"client")).status,303);
  assert.equal(f.count(),1);
  assert.deepEqual(f.seen,["ak-portal-staging:login:192.0.2.10","ak-portal-staging:callback:192.0.2.10"]);
  f.sql.close();
});
test("missing, malformed or failing rate limiter and missing client address fail closed",async()=>{
  const f=fixture();
  const good=f.env.LOGIN_LIMITER;
  for(const bad of [undefined,{async limit(){throw Error("offline")}},{async limit(){return {}}}]){
    f.env.LOGIN_LIMITER=bad;
    assert.equal((await f.req("/login")).status,503);
  }
  f.env.LOGIN_LIMITER=good;
  assert.equal((await f.req("/login",{headers:{"CF-Connecting-IP":""}})).status,503);
  assert.equal((await f.req("/login?area=client&area=office")).status,403);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM auth_attempts").get().n,0);
  const a=await f.start("client");
  delete f.env.CALLBACK_LIMITER;
  assert.equal((await f.callback(a,"client")).status,503);
  assert.equal(f.count(),0);
  f.sql.close();
});
test("atomic outstanding attempt cap rejects new login, expired rows release capacity",async()=>{
  const f=fixture(),future=Math.floor(Date.now()/1000)+600;
  const insert=f.sql.prepare("INSERT INTO auth_attempts VALUES(?,?,?,?,?,?)");
  for(let i=0;i<ATTEMPT_CAP;i++)insert.run("s"+i,"b","n","v","client",future);
  assert.equal((await f.req("/login")).status,429);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM auth_attempts").get().n,ATTEMPT_CAP);
  f.sql.exec("UPDATE auth_attempts SET expires_at=0 WHERE state_hash='s0'");
  assert.equal((await f.req("/login")).status,303);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM auth_attempts").get().n,ATTEMPT_CAP);
  f.sql.close();
});
test("scheduled and on-demand cleanup preserve unexpired attempts and sessions",async()=>{
  const f=fixture(),future=Math.floor(Date.now()/1000)+600;
  const attempt=f.sql.prepare("INSERT INTO auth_attempts VALUES(?,?,?,?,?,?)");
  const session=f.sql.prepare("INSERT INTO portal_sessions VALUES(?,?,?,?,?)");
  attempt.run("old","b","n","v","client",0);
  attempt.run("live","b","n","v","client",future);
  session.run("old","client","client@example.test","client",0);
  session.run("live","client","client@example.test","client",future);
  await worker.scheduled({},f.env);
  assert.deepEqual(f.sql.prepare("SELECT state_hash FROM auth_attempts").all().map(r=>r.state_hash),["live"]);
  assert.deepEqual(f.sql.prepare("SELECT token_hash FROM portal_sessions").all().map(r=>r.token_hash),["live"]);
  await cleanupExpired(f.env.DB,future);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM auth_attempts").get().n,0);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM portal_sessions").get().n,0);
  f.sql.close();
});

test("opt-in diagnostics use fixed labels and preserve generic denial responses",async()=>{
  const labels=[];
  const f=fixture({report:label=>labels.push(label),exchange:async code=>{
    if(code==="exchange-failure")throw Error("synthetic-sensitive-detail");return code;
  },verifyId:async code=>{
    if(code==="verify-failure")throw Error("synthetic-sensitive-detail");
    return {issuer,subject:code,email:code+"@example.test"};
  }});
  const a=await f.start("client");
  assert.equal((await f.callback(a,"client","")).status,403);
  assert.deepEqual(labels,[]);
  f.env.PORTAL_AUTH_DIAGNOSTICS="true";
  assert.equal((await f.callback(a,"client","")).status,403);
  const invalid=await f.req("/auth/callback?state=invalid&code=synthetic",{headers:{Cookie:a.cookie}});
  assert.equal(invalid.status,403);
  assert.deepEqual(await invalid.json(),{error:"Access denied"});
  const badCookie="__Host-ak_attempt="+"a".repeat(43);
  assert.equal((await f.callback(a,"client",badCookie)).status,403);
  assert.equal((await f.callback(a,"exchange-failure")).status,403);
  assert.equal((await f.callback(await f.start("client"),"verify-failure")).status,403);
  assert.equal((await f.callback(await f.start("client"),"unknown")).status,403);
  assert.equal((await f.callback(await f.start("office"),"client")).status,403);
  assert.equal((await f.callback(await f.start("client"),"client")).status,303);
  assert.deepEqual(labels,["callback_invalid_browser_cookie","callback_invalid_state","callback_attempt_not_matched","callback_token_exchange_rejected","callback_id_token_rejected","callback_user_rejected","callback_role_rejected","callback_session_created"]);
  f.sql.close();
});

test("real exchange constructs form POST and rejects redirects without forwarding secrets",async()=>{
  const cfg={auth0Issuer:issuer,auth0ClientId:"synthetic-client-id",auth0Secret:"synthetic-secret+&",redirectUri:origin+"/auth/callback"};
  let calls=0;
  const responder=(response)=>async(url,opts)=>{
    calls++;
    assert.equal(url,issuer+"oauth/token");
    assert.equal(opts.method,"POST");
    assert.equal(opts.redirect,"manual");
    assert.equal(opts.headers["Content-Type"],"application/x-www-form-urlencoded");
    assert.equal(typeof opts.body,"string");
    const body=new URLSearchParams(opts.body);
    assert.equal(body.get("grant_type"),"authorization_code");
    assert.equal(body.get("client_id"),cfg.auth0ClientId);
    assert.equal(body.get("client_secret"),cfg.auth0Secret);
    assert.equal(body.get("code"),"synthetic-code");
    assert.equal(body.get("code_verifier"),"synthetic-verifier");
    assert.equal(body.get("redirect_uri"),cfg.redirectUri);
    return response;
  };
  const run=fetcher=>exchange("synthetic-code","synthetic-verifier",cfg,fetcher);
  assert.equal(await run(responder(Response.json({id_token:"synthetic-token"}))),"synthetic-token");
  for(const [status,stage] of [[302,"exchange_redirect_rejected"],[400,"exchange_http_bad_request"],[401,"exchange_http_unauthorized"],[403,"exchange_http_forbidden"],[429,"exchange_http_rate_limited"],[503,"exchange_http_upstream_error"]]){
    await assert.rejects(run(responder(new Response("synthetic-private-body",{status,headers:{Location:"https://untrusted.example/"}}))),{message:"Identity exchange failed",stage});
  }
  assert.equal(calls,7);
  await assert.rejects(run(async()=>{throw Error("synthetic-private-error")}),{message:"Identity exchange failed",stage:"exchange_transport_failed"});
  await assert.rejects(run(responder(new Response("invalid JSON"))),{stage:"exchange_invalid_json"});
  await assert.rejects(run(responder(Response.json({}))),{stage:"exchange_missing_id_token"});
});

test("database login limit remains strict when edge limiter admits every request",async()=>{
  const f=fixture();
  const responses=await Promise.all(Array.from({length:15},()=>f.req("/login?area=client")));
  const statuses=responses.map(r=>r.status);
  assert.equal(statuses.filter(s=>s===303).length,10);
  assert.equal(statuses.filter(s=>s===429).length,5);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM auth_attempts").get().n,10);
  const rows=f.sql.prepare("SELECT rate_key,hits FROM auth_rate_windows WHERE endpoint='login'").all();
  assert.equal(rows.find(r=>r.rate_key==="global").hits,15);
  const ipRow=rows.find(r=>r.rate_key!=="global");
  assert.match(ipRow.rate_key,/^[a-f0-9]{64}$/);
  assert.equal(ipRow.hits,10);
  assert.equal((await f.req("/login",{headers:{"CF-Connecting-IP":"192.0.2.11"}})).status,303);
  f.sql.exec("UPDATE auth_rate_windows SET window_start=unixepoch()-60 WHERE endpoint='login'");
  assert.equal((await f.req("/login")).status,303);
  f.sql.close();
});
test("database callback limit rejects before consuming an attempt and resets after window",async()=>{
  const f=fixture(),a=await f.start("client");
  for(let i=0;i<20;i++)assert.equal((await f.req("/auth/callback")).status,403);
  assert.equal((await f.callback(a,"client")).status,429);
  assert.equal(f.count(),0);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM auth_attempts").get().n,1);
  f.sql.exec("UPDATE auth_rate_windows SET window_start=unixepoch()-60 WHERE endpoint='callback'");
  assert.equal((await f.callback(a,"client")).status,303);
  assert.equal(f.count(),1);
  f.sql.close();
});
test("database global window caps rotating IPs and prevents additional key rows",async()=>{
  const f=fixture();
  const binding={async limit(){return {success:true}}};
  const check=(i,path="login")=>checkAuthLimit(new Request(origin+"/login",{headers:{"CF-Connecting-IP":"192.0.2."+i}}),binding,path,f.env.DB,f.env.PORTAL_RATE_LIMIT_KEY);
  const results=await Promise.all(Array.from({length:AUTH_LIMITS.login.global+5},(_,i)=>check(i+1)));
  assert.equal(results.filter(Boolean).length,AUTH_LIMITS.login.global);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM auth_rate_windows WHERE endpoint='login'").get().n,AUTH_LIMITS.login.global+1);
  assert.equal(f.sql.prepare("SELECT hits FROM auth_rate_windows WHERE endpoint='login' AND rate_key='global'").get().hits,AUTH_LIMITS.login.global);
  assert.equal(await check(1,"callback"),true);
  f.sql.close();
});
test("rate database or key failure is closed; scheduled cleanup removes stale counters",async()=>{
  const f=fixture();
  const secret=f.env.PORTAL_RATE_LIMIT_KEY;
  delete f.env.PORTAL_RATE_LIMIT_KEY;
  assert.equal((await f.req("/login")).status,503);
  f.env.PORTAL_RATE_LIMIT_KEY=secret;
  assert.equal((await f.req("/login")).status,303);
  f.sql.prepare("INSERT INTO auth_rate_windows VALUES(?,?,?,?)").run("callback","global",0,1);
  await worker.scheduled({},f.env);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM auth_rate_windows WHERE endpoint='callback'").get().n,0);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM auth_rate_windows WHERE endpoint='login'").get().n,2);
  f.sql.exec("DROP TABLE auth_rate_windows");
  assert.equal((await f.req("/login")).status,503);
  f.sql.close();
});

test("browser logout confirmation is read-only, same-origin POST revokes session and pending attempt",async()=>{
  const f=fixture(),s=await f.login("office","staff"),a=await f.start("office");
  const cookies=s.cookie+"; "+a.cookie;
  const opts={headers:{Cookie:cookies,"Cf-Access-Jwt-Assertion":"valid"}};
  const page=await f.req("/logout",opts);
  assert.equal(page.status,200);
  assert.match(page.headers.get("content-type"),/^text\/html/);
  assert.equal(page.headers.get("referrer-policy"),"same-origin");
  assert.match(page.headers.get("content-security-policy"),/default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https:\/\/synthetic\.jp\.auth0\.com\/v2\/logout/);
  const body=await page.text();
  assert.match(body,/<form action="\/logout" method="post">/);
  assert.doesNotMatch(body,/<script|synthetic-client-id|staff@example.test/);
  assert.equal((await f.req("/api/office/session",opts)).status,200);
  assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM auth_attempts").get().n,1);
  for(const originHeader of [undefined,"null","https://evil.example"]){
    const h={...opts.headers,...(originHeader===undefined?{}:{Origin:originHeader})};
    assert.equal((await f.req("/logout",{method:"POST",headers:h})).status,403);
  }
  assert.equal((await f.req("/api/office/session",opts)).status,200);
  assert.equal((await f.req("/logout",{method:"DELETE",headers:opts.headers})).status,405);
  const result=await f.req("/logout",{method:"POST",headers:{...opts.headers,Origin:origin}});
  assert.equal(result.status,303);
  const target=new URL(result.headers.get("location"));
  assert.equal(target.origin+target.pathname,issuer+"v2/logout");
  assert.equal(target.searchParams.get("returnTo"),origin+"/?signed_out=1");
  const cleared=result.headers.get("set-cookie");
  assert.match(cleared,/__Host-ak_session=; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=0/);
  assert.match(cleared,/__Host-ak_attempt=; Path=\/; Secure; HttpOnly; SameSite=Lax; Max-Age=0/);
  assert.equal((await f.req("/api/office/session",opts)).status,401);
  assert.equal((await f.callback(a,"staff")).status,403);
  f.sql.close();
});
test("logout return page is fixed and does not automatically sign out shared Access applications",async()=>{
  const f=fixture(),s=await f.login("client","client");
  const r=await f.req("/?signed_out=1&returnTo=https://evil.example",{headers:{Cookie:s.cookie}});
  assert.equal(r.status,200);
  assert.equal(r.headers.get("referrer-policy"),"no-referrer");
  const body=await r.text();
  assert.match(body,/href="\/cdn-cgi\/access\/logout"/);
  assert.match(body,/all applications/);
  assert.doesNotMatch(body,/evil\.example|<script|http-equiv/i);
  assert.equal(r.headers.get("location"),null);
  assert.equal((await f.req("/api/client/session",{headers:{Cookie:s.cookie}})).status,200);
  assert.deepEqual(await (await f.req("/")).json(),{status:"staging",office:"/office",client:"/client"});
  f.sql.close();
});

function workspaceRecords(f){
  const d=new Date(Date.now()+330*60000).toISOString().slice(0,10);
  f.sql.exec("INSERT INTO clients(id,client_code,display_name,client_type) VALUES('c2','OTHER','Other client','company'); INSERT INTO matters(id,matter_code,title,forum) VALUES('m1','MAT-1','Assigned <script>alert(1)</script>','Test forum'),('m2','MAT-2','Unassigned private matter','Other forum'); INSERT INTO matter_clients VALUES('m1','c1'),('m2','c2'); INSERT INTO matter_assignments VALUES('m1','staff');");
  const hearing=f.sql.prepare("INSERT INTO hearings(id,matter_id,hearing_date,purpose,internal_notes) VALUES(?,?,?,?,?)");
  hearing.run("h1","m1",d,"Assigned hearing","PRIVATE INTERNAL NOTE");
  hearing.run("h2","m2",d,"Unassigned hearing","OTHER PRIVATE NOTE");
}
test("owner workspace provides read-only scoped data, escaped HTML and hash-only CSP",async()=>{
  const f=fixture();workspaceRecords(f);const s=await f.login("office","staff");
  const opts={headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"}};
  const r=await f.req("/office",opts);assert.equal(r.status,200);
  assert.match(r.headers.get("content-type"),/^text\/html/);
  assert.equal(r.headers.get("cache-control"),"no-store");
  const html=await r.text();
  assert.match(html,/Upcoming hearings/);
  assert.match(html,/Assigned &lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html,/Unassigned private matter/);
  assert.doesNotMatch(withoutOfficePreference(html),/<script|PRIVATE INTERNAL NOTE|staff@example.test|OTHER PRIVATE NOTE/);
  const style=html.match(/<style>([\s\S]*?)<\/style>/)[1];
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(style)));
  const policy=r.headers.get("content-security-policy");
  assert.ok(policy.includes("style-src 'sha256-"+btoa(String.fromCharCode(...digest))+"'"));
  assert.doesNotMatch(policy,/unsafe-inline|unsafe-eval/);
  assert.equal(html.match(/<script>/g)?.length,1);
  assert.ok(html.includes("<script>"+expectedSidebarScript+"</script>"));
  assert.equal(policy.split("; ").find(x=>x.startsWith("script-src ")),"script-src 'sha256-"+createHash("sha256").update(expectedSidebarScript).digest("base64")+"'");
  const clientsHtml=await (await f.req("/office/clients",opts)).text();
  assert.match(clientsHtml,/Other client/);
  assert.match(clientsHtml,/<h1>Clients<\/h1>/);
  assert.match(clientsHtml,/aria-label="Client records"/);
  assert.match(clientsHtml,/>2 clients<\/span>/);
  assert.doesNotMatch(clientsHtml,/>2 records<\/span>/);
  assert.doesNotMatch(clientsHtml,/<h2>Client directory<\/h2>/i);
  assert.match(clientsHtml,/Register client/);
  assert.match(clientsHtml,/<table class="directory-table">/);
  assert.match(clientsHtml,/<ul class="directory-mobile" aria-label="Client records">/);
  assert.equal(clientsHtml.match(/href="\/office\/clients\/detail\?id=c1"/g)?.length,2);
  assert.match(clientsHtml,/<label class="directory-status">Status<select name="status"><option value="active" selected>Active<\/option>/);assert.doesNotMatch(clientsHtml,/<details class="directory-filter"/);
  assert.match(clientsHtml,/<span class="status-pill status-positive">Active<\/span>/);
  assert.match(style,/--ui-control-radius:7px/);
  assert.match(await (await f.req("/office/matters",opts)).text(),/MAT-2/);
  assert.match(await (await f.req("/office/hearings",opts)).text(),/Unassigned hearing/);
  assert.equal((await f.req("/office/account",opts)).status,200);
  assert.equal((await f.req("/office/clients",{...opts,method:"POST"})).status,405);
  assert.equal((await f.req("/office/unknown",opts)).status,503);
  assert.deepEqual(await (await f.req("/api/office/session",opts)).json(),{status:"authenticated",area:"office",role:"owner"});
  f.sql.close();
});
test("associate workspace exposes only assigned active matter and related client records",async()=>{
  const f=fixture();workspaceRecords(f);
  f.sql.exec("UPDATE users SET role='associate' WHERE id='staff'");
  const s=await f.login("office","staff");
  const opts={headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"}};
  for(const path of ["/office","/office/clients","/office/matters","/office/hearings"]){
    const r=await f.req(path,opts);assert.equal(r.status,200);
    const html=await r.text();assert.doesNotMatch(html,/Unassigned private matter|Other client|Unassigned hearing|MAT-2|PRIVATE INTERNAL NOTE/);
  }
  assert.match(await (await f.req("/office/matters",opts)).text(),/MAT-1/);
  const associateClients=await (await f.req("/office/clients",opts)).text();
  assert.match(associateClients,/Synthetic/);
  assert.match(associateClients,/<td>Individual<\/td>/);
  assert.match(associateClients,/<ul class="directory-mobile"/);
  assert.match(associateClients,/<label class="directory-status">Assigned matter status<select name="status">/);assert.match(associateClients,/<option value="all" selected>Active and closed<\/option>/);assert.doesNotMatch(associateClients,/<details class="directory-filter"/);
  assert.doesNotMatch(associateClients,/\/office\/clients\/(detail|new)|Register client|<th scope="col">Status<\/th>/);
  assert.doesNotMatch(associateClients,/<td>individual<\/td>/);
  f.sql.exec("DELETE FROM matter_assignments");
  assert.doesNotMatch(await (await f.req("/office/matters",opts)).text(),/MAT-1/);
  assert.match(await (await f.req("/office/clients",opts)).text(),/No active clients/);
  f.sql.close();
});
test("accounts role and unauthorised sessions cannot read legal workspace pages",async()=>{
  const f=fixture();workspaceRecords(f);f.sql.exec("UPDATE users SET role='accounts' WHERE id='staff'");
  const s=await f.login("office","staff"),client=await f.login("client","client");
  const opts={headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"}};
  const dash=await f.req("/office",opts);assert.equal(dash.status,200);
  assert.doesNotMatch(await dash.text(),/MAT-1|Unassigned private matter|Active clients|Upcoming hearings|href="\/office\/clients"/);
  for(const path of ["/office/clients","/office/matters","/office/hearings"]){
    assert.equal((await f.req(path,opts)).status,403);
    assert.equal((await f.req(path,{headers:{Cookie:s.cookie}})).status,403);
    assert.equal((await f.req(path,{headers:{"Cf-Access-Jwt-Assertion":"valid"}})).status,303);
    assert.equal((await f.req(path,{headers:{Cookie:client.cookie,"Cf-Access-Jwt-Assertion":"valid"}})).status,403);
  }
  assert.equal((await f.req("/office/account",opts)).status,200);
  f.sql.close();
});

test("P03B owner client directory searches literal terms, filters status, paginates and escapes",async()=>{
  const f=fixture();try{
    const insert=f.sql.prepare("INSERT INTO clients(id,client_code,display_name,client_type,status) VALUES(?,?,?,?,?)");
    for(let i=0;i<30;i++)insert.run("seed-"+i,"SEED-"+i,"Seed "+String(i).padStart(2,"0"),"individual","active");
    insert.run("archived","OLD-1","Archived <script>alert(1)</script>","company","archived");
    insert.run("literal","LITERAL","Percent 100%_ test","other","active");
    const s=await f.login("office","staff"),opts={headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"}};
    const first=await f.req("/office/clients",opts);assert.equal(first.status,200);
    assert.equal(first.headers.get("cache-control"),"no-store");
    assert.match(first.headers.get("content-security-policy"),/form-action 'self'/);
    const html=await first.text();assert.match(html,/Page 1 of 2/);assert.match(html,/rel="next"/);assert.doesNotMatch(html,/OLD-1|Seed 29/);
    const second=await (await f.req("/office/clients?page=2",opts)).text();
    assert.match(second,/Page 2 of 2/);assert.match(second,/Seed 29/);assert.match(second,/rel="prev"/);assert.doesNotMatch(second,/rel="next"/);
    assert.match(await (await f.req("/office/clients?page=999",opts)).text(),/Page 2 of 2/);
    const archived=await (await f.req("/office/clients?status=archived",opts)).text();
    assert.match(archived,/OLD-1/);assert.match(archived,/Archived &lt;script&gt;alert\(1\)&lt;\/script&gt;/);assert.doesNotMatch(withoutOfficePreference(archived),/<script|SEED-0/);
    const search=(q,status="active",page="1")=>f.req("/office/clients/search",{method:"POST",body:new URLSearchParams({q,status,page}),headers:{...opts.headers,Origin:origin,"Content-Type":"application/x-www-form-urlencoded"}});
    assert.match(await (await search("old-1","all")).text(),/OLD-1/);
    assert.match(await (await search("synthetic")).text(),/Synthetic/);
    const literal=await (await search("%_")).text();
    assert.match(literal,/LITERAL/);assert.doesNotMatch(literal,/SEED-0/);
    const injection=await (await search("' OR 1=1 --")).text();
    assert.match(injection,/No clients match/);assert.doesNotMatch(injection,/SEED-0/);
    const reflected=await (await search('"><script>')).text();
    assert.doesNotMatch(withoutOfficePreference(reflected),/<script/);
    for(const path of ["/office/clients?status=bad","/office/clients?page=0","/office/clients?page=1&page=2","/office/clients?q=a&q=b","/office/clients?unexpected=x","/office/clients?q="+"a".repeat(101)]){
      assert.equal((await f.req(path,opts)).status,400,path);
    }
    const detail=await f.req("/office/clients/detail?id=archived",opts);
    assert.equal(detail.status,200);assert.match(detail.headers.get("content-security-policy"),/form-action 'none'/);assert.equal(detail.headers.get("referrer-policy"),"no-referrer");
    const body=await detail.text();assert.match(body,/OLD-1/);assert.match(body,/Archived &lt;script&gt;/);assert.doesNotMatch(withoutOfficePreference(body),/<script/);
    assert.equal((await f.req("/office/clients/detail?id=missing",opts)).status,404);
    assert.equal((await f.req("/office/clients/detail?id=c1&id=archived",opts)).status,400);
    for(const query of ["&tab=bad","&tab=","&tab=manage&tab=overview","&unexpected=x","&matter_page=2","&tab=manage&matter_status=active","&tab=matters&matter_page=0","&tab=matters&matter_page=1&matter_page=2","&tab=matters&matter_status=unknown","&tab=matters&matter_status=active&matter_status=closed"]){assert.equal((await f.req("/office/clients/detail?id=c1"+query,opts)).status,400);}
    const management=await f.req("/office/clients/detail?id=archived&tab=manage",opts);assert.equal(management.status,200);assert.match(management.headers.get("content-security-policy"),/form-action 'self'/);assert.equal(management.headers.get("referrer-policy"),"same-origin");
    const managementHtml=await management.text();assert.match(managementHtml,/action="\/office\/clients\/restore"/);assert.doesNotMatch(managementHtml,/action="\/office\/clients\/edit"/);
    assert.equal((await f.req("/office/clients/detail?id=c1",{...opts,method:"POST"})).status,405);
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM clients").get().n,33);
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM audit_events").get().n,0);
  }finally{f.sql.close();}
});
test("P03B owner detail cannot be reached by other roles or mismatched identities",async()=>{
  for(const role of ["associate","accounts","client"]){
    const f=fixture();try{
      workspaceRecords(f);
      f.sql.exec("INSERT INTO clients(id,client_code,display_name,client_type,status) VALUES('hidden','ARCHIVE','Hidden archive','individual','archived')");
      if(role!=="client")f.sql.prepare("UPDATE users SET role=? WHERE id='staff'").run(role);
      const s=await f.login(role==="client"?"client":"office",role==="client"?"client":"staff");
      const opts={headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"}};
      for(const id of ["c1","c2","hidden"])for(const tab of ["","&tab=manage","&tab=overview","&tab=matters","&tab=matters&matter_status=active"])assert.equal((await f.req("/office/clients/detail?id="+id+tab,opts)).status,403);
      const list=await f.req("/office/clients?status=all&q=Hidden",opts);
      if(role==="associate"){assert.equal(list.status,400);assert.doesNotMatch(await list.text(),/Hidden archive|Other client/);}
      else assert.equal(list.status,403);
    }finally{f.sql.close();}
  }
  const f=fixture();try{
    const s=await f.login("office","staff"),path="/office/clients/detail?id=c1";
    for(const access of ["wrong-sub","wrong-email"])assert.equal((await f.req(path,{headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":access}})).status,403);
    const opts={headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"}};
    f.sql.exec("UPDATE portal_sessions SET expires_at=0");
    assert.equal((await f.req(path,opts)).status,303);
  }finally{f.sql.close();}
});

function clientFields(html,action){
  const form=html.split('<form class="client-edit" method="post" action="/office/clients/'+action+'">')[1]?.split("</form>")[0];
  assert.ok(form,"Expected form "+action);
  const fields={};
  for(const match of form.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g))fields[match[1]]=match[2];
  assert.ok(fields.csrf);
  return fields;
}
test("P03B authenticated owner form lifecycle, replay, concurrency and audit",async()=>{
  const f=fixture();try{
    const s=await f.login("office","staff");
    const opts={headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"}};
    const get=path=>f.req(path,opts);
    const post=(action,fields,extra={})=>f.req("/office/clients/"+action,{method:"POST",body:new URLSearchParams(fields).toString(),headers:{...opts.headers,Origin:origin,"Content-Type":"application/x-www-form-urlencoded",...extra}});
    const newPage=await get("/office/clients/new");
    assert.equal(newPage.status,200);assert.equal(newPage.headers.get("cache-control"),"no-store");
    assert.equal(newPage.headers.get("referrer-policy"),"same-origin");
    assert.match(newPage.headers.get("content-security-policy"),/form-action 'self'/);
    assert.match(await (await get("/office/clients")).text(),/href="\/office\/clients\/new"/);
    const fields={...clientFields(await newPage.text(),"create"),display_name:"Synthetic <example>",client_type:"company"};
    assert.equal((await post("create",fields,{Origin:"null"})).status,403);
    assert.equal((await post("create",fields,{"Cf-Access-Jwt-Assertion":"wrong-sub"})).status,403);
    assert.equal((await get("/office/clients/create")).status,405);
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM clients").get().n,1);
    const created=await post("create",fields);assert.equal(created.status,303);
    assert.equal(created.headers.get("cache-control"),"no-store");
    const location=new URL(created.headers.get("location"));assert.equal(location.origin,origin);
    assert.equal(location.pathname,"/office/clients/detail");
    const id=location.searchParams.get("id"),path=location.pathname+location.search;
    const row=f.sql.prepare("SELECT * FROM clients WHERE id=?").get(id);
    assert.match(row.client_code,/^AK-[A-F0-9]{12}$/);
    const duplicate=await post("create",fields);assert.equal(duplicate.status,409);
    assert.match(await duplicate.text(),/Return to Clients/);
    const overview=await get(path);assert.equal(overview.status,200);assert.match(overview.headers.get("content-security-policy"),/form-action 'none'/);
    const overviewHtml=await overview.text();assert.match(overviewHtml,/Synthetic &lt;example&gt;/);assert.match(overviewHtml,/aria-current="page">Overview<\/a>/);assert.doesNotMatch(overviewHtml,/action="\/office\/clients\/(edit|archive|restore)"|name="csrf"/);
    assert.match(overviewHtml,/&amp;tab=manage/);
    const managePath=path+"&tab=manage",manageResponse=await get(managePath);assert.match(manageResponse.headers.get("content-security-policy"),/form-action 'self'/);
    const details=await manageResponse.text();
    assert.match(details,/Synthetic &lt;example&gt;/);assert.match(details,/aria-current="page">Manage<\/a>/);
    const edit=clientFields(details,"edit"),staleArchive=clientFields(details,"archive");
    assert.equal((await post("edit",{...edit,display_name:"Synthetic updated",client_type:"partnership"})).status,303);
    assert.equal((await post("archive",staleArchive)).status,409);
    const updated=await (await get(managePath)).text();assert.match(updated,/Synthetic updated/);
    const archive=clientFields(updated,"archive");
    assert.equal((await post("archive",archive)).status,303);
    const archived=await (await get(managePath)).text();assert.doesNotMatch(archived,/action="\/office\/clients\/edit"/);
    assert.equal((await post("restore",clientFields(archived,"restore"))).status,303);
    const restored=f.sql.prepare("SELECT * FROM clients WHERE id=?").get(id);
    assert.equal(restored.client_code,row.client_code);assert.equal(restored.status,"active");
    assert.equal(restored.client_type,"partnership");assert.equal(restored.display_name,"Synthetic updated");
    assert.deepEqual(f.sql.prepare("SELECT action FROM audit_events ORDER BY rowid").all().map(r=>r.action),["client.create","client.edit","client.archive","client.restore"]);
    const blocked=clientFields(await (await get("/office/clients/detail?id=c1&tab=manage")).text(),"archive");
    assert.equal((await post("archive",blocked)).status,409);
    assert.equal(f.sql.prepare("SELECT status FROM clients WHERE id='c1'").get().status,"active");
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM audit_events").get().n,4);
    const expired=clientFields(await (await get("/office/clients/new")).text(),"create");
    f.sql.exec("UPDATE portal_sessions SET expires_at=0");
    assert.equal((await post("create",{...expired,display_name:"No write",client_type:"other"})).status,401);
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM clients").get().n,2);
  }finally{f.sql.close();}
});
test("P03B new and mutation routes enforce owner, session, Origin and Access mapping",async()=>{
  for(const role of ["associate","accounts","client"]){
    const f=fixture();try{
      if(role!=="client")f.sql.prepare("UPDATE users SET role=? WHERE id='staff'").run(role);
      const s=await f.login(role==="client"?"client":"office",role==="client"?"client":"staff");
      const opts={headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"}};
      assert.equal((await f.req("/office/clients/new",opts)).status,403);
      for(const action of ["create","edit","archive","restore"]){
        assert.equal((await f.req("/office/clients/"+action,{method:"POST",headers:{...opts.headers,Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:"csrf=invalid"})).status,403);
      }
      assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM audit_events").get().n,0);
    }finally{f.sql.close();}
  }
  const f=fixture();try{
    const s=await f.login("office","staff"),headers={Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"};
    const fields={...clientFields(await (await f.req("/office/clients/new",{headers})).text(),"create"),display_name:"Synthetic",client_type:"other"};
    const body=new URLSearchParams(fields).toString();
    for(const extra of [{},{Origin:"https://evil.example"},{Origin:origin,"Cf-Access-Jwt-Assertion":"wrong-email"},{Origin:origin,"Cf-Access-Jwt-Assertion":""}]){
      assert.equal((await f.req("/office/clients/create",{method:"POST",body,headers:{...headers,"Content-Type":"application/x-www-form-urlencoded",...extra}})).status,403);
    }
    assert.equal((await f.req("/office/clients/create",{method:"POST",body,headers:{"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"}})).status,401);
    assert.equal((await f.req("/office/clients/new?unexpected=1",{headers})).status,400);
    assert.equal((await f.req("/office/clients/delete",{method:"POST",body,headers:{...headers,Origin:origin}})).status,405);
    f.sql.exec("DELETE FROM staff_access_identities");
    assert.equal((await f.req("/office/clients/create",{method:"POST",body,headers:{...headers,Origin:origin,"Content-Type":"application/x-www-form-urlencoded"}})).status,403);
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM clients").get().n,1);
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM audit_events").get().n,0);
  }finally{f.sql.close();}
});

test("P03C owner matter directory filters statuses, paginates and escapes metadata",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    const add=f.sql.prepare("INSERT INTO matters(id,matter_code,title,status,case_number,cnr_number,forum,jurisdiction,category,stage) VALUES(?,?,?,?,?,?,?,?,?,?)");
    for(let i=0;i<30;i++)add.run("matter-"+i,"MAT-SEED-"+i,"Seed "+String(i).padStart(2,"0"),"active",null,null,null,null,null,null);
    add.run("closed","MAT-CLOSED","Closed <script>alert(1)</script>","closed","123/2026","BRPT010000012026","Forum & court","Bihar","Commercial","Evidence");
    add.run("archived","MAT-ARCHIVE","Archived matter","archived",null,null,null,null,null,null);
    f.sql.exec("INSERT INTO matter_clients VALUES('closed','c1'),('closed','c2')");
    const s=await f.login("office","staff"),opts={headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"}};
    const get=path=>f.req(path,opts);
    const page=await get("/office/matters");assert.equal(page.status,200);
    assert.equal(page.headers.get("cache-control"),"no-store");
    assert.match(page.headers.get("content-security-policy"),/form-action 'self'/);
    const html=await page.text();
    assert.match(html,/32 matters/);assert.match(html,/Page 1 of 2/);assert.match(html,/rel="next"/);
    assert.match(html,/Assigned &lt;script&gt;/);assert.doesNotMatch(withoutOfficePreference(html),/<script|MAT-CLOSED|MAT-ARCHIVE|Seed 29/);
    const last=await (await get("/office/matters?page=999")).text();
    assert.match(last,/Page 2 of 2/);assert.match(last,/Seed 29/);assert.match(last,/rel="prev"/);assert.doesNotMatch(last,/rel="next"/);
    const closed=await (await get("/office/matters?status=closed")).text();
    assert.match(closed,/1 matter<\/span>/);assert.match(closed,/MAT-CLOSED/);assert.doesNotMatch(withoutOfficePreference(closed),/MAT-ARCHIVE|MAT-SEED|<script/);
    const archived=await (await get("/office/matters?status=archived")).text();
    assert.match(archived,/MAT-ARCHIVE/);assert.doesNotMatch(archived,/MAT-CLOSED/);
    assert.match(await (await get("/office/matters?status=all")).text(),/34 matters/);
    for(const path of ["/office/matters?status=unknown","/office/matters?status=toString","/office/matters?page=0","/office/matters?page=1&page=2","/office/matters?status=active&status=all","/office/matters?q=private","/office/matters/detail?id=closed&id=archived","/office/matters/detail?id=closed&client_page=0","/office/matters/detail?id="+encodeURIComponent("\u0000")]){
      assert.equal((await get(path)).status,400,path);
    }
    const detail=await get("/office/matters/detail?id=closed");assert.equal(detail.status,200);
    assert.match(detail.headers.get("content-security-policy"),/form-action 'none'/);
    assert.equal(detail.headers.get("referrer-policy"),"no-referrer");
    const d=await detail.text();assert.match(d,/MAT-CLOSED/);assert.match(d,/BRPT010000012026/);assert.match(d,/Forum &amp; court/);assert.match(d,/Bihar/);assert.match(d,/Commercial/);assert.match(d,/Evidence/);assert.match(d,/Associated clients/);assert.doesNotMatch(withoutOfficePreference(d),/<script|PRIVATE INTERNAL NOTE|Other client|name="csrf"/);
    const related=await (await get("/office/matters/detail?id=closed&tab=clients")).text();assert.match(related,/Other client/);assert.match(related,/href="\/office\/clients\/detail\?id=c1"/);assert.doesNotMatch(withoutOfficePreference(related),/<script|PRIVATE INTERNAL NOTE/);
    assert.equal((await get("/office/matters/detail?id=missing")).status,404);
    assert.match(await (await get("/office/matters/detail?id=archived&tab=clients")).text(),/No linked clients recorded/);
    assert.equal((await f.req("/office/matters/detail?id=closed",{...opts,method:"POST"})).status,405);
    assert.equal((await f.req("/office/matters/delete",{...opts,method:"POST"})).status,405);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM audit_events").get().n,0);
  }finally{f.sql.close();}
});
test("P03C linked-client pagination preserves historical associations",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    const add=f.sql.prepare("INSERT INTO clients(id,client_code,display_name,client_type,status) VALUES(?,?,?,?,?)");
    const link=f.sql.prepare("INSERT INTO matter_clients(matter_id,client_id) VALUES(?,?)");
    for(let i=0;i<30;i++){add.run("linked-"+i,"LC-"+i,"Linked "+String(i).padStart(2,"0"),"individual",i===29?"archived":"active");link.run("m1","linked-"+i);}
    f.sql.exec("UPDATE matters SET status='closed' WHERE id='m1'");
    const s=await f.login("office","staff"),opts={headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"}};
    const first=await (await f.req("/office/matters/detail?id=m1&tab=clients",opts)).text();
    assert.match(first,/31 clients/);assert.match(first,/Page 1 of 2/);assert.match(first,/id=m1&amp;tab=clients&amp;client_page=2/);assert.doesNotMatch(first,/LC-29/);
    const second=await (await f.req("/office/matters/detail?id=m1&client_page=2",opts)).text();
    assert.match(second,/Page 2 of 2/);assert.match(second,/LC-29/);assert.match(second,/Archived/);assert.match(second,/Synthetic/);
    assert.doesNotMatch(second,/Other client|PRIVATE INTERNAL NOTE/);
  }finally{f.sql.close();}
});
test("Matter details deny unrelated matters, accounts, clients, missing sessions and wrong Access mapping",async()=>{
  for(const role of ["associate","accounts","client"]){
    const f=fixture();try{
      workspaceRecords(f);
      f.sql.exec("UPDATE matters SET status='closed' WHERE id='m2'; INSERT INTO matter_assignments VALUES('m2','staff')");
      if(role!=="client")f.sql.prepare("UPDATE users SET role=? WHERE id='staff'").run(role);
      const s=await f.login(role==="client"?"client":"office",role==="client"?"client":"staff");
      const opts={headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"}};
      for(const id of ["m1","m2","unknown"])assert.equal((await f.req("/office/matters/detail?id="+id,opts)).status,role==="associate"?(id==="unknown"?404:200):403);
      const list=await f.req("/office/matters?status=all&page=1",opts);
      if(role==="associate"){
        assert.equal(list.status,200);const html=await list.text();assert.match(html,/MAT-1/);assert.match(html,/MAT-2/);assert.match(html,/Closed/);assert.match(html,/href="\/office\/matters\/detail\?id=m1">Assigned &lt;script&gt;alert\(1\)&lt;\/script&gt;<\/a>/);
      }else assert.equal(list.status,403);
    }finally{f.sql.close();}
  }
  const f=fixture();try{
    workspaceRecords(f);
    const s=await f.login("office","staff"),path="/office/matters/detail?id=m1";
    assert.equal((await f.req(path,{headers:{"Cf-Access-Jwt-Assertion":"valid"}})).status,303);
    for(const access of ["wrong-sub","wrong-email",""])assert.equal((await f.req(path,{headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":access}})).status,403);
    f.sql.exec("UPDATE portal_sessions SET expires_at=0");
    assert.equal((await f.req(path,{headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"}})).status,303);
  }finally{f.sql.close();}
});

const syntheticMatterFields={title:"Synthetic <matter>",case_number:"123/2026",cnr_number:"brpt010000012026",forum:"Synthetic forum",jurisdiction:"Bihar",category:"Commercial",stage:"Evidence"};
function matterFields(html,action){
  const form=html.split('<form class="client-edit" method="post" action="/office/matters/'+action+'">')[1]?.split("</form>")[0];
  assert.ok(form,"Expected matter form "+action);
  const fields={};for(const match of form.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g))fields[match[1]]=match[2];
  assert.ok(fields.csrf);return fields;
}
test("P03C authenticated matter create and edit forms persist metadata and multiple clients",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    f.sql.exec("INSERT INTO clients(id,client_code,display_name,client_type,status) VALUES('archived','OLD','Archived invisible','other','archived'),('escaped','ESC','Name <script>','company','active')");
    const s=await f.login("office","staff"),opts={headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"}};
    const get=path=>f.req(path,opts);
    const post=(action,fields,clients=[],extra={})=>{
      const body=new URLSearchParams(fields);for(const id of clients)body.append("client_id",id);
      return f.req("/office/matters/"+action,{method:"POST",body,headers:{...opts.headers,Origin:origin,"Content-Type":"application/x-www-form-urlencoded",...extra}});
    };
    const newPage=await get("/office/matters/new");
    assert.equal(newPage.status,200);assert.equal(newPage.headers.get("cache-control"),"no-store");assert.equal(newPage.headers.get("referrer-policy"),"same-origin");assert.match(newPage.headers.get("content-security-policy"),/form-action 'self'/);
    const html=await newPage.text();assert.match(html,/name="client_id" value="c1"/);assert.match(html,/name="client_id" value="c2"/);assert.match(html,/Name &lt;script&gt;/);assert.doesNotMatch(withoutOfficePreference(html),/Archived invisible|<script/);
    assert.match(await (await get("/office/matters")).text(),/href="\/office\/matters\/new"/);
    const fields={...matterFields(html,"create"),...syntheticMatterFields};
    assert.equal((await post("create",fields,[])).status,400);
    assert.equal((await post("create",fields,["c1","archived"])).status,409);
    assert.equal((await post("create",fields,["c1","c2"],{Origin:"null"})).status,403);
    assert.equal((await post("create",fields,["c1","c2"],{"Cf-Access-Jwt-Assertion":"wrong-sub"})).status,403);
    assert.equal((await get("/office/matters/create")).status,405);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM matters").get().n,2);
    const created=await post("create",fields,["c1","c2"]);assert.equal(created.status,303);
    const loc=new URL(created.headers.get("location"));assert.equal(loc.origin,origin);assert.equal(loc.pathname,"/office/matters/detail");
    const id=loc.searchParams.get("id"),path=loc.pathname+loc.search;
    const m=f.sql.prepare("SELECT * FROM matters WHERE id=?").get(id);
    assert.match(m.matter_code,/^MAT-[A-F0-9]{12}$/);assert.equal(m.cnr_number,"BRPT010000012026");
    assert.equal((await post("create",fields,["c1","c2"])).status,409);
    const detail=await get(path);assert.equal(detail.status,200);assert.match(detail.headers.get("content-security-policy"),/form-action 'none'/);
    const body=await detail.text();assert.match(body,/Synthetic &lt;matter&gt;/);assert.match(body,/Associated clients/);assert.doesNotMatch(withoutOfficePreference(body),/<script|name="csrf"/);
    const clientsBody=await (await get(path+"&tab=clients")).text();assert.match(clientsBody,/Other client/);
    const manage=await get(path+"&tab=manage");assert.equal(manage.status,200);assert.match(manage.headers.get("content-security-policy"),/form-action 'self'/);
    const edit={...matterFields(await manage.text(),"edit"),...syntheticMatterFields,title:"Updated synthetic",stage:"Arguments"};
    assert.equal((await post("edit",edit,["c1"])).status,400);
    assert.equal((await post("edit",edit)).status,303);assert.equal((await post("edit",edit)).status,409);
    const updated=f.sql.prepare("SELECT * FROM matters WHERE id=?").get(id);assert.equal(updated.title,"Updated synthetic");assert.equal(updated.stage,"Arguments");assert.equal(updated.matter_code,m.matter_code);
    assert.deepEqual(f.sql.prepare("SELECT client_id FROM matter_clients WHERE matter_id=? ORDER BY client_id").all(id).map(r=>r.client_id),["c1","c2"]);
    assert.deepEqual(f.sql.prepare("SELECT action FROM audit_events ORDER BY rowid").all().map(r=>r.action),["matter.create","matter.edit"]);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM client_memberships").get().n,1);
    f.sql.prepare("UPDATE matters SET status='closed' WHERE id=?").run(id);
    const closed=await get(path+"&tab=manage");assert.equal(closed.status,200);assert.match(closed.headers.get("content-security-policy"),/form-action 'self'/);const closedBody=await closed.text();assert.doesNotMatch(closedBody,/action="\/office\/matters\/(edit|add-clients|close)"/);matterFields(closedBody,"reopen");matterFields(closedBody,"archive");
  }finally{f.sql.close();}
});
test("P03C matter registration denies other roles and safely handles empty or large client pickers",async()=>{
  for(const role of ["associate","accounts","client"]){
    const f=fixture();try{
      if(role!=="client")f.sql.prepare("UPDATE users SET role=? WHERE id='staff'").run(role);
      const s=await f.login(role==="client"?"client":"office",role==="client"?"client":"staff"),opts={headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"}};
      assert.equal((await f.req("/office/matters/new",opts)).status,403);
      for(const action of ["create","edit","add-clients","close","reopen","archive","restore"])assert.equal((await f.req("/office/matters/"+action,{method:"POST",body:"csrf=bad",headers:{...opts.headers,Origin:origin,"Content-Type":"application/x-www-form-urlencoded"}})).status,403);
      assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM matters").get().n,0);
    }finally{f.sql.close();}
  }
  const f=fixture();try{
    const s=await f.login("office","staff"),opts={headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"}};
    assert.equal((await f.req("/office/matters/new?x=1",opts)).status,400);
    f.sql.exec("UPDATE clients SET status='archived'");
    const empty=await f.req("/office/matters/new",opts);assert.match(empty.headers.get("content-security-policy"),/form-action 'none'/);assert.match(await empty.text(),/Register or restore an active client/);
    const insert=f.sql.prepare("INSERT INTO clients(id,client_code,display_name,client_type) VALUES(?,?,?,'individual')");
    for(let i=0;i<201;i++)insert.run("seed-"+i,"SEED-"+i,"Synthetic "+i);
    const large=await f.req("/office/matters/new",opts);assert.equal(large.status,200);assert.match(large.headers.get("content-security-policy"),/form-action 'self'/);
    const html=await large.text();assert.match(html,/paginated selector/);assert.match(html,/action="\/office\/matters\/pick-clients"/);assert.doesNotMatch(html,/name="csrf"|name="client_id"/);
    assert.equal((await f.req("/office/matters/new",{headers:{"Cf-Access-Jwt-Assertion":"valid"}})).status,303);
    assert.equal((await f.req("/office/matters/create",{method:"POST",body:"csrf=bad",headers:{"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"}})).status,401);
  }finally{f.sql.close();}
});

test("P03C owner lifecycle and additional-client forms enforce state, history and fresh tokens",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    f.sql.exec("INSERT INTO clients(id,client_code,display_name,client_type,status) VALUES('c3','OLD','Archived option','other','archived')");
    const s=await f.login("office","staff"),opts={headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"}};
    const path="/office/matters/detail?id=m1",get=async(tab="manage")=>{const r=await f.req(path+"&tab="+tab,opts);assert.equal(r.status,200);return r.text();};
    const post=(action,fields,clients=[],extra={})=>{
      const body=new URLSearchParams(fields);for(const id of clients)body.append("client_id",id);
      return f.req("/office/matters/"+action,{method:"POST",body,headers:{...opts.headers,Origin:origin,"Content-Type":"application/x-www-form-urlencoded",...extra}});
    };
    const initial=await get("clients"),add=matterFields(initial,"add-clients"),oldClose=matterFields(await get(),"close");
    const addBody=initial.split('action="/office/matters/add-clients">')[1].split("</form>")[0];
    assert.match(addBody,/name="client_id" value="c2"/);assert.doesNotMatch(addBody,/name="client_id" value="c1"|Archived option/);
    assert.equal((await post("add-clients",add,["c1"])).status,409);
    assert.equal((await post("add-clients",add,["c3"])).status,409);
    assert.equal((await post("add-clients",add,["c2"])).status,303);
    assert.equal((await post("add-clients",add,["c2"])).status,409);
    assert.equal((await post("close",oldClose)).status,409);
    const close=matterFields(await get(),"close");
    assert.equal((await post("close",close,[],{Origin:"null"})).status,403);
    assert.equal((await post("close",close)).status,303);
    const closed=await get();assert.doesNotMatch(closed,/action="\/office\/matters\/(edit|add-clients|close)"/);
    const reopen=matterFields(closed,"reopen"),archive=matterFields(closed,"archive");
    assert.equal((await post("archive",archive)).status,303);
    assert.equal((await post("reopen",reopen)).status,409);
    const archived=await get();assert.doesNotMatch(archived,/action="\/office\/matters\/(edit|add-clients|close|reopen|archive)"/);
    assert.equal((await post("restore",matterFields(archived,"restore"))).status,303);
    assert.equal(f.sql.prepare("SELECT status FROM matters WHERE id='m1'").get().status,"closed");
    const fresh=matterFields(await get(),"reopen");
    f.sql.exec("UPDATE clients SET status='archived' WHERE id='c2'");
    assert.equal((await post("reopen",fresh)).status,409);
    f.sql.exec("UPDATE clients SET status='active' WHERE id='c2'");
    assert.equal((await post("reopen",fresh)).status,303);
    assert.equal((await post("reopen",fresh)).status,409);
    assert.equal(f.sql.prepare("SELECT status FROM matters WHERE id='m1'").get().status,"active");
    assert.equal(f.sql.prepare("SELECT matter_code FROM matters WHERE id='m1'").get().matter_code,"MAT-1");
    assert.deepEqual(f.sql.prepare("SELECT client_id FROM matter_clients WHERE matter_id='m1' ORDER BY client_id").all().map(r=>r.client_id),["c1","c2"]);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM matter_assignments WHERE matter_id='m1'").get().n,1);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM hearings WHERE matter_id='m1'").get().n,1);
    assert.deepEqual(f.sql.prepare("SELECT action FROM audit_events ORDER BY rowid").all().map(r=>r.action),["matter.add-clients","matter.close","matter.archive","matter.restore","matter.reopen"]);
    for(const action of ["add-clients","close","reopen","archive","restore"])assert.equal((await f.req("/office/matters/"+action,opts)).status,405);
    assert.equal((await f.req("/office/matters/remove-client",{...opts,method:"POST"})).status,405);
  }finally{f.sql.close();}
});

test("Owner private search uses POST bodies, literal matching and restricted pagination",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    const insert=f.sql.prepare("INSERT INTO matters(id,matter_code,title,case_number,cnr_number,forum,status) VALUES(?,?,?,?,?,?,?)");
    for(let i=0;i<31;i++)insert.run("search-"+i,"MAT-SEARCH-"+i,"Confidential <sample> "+String(i).padStart(2,"0"),"CASE-"+i,null,"Synthetic forum","active");
    insert.run("closed-search","MAT-CL","Other","CLOSED-1","BRPT010000012026","Special %_ forum","closed");
    const login=await f.login("office","staff"),headers={Cookie:login.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
    const search=(kind,fields,extra={})=>f.req("/office/"+kind+"/search",{method:"POST",headers:{...headers,...extra},body:new URLSearchParams(fields)});
    const first=await search("matters",{q:"Confidential <sample>",status:"all"});
    assert.equal(first.status,200);assert.equal(first.headers.get("cache-control"),"no-store");assert.equal(first.headers.get("referrer-policy"),"same-origin");
    assert.equal(first.headers.get("location"),null);
    const html=await first.text();assert.match(html,/31 matters/);assert.match(html,/Page 1 of 2/);assert.match(html,/name="page" value="2"/);assert.match(html,/Confidential &lt;sample&gt;/);assert.doesNotMatch(html,/href="[^"]*q=|MAT-SEARCH-30/);
    const last=await search("matters",{q:"Confidential <sample>",status:"all",page:"2"});assert.match(await last.text(),/MAT-SEARCH-30/);
    assert.match(await (await search("matters",{q:"brpt010000012026",status:"closed"})).text(),/MAT-CL/);
    assert.match(await (await search("matters",{q:"%_",status:"all"})).text(),/MAT-CL/);
    assert.match(await (await search("matters",{q:"' OR 1=1 --",status:"all"})).text(),/No matters match/);
    const clientResult=await search("clients",{q:"Synthetic",status:"all"});assert.equal(clientResult.status,200);const clientHtml=await clientResult.text();assert.match(clientHtml,/href="\/office\/clients\/detail\?id=c1">Synthetic<\/a>/);assert.match(clientHtml,/<span class="record-code">TEST<\/span>/);assert.doesNotMatch(clientHtml,/href="[^"]*q=/);
    for(const kind of ["clients","matters"]){
      assert.equal((await f.req("/office/"+kind+"?q=secret",{headers})).status,400);
      assert.equal((await f.req("/office/"+kind+"/search",{headers})).status,405);
      assert.equal((await search(kind,{q:"secret",status:"all"},{Origin:"https://evil.example"})).status,403);
      assert.equal((await search(kind,{q:"secret",status:"all"},{"Cf-Access-Jwt-Assertion":"wrong-sub"})).status,403);
      assert.equal((await search(kind,{q:"a".repeat(101),status:"all"})).status,400);
      assert.equal((await search(kind,[["q","x"],["q","y"],["status","all"]])).status,400);
    }
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM audit_events").get().n,0);
  }finally{f.sql.close();}
});
test("Paginated picker preserves selection across POST searches and creates only after confirmation",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    const insert=f.sql.prepare("INSERT INTO clients(id,client_code,display_name,client_type,status) VALUES(?,?,?,'individual',?)");
    for(let i=0;i<210;i++)insert.run("pick-"+i,"PICK-"+i,"Picker "+String(i).padStart(3,"0"),"active");
    insert.run("ineligible","NO-PICK","Picker archived","archived");
    const login=await f.login("office","staff"),headers={Cookie:login.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
    const pick=(fields,extra={})=>f.req("/office/matters/pick-clients",{method:"POST",headers:{...headers,...extra},body:new URLSearchParams(fields)});
    const base=[["mode","create"],["id",""]];
    const page=await pick([...base,["q","Picker"]]);assert.equal(page.status,200);const h=await page.text();assert.match(h,/Page 1 of 9/);assert.match(h,/value="pick-0"/);assert.doesNotMatch(h,/Picker archived|value="pick-25"|href="[^"]*q=/);
    const next=await pick([...base,["q","Picker"],["choose","pick-0"],["page","2"]]);assert.equal(next.status,200);const n=await next.text();assert.match(n,/name="selected" value="pick-0"/);assert.match(n,/value="pick-25"/);assert.match(n,/Page 2 of 9/);
    const review=await pick([...base,["q","Picker"],["selected","pick-0"],["choose","pick-25"],["command","continue"]]);assert.equal(review.status,200);
    const final=await review.text();assert.match(final,/name="client_id" value="pick-0"/);assert.match(final,/name="client_id" value="pick-25"/);assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM audit_events").get().n,0);
    const finalForm=final.split('<form class="client-edit" method="post" action="/office/matters/create">')[1].split("</form>")[0];
    const body=new URLSearchParams(syntheticMatterFields);
    for(const match of finalForm.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g))body.append(match[1],match[2]);
    assert.deepEqual(body.getAll("client_id"),["pick-0","pick-25"]);assert.equal(body.getAll("csrf").length,1);
    const created=await f.req("/office/matters/create",{method:"POST",headers,body});assert.equal(created.status,303);
    const id=new URL(created.headers.get("location")).searchParams.get("id");
    assert.deepEqual(f.sql.prepare("SELECT client_id FROM matter_clients WHERE matter_id=? ORDER BY client_id").all(id).map(x=>x.client_id),["pick-0","pick-25"]);
    const add=await pick([["mode","add-clients"],["id",id],["q","Picker"],["choose","pick-1"],["command","continue"]]);assert.equal(add.status,200);assert.match(await add.text(),/name="client_id" value="pick-1"/);
    assert.equal((await pick([...base,["q",""],["selected","ineligible"]])).status,409);
    assert.equal((await pick([...base,["q",""],["selected","pick-0"],["choose","pick-0"]])).status,400);
    assert.equal((await pick([...base,["q",""]],{Origin:"null"})).status,403);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM audit_events").get().n,1);
    // The private picker and search endpoints must never expand associate scope.
    f.sql.exec("UPDATE users SET role='associate' WHERE id='staff'");
    const associate=await f.login("office","staff"),associateHeaders={...headers,Cookie:associate.cookie};
    for(const route of ["/office/clients/search","/office/matters/search","/office/matters/pick-clients"]){
      assert.equal((await f.req(route,{method:"POST",headers:associateHeaders,body:"q=secret&status=all"})).status,route.endsWith("pick-clients")?403:200);
    }
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM audit_events").get().n,1);
  }finally{f.sql.close();}
});

test("P03D owner assignment forms, history and revocation preserve scope",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    const user=f.sql.prepare("INSERT INTO users(id,issuer,subject,email,role,status) VALUES(?,?,?,?,?,?)");
    const identity=f.sql.prepare("INSERT INTO staff_access_identities VALUES(?,?,?)");
    for(const [id,role,status,mapped,email] of [["eligible","associate","active",true,"eligible@example.test"],["suspended-a","associate","suspended",true,"suspended-a@example.test"],["unmapped","associate","active",false,"unmapped@example.test"],["accounts-a","accounts","active",true,"accounts-a@example.test"]]){
      user.run(id,issuer,id,email,role,status);if(mapped)identity.run(id,accessIssuer,id+"-access");
    }
    const login=await f.login("office","staff"),headers={Cookie:login.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
    const get=async(tab="assignments")=>{const r=await f.req("/office/matters/detail?id=m1&tab="+tab,{headers});assert.equal(r.status,200);assert.equal(r.headers.get("cache-control"),"no-store");assert.match(r.headers.get("content-security-policy"),tab==="history"?/form-action 'none'/:/form-action 'self'/);return r.text();};
    const post=(action,fields,extra={})=>f.req("/office/matters/"+action,{method:"POST",headers:{...headers,...extra},body:new URLSearchParams(fields)});
    const form=(html,action,target)=>{
      const forms=html.split('<form class="client-edit" method="post" action="/office/matters/'+action+'">').slice(1);
      for(const candidate of forms){
        const fields=Object.fromEntries([...candidate.split("</form>")[0].matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map(m=>[m[1],m[2]]));
        if(fields.user_id===target)return fields;
      }throw Error("Missing assignment form");
    };
    const initial=await get();assert.match(initial,/Assigned staff/);assert.match(initial,/eligible@example.test/);assert.doesNotMatch(initial,/suspended-a@example.test|unmapped@example.test|accounts-a@example.test/);
    assert.match(await get("history"),/No recorded assignment changes/);
    const assign=form(initial,"assign","eligible"),oldClose=matterFields(await get("manage"),"close");
    assert.equal((await post("assign",{...assign,user_id:"unmapped"})).status,403);
    assert.equal((await post("assign",assign,{Origin:"null"})).status,403);
    assert.equal((await post("assign",assign,{"Cf-Access-Jwt-Assertion":"wrong-sub"})).status,403);
    assert.equal((await post("assign",assign)).status,303);
    assert.equal((await post("assign",assign)).status,409);
    assert.equal((await post("close",oldClose)).status,409);
    const linked=await get();const history=await get("history");assert.match(history,/Assignment history/);assert.match(history,/>Assigned</);assert.match(linked,/No eligible unassigned associates/);
    assert.equal((await post("close",matterFields(await get("manage"),"close"))).status,303);
    const closed=await get();assert.doesNotMatch(closed,/action="\/office\/matters\/assign"/);assert.match(closed,/New assignments require an active matter/);
    assert.equal((await post("revoke",form(closed,"revoke","eligible"))).status,303);
    assert.match(await get("history"),/>Revoked</);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM matter_assignments WHERE user_id='eligible'").get().n,0);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM matter_assignments WHERE user_id='staff'").get().n,1);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM matter_assignment_history").get().n,2);
    assert.deepEqual(f.sql.prepare("SELECT action FROM audit_events ORDER BY rowid").all().map(r=>r.action),["matter.assign","matter.close","matter.revoke"]);
    for(const action of ["assign","revoke"])assert.equal((await f.req("/office/matters/"+action,{headers})).status,405);
    for(const q of ["assigned_page=0","eligible_page=1&eligible_page=2","history_page=x"])assert.equal((await f.req("/office/matters/detail?id=m1&"+q,{headers})).status,400);
    f.sql.exec("UPDATE users SET role='associate' WHERE id='staff'");
    const associate=await f.login("office","staff"),ah={...headers,Cookie:associate.cookie};
    assert.equal((await f.req("/office/matters/detail?id=m1",{headers:ah})).status,200);
    for(const action of ["assign","revoke"])assert.equal((await f.req("/office/matters/"+action,{method:"POST",headers:ah,body:new URLSearchParams(assign)})).status,403);
  }finally{f.sql.close();}
});

test("P03D associate detail is independently scoped, escaped and immediately revoked on subsequent requests",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    f.sql.exec("UPDATE users SET role='associate' WHERE id='staff'; UPDATE matters SET cnr_number='BRPT010000012026',stage='Evidence',jurisdiction='Bihar',category='Commercial' WHERE id='m1'; INSERT INTO clients(id,client_code,display_name,client_type,status) VALUES('archived-linked','OLD-LINK','Archived secret','individual','archived'); INSERT INTO matter_clients VALUES('m1','archived-linked')");
    const insert=f.sql.prepare("INSERT INTO clients(id,client_code,display_name,client_type) VALUES(?,?,?,'individual')");
    const link=f.sql.prepare("INSERT INTO matter_clients VALUES('m1',?)");
    for(let i=0;i<26;i++){const id="linked-"+i;insert.run(id,"LINK-"+i,"Linked "+String(i).padStart(2,"0"));link.run(id);}
    const login=await f.login("office","staff"),headers={Cookie:login.cookie,"Cf-Access-Jwt-Assertion":"valid"},opts={headers};
    const path="/office/matters/detail?id=m1";
    const res=await f.req(path,opts);assert.equal(res.status,200);assert.equal(res.headers.get("cache-control"),"no-store");assert.equal(res.headers.get("referrer-policy"),"no-referrer");assert.match(res.headers.get("content-security-policy"),/form-action 'none'/);
    const html=await res.text();assert.match(html,/Assigned &lt;script&gt;alert\(1\)&lt;\/script&gt;/);assert.match(html,/BRPT010000012026/);assert.match(html,/Evidence/);assert.match(html,/Bihar/);
    const clients=await (await f.req(path+"&tab=clients",opts)).text();assert.match(clients,/27 clients/);assert.match(clients,/Page 1 of 2/);
    const manage=await f.req(path+"&tab=manage",opts);assert.equal(manage.status,200);assert.equal(manage.headers.get("referrer-policy"),"same-origin");assert.match(manage.headers.get("content-security-policy"),/form-action 'self'/);const manageHtml=await manage.text();matterFields(manageHtml,"associate-edit");
    assert.doesNotMatch(withoutOfficePreference(html)+withoutOfficePreference(clients)+withoutOfficePreference(manageHtml),/<script|Assignment history|Assigned staff|staff@example.test|Archived secret|Other client|Unassigned private matter|PRIVATE INTERNAL NOTE|\/office\/clients\/detail/);
    const page2=await f.req(path+"&client_page=2",opts);assert.equal(page2.status,200);assert.match(await page2.text(),/Page 2 of 2/);
    const hidden=await f.req("/office/matters/detail?id=m2",opts),unknown=await f.req("/office/matters/detail?id=unknown",opts);assert.equal(hidden.status,404);assert.equal(unknown.status,404);assert.equal(await hidden.text(),await unknown.text());
    for(const q of ["&assigned_page=1","&client_page=0","&id=m2","&q=secret"])assert.equal((await f.req(path+q,opts)).status,400);
    assert.equal((await f.req(path,{...opts,method:"POST"})).status,405);
    for(const token of ["wrong-sub","wrong-email",""])assert.equal((await f.req(path,{headers:{...headers,"Cf-Access-Jwt-Assertion":token}})).status,403);
    f.sql.exec("UPDATE matters SET status='closed' WHERE id='m1'");
    assert.equal((await f.req(path,opts)).status,200);
    f.sql.exec("UPDATE matters SET status='archived' WHERE id='m1'");
    assert.equal((await f.req(path,opts)).status,404);
    f.sql.exec("UPDATE matters SET status='active' WHERE id='m1'; DELETE FROM matter_assignments WHERE matter_id='m1' AND user_id='staff'");
    assert.equal((await f.req(path,opts)).status,404);
    assert.doesNotMatch(await (await f.req("/office/matters",opts)).text(),/MAT-1/);
    f.sql.exec("INSERT INTO matter_assignments VALUES('m1','staff')");
    assert.equal((await f.req(path,opts)).status,200);
    f.sql.exec("DELETE FROM staff_access_identities WHERE user_id='staff'");
    assert.equal((await f.req(path,opts)).status,403);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM audit_events").get().n,0);
  }finally{f.sql.close();}
});

test("P03D owner assignment and revocation change access for the same authenticated associate session",async()=>{
  const f=fixture({verifyAccess:async token=>{
    if(token==="owner-token")return {issuer:accessIssuer,subject:"access-staff",email:"staff@example.test"};
    if(token==="associate-token")return {issuer:accessIssuer,subject:"access-a1",email:"a1@example.test"};
    throw Error("deny");
  }});
  try{
    workspaceRecords(f);
    f.sql.prepare("INSERT INTO users(id,issuer,subject,email,role,status) VALUES(?,?,?,?,?,?)").run("a1",issuer,"a1","a1@example.test","associate","active");
    f.sql.prepare("INSERT INTO staff_access_identities VALUES(?,?,?)").run("a1",accessIssuer,"access-a1");
    const owner=await f.login("office","staff"),associate=await f.login("office","a1");
    const oh={Cookie:owner.cookie,"Cf-Access-Jwt-Assertion":"owner-token",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
    const ao={headers:{Cookie:associate.cookie,"Cf-Access-Jwt-Assertion":"associate-token"}};
    const detail="/office/matters/detail?id=m2";
    const ownerForm=async action=>{
      const res=await f.req(detail+"&tab=assignments",{headers:oh});assert.equal(res.status,200);
      const html=await res.text(),forms=html.split('<form class="client-edit" method="post" action="/office/matters/'+action+'">').slice(1);
      for(const candidate of forms){
        const fields=Object.fromEntries([...candidate.split("</form>")[0].matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map(m=>[m[1],m[2]]));
        if(fields.user_id==="a1")return fields;
      }
      throw Error("Expected target-specific assignment form");
    };
    const mutate=async action=>f.req("/office/matters/"+action,{method:"POST",headers:oh,body:new URLSearchParams(await ownerForm(action))});
    assert.equal((await f.req(detail,ao)).status,404);
    assert.doesNotMatch(await (await f.req("/office/matters",ao)).text(),/MAT-2/);
    assert.equal((await mutate("assign")).status,303);
    const granted=await f.req(detail,ao);assert.equal(granted.status,200);
    const html=await granted.text();assert.match(html,/Unassigned private matter/);const clients=await (await f.req(detail+"&tab=clients",ao)).text();assert.match(clients,/Other client/);assert.doesNotMatch(html+clients,/Assignment history|OTHER PRIVATE NOTE/);matterFields(await (await f.req(detail+"&tab=manage",ao)).text(),"associate-edit");
    assert.match(await (await f.req("/office/matters",ao)).text(),/MAT-2/);
    assert.match(await (await f.req("/office/hearings",ao)).text(),/Unassigned hearing/);
    assert.equal((await mutate("revoke")).status,303);
    assert.equal((await f.req(detail,ao)).status,404);
    assert.doesNotMatch(await (await f.req("/office/matters",ao)).text(),/MAT-2/);
    assert.doesNotMatch(await (await f.req("/office/clients",ao)).text(),/Other client/);
    assert.doesNotMatch(await (await f.req("/office/hearings",ao)).text(),/Unassigned hearing/);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM matter_assignment_history").get().n,2);
    assert.deepEqual(f.sql.prepare("SELECT action FROM audit_events ORDER BY rowid").all().map(r=>r.action),["matter.assign","matter.revoke"]);
  }finally{f.sql.close();}
});

const workflowDefaults={hearing_time:"",courtroom:"",bench:"",listing_type:"",shared_notes:""};
function hearingFields(html,action){
  const form=html.split('<form class="client-edit" method="post" action="/office/hearings/'+action+'">')[1]?.split("</form>")[0];
  assert.ok(form,"Expected hearing form "+action);
  return Object.fromEntries([...form.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map(m=>[m[1],m[2]]));
}
test("P03D owner hearing forms and filters preserve private notes and exclude terminal hearings from dashboard",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    const login=await f.login("office","staff"),headers={Cookie:login.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
    const get=path=>f.req(path,{headers});
    const post=(action,fields,extra={})=>f.req("/office/hearings/"+action,{method:"POST",headers:{...headers,...extra},body:new URLSearchParams(fields)});
    const matter=await get("/office/matters/detail?id=m1");assert.match(await matter.text(),/href="\/office\/hearings\/new\?matter_id=m1"/);
    const form=await get("/office/hearings/new?matter_id=m1");assert.equal(form.status,200);assert.match(form.headers.get("content-security-policy"),/form-action 'self'/);assert.equal(form.headers.get("referrer-policy"),"same-origin");
    const today=new Date(Date.now()+330*60000).toISOString().slice(0,10);
    const create={...hearingFields(await form.text(),"workflow/schedule"),...workflowDefaults,hearing_date:today,purpose:"Synthetic current hearing",internal_notes:"Private <script>\nSecond line"};
    assert.equal((await post("workflow/schedule",create,{Origin:"null"})).status,403);
    const created=await post("workflow/schedule",create);assert.equal(created.status,303);
    const location=new URL(created.headers.get("location"));assert.equal(location.pathname,"/office/hearings/detail");
    const id=location.searchParams.get("id"),path=location.pathname+location.search;
    assert.equal((await post("workflow/schedule",create)).status,409);
    const detail=await get(path);assert.equal(detail.status,200);const detailHtml=await detail.text();assert.match(detailHtml,/Private &lt;script&gt;/);assert.doesNotMatch(withoutOfficePreference(detailHtml),/<script>/);
    assert.match(await (await get("/office")).text(),/Synthetic current hearing/);
    assert.match(await (await get("/office/hearings")).text(),/Synthetic current hearing/);
    assert.doesNotMatch(await (await get("/office/hearings?status=all")).text(),/Private &lt;script&gt;|PRIVATE INTERNAL NOTE/);
    const edit={...hearingFields(detailHtml,"workflow/revise"),...workflowDefaults,hearing_date:today,purpose:"Synthetic revised hearing",internal_notes:"Private revised notes"};
    assert.equal((await post("workflow/revise",edit)).status,303);
    const updated=await (await get(path)).text();assert.match(updated,/Synthetic revised hearing/);
    assert.equal((await post("workflow/record-outcome",{...hearingFields(updated,"workflow/record-outcome"),internal_notes:"Private final outcome",shared_notes:"Shared outcome notes",outcome:"Synthetic heard"})).status,303);
    const complete=await get(path);const final=await complete.text();assert.match(final,/Private final outcome/);assert.match(final,/Completed/);assert.match(final,/hearing.complete/);assert.doesNotMatch(final,/action="\/office\/hearings\/workflow\/(revise|record-outcome|adjourn|cancel)"/);assert.match(final,/Confidential revision history/);assert.match(final,/Schedule next hearing/);assert.match(complete.headers.get("content-security-policy"),/form-action 'self'/);assert.match(final,/action="\/office\/hearings\/save-draft"/);
    assert.doesNotMatch(await (await get("/office")).text(),/Synthetic revised hearing/);
    assert.doesNotMatch(await (await get("/office/hearings")).text(),/Synthetic revised hearing/);
    assert.match(await (await get("/office/hearings?status=completed")).text(),/Synthetic revised hearing/);
    const futureForm=await (await get("/office/hearings/new?matter_id=m1")).text();
    const future=await post("workflow/schedule",{...hearingFields(futureForm,"workflow/schedule"),...workflowDefaults,hearing_date:"2099-12-31",purpose:"Synthetic future hearing",internal_notes:"Private preparation"});
    assert.equal(future.status,303);const futureUrl=new URL(future.headers.get("location"));const fp=futureUrl.pathname+futureUrl.search;
    const futureHtml=await (await get(fp)).text();assert.doesNotMatch(futureHtml,/action="\/office\/hearings\/workflow\/(record-outcome|adjourn)"/);
    assert.equal((await post("workflow/cancel",{...hearingFields(futureHtml,"workflow/cancel"),cancellation_reason:"Synthetic cancellation"})).status,303);
    assert.match(await (await get("/office/hearings?status=cancelled")).text(),/Synthetic future hearing/);
    assert.doesNotMatch(await (await get("/office/hearings?status=upcoming")).text(),/Synthetic future hearing/);
    assert.match(await (await get("/office/hearings?matter_id=m1&status=all")).text(),/Synthetic future hearing/);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM hearing_history").get().n,5);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM audit_events").get().n,5);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM hearings WHERE published_at IS NOT NULL").get().n,0);
    for(const action of ["create","edit","complete","cancel"]){assert.equal((await get("/office/hearings/"+action)).status,405);assert.equal((await post(action,create)).status,409);}
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM hearing_revision_history").get().n,5);
    for(const query of ["status=toString","page=0","status=all&status=week","q=secret"])assert.equal((await get("/office/hearings?"+query)).status,400);
    f.sql.exec("UPDATE matters SET status='closed' WHERE id='m1'");
    assert.equal((await get("/office/hearings/new?matter_id=m1")).status,404);
    assert.equal((await get(path)).status,200);
  }finally{f.sql.close();}
});
test("P03D.7 associate hearing forms are scoped and never expose confidential notes",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    f.sql.exec("UPDATE users SET role='associate' WHERE id='staff'; UPDATE hearings SET client_summary='Synthetic private draft', cancellation_reason='Private reason' WHERE id='h1'");
    const login=await f.login("office","staff"),headers={Cookie:login.cookie,"Cf-Access-Jwt-Assertion":"valid"},opts={headers};
    const list=await f.req("/office/hearings?status=all",opts);assert.equal(list.status,200);assert.match(list.headers.get("content-security-policy"),/form-action 'self'/);const html=await list.text();assert.match(html,/Assigned hearing/);assert.doesNotMatch(html,/Unassigned hearing|OTHER PRIVATE NOTE|PRIVATE INTERNAL NOTE|Schedule hearing/);
    const detail=await f.req("/office/hearings/detail?id=h1",opts);assert.equal(detail.status,200);assert.equal(detail.headers.get("referrer-policy"),"same-origin");assert.match(detail.headers.get("content-security-policy"),/form-action 'self'/);
    const body=await detail.text();assert.match(body,/Assigned hearing/);assert.doesNotMatch(body,/PRIVATE INTERNAL NOTE|Synthetic private draft|Private reason|Confidential revision history|name="internal_notes"|Publication history/);assert.match(body,/name="shared_notes"/);
    const inaccessible=await f.req("/office/hearings/detail?id=h2",opts),missing=await f.req("/office/hearings/detail?id=unknown",opts);assert.equal(inaccessible.status,404);assert.equal(missing.status,404);assert.equal(await inaccessible.text(),await missing.text());
    assert.equal((await f.req("/office/hearings?matter_id=m2&status=all",opts)).status,404);
    assert.equal((await f.req("/office/hearings/new?matter_id=m1",opts)).status,200);assert.equal((await f.req("/office/hearings/new?matter_id=m2",opts)).status,404);
    assert.equal((await f.req("/office/hearings/detail?id=h1&history_page=1",opts)).status,400);
    for(const action of ["create","edit","complete","cancel"])assert.equal((await f.req("/office/hearings/"+action,{method:"POST",headers:{...headers,Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:"id=h1"})).status,403);
    const edit={...hearingFields(body,"workflow/revise"),...workflowDefaults,hearing_date:"2024-03-01",purpose:"Assigned hearing",shared_notes:"Shared advocate note"};
    const post=(action,fields)=>f.req("/office/hearings/workflow/"+action,{method:"POST",headers:{...headers,Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(fields)});
    assert.equal((await post("revise",{...edit,internal_notes:"Forbidden"})).status,400);
    assert.equal((await post("revise",edit)).status,303);
    const changed=await (await f.req("/office/hearings/detail?id=h1",opts)).text();assert.match(changed,/Shared advocate note/);assert.doesNotMatch(changed,/PRIVATE INTERNAL NOTE|Private reason|Confidential revision history/);
    assert.equal((await post("adjourn",{...hearingFields(changed,"workflow/adjourn"),shared_notes:"Shared adjournment note",outcome:"Adjourned by court"})).status,303);
    const done=await f.req("/office/hearings/detail?id=h1",opts);assert.match(done.headers.get("content-security-policy"),/form-action 'self'/);const completed=await done.text();assert.match(completed,/Schedule next hearing/);assert.doesNotMatch(completed,/workflow\/correct|PRIVATE INTERNAL NOTE/);
    assert.equal(f.sql.prepare("SELECT disposition FROM hearings WHERE id='h1'").get().disposition,"adjourned");
    const next={...hearingFields(completed,"workflow/schedule"),...workflowDefaults,hearing_date:"2099-12-31",purpose:"Next listing"};
    const scheduled=await post("schedule",next);assert.equal(scheduled.status,303);
    assert.equal((await post("schedule",next)).status,409);
    const nextID=new URL(scheduled.headers.get("location")).searchParams.get("id");
    const nextRecord=f.sql.prepare("SELECT matter_id,status,shared_notes,internal_notes FROM hearings WHERE id=?").get(nextID);
    assert.deepEqual(Object.values(nextRecord),["m1","scheduled",null,null]);
    assert.equal(f.sql.prepare("SELECT disposition FROM hearings WHERE id='h1'").get().disposition,"adjourned");
    f.sql.exec("DELETE FROM matter_assignments WHERE matter_id='m1' AND user_id='staff'");
    assert.equal((await f.req("/office/hearings/detail?id=h1",opts)).status,404);
    assert.doesNotMatch(await (await f.req("/office/hearings?status=all",opts)).text(),/Assigned hearing/);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM audit_events").get().n,3);
  }finally{f.sql.close();}
});

test("P03D authenticated Owner publication and client pages enforce explicit audiences and withdrawal",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    f.sql.exec("INSERT INTO matter_clients VALUES('m1','c2'); INSERT INTO users(id,issuer,subject,email,role,status) SELECT 'second-client',issuer,'second-client','second-client@example.test','client','active' FROM users WHERE id='client'; INSERT INTO client_memberships VALUES('c2','second-client','active')");
    const owner=await f.login("office","staff"),one=await f.login("client","client"),two=await f.login("client","second-client");
    const oh={Cookie:owner.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
    const co=login=>({headers:{Cookie:login.cookie}});
    const path="/office/hearings/detail?id=h1",get=()=>f.req(path,{headers:oh});
    const post=(action,fields,clients=[],extra={})=>{const body=new URLSearchParams(fields);for(const id of clients)body.append("client_id",id);return f.req("/office/hearings/"+action,{method:"POST",headers:{...oh,...extra},body});};
    const list=login=>f.req("/api/client/hearings",co(login));
    const page=login=>f.req("/client",co(login));
    const detail=login=>f.req("/api/client/hearings/detail?id=h1",co(login));
    assert.deepEqual((await (await list(one)).json()).hearings,[]);
    assert.match(await (await page(one)).text(),/No approved hearing updates/);
    assert.equal((await f.req("/client/hearings/detail?id=h1")).status,303);
    assert.equal((await f.req("/api/client/hearings")).status,401);
    assert.equal((await f.req("/api/client/hearings",{headers:oh})).status,403);
    const initial=await get();assert.equal(initial.status,200);assert.match(initial.headers.get("content-security-policy"),/form-action 'self'/);
    const html=await initial.text();assert.match(html,/Client-facing draft/);assert.doesNotMatch(html,/action="\/office\/hearings\/approve-draft"/);
    const context={case_title:"Approved case <label>",case_number:"CASE/123",forum:"Approved court"};
    const summary="Approved <script>\nSynthetic summary";
    const save={...hearingFields(html,"save-draft"),...context,summary};
    assert.equal((await post("save-draft",save)).status,303);
    assert.equal((await post("publish",save,["c1"])).status,409);
    assert.deepEqual((await (await list(one)).json()).hearings,[]);
    const review=await (await get()).text();assert.match(review,/Approve specific client accounts/);assert.match(review,/name="client_id" value="c1"/);assert.match(review,/name="client_id" value="c2"/);assert.doesNotMatch(review,/name="client_id"[^>]*checked/);
    const form={...hearingFields(review,"approve-draft"),approve:"yes"};
    assert.equal((await post("approve-draft",{...form,summary:"Tampered"},["c1"])).status,400);
    assert.equal((await post("approve-draft",{...form,approve:"no"},["c1"])).status,400);
    assert.equal((await post("approve-draft",form,["c1"],{Origin:"null"})).status,403);
    assert.equal((await post("approve-draft",form,["c1"])).status,303);
    assert.equal((await post("approve-draft",form,["c1"])).status,409);
    const published=await get(),publishedHtml=await published.text();assert.match(publishedHtml,/Approved &lt;script&gt;/);assert.match(publishedHtml,/Approved client accounts/);assert.match(publishedHtml,/Publication history/);assert.match(publishedHtml,/Saving a hearing revision will withdraw/);assert.match(publishedHtml,/action="\/office\/hearings\/workflow\/revise"/);assert.doesNotMatch(publishedHtml,/action="\/office\/hearings\/(approve-draft|publish)"/);assert.match(published.headers.get("content-security-policy"),/form-action 'self'/);
    const api=await list(one);assert.equal(api.status,200);assert.equal(api.headers.get("cache-control"),"no-store");
    const data=(await api.json()).hearings;assert.equal(data.length,1);assert.deepEqual(Object.keys(data[0]),["hearing_id","matter_code","hearing_date","status","summary","published_at","case_title","case_number","forum","hearing_time"]);assert.equal(data[0].summary,summary);assert.equal(data[0].case_title,context.case_title);assert.equal(data[0].case_number,context.case_number);assert.equal(data[0].forum,context.forum);
    const view=await page(one);assert.equal(view.status,200);assert.equal(view.headers.get("cache-control"),"no-store");assert.equal(view.headers.get("referrer-policy"),"no-referrer");assert.match(view.headers.get("content-security-policy"),/form-action 'none'/);assert.match(view.headers.get("x-robots-tag"),/noindex/);
    const clientHtml=await view.text();assert.match(clientHtml,/Published \(IST\): \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/);assert.match(publishedHtml,/Published \(IST\): \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/);assert.doesNotMatch(clientHtml,/Published \(UTC\)/);assert.match(clientHtml,/Approved &lt;script&gt;/);assert.match(clientHtml,/MAT-1/);assert.match(clientHtml,/Approved case &lt;label&gt;/);assert.match(clientHtml,/CASE\/123/);assert.match(clientHtml,/Approved court/);assert.doesNotMatch(clientHtml,/<script>|PRIVATE INTERNAL NOTE|Assigned hearing|Assigned &lt;script&gt;|Other client|staff@example.test|<form|Publication history/);
    assert.equal((await detail(one)).status,200);assert.equal((await f.req("/client/hearings/detail?id=h1",co(one))).status,200);
    assert.deepEqual((await (await list(two)).json()).hearings,[]);assert.equal((await detail(two)).status,404);
    const denied=await f.req("/client/hearings/detail?id=h1",co(two)),missing=await f.req("/client/hearings/detail?id=unknown",co(two));assert.equal(denied.status,404);assert.equal(await denied.text(),await missing.text());
    assert.equal((await f.req("/client?page=0",co(one))).status,400);assert.equal((await f.req("/api/client/hearings/detail?id=h1&id=h2",co(one))).status,400);
    assert.equal((await f.req("/api/client/hearings",{...co(one),method:"POST"})).status,405);
    assert.equal((await f.req("/office/hearings/publish",{method:"POST",headers:{...co(one).headers,Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(form)})).status,403);
    f.sql.exec("UPDATE matters SET status='closed' WHERE id='m1'");
    assert.equal((await (await list(one)).json()).hearings.length,1);
    assert.equal((await detail(one)).status,200);
    f.sql.exec("UPDATE matters SET status='archived' WHERE id='m1'");
    assert.deepEqual((await (await list(one)).json()).hearings,[]);
    assert.equal((await detail(one)).status,404);
    f.sql.exec("UPDATE matters SET status='closed' WHERE id='m1'");
    assert.equal((await detail(one)).status,200);
    const closed=await get();assert.equal(closed.status,200);assert.match(closed.headers.get("content-security-policy"),/form-action 'self'/);
    const withdrawal={...hearingFields(await closed.text(),"withdraw"),reason:"Private withdrawal reason"};
    assert.equal((await post("withdraw",withdrawal)).status,303);
    f.sql.exec("UPDATE matters SET status='active' WHERE id='m1'");
    assert.equal((await detail(one)).status,404);
    const withdrawn=await (await get()).text();assert.match(withdrawn,/Private withdrawal reason/);assert.match(withdrawn,/Approved &lt;script&gt;/);
    assert.doesNotMatch(withdrawn,/action="\/office\/hearings\/approve-draft"/);
    assert.equal((await post("save-draft",{...hearingFields(withdrawn,"save-draft"),...context,summary:"Corrected client update"})).status,303);
    const next={...hearingFields(await (await get()).text(),"approve-draft"),approve:"yes"};
    assert.equal((await post("approve-draft",next,["c2"])).status,303);
    assert.equal((await detail(one)).status,404);assert.equal((await detail(two)).status,200);assert.match(await (await page(two)).text(),/Corrected client update/);
    assert.doesNotMatch(await (await page(two)).text(),/Private withdrawal reason|Synthetic summary/);
    f.sql.exec("UPDATE client_memberships SET status='revoked' WHERE user_id='second-client'");
    assert.equal((await list(two)).status,403);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM hearing_publications").get().n,2);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM hearing_publication_clients").get().n,2);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM hearing_publication_withdrawals").get().n,1);
    assert.deepEqual(f.sql.prepare("SELECT action FROM audit_events ORDER BY rowid").all().map(r=>r.action),["hearing.save-draft","hearing.publish","hearing.withdraw","hearing.save-draft","hearing.publish"]);
  }finally{f.sql.close();}
});
test("P03D publication controls are denied to associates and legacy publications require review",async()=>{
  const f=fixture();try{
    workspaceRecords(f);f.sql.exec("UPDATE hearings SET client_summary='Legacy approved text',published_at=CURRENT_TIMESTAMP,published_by='staff' WHERE id='h1'");
    const owner=await f.login("office","staff"),client=await f.login("client","client");
    const headers={Cookie:owner.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
    const path="/office/hearings/detail?id=h1",r=await f.req(path,{headers});assert.equal(r.status,200);const html=await r.text();assert.match(html,/Legacy publication has no reviewed audience/);assert.match(html,/action="\/office\/hearings\/withdraw"/);assert.doesNotMatch(html,/action="\/office\/hearings\/publish"/);
    assert.deepEqual((await (await f.req("/api/client/hearings",{headers:{Cookie:client.cookie}})).json()).hearings,[]);
    const withdrawal={...hearingFields(html,"withdraw"),reason:"Review legacy"};
    for(const action of ["publish","withdraw"])assert.equal((await f.req("/office/hearings/"+action,{headers})).status,405);
    assert.equal((await f.req(path+"&publication_page=0",{headers})).status,400);
    f.sql.exec("UPDATE users SET role='associate' WHERE id='staff'");
    const associate=await f.login("office","staff"),ah={...headers,Cookie:associate.cookie};
    const scoped=await f.req(path,{headers:ah});assert.equal(scoped.status,200);const scopedHtml=await scoped.text();assert.doesNotMatch(scopedHtml,/Client publication|Publication history|Legacy approved text|action="\/office\/hearings\/approve-draft"|action="\/office\/hearings\/withdraw"/);assert.match(scopedHtml,/action="\/office\/hearings\/save-draft"/);
    for(const action of ["publish","withdraw","approve-draft"])assert.equal((await f.req("/office/hearings/"+action,{method:"POST",headers:ah,body:new URLSearchParams(withdrawal)})).status,403);
    assert.equal((await f.req(path+"&publication_page=1",{headers:ah})).status,400);
  }finally{f.sql.close();}
});

test("P03D.5 login callback cannot issue a session after staff state changes during issuance",async()=>{
  const f=fixture();try{
    const pending=await f.start("office");
    const batch=f.env.DB.batch.bind(f.env.DB);
    let changed=false;
    f.env.DB.batch=async writes=>{
      if(!changed){
        changed=true;
        // Simulate suspension followed by activation after identity lookup
        // and before the guarded session insert. Role/status alone match.
        f.sql.exec("UPDATE users SET status='suspended',staff_revision='synthetic-suspension' WHERE id='staff'; DELETE FROM portal_sessions WHERE user_id='staff'; UPDATE users SET status='active',staff_revision='synthetic-reactivation' WHERE id='staff'");
      }
      return batch(writes);
    };
    const denied=await f.callback(pending,"staff");assert.equal(denied.status,403);assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM portal_sessions WHERE user_id='staff'").get().n,0);
    f.env.DB.batch=batch;
    const fresh=await f.login("office","staff");
    assert.equal((await f.req("/api/office/session",{headers:{Cookie:fresh.cookie,"Cf-Access-Jwt-Assertion":"valid"}})).status,200);
  }finally{f.sql.close();}
});

function staffFields(html,action){
  const form=html.split('<form class="client-edit" method="post" action="/office/staff/'+action+'">')[1]?.split("</form>")[0];
  assert.ok(form,"Expected staff form "+action);
  return Object.fromEntries([...form.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map(m=>[m[1],m[2]]));
}
test("P03D.5 Owner staff directory, private search, profile history and session revocation",async()=>{
  const f=fixture({verifyAccess:async token=>{
    if(token==="valid")return {issuer:accessIssuer,subject:"access-staff",email:"staff@example.test"};
    if(token==="associate-token")return {issuer:accessIssuer,subject:"access-a1",email:"a1@example.test"};
    throw Error("deny");
  }});
  try{
    workspaceRecords(f);
    const insert=f.sql.prepare("INSERT INTO users(id,issuer,subject,email,role,status,display_name) VALUES(?,?,?,?,?,?,?)");
    insert.run("a1",issuer,"a1","a1@example.test","associate","active","Synthetic Advocate");
    insert.run("a2",issuer,"a2","a2@example.test","associate","invited","Unmapped Advocate");
    insert.run("accounts-a",issuer,"accounts-a","accounts-a@example.test","accounts","suspended","Synthetic Accounts");
    f.sql.prepare("INSERT INTO staff_access_identities VALUES(?,?,?)").run("a1",accessIssuer,"access-a1");
    f.sql.prepare("INSERT INTO matter_assignments VALUES(?,?)").run("m1","a1");
    const owner=await f.login("office","staff"),associate=await f.login("office","a1");
    const oh={Cookie:owner.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
    const ah={Cookie:associate.cookie,"Cf-Access-Jwt-Assertion":"associate-token"};
    const get=path=>f.req(path,{headers:oh});
    const post=(action,fields,extra={})=>f.req("/office/staff/"+action,{method:"POST",headers:{...oh,...extra},body:new URLSearchParams(fields)});
    const dir=await get("/office/staff");assert.equal(dir.status,200);assert.match(dir.headers.get("content-security-policy"),/form-action 'self'/);assert.equal(dir.headers.get("referrer-policy"),"same-origin");
    const listing=await dir.text();assert.match(listing,/Synthetic Advocate/);assert.match(listing,/Unmapped Advocate/);assert.match(listing,/Synthetic Accounts/);assert.doesNotMatch(listing,/client@example.test|access-a1|synthetic.jp.auth0.com/);
    const filtered=await post("search",{q:"Synthetic Advocate",role:"associate",status:"active"});assert.equal(filtered.status,200);const filteredHtml=await filtered.text();assert.match(filteredHtml,/1 staff member<\/span>/);assert.match(filteredHtml,/Synthetic Advocate/);assert.doesNotMatch(filteredHtml,/Unmapped Advocate|Synthetic Accounts|staff@example.test/);
    const empty=await post("search",{q:"unmatched",role:"all",status:"all"});assert.match(await empty.text(),/No staff match this filter/);
    assert.equal((await post("search",{q:"",role:"client",status:"all"})).status,400);
    assert.equal((await post("search",{q:"",role:"all",status:"all"},{Origin:"null"})).status,403);
    assert.equal((await get("/office/staff?q=secret")).status,400);
    assert.equal((await get("/office/staff/detail?id=client")).status,404);
    assert.equal((await get("/office/staff/detail?id=unknown")).status,404);
    const path="/office/staff/detail?id=a1",detail=await get(path),html=await detail.text();assert.equal(detail.status,200);assert.match(html,/Assigned matters/);assert.match(html,/MAT-1/);assert.match(html,/Account history/);
    assert.doesNotMatch(html,/action="\/office\/staff\/change-role"/);
    const edit={...staffFields(html,"edit-profile"),display_name:"Advocate <Renamed>"};
    assert.equal((await post("edit-profile",edit)).status,303);
    assert.equal((await post("edit-profile",edit)).status,409);
    const changed=await (await get(path)).text();assert.match(changed,/Advocate &lt;Renamed&gt;/);assert.match(changed,/Synthetic Advocate/);assert.doesNotMatch(changed,/<Renamed>/);
    assert.match(await (await get("/office/matters/detail?id=m1&tab=assignments")).text(),/Advocate &lt;Renamed&gt;/);
    assert.equal((await f.req("/office/matters/detail?id=m1",{headers:ah})).status,200);
    assert.equal((await f.req("/office/staff",{headers:ah})).status,403);
    assert.equal((await f.req(path,{headers:ah})).status,403);
    assert.equal((await f.req("/office/staff/search",{method:"POST",headers:{...ah,Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({q:"",role:"all",status:"all"})})).status,403);
    assert.equal((await f.req("/office/staff/edit-profile",{method:"POST",headers:{...ah,Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams(edit)})).status,403);
    const suspend={...staffFields(changed,"suspend"),reason:"Synthetic leave"};
    assert.equal((await post("suspend",suspend)).status,303);
    assert.equal((await f.req("/api/office/session",{headers:ah})).status,401);
    const suspended=await (await get(path)).text();assert.match(suspended,/Synthetic leave/);assert.match(suspended,/MAT-1/);assert.doesNotMatch(suspended,/action="\/office\/staff\/change-role"/);
    assert.equal((await post("activate",{...staffFields(suspended,"activate"),reason:"Synthetic return"})).status,303);
    assert.equal((await f.req("/api/office/session",{headers:ah})).status,401);
    const fresh=await f.login("office","a1");
    assert.equal((await f.req("/office/matters/detail?id=m1",{headers:{...ah,Cookie:fresh.cookie}})).status,200);
    const unmapped=await (await get("/office/staff/detail?id=a2")).text();assert.match(unmapped,/Activation unavailable/);assert.doesNotMatch(unmapped,/action="\/office\/staff\/activate"/);
    const own=await (await get("/office/staff/detail?id=staff")).text();assert.doesNotMatch(own,/action="\/office\/staff\/(suspend|activate|change-role)"/);
    const account=await (await get("/office/staff/detail?id=accounts-a")).text();
    assert.equal((await post("change-role",{...staffFields(account,"change-role"),role:"associate",reason:"Synthetic role change"})).status,303);
    assert.equal(f.sql.prepare("SELECT role FROM users WHERE id='accounts-a'").get().role,"associate");
    assert.equal(f.sql.prepare("SELECT status FROM users WHERE id='accounts-a'").get().status,"suspended");
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM staff_profile_history").get().n,4);
    for(const action of ["edit-profile","suspend","activate","change-role","search"])assert.equal((await get("/office/staff/"+action)).status,405);
    for(const query of ["id=a1&history_page=0","id=a1&matter_page=1&matter_page=2"])assert.equal((await get("/office/staff/detail?"+query)).status,400);
  }finally{f.sql.close();}
});
test("P03D.5 staff private search and pagination never expose client accounts",async()=>{
  const f=fixture();try{
    const insert=f.sql.prepare("INSERT INTO users(id,issuer,subject,email,role,status,display_name) VALUES(?,?,?,?,?,?,?)");
    for(let i=0;i<27;i++){const id="staff-"+String(i).padStart(2,"0");insert.run(id,issuer,id,id+"@example.test","associate","active","Synthetic Staff "+String(i).padStart(2,"0"));}
    const owner=await f.login("office","staff"),headers={Cookie:owner.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
    const search=page=>f.req("/office/staff/search",{method:"POST",headers,body:new URLSearchParams({q:"Synthetic Staff",role:"associate",status:"active",page:String(page)})});
    const first=await search(1);assert.equal(first.status,200);const a=await first.text();assert.match(a,/27 staff members/);assert.match(a,/Page 1 of 2/);assert.match(a,/Synthetic Staff 00/);assert.doesNotMatch(a,/Synthetic Staff 26|client@example.test/);
    const second=await search(2);assert.equal(second.status,200);const b=await second.text();assert.match(b,/Page 2 of 2/);assert.match(b,/Synthetic Staff 26/);assert.doesNotMatch(b,/Synthetic Staff 00|client@example.test/);
  }finally{f.sql.close();}
});

function onboardingFields(html,action){
  const form=html.split('<form class="client-edit" method="post" action="/office/staff/onboarding/'+action+'">')[1]?.split("</form>")[0];
  assert.ok(form,"Expected onboarding form "+action);
  return Object.fromEntries([...form.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map(m=>[m[1],m[2]]));
}
test("P03D.5 local invitation request never grants login; explicit link and separate activation required",async()=>{
  const f=fixture();try{
    const owner=await f.login("office","staff"),oh={Cookie:owner.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
    const get=path=>f.req(path,{headers:oh});
    const base="/office/staff/onboarding";
    const post=(action,fields,extra={})=>f.req(base+"/"+action,{method:"POST",headers:{...oh,...extra},body:new URLSearchParams(fields)});
    const requestForm=async()=>onboardingFields(await (await get(base)).text(),"request");
    const form={...await requestForm(),display_name:"Advocate <Synthetic>",email:"NEW@example.test",role:"associate"};
    assert.equal((await post("request",{...form,role:"owner"})).status,400);
    assert.equal((await post("request",{...form,email:"client@example.test"})).status,409);
    assert.equal((await post("request",form,{Origin:"null"})).status,403);
    const created=await post("request",form);assert.equal(created.status,303);
    const u=new URL(created.headers.get("location")),path=u.pathname+u.search,id=u.searchParams.get("id");
    assert.equal(u.pathname,base+"/detail");assert.equal(u.searchParams.has("email"),false);
    assert.equal((await post("request",form)).status,409);
    assert.equal((await post("request",{...form,...await requestForm()})).status,409);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM users WHERE email='new@example.test'").get().n,0);
    const pending=await f.start("office");assert.equal((await f.callback(pending,"new")).status,403);
    const detail=await get(path);assert.equal(detail.status,200);assert.match(detail.headers.get("content-security-policy"),/form-action 'self'/);const pendingHtml=await detail.text();
    assert.match(pendingHtml,/Advocate &lt;Synthetic&gt;/);assert.doesNotMatch(pendingHtml,/action="\/office\/staff\/onboarding\/link"/);
    // Simulate an administrator's separate verified provider provisioning.
    f.sql.prepare("INSERT INTO users(id,issuer,subject,email,role,status,display_name) VALUES(?,?,?,?,?,?,?)").run("new",issuer,"new","new@example.test","associate","invited","Synthetic Advocate");
    f.sql.prepare("INSERT INTO staff_access_identities VALUES(?,?,?)").run("new",accessIssuer,"access-new");
    const before=await (await get("/office/staff/detail?id=new")).text();assert.match(before,/Activation unavailable/);assert.doesNotMatch(before,/action="\/office\/staff\/activate"/);
    // Construct a valid staff token to verify the backend gate too.
    const {staffFormToken}=await import("../src/staff-mutations.mjs");
    const raw=owner.cookie.split("=")[1],activation={id:"new",revision:"initial",csrf:await staffFormToken(raw,"activate","new","initial"),reason:"Synthetic activation"};
    const activate=()=>f.req("/office/staff/activate",{method:"POST",headers:oh,body:new URLSearchParams(activation)});
    assert.equal((await activate()).status,409);
    const candidate=await (await get(path)).text();assert.match(candidate,/Select verified record/);assert.doesNotMatch(candidate,/access-new|synthetic.jp.auth0.com/);
    const link={...onboardingFields(candidate,"link"),user_id:"new",confirm:"yes",reason:"Independently verified synthetic provider records"};
    assert.equal((await post("link",{...link,confirm:"no"})).status,400);
    assert.equal((await post("link",{...link,user_id:"staff"})).status,409);
    assert.equal((await post("link",link)).status,303);
    assert.equal((await post("link",link)).status,409);
    assert.equal(f.sql.prepare("SELECT status FROM users WHERE id='new'").get().status,"invited");
    assert.equal(f.sql.prepare("SELECT user_id FROM staff_onboarding WHERE id=?").get(id).user_id,"new");
    const linked=await get(path);assert.match(linked.headers.get("content-security-policy"),/form-action 'none'/);assert.match(await linked.text(),/Open linked staff profile/);
    const after=await (await get("/office/staff/detail?id=new")).text();assert.match(after,/action="\/office\/staff\/activate"/);
    assert.equal((await activate()).status,303);assert.equal(f.sql.prepare("SELECT status FROM users WHERE id='new'").get().status,"active");
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM portal_sessions WHERE user_id='new'").get().n,0);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM staff_onboarding_history").get().n,2);
    assert.deepEqual(f.sql.prepare("SELECT action FROM audit_events ORDER BY rowid").all().map(r=>r.action),["staff-onboarding.request","staff-onboarding.link","staff.activate"]);
    const client=await f.login("client","client");const ch={Cookie:client.cookie,"Cf-Access-Jwt-Assertion":"valid"};
    assert.equal((await f.req(base,{headers:ch})).status,403);
    for(const action of ["request","cancel","link"])assert.equal((await get(base+"/"+action)).status,405);
  }finally{f.sql.close();}
});
test("P03D.5 cancelled onboarding cannot activate a provisioned account; fresh request and audit rollback",async()=>{
  const f=fixture();try{
    const owner=await f.login("office","staff"),oh={Cookie:owner.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
    const base="/office/staff/onboarding",get=path=>f.req(path,{headers:oh}),post=(action,fields)=>f.req(base+"/"+action,{method:"POST",headers:oh,body:new URLSearchParams(fields)});
    const make=async()=>({...onboardingFields(await (await get(base)).text(),"request"),display_name:"Synthetic Accounts",email:"new@example.test",role:"accounts"});
    const form=await make();
    f.sql.exec("CREATE TRIGGER onboarding_fail BEFORE INSERT ON staff_onboarding_history BEGIN SELECT RAISE(IGNORE); END");
    assert.equal((await post("request",form)).status,503);assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM staff_onboarding").get().n,0);
    f.sql.exec("DROP TRIGGER onboarding_fail");
    const created=await post("request",form);assert.equal(created.status,303);const loc=new URL(created.headers.get("location")),path=loc.pathname+loc.search;
    f.sql.prepare("INSERT INTO users(id,issuer,subject,email,role,status) VALUES(?,?,?,?,?,?)").run("new",issuer,"new","new@example.test","accounts","invited");
    f.sql.prepare("INSERT INTO staff_access_identities VALUES(?,?,?)").run("new",accessIssuer,"access-new");
    const cancel={...onboardingFields(await (await get(path)).text(),"cancel"),reason:"Synthetic cancellation"};
    assert.equal((await post("cancel",cancel)).status,303);assert.equal((await post("cancel",cancel)).status,409);
    assert.equal(f.sql.prepare("SELECT status FROM users WHERE id='new'").get().status,"invited");
    assert.match(await (await get("/office/staff/detail?id=new")).text(),/Activation unavailable/);
    assert.match(await (await get(base+"?status=cancelled")).text(),/Synthetic Accounts/);
    const fresh=await post("request",await make());assert.equal(fresh.status,303);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM staff_onboarding WHERE status='pending'").get().n,1);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM staff_onboarding_history").get().n,3);
    assert.equal((await get(base+"?status=unknown")).status,400);
  }finally{f.sql.close();}
});

test("P03D.6 associate private search and pagination include assigned closed matters only",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    f.sql.exec("UPDATE users SET role='associate' WHERE id='staff'; UPDATE matters SET status='closed' WHERE id='m1'; INSERT INTO matters(id,matter_code,title,status) VALUES('arch-m','ARCH-SECRET','Archived secret matter','archived'); INSERT INTO matter_assignments VALUES('arch-m','staff'); INSERT INTO matter_clients VALUES('arch-m','c2')");
    const matter=f.sql.prepare("INSERT INTO matters(id,matter_code,title,case_number,forum,status) VALUES(?,?,?,?,?,?)");
    const client=f.sql.prepare("INSERT INTO clients(id,client_code,display_name,client_type) VALUES(?,?,?,'individual')");
    const assign=f.sql.prepare("INSERT INTO matter_assignments VALUES(?,'staff')");
    const link=f.sql.prepare("INSERT INTO matter_clients VALUES(?,?)");
    for(let i=0;i<27;i++){
      const n=String(i).padStart(2,"0"),id="page-m-"+n,cid="page-c-"+n;
      matter.run(id,"PAGE-"+n,"Pagination matter "+n,"CASE/"+n,"Test forum",i===26?"closed":"active");
      client.run(cid,"PAGE-C-"+n,"Pagination client "+n);
      assign.run(id);link.run(id,cid);
    }
    const login=await f.login("office","staff"),headers={Cookie:login.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
    const get=path=>f.req(path,{headers});
    const search=(path,q,status="all",page=1,extra={})=>f.req(path+"/search",{method:"POST",headers:{...headers,...extra},body:new URLSearchParams({q,status,page:String(page)})});
    for(const [path,q,last,first] of [["/office/matters","Pagination matter","PAGE-26","PAGE-00"],["/office/clients","Pagination client","PAGE-C-26","PAGE-C-00"]]){
      const a=await search(path,q);assert.equal(a.status,200);assert.equal(a.headers.get("cache-control"),"no-store");assert.equal(a.headers.get("referrer-policy"),"same-origin");assert.match(a.headers.get("content-security-policy"),/form-action 'self'/);
      const html=await a.text();assert.match(html,path.endsWith('/matters')?/27 matters/:/27 clients/);assert.match(html,/Page 1 of 2/);assert.ok(html.includes(first));assert.ok(!html.includes(last));assert.doesNotMatch(html,/ARCH-SECRET|Other client|Unassigned private matter/);
      const b=await search(path,q,"all",2);assert.equal(b.status,200);const body=await b.text();assert.match(body,/Page 2 of 2/);assert.ok(body.includes(last));assert.ok(!body.includes(first));
      assert.equal((await search(path,q,"archived")).status,400);
      assert.equal((await search(path,q,"all",1,{Origin:"null"})).status,403);
      assert.equal((await get(path+"?q=private")).status,400);
      assert.equal((await get(path+"?status=all&status=closed")).status,400);
      assert.equal((await get(path+"?page=0")).status,400);
      assert.equal((await get(path+"/search")).status,405);
    }
    assert.doesNotMatch(await (await get("/office/matters")).text(),/MAT-1|PAGE-26/);
    assert.match(await (await get("/office/matters?status=closed")).text(),/MAT-1/);
    assert.match(await (await search("/office/matters","CASE/26","closed")).text(),/PAGE-26/);
    assert.match(await (await search("/office/clients","Pagination client 26","closed")).text(),/PAGE-C-26/);
    assert.doesNotMatch(await (await search("/office/clients","Other client")).text(),/>OTHER<\/span>|>Other client<\/strong>/);
    assert.equal((await get("/office/matters/detail?id=m1")).status,200);
    assert.equal((await get("/office/matters/detail?id=arch-m")).status,404);
    assert.equal((await get("/office/hearings/detail?id=h1")).status,200);
    assert.match(await (await get("/office/hearings?matter_id=m1&status=all")).text(),/Assigned hearing/);
    assert.doesNotMatch(await (await get("/office/hearings")).text(),/Assigned hearing/);
    assert.doesNotMatch(await (await get("/office")).text(),/Assigned hearing/);
    assert.equal((await get("/office/clients/detail?id=c1")).status,403);
    f.sql.exec("DELETE FROM matter_assignments WHERE matter_id='m1'");
    assert.equal((await get("/office/matters/detail?id=m1")).status,404);
    assert.equal((await get("/office/hearings/detail?id=h1")).status,404);
    assert.doesNotMatch(await (await get("/office/matters?status=closed")).text(),/MAT-1/);
    f.sql.exec("UPDATE matters SET status='archived' WHERE id='page-m-26'");
    assert.doesNotMatch(await (await search("/office/clients","Pagination client 26")).text(),/PAGE-C-26|Pagination client 26<\/strong>/);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM audit_events").get().n,0);
  }finally{f.sql.close();}
});

test("P03D.6 delegated edits protect owner fields and retain audit snapshots",async()=>{
  const f=fixture({verifyAccess:async token=>{
    if(token==="owner-token")return {issuer:accessIssuer,subject:"access-staff",email:"staff@example.test"};
    if(token==="associate-token")return {issuer:accessIssuer,subject:"access-a1",email:"a1@example.test"};
    throw Error("deny");
  }});
  try{
    workspaceRecords(f);
    f.sql.exec("INSERT INTO users(id,issuer,subject,email,role,status,display_name) SELECT 'a1',issuer,'a1','a1@example.test','associate','active','Synthetic Advocate' FROM users WHERE id='staff'");
    f.sql.prepare("INSERT INTO staff_access_identities VALUES(?,?,?)").run("a1",accessIssuer,"access-a1");
    f.sql.exec("INSERT INTO matter_assignments VALUES('m1','a1')");
    const owner=await f.login("office","staff"),associate=await f.login("office","a1");
    const oh={Cookie:owner.cookie,"Cf-Access-Jwt-Assertion":"owner-token",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
    const ah={Cookie:associate.cookie,"Cf-Access-Jwt-Assertion":"associate-token",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
    const path="/office/matters/detail?id=m1",get=()=>f.req(path+"&tab=manage",{headers:ah});
    const post=(fields,headers=ah)=>f.req("/office/matters/associate-edit",{method:"POST",headers,body:new URLSearchParams(fields)});
    const form=async()=>({...matterFields(await (await get()).text(),"associate-edit"),case_number:"123/2026",cnr_number:"brpt010000012026",forum:"Patna High Court",jurisdiction:"Bihar",stage:"Arguments"});
    const original=f.sql.prepare("SELECT * FROM matters WHERE id='m1'").get(),edit=await form();
    assert.equal((await post({...edit,title:"Forbidden"})).status,400);
    assert.equal((await post({...edit,client_id:"c2"})).status,400);
    assert.equal((await post({...edit,status:"closed"})).status,400);
    assert.equal((await post({...edit,cnr_number:"invalid"})).status,400);
    assert.equal((await post({...edit,id:"m2"})).status,403);
    assert.equal((await post(edit,{...ah,Origin:"null"})).status,403);
    assert.equal((await post(edit,oh)).status,403);
    assert.equal((await f.req("/office/matters/associate-edit",{headers:ah})).status,405);
    f.sql.exec("CREATE TRIGGER delegated_failure BEFORE INSERT ON associate_matter_edit_history BEGIN SELECT RAISE(IGNORE); END");
    assert.equal((await post(edit)).status,503);assert.deepEqual(f.sql.prepare("SELECT * FROM matters WHERE id='m1'").get(),original);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM audit_events").get().n,0);
    f.sql.exec("DROP TRIGGER delegated_failure");
    assert.equal((await post(edit)).status,303);assert.equal((await post(edit)).status,409);
    const updated=f.sql.prepare("SELECT * FROM matters WHERE id='m1'").get();
    for(const k of ["id","matter_code","title","category","status","created_at"])assert.equal(updated[k],original[k]);
    assert.equal(updated.cnr_number,"BRPT010000012026");assert.equal(updated.stage,"Arguments");
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM matter_clients WHERE matter_id='m1'").get().n,1);
    const history=f.sql.prepare("SELECT h.*,a.actor_id,a.action FROM associate_matter_edit_history h JOIN audit_events a ON a.id=h.audit_id").get();
    assert.equal(history.previous_stage,original.stage);assert.equal(history.resulting_stage,"Arguments");assert.equal(history.actor_name,"Synthetic Advocate");assert.equal(history.actor_id,"a1");assert.equal(history.action,"matter.associate-edit");
    const ownerHtml=await (await f.req(path+"&tab=history",{headers:oh})).text();assert.match(ownerHtml,/Associate case edit history/);assert.match(ownerHtml,/Synthetic Advocate/);
    const stale=await form();
    f.sql.exec("UPDATE matters SET status='closed' WHERE id='m1'");
    assert.equal((await post(stale)).status,409);
    const closed=await get();assert.equal(closed.status,200);assert.match(closed.headers.get("content-security-policy"),/form-action 'none'/);assert.doesNotMatch(await closed.text(),/action="\/office\/matters\/associate-edit"/);
    f.sql.exec("UPDATE matters SET status='active' WHERE id='m1'; DELETE FROM matter_assignments WHERE matter_id='m1' AND user_id='a1'");
    assert.equal((await post(stale)).status,409);assert.equal((await get()).status,404);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM audit_events").get().n,1);
  }finally{f.sql.close();}
});


// G.5.7: authenticated negative role matrix. Explicit endpoint inventory
// is intentionally maintained alongside the route dispatcher. Minimal
// same-origin payloads exercise denial before private form parsing.
test("P03D.9 G.5.7 forbidden office POST role matrix (109 probes)",async()=>{
  const ownerOnly=[
    ...["create","edit","archive","restore"].map(a=>"/office/clients/"+a),
    ...["create","edit","add-clients","close","reopen","archive","restore","assign","revoke"].map(a=>"/office/matters/"+a),
    "/office/hearings/workflow/correct",
    ...["create","edit","complete","cancel","approve-draft","publish","withdraw"].map(a=>"/office/hearings/"+a),
    ...["edit-profile","suspend","activate","change-role"].map(a=>"/office/staff/"+a),
    ...["request","cancel","link"].map(a=>"/office/staff/onboarding/"+a),
    "/office/staff/search","/office/matters/pick-clients"
  ];
  const shared=[
    ...["schedule","revise","record-outcome","adjourn","cancel"].map(a=>"/office/hearings/workflow/"+a),
    "/office/hearings/save-draft","/office/clients/search","/office/matters/search"
  ];
  const associateOnly=["/office/matters/associate-edit"];
  const all=[...ownerOnly,...shared,...associateOnly];
  assert.equal(ownerOnly.length,30);
  assert.equal(all.length,39);
  assert.equal(new Set(all).size,39);
  const tables=["users","clients","matters","hearings","matter_assignments",
    "matter_clients","client_memberships","staff_access_identities",
    "staff_onboarding","audit_events","portal_sessions"];
  let probes=0;
  for(const [role,forbidden] of [
    ["accounts",all],["client",all],["associate",ownerOnly],["owner",associateOnly]
  ]){
    const f=fixture();
    try{
      workspaceRecords(f);
      if(role!=="client")f.sql.prepare("UPDATE users SET role=? WHERE id='staff'").run(role);
      const area=role==="client"?"client":"office";
      const login=await f.login(area,role==="client"?"client":"staff");
      const headers={Cookie:login.cookie,"Cf-Access-Jwt-Assertion":"valid",
        Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
      const session=await f.req("/api/"+area+"/session",{headers});
      assert.equal(session.status,200,role+" positive session");
      assert.deepEqual(await session.json(),{status:"authenticated",area,role});
      const snapshot=()=>Object.fromEntries(tables.map(table=>[
        table,f.sql.prepare("SELECT * FROM "+table+" ORDER BY rowid").all()
      ]));
      const before=snapshot();
      for(const path of forbidden){
        const response=await f.req(path,{method:"POST",headers,
          body:new URLSearchParams({probe:"synthetic"})});
        assert.equal(response.status,403,role+" POST "+path);
        assert.deepEqual(snapshot(),before,role+" POST "+path+" changed persisted data");
        probes++;
      }
    }finally{f.sql.close();}
  }
  assert.equal(probes,109);
});


test("P04.1D Owner billing directory, private search, create/revise and archived history",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    const s=await f.login("office","staff"),h={Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
    const base="/office/billing",detail=base+"/profiles/detail?id=c1";
    const get=path=>f.req(path,{headers:h}),post=(path,fields,extra={})=>f.req(path,{method:"POST",headers:{...h,...extra},body:new URLSearchParams(fields)});
    const fields=html=>Object.fromEntries([...html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map(m=>[m[1],m[2]]));
    assert.match(await (await get("/office")).text(),/href="\/office\/billing"/);
    const directory=await get(base);assert.equal(directory.status,200);assert.equal(directory.headers.get("cache-control"),"no-store");assert.match(directory.headers.get("content-security-policy"),/form-action 'self'/);
    assert.match(await directory.text(),/Client billing profiles/);
    const first=await get(detail);assert.equal(first.status,200);const html=await first.text();assert.match(html,/Create billing profile/);
    const create={...fields(html),billing_name:"Synthetic <script>billing</script>",billing_address:"Private address"};
    assert.equal((await post(base+"/profiles/create",create)).status,303);
    assert.equal((await post(base+"/profiles/create",create)).status,409);
    const revised=await get(detail),revisionHtml=await revised.text();
    assert.match(revisionHtml,/Synthetic &lt;script&gt;billing&lt;\/script&gt;/);assert.doesNotMatch(withoutOfficePreference(revisionHtml),/<script/);
    assert.match(revisionHtml,/Billing profile history/);
    const revise={...fields(revisionHtml),billing_name:"Current billing name",billing_address:"New address",reason:"Owner private correction"};
    assert.equal((await post(base+"/profiles/revise",revise)).status,303);
    assert.equal((await post(base+"/profiles/revise",revise)).status,409);
    assert.match(await (await get(detail)).text(),/Owner private correction/);
    const found=await post(base+"/search",{q:"Current billing name",status:"all"});
    assert.equal(found.status,200);assert.equal(found.headers.get("referrer-policy"),"same-origin");
    assert.match(await found.text(),/Current billing name/);
    assert.equal((await get(base+"?q=private")).status,400);
    assert.equal((await get(detail+"&id=c2")).status,400);
    assert.equal((await get(base+"/profiles/detail?id=missing")).status,404);
    assert.equal((await get(base+"/profiles/create")).status,405);
    assert.equal((await post(base+"/search",{q:"",status:"all"},{Origin:"null"})).status,403);
    f.sql.exec("UPDATE clients SET status='archived' WHERE id='c1'");
    const archived=await get(detail);assert.equal(archived.status,200);assert.match(archived.headers.get("content-security-policy"),/form-action 'none'/);
    const archivedHtml=await archived.text();assert.match(archivedHtml,/Current billing name/);assert.doesNotMatch(archivedHtml,/action="\/office\/billing\/profiles\/revise"/);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM billing_profile_versions").get().n,2);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM audit_events").get().n,2);
  }finally{f.sql.close();}
});
test("P04.1D Accounts billing projection excludes legal details, historical reasons and mutation controls",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    const owner=await f.login("office","staff"),oh={Cookie:owner.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
    const base="/office/billing",detail=base+"/profiles/detail?id=c1";
    const fields=html=>Object.fromEntries([...html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map(m=>[m[1],m[2]]));
    const create={...fields(await (await f.req(detail,{headers:oh})).text()),billing_name:"Previous billing secret",billing_address:"Old private address"};
    assert.equal((await f.req(base+"/profiles/create",{method:"POST",headers:oh,body:new URLSearchParams(create)})).status,303);
    const revise={...fields(await (await f.req(detail,{headers:oh})).text()),billing_name:"Current permitted billing",billing_address:"Current address",reason:"Private owner reason"};
    assert.equal((await f.req(base+"/profiles/revise",{method:"POST",headers:oh,body:new URLSearchParams(revise)})).status,303);
    f.sql.exec("DELETE FROM portal_sessions WHERE user_id='staff'; UPDATE users SET role='accounts' WHERE id='staff'");
    const accounts=await f.login("office","staff"),h={...oh,Cookie:accounts.cookie};
    const get=path=>f.req(path,{headers:h});
    assert.match(await (await get("/office")).text(),/href="\/office\/billing"/);
    const list=await get(base);assert.equal(list.status,200);assert.match(await list.text(),/Current permitted billing/);
    const r=await get(detail);assert.equal(r.status,200);assert.match(r.headers.get("content-security-policy"),/form-action 'none'/);
    const body=await r.text();assert.match(body,/Current address/);
    assert.doesNotMatch(body,/Private owner reason|Previous billing secret|Old private address|Billing profile history|PRIVATE INTERNAL NOTE|Unassigned private matter|name="csrf"|action="\/office\/billing\/profiles\//);
    assert.equal((await get(detail+"&page=1")).status,400);
    for(const path of ["/office/clients","/office/matters","/office/hearings","/office/staff"])assert.equal((await get(path)).status,403);
    const found=await f.req(base+"/search",{method:"POST",headers:h,body:new URLSearchParams({q:"Current permitted",status:"all"})});
    assert.equal(found.status,200);assert.match(await found.text(),/Current permitted billing/);
    for(const action of ["create","revise"])assert.equal((await f.req(base+"/profiles/"+action,{method:"POST",headers:h,body:new URLSearchParams(revise)})).status,403);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM audit_events").get().n,2);
  }finally{f.sql.close();}
});
test("P04.1D financial endpoint role isolation and private paginated directory",async()=>{
  const base="/office/billing",detail=base+"/profiles/detail?id=c1";
  for(const role of ["associate","client"]){
    const f=fixture();try{
      if(role==="associate")f.sql.exec("UPDATE users SET role='associate' WHERE id='staff'");
      const s=await f.login(role==="client"?"client":"office",role==="client"?"client":"staff");
      const h={Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
      assert.doesNotMatch(await (await f.req(role==="client"?"/client":"/office",{headers:h})).text(),/href="\/office\/billing"/);
      for(const path of [base,detail])assert.equal((await f.req(path,{headers:h})).status,403);
      for(const path of [base+"/search",base+"/profiles/create",base+"/profiles/revise"])assert.equal((await f.req(path,{method:"POST",headers:h,body:"probe=synthetic"})).status,403);
      assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM billing_profiles").get().n,0);
    }finally{f.sql.close();}
  }
  const f=fixture();try{
    for(let i=0;i<27;i++){const n=String(i).padStart(2,"0");f.sql.prepare("INSERT INTO clients(id,client_code,display_name,client_type) VALUES(?,?,?,'individual')").run("bill-"+n,"BILL-"+n,"Billing page "+n);}
    const s=await f.login("office","staff"),h={Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
    const search=page=>f.req(base+"/search",{method:"POST",headers:h,body:new URLSearchParams({q:"Billing page",status:"all",page:String(page)})});
    const one=await search(1),two=await search(2);assert.equal(one.status,200);assert.equal(two.status,200);
    const first=await one.text(),last=await two.text();assert.match(first,/Page 1 of 2/);assert.match(last,/Page 2 of 2/);assert.match(first,/BILL-00/);assert.doesNotMatch(first,/BILL-26/);assert.match(last,/BILL-26/);assert.doesNotMatch(last,/BILL-00/);
    assert.equal((await f.req(base,{headers:{Cookie:s.cookie}})).status,403);
    assert.equal((await f.req(base,{headers:{...h,"Cf-Access-Jwt-Assertion":"wrong-sub"}})).status,403);
    f.sql.exec("UPDATE portal_sessions SET expires_at=0");
    assert.equal((await f.req(base,{headers:h})).status,303);
    assert.equal((await f.req(base+"/search",{method:"POST",headers:h,body:"q=&status=all"})).status,401);
  }finally{f.sql.close();}
});

test("P04.2D Owner fee workspace: eligible picker, multi-row create/revise/end, history and escaped terms",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    const s=await f.login("office","staff"),h={Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
    const base="/office/billing/fees",get=path=>f.req(path,{headers:h}),post=(path,body)=>f.req(path,{method:"POST",headers:h,body});
    const hidden=html=>Object.fromEntries([...html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map(m=>[m[1],m[2]]));
    const fields=(html)=>hidden(html.match(/<form class="client-edit" method="post"[\s\S]*?<\/form>/)[0]);
    const billing=await get("/office/billing/profiles/detail?id=c1");
    assert.equal((await post("/office/billing/profiles/create",new URLSearchParams({...hidden(await billing.text()),billing_name:"Synthetic bill",billing_address:"Address"}))).status,303);
    const picker=await get(base+"/new?client=c1");assert.equal(picker.status,200);const pick=await picker.text();assert.match(pick,/MAT-1/);assert.doesNotMatch(withoutOfficePreference(pick),/MAT-2|Unassigned private matter|PRIVATE INTERNAL NOTE|<script/);
    assert.equal((await get(base+"/new?client=c1&matter=m2")).status,404);
    assert.equal((await get(base+"/new?client=c1&matter=m1&components=51")).status,400);
    const form=await get(base+"/new?client=c1&matter=m1&components=2&instalments=2");assert.equal(form.status,200);assert.match(form.headers.get("content-security-policy"),/form-action 'self'/);
    const formHtml=await form.text();assert.match(formHtml,/Fee component 2/);assert.match(formHtml,/Instalment 2/);
    const terms=(html,scope,reason)=>{const b=new URLSearchParams({...fields(html),agreed_on:"2024-01-01",effective_start_on:"2024-01-01",effective_end_on:"",scope,agreement_basis:"PRIVATE AGREEMENT BASIS",...(reason?{reason}:{})});for(const [basis,label,amount] of [["fixed","Drafting <script>","100"],["stage","Filing","50"]]){b.append("component_basis",basis);b.append("component_label",label);b.append("component_amount",amount);}for(const [due,amount] of [["2024-01-01","75"],["2024-02-01","75"]]){b.append("instalment_due",due);b.append("instalment_amount",amount);}return b;};
    const created=await post(base+"/create",terms(formHtml,"Old private scope"));assert.equal(created.status,303);
    const url=new URL(created.headers.get("location")),id=url.searchParams.get("id"),detail=url.pathname+url.search;
    assert.equal((await get(base+"?client=c1")).status,200);
    const initial=await get(detail);assert.equal(initial.status,200);const html=await initial.text();assert.match(html,/Drafting &lt;script&gt;/);assert.doesNotMatch(withoutOfficePreference(html),/<script/);assert.match(html,/PRIVATE AGREEMENT BASIS/);assert.match(html,/₹150\.00/);
    assert.ok(html.includes('href="'+detail+'">Current</a>'));
    const initialSnapshot=await get(detail+"&version="+id);
    assert.equal(initialSnapshot.status,200);
    assert.match(initialSnapshot.headers.get("content-security-policy"),/form-action 'none'/);
    const snapshotHtml=await initialSnapshot.text();
    assert.match(snapshotHtml,/Read-only version snapshot|Return to current fee arrangement/);
    assert.doesNotMatch(snapshotHtml,/action="\/office\/billing\/fees\/end"|Open revision form/);
    const editor=await get(base+"/edit?id="+id);assert.equal(editor.status,200);const revision=terms(await editor.text(),"New private scope","PRIVATE REVISION REASON");
    assert.equal((await post(base+"/revise",revision)).status,303);assert.equal((await post(base+"/revise",revision)).status,409);
    assert.match(await (await get(detail+"&version="+id)).text(),/Old private scope/);
    assert.equal((await get(detail+"&version=unrelated")).status,404);
    assert.equal((await get(base+"/edit?id="+id+"&components=1")).status,400);
    f.sql.exec("UPDATE matters SET status='closed' WHERE id='m1'");
    assert.equal((await get(base+"/edit?id="+id)).status,404);
    const endedForm=fields(await (await get(detail)).text());
    assert.equal((await post(base+"/end",new URLSearchParams({...endedForm,effective_end_on:"2024-03-01",reason:"End agreed terms"}))).status,303);
    const ended=await get(detail);assert.equal(ended.status,200);assert.match(ended.headers.get("content-security-policy"),/form-action 'none'/);
    assert.doesNotMatch(await ended.text(),/action="\/office\/billing\/fees\/end"/);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM fee_arrangement_versions").get().n,3);
    assert.deepEqual(f.sql.prepare("PRAGMA foreign_key_check").all(),[]);
  }finally{f.sql.close();}
});
test("P04.2D Accounts current projection only; fee routes deny unauthorized roles and stale sessions",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    const owner=await f.login("office","staff"),h={Cookie:owner.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"},base="/office/billing/fees";
    const initial=await f.req("/office/billing/profiles/detail?id=c1",{headers:h});
    const form=html=>Object.fromEntries([...html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map(m=>[m[1],m[2]]));
    const post=(path,body,headers=h)=>f.req(path,{method:"POST",headers,body});
    assert.equal((await post("/office/billing/profiles/create",new URLSearchParams({...form(await initial.text()),billing_name:"Permitted billing",billing_address:"Address"}))).status,303);
    const editor=await f.req(base+"/new?client=c1&matter=m1",{headers:h});
    const values=form((await editor.text()).match(/<form class="client-edit" method="post"[\s\S]*?<\/form>/)[0]);
    const body=new URLSearchParams({...values,agreed_on:"2024-01-01",effective_start_on:"2024-01-01",effective_end_on:"",scope:"PRIVATE SCOPE",agreement_basis:"PRIVATE EVIDENCE",component_basis:"fixed",component_label:"Permitted financial component",component_amount:"50"});
    const result=await post(base+"/create",body);assert.equal(result.status,303);
    const u=new URL(result.headers.get("location")),detail=u.pathname+u.search,id=u.searchParams.get("id");
    f.sql.exec("DELETE FROM portal_sessions WHERE user_id='staff'; UPDATE users SET role='accounts' WHERE id='staff'");
    const accounts=await f.login("office","staff"),ah={...h,Cookie:accounts.cookie};
    const read=await f.req(detail,{headers:ah});assert.equal(read.status,200);assert.match(read.headers.get("content-security-policy"),/form-action 'none'/);
    const text=await read.text();assert.match(text,/Permitted financial component/);assert.match(text,/MAT-1/);assert.doesNotMatch(text,/PRIVATE SCOPE|PRIVATE EVIDENCE|Fee arrangement history|name="csrf"|Assigned &lt;script|PRIVATE INTERNAL NOTE/);
    assert.equal((await f.req(detail+"&version="+id,{headers:ah})).status,400);
    for(const path of [base+"/new?client=c1",base+"/edit?id="+id])assert.equal((await f.req(path,{headers:ah})).status,403);
    for(const a of ["create","revise","end"])assert.equal((await post(base+"/"+a,body,ah)).status,403);
    assert.equal((await f.req(base,{headers:{Cookie:accounts.cookie}})).status,403);
    f.sql.exec("UPDATE portal_sessions SET expires_at=0");
    assert.equal((await f.req(detail,{headers:ah})).status,303);
    for(const role of ["associate","client"]){
      if(role==="associate")f.sql.exec("UPDATE users SET role='associate' WHERE id='staff'");
      const session=await f.login(role==="client"?"client":"office",role==="client"?"client":"staff"),rh={...h,Cookie:session.cookie};
      for(const path of [base,detail,base+"/new?client=c1",base+"/edit?id="+id])assert.equal((await f.req(path,{headers:rh})).status,403);
      for(const a of ["create","revise","end"])assert.equal((await post(base+"/"+a,body,rh)).status,403);
    }
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM fee_arrangement_versions").get().n,1);
  }finally{f.sql.close();}
});

test("P04.2E.3 Accounts quotation draft and Owner approval, replacement and withdrawal via authenticated workspace",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    const base="/office/billing/quotations";
    const login=async(role)=>{f.sql.exec("DELETE FROM portal_sessions WHERE user_id='staff'; UPDATE users SET role='"+role+"' WHERE id='staff'");const s=await f.login("office","staff");return {Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};};
    let h=await login("owner");
    const get=path=>f.req(path,{headers:h}),post=(path,body)=>f.req(path,{method:"POST",headers:h,body});
    const hidden=html=>Object.fromEntries([...html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/g)].map(m=>[m[1],m[2]]));
    const form=(html,action)=>{const s=html.split('action="'+action+'">')[1];assert.ok(s,action+" form missing");return hidden(s.split("</form>")[0]);};
    const profile=await get("/office/billing/profiles/detail?id=c1");
    assert.equal((await post("/office/billing/profiles/create",new URLSearchParams({...hidden(await profile.text()),billing_name:"Synthetic quotation client",billing_address:"Address"}))).status,303);
    h=await login("accounts");
    assert.match(await (await get("/office/billing/profiles/detail?id=c1")).text(),/Prepare quotation/);
    const picker=await get(base+"/new?client=c1");assert.equal(picker.status,200);const pick=await picker.text();assert.match(pick,/MAT-1/);assert.doesNotMatch(pick,/Assigned &lt;script|MAT-2|Unassigned private matter|PRIVATE INTERNAL NOTE/);
    assert.equal((await get(base+"/new?client=c1&matter=m2")).status,404);
    const editor=await get(base+"/new?client=c1&matter=m1&components=2&instalments=2");assert.equal(editor.status,200);assert.equal(editor.headers.get("cache-control"),"no-store");assert.match(editor.headers.get("content-security-policy"),/form-action 'self'/);
    const terms=(html,action,scope,reason)=>{const b=new URLSearchParams({...form(html,base+"/"+action),proposed_on:"2024-01-01",valid_until:"",scope,payment_terms:"Terms <script>",...(reason?{reason}:{})});for(const [basis,label,amount] of [["fixed","Drafting","100"],["stage","Filing","50"]]){b.append("component_basis",basis);b.append("component_label",label);b.append("component_amount",amount);}for(const [due,amount] of [["2024-01-01","75"],["2024-02-01","75"]]){b.append("instalment_due",due);b.append("instalment_amount",amount);}return b;};
    const created=await post(base+"/create",terms(await editor.text(),"create","Original proposal"));assert.equal(created.status,303);
    const u=new URL(created.headers.get("location")),id=u.searchParams.get("id"),detail=u.pathname+u.search;
    const draft=await get(detail);assert.equal(draft.status,200);assert.match(draft.headers.get("content-security-policy"),/form-action 'none'/);
    const draftHtml=await draft.text();assert.match(draftHtml,/Current draft/);assert.match(draftHtml,/Terms &lt;script&gt;/);assert.doesNotMatch(withoutOfficePreference(draftHtml),/<script|Quotation history|name="csrf"|PRIVATE INTERNAL NOTE/);
    assert.equal((await post(base+"/approve","probe=x")).status,403);
    h=await login("owner");
    const approval=new URLSearchParams(form(await (await get(detail)).text(),base+"/approve"));
    assert.equal((await post(base+"/approve",approval)).status,303);assert.equal((await post(base+"/approve",approval)).status,409);
    const approved=f.sql.prepare("SELECT approved_version_id FROM fee_quotation_current WHERE quotation_id=?").get(id).approved_version_id;
    const currentApproved=await (await get(detail)).text();
    assert.match(currentApproved,/Current approved quotation/);
    assert.ok(currentApproved.includes('href="'+detail+'">Current</a>'));
    const approvedSnapshot=await get(detail+"&version="+approved);
    assert.equal(approvedSnapshot.status,200);
    assert.match(approvedSnapshot.headers.get("content-security-policy"),/form-action 'none'/);
    const approvedSnapshotHtml=await approvedSnapshot.text();
    assert.match(approvedSnapshotHtml,/Read-only version snapshot/);
    assert.match(approvedSnapshotHtml,/Return to current quotation/);
    assert.doesNotMatch(approvedSnapshotHtml,/action="\/office\/billing\/quotations\/(reopen|withdraw|approve)"|Open draft editor/);
    const reopen=form(await (await get(detail)).text(),base+"/reopen");
    assert.equal((await post(base+"/reopen",new URLSearchParams({...reopen,reason:"PRIVATE REOPEN REASON"}))).status,303);
    h=await login("accounts");
    const replacement=await get(base+"/edit?id="+id);assert.equal(replacement.status,200);
    const editHtml=await replacement.text();assert.doesNotMatch(editHtml,/PRIVATE REOPEN REASON/);
    const revision=terms(editHtml,"revise","Replacement proposal","PRIVATE REVISION REASON");
    assert.equal((await post(base+"/revise",revision)).status,303);
    const pending=await (await get(detail)).text();
    assert.match(pending,/Retained approved quotation/);assert.match(pending,/Original proposal/);assert.match(pending,/Replacement proposal/);
    assert.doesNotMatch(pending,/PRIVATE REOPEN REASON|PRIVATE REVISION REASON|Quotation history|name="csrf"/);
    assert.equal((await get(detail+"&version="+approved)).status,400);
    assert.equal((await get(base+"/edit?id="+id+"&components=1&instalments=0")).status,200);
    h=await login("owner");
    assert.match(await (await get(detail+"&version="+approved)).text(),/Original proposal/);
    assert.equal((await get(detail+"&version=unrelated")).status,404);
    const approve2=form(await (await get(detail)).text(),base+"/approve");
    assert.equal((await post(base+"/approve",new URLSearchParams(approve2))).status,303);
    assert.notEqual(f.sql.prepare("SELECT approved_version_id FROM fee_quotation_current WHERE quotation_id=?").get(id).approved_version_id,approved);
    f.sql.exec("UPDATE matters SET status='closed' WHERE id='m1'");
    const wd=form(await (await get(detail)).text(),base+"/withdraw");
    assert.equal((await post(base+"/withdraw",new URLSearchParams({...wd,reason:"Withdraw proposal"}))).status,303);
    assert.equal((await get(base+"/edit?id="+id)).status,404);
    const withdrawn=await get(detail);assert.match(withdrawn.headers.get("content-security-policy"),/form-action 'none'/);assert.match(await withdrawn.text(),/Withdrawn quotation/);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM fee_quotation_versions").get().n,6);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM fee_arrangements").get().n,0);
    assert.deepEqual(f.sql.prepare("PRAGMA foreign_key_check").all(),[]);
  }finally{f.sql.close();}
});
test("P04.2E.3 quotation routes enforce staff scope, session and strict request boundaries",async()=>{
  const base="/office/billing/quotations";
  for(const role of ["associate","client"]){
    const f=fixture();try{
      if(role==="associate")f.sql.exec("UPDATE users SET role='associate' WHERE id='staff'");
      const s=await f.login(role==="client"?"client":"office",role==="client"?"client":"staff"),h={Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
      for(const path of [base,base+"/detail?id=missing",base+"/new?client=c1",base+"/edit?id=missing"])assert.equal((await f.req(path,{headers:h})).status,403);
      for(const a of ["create","revise","reopen","approve","withdraw"])assert.equal((await f.req(base+"/"+a,{method:"POST",headers:h,body:"probe=x"})).status,403);
      assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM fee_quotations").get().n,0);
    }finally{f.sql.close();}
  }
  const f=fixture();try{
    f.sql.exec("UPDATE users SET role='accounts' WHERE id='staff'");
    const s=await f.login("office","staff"),h={Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
    for(const a of ["reopen","approve","withdraw"])assert.equal((await f.req(base+"/"+a,{method:"POST",headers:h,body:"probe=x"})).status,403);
    assert.equal((await f.req(base,{headers:h})).status,200);
    assert.equal((await f.req(base+"?status=draft&status=approved",{headers:h})).status,400);
    assert.equal((await f.req(base+"/new?client=c1",{headers:h})).status,404);
    assert.equal((await f.req(base+"/create",{headers:h})).status,405);
    assert.equal((await f.req(base,{headers:{Cookie:s.cookie}})).status,403);
    assert.equal((await f.req(base,{headers:{...h,"Cf-Access-Jwt-Assertion":"wrong-sub"}})).status,403);
    assert.equal((await f.req(base+"/create",{method:"POST",headers:{...h,Origin:"null"},body:"probe=x"})).status,403);
    f.sql.exec("UPDATE portal_sessions SET expires_at=0");
    assert.equal((await f.req(base,{headers:h})).status,303);
    assert.equal((await f.req(base+"/create",{method:"POST",headers:h,body:"probe=x"})).status,401);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM fee_quotations").get().n,0);
  }finally{f.sql.close();}
});

test("UI-01 office navigation follows route permissions and highlights the current section",async()=>{
  for(const role of ["owner","accounts","associate","client"]){
    const f=fixture();try{
      workspaceRecords(f);
      if(role!=="client")f.sql.prepare("UPDATE users SET role=? WHERE id='staff'").run(role);
      const session=await f.login(role==="client"?"client":"office",role==="client"?"client":"staff");
      const h={Cookie:session.cookie,"Cf-Access-Jwt-Assertion":"valid"};
      if(role==="client"){
        const r=await f.req("/client",{headers:h});assert.equal(r.status,200);
        assert.doesNotMatch(await r.text(),/id="sidebar-collapsed"|href="\/office\/billing/);
        continue;
      }
      const r=await f.req("/office",{headers:h});assert.equal(r.status,200);
      const html=await r.text(),nav=html.match(/<aside class="sidebar">[\s\S]*?<\/aside>/)?.[0];
      assert.ok(nav);assert.match(nav,/<input type="checkbox" id="sidebar-collapsed" class="sidebar-control" aria-label="Collapse sidebar">/);
      assert.match(nav,/<label class="sidebar-toggle" for="sidebar-collapsed" title="Toggle sidebar"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">/);
      assert.doesNotMatch(nav,/nav-group-overview|aria-label="Show Overview navigation"/);
      assert.match(nav,/<nav class="nav dashboard-nav" aria-label="Dashboard"><a href="\/office" aria-current="page"/);
      assert.match(nav,/<input type="checkbox" id="mobile-menu-open" class="sidebar-control" aria-label="Navigation menu" aria-controls="office-navigation" autocomplete="off">/);
      assert.match(nav,/<label class="mobile-menu-toggle" for="mobile-menu-open" title="Open navigation"><svg[^>]*>[\s\S]*?<\/svg><\/label>/);
      assert.match(nav,/<label class="mobile-backdrop" for="mobile-menu-open" aria-hidden="true"><\/label>/);
      assert.match(nav,/<label class="mobile-drawer-close" for="mobile-menu-open" title="Close navigation"><svg[^>]*>[\s\S]*?<\/svg><\/label>/);
      assert.match(html,/#mobile-menu-open:checked~\.sidebar-content\{transform:translateX\(0\);visibility:visible/);
      assert.match(html,/transform:translateX\(-100%\);visibility:hidden/);
      assert.match(html,/prefers-reduced-motion:reduce/);
      assert.match(html,/\.sidebar-content\{position:fixed;[^}]*display:grid;grid-template-rows:auto minmax\(0,1fr\) auto;/);
      assert.match(html,/\.sidebar-scroll\{min-height:0;overflow-y:auto;overscroll-behavior:contain/);
      assert.match(html,/\.sidebar-account\{align-self:end;background:var\(--side\)/);
      assert.match(html,/#mobile-menu-open:checked:focus-visible~\.sidebar-content \.mobile-drawer-close/);
      assert.match(html,/\.table-wrap table:has\(th:nth-child\(5\)\)\{min-width:640px\}/);
      assert.match(nav,/<a href="\/office" aria-current="page" title="Dashboard"><svg/);
      assert.match(html,/#sidebar-collapsed:checked~\.sidebar-content \.nav a>span/);
      assert.equal((html.match(/href="\/logout"/g)||[]).length,1);
      assert.equal((nav.match(/class="account-role"/g)||[]).length,1);
      assert.doesNotMatch(html.match(/<header class="topbar">[\s\S]*?<\/header>/)[0],/Sign out|Owner|Associate|Accounts/);
      assert.match(nav,/<div class="sidebar-scroll">/);
      assert.match(nav,/<div class="sidebar-account">/);
      assert.ok(nav.indexOf('class="sidebar-scroll"')<nav.indexOf('class="sidebar-account"'));
      assert.doesNotMatch(nav,/<script|\son(?:click|keydown|toggle)=/i);
      assert.match(nav,/href="\/office" aria-current="page"/);
      assert.equal((nav.match(/aria-current="page"/g)||[]).length,1);
      for(const route of ["/office/clients","/office/matters","/office/hearings","/office/staff","/office/billing","/office/billing/fees","/office/billing/quotations"]){
        const permitted=role==="owner"||(role==="accounts"&&route.startsWith("/office/billing"))||(role==="associate"&&["/office/clients","/office/matters","/office/hearings"].includes(route));
        assert.equal(nav.includes('href="'+route+'"'),permitted,role+" "+route);
        if(!permitted)assert.equal((await f.req(route,{headers:h})).status,403);
      }
      assert.ok(nav.includes('href="/office/account"'));assert.ok(nav.includes('href="/logout"'));
      assert.doesNotMatch(withoutOfficePreference(html),/<script|P03D staff management/);
      if(role!=="associate"){
        const fee=await f.req("/office/billing/fees",{headers:h});assert.equal(fee.status,200);
        assert.match(await fee.text(),/href="\/office\/billing\/fees" aria-current="page"/);
        const quote=await f.req("/office/billing/quotations",{headers:h});assert.equal(quote.status,200);
        assert.match(await quote.text(),/href="\/office\/billing\/quotations" aria-current="page"/);
      }
    }finally{f.sql.close();}
  }
});

test("UI-01 sidebar preference survives navigation and storage failures without reading identity",()=>{
  const storage=new Map(),key="ak-office-sidebar-collapsed-v1";
  const mount=(blocked=false)=>{
    const control={checked:false,addEventListener(name,fn){assert.equal(name,"change");this.change=fn;}};
    const win={addEventListener(name,fn){assert.equal(name,"pageshow");this.restore=fn;}};
    const localStorage={getItem(k){assert.equal(k,key);if(blocked)throw Error("blocked");return storage.get(k)??null},setItem(k,v){assert.equal(k,key);assert.ok(v==="0"||v==="1");if(blocked)throw Error("blocked");storage.set(k,v)}};
    runInNewContext(expectedSidebarScript,{document:{getElementById(id){return id==="sidebar-collapsed"?control:null;},querySelector(){return null;}},window:win,localStorage});
    return {control,win};
  };
  const first=mount();assert.equal(first.control.checked,false);first.control.checked=true;first.control.change();
  const next=mount();assert.equal(next.control.checked,true);next.control.checked=false;next.control.change();
  first.win.restore();assert.equal(first.control.checked,false);
  storage.set(key,"unexpected");assert.equal(mount().control.checked,false);
  const blocked=mount(true);assert.equal(blocked.control.checked,false);blocked.control.checked=true;assert.doesNotThrow(()=>blocked.control.change());assert.equal(blocked.control.checked,true);
});

test("UI-01 mobile drawer resets, isolates background and restores keyboard focus",()=>{
  const events=(fields={})=>({...fields,listeners:{},addEventListener(name,fn){this.listeners[name]=fn;}});
  const desktop=events({checked:false});
  const attrs=new Map(),drawer={inert:false},workspace={inert:false},skip={inert:false};
  let active=null;
  const node=()=>events({checked:false,getClientRects(){return [1]},focus(){active=this}});
  const toggle=node(),last=node(),hidden={getClientRects(){return []}};
  const sidebar=events({setAttribute(k,v){attrs.set(k,v)},removeAttribute(k){attrs.delete(k)},querySelectorAll(){return [hidden,toggle,last]}});
  const media=events({matches:true});
  const win=events({matchMedia(query){assert.equal(query,"(max-width:600px)");return media;}});
  const document={getElementById(id){return {"sidebar-collapsed":desktop,"mobile-menu-open":toggle,"office-navigation":drawer}[id]??null;},querySelector(s){return {".sidebar":sidebar,".workspace":workspace,".skip":skip}[s]??null;},get activeElement(){return active;}};
  const storage=new Map();
  runInNewContext(expectedSidebarScript,{document,window:win,localStorage:{getItem(k){assert.equal(k,"ak-office-sidebar-collapsed-v1");return storage.get(k)??null;},setItem(k,v){assert.equal(k,"ak-office-sidebar-collapsed-v1");storage.set(k,v)}}});
  const key=(key,shiftKey=false)=>{let prevented=false;sidebar.listeners.keydown({key,shiftKey,preventDefault(){prevented=true}});return prevented;};
  const open=()=>{toggle.checked=true;toggle.listeners.change();assert.equal(workspace.inert,true);assert.equal(skip.inert,true);assert.equal(drawer.inert,false);assert.equal(attrs.get("role"),"dialog");assert.equal(attrs.get("aria-modal"),"true");assert.equal(active,toggle);};
  const closed=()=>{assert.equal(toggle.checked,false);assert.equal(workspace.inert,false);assert.equal(skip.inert,false);assert.equal(drawer.inert,media.matches);assert.equal(attrs.has("aria-modal"),false);};
  closed();open();assert.ok(key("Tab",true));assert.equal(active,last);assert.ok(key("Tab"));assert.equal(active,toggle);last.focus();assert.ok(key("Escape"));closed();assert.equal(active,toggle);
  open();toggle.checked=false;toggle.listeners.change();closed();assert.equal(active,toggle);
  open();media.matches=false;media.listeners.change();closed();
  media.matches=true;media.listeners.change();closed();open();win.listeners.pageshow();closed();
  assert.equal(storage.size,0);
});

test("UI-02B.2A client Matters tab scopes lifecycle filters and pages to the selected client",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    const insert=f.sql.prepare("INSERT INTO matters(id,matter_code,title,status) VALUES(?,?,?,?)");
    const link=f.sql.prepare("INSERT INTO matter_clients(matter_id,client_id) VALUES(?,?)");
    for(let i=0;i<26;i++){insert.run("related-"+i,"REL-"+i,"Related "+String(i).padStart(2,"0"),i===25?"archived":"closed");link.run("related-"+i,"c1");}
    const s=await f.login("office","staff"),opts={headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"}};
    const path="/office/clients/detail?id=c1&tab=matters";
    const r=await f.req(path,opts);assert.equal(r.status,200);assert.match(r.headers.get("content-security-policy"),/form-action 'none'/);
    const body=await r.text();assert.match(body,/27 matters/);assert.match(body,/MAT-1/);assert.match(body,/Page 1 of 2/);assert.match(body,/aria-current="page">Matters/);
    assert.doesNotMatch(body,/MAT-2|Unassigned private matter|PRIVATE INTERNAL NOTE|name="csrf"/);
    const next=await (await f.req(path+"&matter_page=2",opts)).text();assert.match(next,/Page 2 of 2/);assert.match(next,/REL-25/);
    const active=await (await f.req(path+"&matter_status=active",opts)).text();assert.match(active,/1 matter/);assert.match(active,/MAT-1/);assert.doesNotMatch(active,/REL-\d|MAT-2/);
    const archive=await (await f.req(path+"&matter_status=archived",opts)).text();assert.match(archive,/REL-25/);assert.doesNotMatch(archive,/MAT-1|MAT-2/);
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM audit_events").get().n,0);
  }finally{f.sql.close();}
});

test("UI-02B.2B owner matter detail tabs isolate forms, histories and legacy pagination",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    const s=await f.login("office","staff"),opts={headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"}};
    const path="/office/matters/detail?id=m1";
    const get=async(suffix,forms=false)=>{const r=await f.req(path+suffix,opts);assert.equal(r.status,200);assert.match(r.headers.get("content-security-policy"),forms?/form-action 'self'/:/form-action 'none'/);return r.text();};
    const overview=await get("");assert.match(overview,/<h1>Assigned &lt;script&gt;alert\(1\)&lt;\/script&gt;<\/h1>/);assert.match(overview,/Assigned hearing/);assert.match(overview,/aria-current="page">Overview/);assert.doesNotMatch(overview,/<form |PRIVATE INTERNAL NOTE|OTHER PRIVATE NOTE|Unassigned hearing/);
    const clients=await get("&tab=clients",true);assert.match(clients,/aria-current="page">Clients/);assert.match(clients,/action="\/office\/matters\/add-clients"/);assert.doesNotMatch(clients,/action="\/office\/matters\/(edit|close|assign|revoke)"/);
    const legacy=await get("&client_page=1",true);assert.match(legacy,/aria-current="page">Clients/);
    const hearings=await get("&tab=hearings");assert.match(hearings,/Assigned hearing/);assert.match(hearings,/View hearing schedule and history/);assert.doesNotMatch(hearings,/<form |PRIVATE INTERNAL NOTE|Unassigned hearing/);
    const assignments=await get("&tab=assignments",true);assert.match(assignments,/Assigned staff/);assert.match(assignments,/action="\/office\/matters\/revoke"/);assert.doesNotMatch(assignments,/Assignment history|Associate case edit history|action="\/office\/matters\/close"/);
    const history=await get("&tab=history");assert.match(history,/Assignment history/);assert.match(history,/Associate case edit history/);assert.doesNotMatch(history,/<form |name="csrf"/);
    const manage=await get("&tab=manage",true);matterFields(manage,"edit");matterFields(manage,"close");assert.doesNotMatch(manage,/action="\/office\/matters\/(add-clients|assign|revoke)"/);
    for(const q of ["&tab=unknown","&tab=","&tab=history&tab=manage","&tab=overview&client_page=1","&tab=history&assigned_page=1","&tab=clients&client_page=0","&tab=clients&client_page=1&client_page=2","&tab=manage&extra=x"])assert.equal((await f.req(path+q,opts)).status,400,q);
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM audit_events").get().n,0);
  }finally{f.sql.close();}
});

test("UI-02B.2B associate detail tabs preserve scope, hide owner sections and close delegated forms",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    f.sql.exec("UPDATE users SET role='associate' WHERE id='staff'");
    const s=await f.login("office","staff"),opts={headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"}};
    const path="/office/matters/detail?id=m1";
    for(const tab of ["overview","clients","hearings","manage"]){
      const r=await f.req(path+"&tab="+tab,opts);assert.equal(r.status,200);
      const html=await r.text();assert.match(html,new RegExp('aria-current="page">'+tab[0].toUpperCase()+tab.slice(1)));
      assert.doesNotMatch(html,/tab=assignments|tab=history|PRIVATE INTERNAL NOTE|OTHER PRIVATE NOTE|Unassigned hearing|Other client|\/office\/clients\/detail/);
      assert.match(r.headers.get("content-security-policy"),tab==="manage"?/form-action 'self'/:/form-action 'none'/);
      if(tab==="manage")matterFields(html,"associate-edit");else assert.doesNotMatch(html,/<form /);
      assert.equal((await f.req("/office/matters/detail?id=m2&tab="+tab,opts)).status,404);
    }
    for(const q of ["&tab=assignments","&tab=history","&history_page=1","&tab=manage&client_page=1"])assert.equal((await f.req(path+q,opts)).status,400);
    f.sql.exec("UPDATE matters SET status='closed' WHERE id='m1'");
    const closed=await f.req(path+"&tab=manage",opts);assert.equal(closed.status,200);assert.match(closed.headers.get("content-security-policy"),/form-action 'none'/);assert.doesNotMatch(await closed.text(),/<form /);
    f.sql.exec("DELETE FROM matter_assignments WHERE matter_id='m1' AND user_id='staff'");
    for(const tab of ["overview","clients","hearings","manage"])assert.equal((await f.req(path+"&tab="+tab,opts)).status,404);
  }finally{f.sql.close();}
});

test("UI-02B.2B client overview counts only associated matters and eligible scheduled hearings",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    f.sql.exec("INSERT INTO matters(id,matter_code,title,status) VALUES('m3','MAT-3','Closed related','closed'),('m4','MAT-4','Archived related','archived'); INSERT INTO matter_clients VALUES('m3','c1'),('m4','c1')");
    const insert=f.sql.prepare("INSERT INTO hearings(id,matter_id,hearing_date,purpose,internal_notes,status) VALUES(?,?,?,?,?,?)");
    insert.run("old","m1","2000-01-01","Overdue excluded","PRIVATE OLD","scheduled");
    insert.run("completed","m1","2099-01-01","Completed excluded","PRIVATE COMPLETED","completed");
    insert.run("closed","m3","2099-01-01","Closed excluded","PRIVATE CLOSED","scheduled");
    insert.run("archived","m4","2099-01-01","Archived excluded","PRIVATE ARCHIVED","scheduled");
    insert.run("future","m1","2099-01-02","Future & scoped","PRIVATE FUTURE","scheduled");
    const s=await f.login("office","staff"),opts={headers:{Cookie:s.cookie,"Cf-Access-Jwt-Assertion":"valid"}};
    const r=await f.req("/office/clients/detail?id=c1",opts);assert.equal(r.status,200);assert.match(r.headers.get("content-security-policy"),/form-action 'none'/);
    const html=await r.text();
    for(const [label,n] of [["Total matters",3],["Active matters",1],["Closed matters",1],["Archived matters",1],["Upcoming hearings",2]])assert.ok(html.includes(label+'</span><strong class="summary-value">'+n+'</strong>'),label);
    assert.match(html,/Assigned hearing/);assert.match(html,/Future &amp; scoped/);assert.match(html,/matter_status=active/);
    assert.doesNotMatch(html,/Unassigned hearing|Unassigned private matter|Overdue excluded|Completed excluded|Closed excluded|Archived excluded|PRIVATE INTERNAL NOTE|PRIVATE FUTURE|name="csrf"/);
    assert.equal(f.sql.prepare("SELECT COUNT(*) AS n FROM audit_events").get().n,0);
  }finally{f.sql.close();}
});


test("UI-02B.3A hearing directory counts, dates, grouping and filters remain within authorized scope",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    const today=new Date(Date.now()+330*60000).toISOString().slice(0,10);
    const offset=n=>{const d=new Date(today+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
    f.sql.exec("UPDATE hearings SET hearing_time='14:00',courtroom='Court <A>',bench='Single & bench' WHERE id='h1'");
    f.sql.exec("INSERT INTO matters(id,matter_code,title,status) VALUES('closed-h','MAT-CH','Closed hearing matter','closed'),('archived-h','MAT-AH','Archived hearing matter','archived'); INSERT INTO matter_assignments VALUES('closed-h','staff'),('archived-h','staff')");
    const insert=f.sql.prepare("INSERT INTO hearings(id,matter_id,hearing_date,hearing_time,purpose,internal_notes,status) VALUES(?,?,?,?,?,?,?)");
    for(const [id,m,date,time,purpose,status] of [["early","m1",today,"09:00","Morning listing","scheduled"],["late","m1",today,null,"Time unrecorded","scheduled"],["overdue","m1",offset(-1),null,"Past scheduled listing","scheduled"],["six","m1",offset(6),"11:30","Six-day listing","scheduled"],["seven","m1",offset(7),"11:30","Seven-day listing","scheduled"],["done","m1",today,"12:00","Completed listing","completed"],["cancel","m1",today,"12:00","Cancelled listing","cancelled"],["closed","closed-h",today,null,"Closed listing","scheduled"],["archived","archived-h",today,null,"Archived listing","scheduled"]])insert.run(id,m,date,time,purpose,"PRIVATE DIRECTORY NOTE",status);
    const login=await f.login("office","staff"),opts={headers:{Cookie:login.cookie,"Cf-Access-Jwt-Assertion":"valid"}};
    const get=async(path)=>{const r=await f.req(path,opts);assert.equal(r.status,200,path);assert.match(r.headers.get("content-security-policy"),/form-action 'self'/);assert.equal(r.headers.get("referrer-policy"),"no-referrer");return r.text();};
    const base="/office/hearings", scoped=base+"?matter_id=m1";
    const summary=(html,label,n)=>assert.ok(html.includes(label+'</span><strong class="summary-value">'+n+'</strong>'),label+" "+n);
    const global=await get(base);
    summary(global,"Today",4);summary(global,"Next 7 days",5);summary(global,"Overdue",1);summary(global,"Upcoming",6);
    const current=await get(scoped+"&status=today");
    summary(current,"Today",3);summary(current,"Next 7 days",4);summary(current,"Overdue",1);summary(current,"Upcoming",5);
    assert.match(current,/<form class="client-filter hearing-filters" method="get" action="\/office\/hearings"/);assert.match(current,/<input type="hidden" name="matter_id" value="m1">/);assert.match(current,/<option value="today" selected>Today/);assert.doesNotMatch(current,/<nav class="record-tabs hearing-filters"|name="page"/);assert.match(current,/3 hearings/);assert.match(current,/9:00 AM IST/);assert.match(current,/2:00 PM IST/);
    assert.ok(current.indexOf("Morning listing")<current.indexOf("Assigned hearing"));assert.ok(current.indexOf("Assigned hearing")<current.indexOf("Time unrecorded"));
    assert.match(current,/Court &lt;A&gt;/);assert.match(current,/Single &amp; bench/);
    assert.equal(current.match(/href="\/office\/hearings\/detail\?id=h1"/g)?.length,2);
    assert.doesNotMatch(current,/Unassigned hearing|Past scheduled listing|Six-day listing|Seven-day listing|Completed listing|Cancelled listing|Closed listing|Archived listing|PRIVATE DIRECTORY NOTE|PRIVATE INTERNAL NOTE|name="csrf"/);
    assert.match(await get(scoped+"&status=week"),/Six-day listing/);assert.doesNotMatch(await get(scoped+"&status=week"),/Seven-day listing/);
    assert.match(await get(scoped+"&status=upcoming"),/Seven-day listing/);
    assert.match(await get(scoped+"&status=overdue"),/Past scheduled listing/);
    assert.match(await get(scoped+"&status=completed"),/Completed listing/);
    assert.match(await get(scoped+"&status=cancelled"),/Cancelled listing/);
    assert.match(await get(base+"?status=all"),/Archived listing/);
    for(let i=0;i<26;i++)insert.run("page-"+i,"m1",offset(8+i),null,"Page listing "+i,"PRIVATE DIRECTORY NOTE","scheduled");
    const page=await get(scoped+"&status=upcoming&page=2");assert.match(page,/Page 2 of 2/);assert.match(page,/matter_id=m1&amp;status=upcoming/);
    f.sql.exec("UPDATE users SET role='associate' WHERE id='staff'");
    const associate=await f.login("office","staff"),ao={headers:{Cookie:associate.cookie,"Cf-Access-Jwt-Assertion":"valid"}};
    const ar=await f.req(base+"?status=all",ao);assert.equal(ar.status,200);const ah=await ar.text();
    summary(ah,"Today",3);summary(ah,"Next 7 days",4);summary(ah,"Overdue",1);summary(ah,"Upcoming",31);
    assert.doesNotMatch(ah,/Unassigned hearing|Unassigned private matter|Archived listing|PRIVATE DIRECTORY NOTE/);
    assert.equal((await f.req(base+"?matter_id=m2&status=today",ao)).status,404);
    const closed=await f.req(base+"?matter_id=closed-h&status=all",ao);assert.equal(closed.status,200);const ch=await closed.text();summary(ch,"Today",0);assert.match(ch,/Closed listing/);
    assert.equal((await f.req(base+"?matter_id=archived-h&status=all",ao)).status,404);
    assert.equal((await f.req(base+"?status=today&status=week",ao)).status,400);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM audit_events").get().n,0);
  }finally{f.sql.close();}
});


test("UI-02B.3B authenticated workflow activation, stale forms, Access, origin, replay and downgrade maintenance",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    const login=await f.login("office","staff"),h={Cookie:login.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
    const get=(path,extra={})=>f.req(path,{headers:{...h,...extra}});
    const post=(action,body,extra={})=>f.req("/office/hearings/workflow/"+action,{method:"POST",headers:{...h,...extra},body:new URLSearchParams(body)});
    const detail="/office/hearings/detail?id=h1";
    const stale=hearingFields(await (await get(detail)).text(),"workflow/record-outcome");
    assert.equal((await post("update",{})).status,403);
    f.env.PORTAL_HEARING_WORKFLOW_V2="true";
    assert.equal((await post("record-outcome",{...stale,shared_notes:"",outcome:"stale"})).status,409);
    assert.equal((await get("/office/hearings/workflow/update")).status,405);
    const page=await get(detail+"&tab=proceedings&next=date_awaited");assert.equal(page.status,200);
    const body={...hearingFields(await page.text(),"workflow/update"),outcome:"Verified arguments",shared_notes:"Shared",internal_notes:"Private",next_note:""};
    for(const extra of [{Origin:"https://evil.example"},{"Cf-Access-Jwt-Assertion":"wrong-sub"},{"Cf-Access-Jwt-Assertion":"wrong-email"},{"Cf-Access-Jwt-Assertion":""}])assert.equal((await post("update",body,extra)).status,403);
    assert.equal((await post("update",{...body,csrf:"invalid"})).status,403);
    const result=await post("update",body);assert.equal(result.status,303);assert.equal(new URL(result.headers.get("location")).searchParams.get("tab"),"proceedings");
    assert.equal((await post("update",body)).status,409);
    assert.match(await (await get(detail)).text(),/Next Date Awaited/);
    assert.match(await (await get("/office")).text(),/Next Date Awaited/);
    assert.match(await (await get("/office/matters/detail?id=m1&tab=hearings")).text(),/Next Date Awaited/);
    f.env.PORTAL_HEARING_WORKFLOW_V2="false";
    assert.equal((await get(detail)).status,503);
    assert.equal((await get("/office")).status,503);
    assert.equal((await post("record-outcome",stale)).status,409);
    assert.equal((await post("schedule",{})).status,409);
    assert.equal((await post("resolve-followup",{})).status,403);
    assert.equal((await get("/office/account")).status,200);
    f.env.PORTAL_HEARING_WORKFLOW_V2="true";
    assert.equal((await get(detail)).status,200);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM hearing_followup_history").get().n,1);
  }finally{f.sql.close();}
});
test("UI-02B.3B authenticated associate scope and new mode independent duplicate scheduling",async()=>{
  const f=fixture();try{
    workspaceRecords(f);f.sql.exec("UPDATE users SET role='associate' WHERE id='staff'");
    f.env.PORTAL_HEARING_WORKFLOW_V2="true";
    const login=await f.login("office","staff"),h={Cookie:login.cookie,"Cf-Access-Jwt-Assertion":"valid",Origin:origin,"Content-Type":"application/x-www-form-urlencoded"};
    const get=path=>f.req(path,{headers:h});
    const post=(action,body)=>f.req("/office/hearings/workflow/"+action,{method:"POST",headers:h,body:new URLSearchParams(body)});
    assert.equal((await get("/office/hearings/detail?id=h2")).status,404);
    assert.equal((await get("/office/hearings/detail?id=h1&tab=history")).status,400);
    for(const op of ["correct-record","correct-followup","enrich-followup"])assert.equal((await post(op,{})).status,403);
    const make=async()=>({...hearingFields(await (await get("/office/hearings/new?matter_id=m1")).text(),"workflow/schedule"),...workflowDefaults,purpose:"Independent duplicate test",hearing_date:"2099-12-31",distinct_reason:""});
    const first=await make();assert.equal((await post("schedule",first)).status,303);assert.equal((await post("schedule",first)).status,409);
    const duplicate=await make();assert.equal((await post("schedule",duplicate)).status,409);
    assert.equal((await post("schedule",{...duplicate,distinct_reason:"Separate application on the same list"})).status,303);
    assert.equal(f.sql.prepare("SELECT COUNT(*) n FROM hearings WHERE purpose='Independent duplicate test'").get().n,2);
    const revision=f.sql.prepare("SELECT reason FROM hearing_revision_history WHERE reason='Separate application on the same list'").get();assert.ok(revision);
    const page=await get("/office/hearings/detail?id=h1&tab=proceedings&next=date_awaited");
    const fields={...hearingFields(await page.text(),"workflow/update"),outcome:"Verified arguments",next_note:"",shared_notes:""};
    f.sql.exec("DELETE FROM matter_assignments WHERE matter_id='m1' AND user_id='staff'");
    assert.equal((await post("update",fields)).status,409);
    assert.equal((await get("/office/hearings/detail?id=h1")).status,404);
  }finally{f.sql.close();}
});
test("UI-02B.3B new workflow refuses activation before migration 0017 is present",async()=>{
  const f=fixture();try{
    workspaceRecords(f);
    const login=await f.login("office","staff"),h={Cookie:login.cookie,"Cf-Access-Jwt-Assertion":"valid"};
    f.sql.exec("DROP TABLE hearing_followups; DROP TABLE hearing_followup_history");
    assert.equal((await f.req("/office/hearings",{headers:h})).status,200);
    f.env.PORTAL_HEARING_WORKFLOW_V2="true";
    for(const path of ["/office/hearings","/office","/office/matters/detail?id=m1"])assert.equal((await f.req(path,{headers:h})).status,503);
    assert.equal((await f.req("/office/account",{headers:h})).status,200);
  }finally{f.sql.close();}
});
