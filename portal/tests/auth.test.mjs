import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {createAuthHandler} from "../src/auth.mjs";
const origin="https://portal-staging.chambersofak.in";
const issuer="https://synthetic.jp.auth0.com/";
const accessIssuer="https://synthetic.cloudflareaccess.com";
const headers={"Cache-Control":"no-store","Referrer-Policy":"no-referrer"};
const json=(body,status,extra={})=>new Response(JSON.stringify(body),{status,headers:{...headers,...extra}});
function fixture(){
  const sql=new DatabaseSync(":memory:");
  for(const name of ["0001_foundation.sql","0002_authentication.sql"]) sql.exec(readFileSync(new URL("../database/migrations/"+name,import.meta.url),"utf8"));
  for(const [id,role] of [["staff","owner"],["client","client"],["suspended","client"]]){
    sql.prepare("INSERT INTO users(id,issuer,subject,email,role,status) VALUES(?,?,?,?,?,?)").run(id,issuer,id,id+"@example.test",role,id==="suspended"?"suspended":"active");
  }
  sql.exec("INSERT INTO clients(id,client_code,display_name,client_type) VALUES('c1','TEST','Synthetic','individual'); INSERT INTO client_memberships(client_id,user_id) VALUES('c1','client');");
  sql.prepare("INSERT INTO staff_access_identities(user_id,issuer,subject) VALUES(?,?,?)").run("staff",accessIssuer,"access-staff");
  const db={prepare(query){return {bind(...args){return {async first(){return sql.prepare(query).get(...args)||null},async run(){return sql.prepare(query).run(...args)}}}}},async batch(writes){sql.exec("BEGIN");try{for(const w of writes)await w.run();sql.exec("COMMIT")}catch(e){sql.exec("ROLLBACK");throw e}}};
  const env={DB:db,PORTAL_AUTH_ENABLED:"true",PORTAL_STAFF_ACCESS_ENABLED:"true",PORTAL_ORIGIN:origin,AUTH0_CLIENT_SECRET:"synthetic-only",AUTH0_DOMAIN:"synthetic.jp.auth0.com",AUTH0_CLIENT_ID:"synthetic-client-id",CF_ACCESS_TEAM_DOMAIN:"synthetic.cloudflareaccess.com",CF_ACCESS_AUD:"a".repeat(64)};
  let exchanges=0;
  const handler=createAuthHandler({exchange:async code=>{exchanges++;return code},verifyId:async code=>({issuer,subject:code,email:code+"@example.test"}),
    verifyAccess:async token=>{if(!["valid","wrong-sub","wrong-email"].includes(token))throw Error("deny");return {issuer:accessIssuer,subject:token==="wrong-sub"?"other":"access-staff",email:token==="wrong-email"?"other@example.test":"staff@example.test"}}});
  const req=(path,opts={})=>handler(new Request(origin+path,opts),env,json,headers);
  const start=async area=>{const r=await req("/login?area="+area);assert.equal(r.status,303);const u=new URL(r.headers.get("location"));assert.equal(u.searchParams.get("code_challenge_method"),"S256");return {state:u.searchParams.get("state"),cookie:r.headers.get("set-cookie").split(";")[0]}};
  const callback=(a,code,c=a.cookie)=>req("/auth/callback?state="+a.state+"&code="+code,{headers:{Cookie:c}});
  const login=async(area,code)=>{const a=await start(area);const r=await callback(a,code);assert.equal(r.status,303);assert.match(r.headers.get("set-cookie"),/Secure; HttpOnly; SameSite=Lax/);return {attempt:a,cookie:r.headers.get("set-cookie").split(";")[0]}};
  return {sql,env,req,start,callback,login,count:()=>exchanges};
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
