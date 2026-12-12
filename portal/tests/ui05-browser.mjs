// UI-05 browser rehearsal. Synthetic SQLite and actual authenticated router,
// real CSP headers, native forms and browser navigation. No remote traffic.
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync,readdirSync,mkdirSync} from "node:fs";
import {createRequire} from "node:module";
import {resolve} from "node:path";
import {createHash} from "node:crypto";
import {createServer} from "node:https";
import {execFileSync} from "node:child_process";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {createAuthHandler} from "../src/auth.mjs";
import {todayIST} from "../src/hearing-mutations.mjs";
const toolDir=process.argv[2],output=process.argv[3]??"ui05-browser-results";
if(!toolDir)throw Error("Supply isolated browser tools directory");
mkdirSync(output,{recursive:true});
const requireTool=createRequire(resolve(toolDir,"package.json"));
const {chromium}=requireTool("playwright");
const axe=readFileSync(requireTool.resolve("axe-core/axe.min.js"),"utf8");
const origin="https://portal-staging.chambersofak.in",accessIssuer="https://synthetic.cloudflareaccess.com";
const headers={"Cache-Control":"no-store","X-Robots-Tag":"noindex, nofollow, noarchive","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; frame-ancestors 'none'; base-uri 'none'"};
const json=(body,status,extra={})=>new Response(JSON.stringify(body),{status,headers:{...headers,...extra,"Content-Type":"application/json; charset=utf-8"}});
const sql=new DatabaseSync(":memory:");
sql.exec("PRAGMA foreign_keys=ON");
const migrations=new URL("../database/migrations/",import.meta.url);
for(const n of readdirSync(migrations).filter(n=>/^\d{4}_.*\.sql$/.test(n)).sort())sql.exec(readFileSync(new URL(n,migrations),"utf8"));
const db={prepare(query){return {bind(...args){return {async first(){return sql.prepare(query).get(...args)??null},async all(){return {results:sql.prepare(query).all(...args)}},run(){return sql.prepare(query).run(...args)}}}}},async batch(writes){sql.exec("BEGIN");try{const out=writes.map(w=>({meta:{changes:Number(w.run().changes)}}));sql.exec("COMMIT");return out;}catch(e){sql.exec("ROLLBACK");throw e;}}};
const roles=["owner","associate","accounts","client"],tokens={};
for(const [i,role] of roles.entries()){
  const email=role+"@example.test",raw=String(i+1).repeat(43);tokens[role]=raw;
  sql.prepare("INSERT INTO users(id,issuer,subject,email,role,status) VALUES(?,'synthetic',?,?,?,'active')").run(role,role,email,role);
  if(role!=="client")sql.prepare("INSERT INTO staff_access_identities(user_id,issuer,subject) VALUES(?,?,?)").run(role,accessIssuer,role);
  sql.prepare("INSERT INTO portal_sessions(token_hash,user_id,email,role,expires_at) VALUES(?,?,?,?,?)").run(createHash("sha256").update(raw).digest("base64url"),role,email,role,Math.floor(Date.now()/1000)+3600);
}
const long="LongSyntheticCaseReference".repeat(7);
sql.exec("INSERT INTO clients(id,client_code,display_name,client_type) VALUES('c1','UI-001','Synthetic client','individual'),('c2','UI-002','Unassigned synthetic client','company');");
const m=sql.prepare("INSERT INTO matters(id,matter_code,title,forum,case_number) VALUES(?,?,?,?,?)");
m.run("m1","UI-M1",long,"Synthetic commercial court","Case"+long.slice(0,100));m.run("m2","UI-M2","Unassigned synthetic matter","Other forum","Other case");
sql.exec("INSERT INTO matter_clients VALUES('m1','c1'),('m2','c2'); INSERT INTO matter_assignments VALUES('m1','associate'); INSERT INTO client_memberships(client_id,user_id) VALUES('c1','client')");
const date=n=>todayIST(new Date(Date.now()+n*86400000));
const h=sql.prepare("INSERT INTO hearings(id,matter_id,hearing_date,hearing_time,purpose,courtroom,bench,internal_notes,shared_notes) VALUES(?,?,?,?,?,?,?,?,?)");
h.run("past","m1",date(-2),"10:30","Arguments","Court 2","Bench "+long,"OWNER_ONLY_SYNTHETIC",long);
h.run("next","m1",date(2),"11:00","Subsequent listing","Court 2","Bench 1",null,null);
h.run("today","m1",date(0),null,"Today listing","Court 1","Bench 1",null,null);
h.run("other","m2",date(0),null,"Unassigned hearing","Other court","Other bench","OTHER_PRIVATE_SYNTHETIC",null);
for(let i=0;i<28;i++)h.run("list-"+i,"m1",date(3),"12:00","Listing "+i,"Court 2","Bench 1",null,null);
const env={DB:db,PORTAL_AUTH_ENABLED:"true",PORTAL_STAFF_ACCESS_ENABLED:"true",PORTAL_HEARING_WORKFLOW_V2:"true",PORTAL_ORIGIN:origin,AUTH0_CLIENT_SECRET:"synthetic-only",AUTH0_DOMAIN:"synthetic.jp.auth0.com",AUTH0_CLIENT_ID:"synthetic-client-id",CF_ACCESS_TEAM_DOMAIN:"synthetic.cloudflareaccess.com",CF_ACCESS_AUD:"a".repeat(64)};
const handler=createAuthHandler({verifyAccess:async token=>{
  if(!["owner","associate","accounts"].includes(token))throw Error("Denied synthetic access");
  return {issuer:accessIssuer,subject:token,email:token+"@example.test"};
}});
let checks=0;
// Use a real loopback HTTP transport for native redirect navigation.
// Translate only the test origin, never weaken application CSP or CSRF.
// The HTTP server never makes outbound requests.
const tlsDir=mkdtempSync(resolve(tmpdir(),"ak-ui05-tls-"));
const keyPath=resolve(tlsDir,"key.pem"),certPath=resolve(tlsDir,"cert.pem");
execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN=127.0.0.1","-addext","subjectAltName=IP:127.0.0.1","-keyout",keyPath,"-out",certPath],{stdio:"ignore"});
const server=createServer({key:readFileSync(keyPath),cert:readFileSync(certPath)},async(req,res)=>{
  try{
    const role=req.headers.cookie?.match(/(?:^|;\s*)__Host-ak_session=([A-Za-z0-9_-]+)/)?.[1];
    const staff=Object.keys(tokens).find(k=>tokens[k]===role&&k!=="client");
    const hs=new Headers();
    for(const [k,v] of Object.entries(req.headers))if(v!==undefined)hs.set(k,Array.isArray(v)?v.join(", "):v);
    hs.delete("cf-access-jwt-assertion");
    if(staff)hs.set("Cf-Access-Jwt-Assertion",staff);
    if(hs.get("origin")===browserOrigin)hs.set("origin",origin);
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const url=new URL(req.url,browserOrigin);
    if(url.origin!==browserOrigin){res.writeHead(400);res.end();return;}
    if(url.pathname==="/favicon.ico"){res.writeHead(204);res.end();return;}
    const response=await handler(new Request(origin+url.pathname+url.search,{method:req.method,headers:hs,...(["GET","HEAD"].includes(req.method)?{}:{body:Buffer.concat(chunks)})}),env,json,headers);
    if(!response)throw Error("Synthetic router not available");
    const out=Object.fromEntries(response.headers);
    if(out.location?.startsWith(origin+"/"))out.location=browserOrigin+out.location.slice(origin.length);
    res.writeHead(response.status,out);
    res.end(await response.text());
  }catch(e){console.error("UI-05 loopback adapter",e.message);res.writeHead(500);res.end("Synthetic adapter failure");}
});
await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
const browserOrigin="https://127.0.0.1:"+server.address().port;
async function contextFor(browser,role){
  const context=await browser.newContext({viewport:{width:1280,height:900},serviceWorkers:"block",reducedMotion:"reduce",ignoreHTTPSErrors:true});
  await context.addCookies([{name:"__Host-ak_session",value:tokens[role],url:browserOrigin+"/",secure:true,httpOnly:true,sameSite:"Lax"}]);
  // Only the ephemeral loopback certificate is trusted by the isolated test context.
  // Prevent all non-local traffic,
  // including navigation to production or staging.
  await context.route("**/*",async route=>{
    if(new URL(route.request().url()).origin===browserOrigin)await route.continue();
    else await route.abort();
  });
  const page=await context.newPage(),errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error"&&/content security policy|violates the following/i.test(m.text()))errors.push(m.text());});
  return {context,page,errors};
}
async function go(page,path,status=200){
  const response=await page.goto(browserOrigin+path,{waitUntil:"domcontentloaded"});
  assert.equal(response.status(),status,path);
  assert.equal(response.headers()["cache-control"],"no-store",path);
  if(status===200){
    assert.match(response.headers()["content-security-policy"],/default-src 'none'/);
    assert.doesNotMatch(response.headers()["content-security-policy"],/unsafe-inline|unsafe-eval/);
  }
}
async function audit(page,errors,label,{accessibility=true}={}){
  const overflow=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,body:document.body.scrollWidth}));
  assert.ok(overflow.scroll<=overflow.width+1&&overflow.body<=overflow.width+1,label+" document overflow "+JSON.stringify(overflow));
  assert.equal(await page.locator("h1").count(),1,label+" one main heading");
  assert.deepEqual(errors,[],label+" browser errors");
  if(accessibility){
    // Evaluation runs in the isolated synthetic browser, not on a deployed
    // site. This is an audit aid, not a CSP exception in the application.
    await page.evaluate(axe);
    const result=await page.evaluate(async()=>window.axe.run(document,{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}}));
    assert.deepEqual(result.violations.map(v=>({id:v.id,impact:v.impact,nodes:v.nodes.map(n=>n.target)})),[],label+" WCAG rule violations");
  }
  checks++;console.log("UI-05 browser check passed: "+label+" "+overflow.width+"px");
}
async function submit(page,action,button,expected){
  const [post]=await Promise.all([page.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).pathname==="/office/hearings/"+action),button.click()]);
  assert.equal(post.status(),303,"Native POST "+action);
  await page.waitForURL(url=>url.pathname+url.search===expected,{waitUntil:"domcontentloaded"});
  await page.waitForLoadState("domcontentloaded");
}
async function screen(page,name){await page.screenshot({path:resolve(output,name+".png"),fullPage:true,animations:"disabled"});}
async function main(type,name,widths){
  const browser=await type.launch({headless:true});
  try{
    const owner=await contextFor(browser,"owner"),p=owner.page;
    const routes=[
      ["/office","dashboard"],["/office/clients","clients"],["/office/clients/detail?id=c1","client-record"],
      ["/office/matters","matters"],["/office/matters/detail?id=m1&tab=hearings","matter-hearings"],
      ["/office/hearings?status=all","hearings"],["/office/hearings/detail?id=past","overview"],
      ["/office/hearings/detail?id=past&tab=proceedings&next=date_fixed&mode=create","proceedings"],
      ["/office/hearings/detail?id=past&tab=client-updates","client-updates"],
      ["/office/hearings/detail?id=past&tab=history","history"],["/office/hearings/new?matter_id=m1","schedule"],
      ["/office/account","account"]
    ];
    for(const width of widths){
      await p.setViewportSize({width,height:900});
      for(const [path,label] of routes){
        await go(p,path);await audit(p,owner.errors,name+" "+label+" "+width,{accessibility:width===widths[0]||width===widths.at(-1)});
        if(label==="hearings"){
          const filter=p.getByRole("combobox",{name:"Hearing status"});
          assert.equal(await filter.count(),1);
          assert.equal(await filter.inputValue(),"all");
          assert.equal(await filter.locator("option").count(),12);
          assert.equal(await p.locator("nav.hearing-filters").count(),0);
          if(width===320)assert.equal(await p.locator(".summary-cards").evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(" ").length),2,"Compact mobile summary columns");
          assert.equal(await p.locator(".directory-desktop").first().isVisible(),width>850);
          assert.equal(await p.locator(".directory-mobile").first().isVisible(),width<=850);
        }
        if(label==="proceedings"){
          assert.equal(await p.locator('input[name="next_hearing_date"]').count(),1);
          assert.equal(await p.locator('textarea[name="outcome"]').count(),1);
          assert.equal(await p.locator('textarea[name="cancellation_reason"]').count(),0);
        }
        if([320,1280].includes(width)&&["hearings","proceedings"].includes(label))await screen(p,name+"-"+label+"-"+width);
      }
    }
    await p.setViewportSize({width:320,height:800});
    await go(p,"/office/hearings/detail?id=past&tab=proceedings&next=date_awaited");
    await p.locator(".mobile-menu-toggle").click();
    assert.equal(await p.locator(".workspace").evaluate(e=>e.inert),true);
    assert.equal(await p.locator(".sidebar").getAttribute("aria-modal"),"true");
    await p.keyboard.press("Escape");
    assert.equal(await p.locator(".workspace").evaluate(e=>e.inert),false);
    assert.equal(await p.locator("#mobile-menu-open").evaluate(e=>e.checked),false);
    await p.emulateMedia({media:"print"});
    assert.equal(await p.locator(".sidebar").isVisible(),false);
    assert.equal(await p.locator('form[action$="/update"]').isVisible(),false);
    assert.equal(await p.locator(".record-tabs").first().isVisible(),false);
    await p.emulateMedia({media:"screen"});
    if(name==="chromium"){
      // Exercise real navigation, conditional forms, native validation, POST,
      // and returned redirect rather than constructing a fake form payload.
      await p.getByRole("link",{name:"Adjourned",exact:true}).click();
      assert.equal(await p.locator('select[name="reason_code"]').count(),1);
      assert.equal(await p.getByRole("link",{name:"Order Awaited",exact:true}).count(),0);
      await p.getByRole("link",{name:"Heard",exact:true}).click();
      await p.getByRole("link",{name:"Next Date Awaited",exact:true}).click();
      await p.locator('textarea[name="outcome"]').fill("Verified browser rehearsal");
      await submit(p,"workflow/update",p.getByRole("button",{name:"Record proceedings",exact:true}),"/office/hearings/detail?id=past&tab=proceedings");
      assert.equal(sql.prepare("SELECT status FROM hearings WHERE id='past'").get().status,"completed");
      await go(p,"/office/hearings/detail?id=past&tab=history");
      await p.locator("details summary").first().click();
      await audit(p,owner.errors,name+" expanded history 320");
      await screen(p,name+"-expanded-history-320");
      await go(p,"/office/hearings/detail?id=past&tab=client-updates");
      await p.locator('input[name="case_title"]').fill("Approved synthetic client update");
      await p.locator('textarea[name="summary"]').fill("Client-safe browser rehearsal");
      await submit(p,"save-draft",p.getByRole("button",{name:"Save draft"}),"/office/hearings/detail?id=past&tab=client-updates");
      await p.locator('input[name="client_id"][value="c1"]').check();
      await p.locator('input[name="approve"]').check();
      await submit(p,"approve-draft",p.getByRole("button",{name:"Approve and publish"}),"/office/hearings/detail?id=past&tab=client-updates");
      assert.ok(sql.prepare("SELECT published_at FROM hearings WHERE id='past'").get().published_at);
    }
    // Native GET filtering retains matter scope, drops the page parameter,
    // does not create an audit event, and works with the actual CSP.
    const auditBefore=sql.prepare("SELECT COUNT(*) AS n FROM audit_events").get().n;
    for(const width of [320,1280]){
      await p.setViewportSize({width,height:900});
      await go(p,"/office/hearings?matter_id=m1&status=all&page=2");
      await p.getByRole("combobox",{name:"Hearing status"}).selectOption("today");
      await Promise.all([p.waitForURL(u=>u.searchParams.get("matter_id")==="m1"&&u.searchParams.get("status")==="today"&&!u.searchParams.has("page")),p.getByRole("button",{name:"Apply",exact:true}).click()]);
      assert.equal(await p.getByRole("combobox",{name:"Hearing status"}).inputValue(),"today");
      assert.doesNotMatch(await p.locator("main").innerText(),/Unassigned hearing/);
      await audit(p,owner.errors,name+" scoped dropdown "+width);
      await screen(p,name+"-dropdown-"+width);
    }
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM audit_events").get().n,auditBefore);
    await owner.context.close();
    for(const role of ["associate","accounts","client"]){
      const ctx=await contextFor(browser,role),page=ctx.page;
      for(const width of [320,1280]){
        await page.setViewportSize({width,height:800});
        const paths=role==="associate"?["/office","/office/clients","/office/matters","/office/hearings?status=all","/office/hearings/detail?id=past","/office/hearings/detail?id=past&tab=client-updates"]:role==="accounts"?["/office","/office/billing","/office/account"]:["/client"];
        for(const path of paths){
          await go(page,path);await audit(page,ctx.errors,name+" "+role+" "+path+" "+width);
          const body=await page.locator("body").innerText();
          assert.doesNotMatch(body,/OWNER_ONLY_SYNTHETIC|OTHER_PRIVATE_SYNTHETIC|Unassigned synthetic matter|Unassigned hearing/);
          if(role==="associate")assert.equal(await page.getByRole("link",{name:"History",exact:true}).count(),0);
          if(role==="client"){assert.match(body,/Approved synthetic client update/);assert.doesNotMatch(body,/Verified browser rehearsal|Approve and publish/);}
        }
      }
      if(role==="accounts")await go(page,"/office/hearings",403);
      if(role==="associate")await go(page,"/office/hearings/detail?id=other",404);
      await ctx.context.close();
    }
  }finally{await browser.close();}
}
try{
  await main(chromium,"chromium",[1280,1024,768,600,390,320]);
  console.log("UI-05 browser acceptance passed: "+checks+" viewport/page checks; Chromium native workflow and role checks.");
}finally{await new Promise(resolve=>server.close(resolve));rmSync(tlsDir,{recursive:true,force:true});sql.close();}
