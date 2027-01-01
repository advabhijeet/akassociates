import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const out=process.argv[2], O='https://chambersofak.in', T=O+'/updates/writ-petition-against-msefc-proceedings.html';
const hash=b=>createHash('sha256').update(b).digest('hex');
const inv=JSON.parse(readFileSync(out+'/browser-input.json','utf8'));
const http=JSON.parse(readFileSync(out+'/http-results.json','utf8'));
assert.equal(http.rows.length,282);assert(http.rows.every(x=>['PASS','QUALIFIED'].includes(x.result)));
const {chromium}=createRequire(import.meta.url)(process.env.RUNNER_TEMP+'/cak-browser/node_modules/playwright');
const browser=await chromium.launch(), rows=[];
try{
 for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
  const context=await browser.newContext({viewport,reducedMotion:'reduce',serviceWorkers:'block'}),page=await context.newPage();
  const row={viewport,blockedExternal:[],failed:[],errors:[],resources:[],pass:false};rows.push(row);
  let requests=0,bytes=0;
  page.on('pageerror',e=>row.errors.push(String(e).slice(0,160)));
  await context.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url()),p=u.pathname.slice(1);
   if(u.origin!==O){row.blockedExternal.push(u.origin);return route.abort();}
   if(!['GET','HEAD'].includes(req.method())||u.search||!Object.hasOwn(inv,p)||++requests>100){row.failed.push(p);return route.abort();}
   try{const r=await route.fetch({maxRedirects:0,timeout:15000});const body=await r.body();bytes+=body.length;assert(bytes<=30000000&&r.status()===200);if(req.method()==='GET')assert.equal(hash(body),inv[p].sha256);else assert.equal(body.length,0);row.resources.push({path:p,status:r.status(),sha256:hash(body)});await route.fulfill({response:r});}catch(e){row.failed.push(p+': '+String(e).slice(0,150));await route.abort().catch(()=>{});}
  });
  try{
   const nav=await page.goto(T,{waitUntil:'load',timeout:45000});assert.equal(nav.status(),200);assert.equal(hash(await nav.body()),inv[new URL(T).pathname.slice(1)].sha256);
   await page.evaluate(()=>document.fonts.ready);
   const d=await page.evaluate(()=>{const b=document.querySelector('[data-reading-body]'),r=b.getBoundingClientRect(),toc=[...document.querySelectorAll('.reading-toc a[href^="#"]')];return {viewport:innerWidth,scroll:document.documentElement.scrollWidth,within:r.left>=-1&&r.right<=innerWidth+1,clipped:[...b.querySelectorAll('p,h2,h3,li')].filter(x=>{const a=x.getBoundingClientRect();return a.left<-1||a.right>innerWidth+1||a.width<=0||a.height<=0}).length,headings:b.querySelectorAll('h2,h3').length,paragraphs:b.querySelectorAll('p').length,rows:b.querySelectorAll('tr').length,items:b.querySelectorAll('li').length,links:b.querySelectorAll('a[href]').length,toc:toc.length,tocValid:toc.every(x=>!!document.getElementById(x.hash.slice(1))),canonical:document.querySelector('link[rel=canonical]').href,byline:[...document.querySelectorAll('.byline time')].map(x=>x.dateTime),copyright:document.querySelector('footer .footnote small')?.textContent,styles:document.styleSheets.length,privateLinks:[...b.querySelectorAll('a[href]')].filter(x=>/drive\.google\.com|docs\.google\.com|\/_ak-markdown\//i.test(x.href)).length};});
   Object.assign(row,d);await page.screenshot({path:out+'/target-'+viewport.width+'.png',fullPage:true,timeout:30000});
   assert(d.viewport===viewport.width&&d.scroll<=viewport.width+1&&d.within&&d.clipped===0&&d.styles>0);assert(d.headings===28&&d.paragraphs===62&&d.rows===21&&d.items===22&&d.links===35&&d.toc===17&&d.tocValid&&d.canonical===T&&d.privateLinks===0);assert.deepEqual(d.byline,['2026-12-01T00:00:00+05:30','2027-01-01T00:00:00+05:30']);assert(d.copyright.includes('© 2027 Chambers of AK'));assert.equal(row.failed.length,0);assert.equal(row.errors.length,0);row.pass=true;
  }catch(e){row.error=String(e).slice(0,400);}finally{await context.close();writeFileSync(out+'/browser-results.json',JSON.stringify(rows,null,2)+'\n');}
 }
}finally{await browser.close();}
assert(rows.length===2&&rows.every(x=>x.pass));
