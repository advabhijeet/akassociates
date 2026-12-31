import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const DIR=path.dirname(fileURLToPath(import.meta.url)), ORIGIN='https://chambersofak.in';
const sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(process.env.GITHUB_ACTIONS,'true');assert.equal(process.env.GITHUB_REPOSITORY,'advabhijeet/akassociates');assert.equal(process.env.GITHUB_REF,'refs/heads/audit/cak24-r12-live');assert.equal(process.env.GITHUB_EVENT_NAME,'push');assert.equal(process.env.GITHUB_RUN_ATTEMPT,'1');assert.equal(process.env.CAK_PUBLIC_PREFLIGHT,'verified');
const cfg=JSON.parse(readFileSync(path.join(DIR,'inputs.json'),'utf8'));
const articles=[{"id":"CAK24","url":"https://chambersofak.in/updates/msefc-award-without-prior-conciliation.html","html":"d783545484a8066274cd70215af55aad36449cd59f416550ccd89511f8a44795","toc":15}];
const dirs=readdirSync(DIR).filter(n=>n.startsWith('public-audit-result-'));assert.equal(dirs.length,1);const out=path.join(DIR,dirs[0]);const http=JSON.parse(readFileSync(path.join(out,'live-results.json'),'utf8'));assert.equal(http.failed,0);assert.equal(http.unattempted,0);
const require=createRequire(path.join(process.env.RUNNER_TEMP,'cak-browser','package.json'));const {chromium}=require('playwright');const version=require('playwright/package.json').version;
const rows=[],files=[];const browser=await chromium.launch({headless:true});const save=()=>writeFileSync(path.join(out,'responsive-results.json'),JSON.stringify({release:cfg.release,tree:cfg.tree,playwright:version,browser:browser.version(),rows,passed:rows.filter(x=>x.pass).length,planned:2},null,2)+'\n');
try{
 for(const a of articles)for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
  const context=await browser.newContext({viewport,reducedMotion:'reduce',serviceWorkers:'block'});const page=await context.newPage();const blocked=[],errors=[],resources=[],failed=[];
  await context.route('**/*',async route=>{const req=route.request();try{const u=new URL(req.url());const allowed=u.origin===ORIGIN&&!u.search&&!u.username&&!u.password&&(u.href===a.url||/^\/(?:_astro\/|assets\/(?:img|fonts)\/)|^\/(?:favicon(?:-48\.png|\.ico)|site\.webmanifest)$/.test(u.pathname));if(!allowed||!['GET','HEAD'].includes(req.method())){blocked.push(u.origin===ORIGIN?u.pathname:u.origin);return route.abort();}const r=await route.fetch({maxRedirects:0,timeout:15000});resources.push({path:u.pathname,status:r.status()});if(r.status()!==200){failed.push(u.pathname);return route.abort();}await route.fulfill({response:r});}catch(e){failed.push(req.url());await route.abort().catch(()=>{});}});
  page.on('pageerror',e=>errors.push(e.message.slice(0,200)));const row={id:a.id,width:viewport.width,pass:false};rows.push(row);
  try{const nav=await page.goto(a.url,{waitUntil:'load',timeout:45000});assert.equal(nav.status(),200);row.html_sha256=sha(await nav.body());assert.equal(row.html_sha256,a.html);
   await page.evaluate(()=>document.fonts.ready);
   const data=await page.evaluate(()=>{const body=document.querySelector('article.article-body'),bounds=body?.getBoundingClientRect();const toc=[...document.querySelectorAll('.reading-toc a[href^="#"]')].map(x=>({id:x.hash.slice(1),exists:!!document.getElementById(x.hash.slice(1))}));return {viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,bodyWidth:bounds?.width,within:!!bounds&&bounds.width>0&&bounds.left>=-1&&bounds.right<=innerWidth+1,clipped:[...body?.querySelectorAll('p,h2,h3,li')||[]].filter(x=>{const r=x.getBoundingClientRect();return r.width<=0||r.height<=0||r.left<-1||r.right>innerWidth+1;}).length,canonical:document.querySelector('link[rel=canonical]')?.href,toc,styles:document.styleSheets.length,masked:body?.textContent?.includes('XYZ v. Union of India & Ors.'),privateLinks:[...document.querySelectorAll('a[href]')].filter(x=>/https:\/\/(?:drive|docs)\.google\.com\//i.test(x.href)).length};});
   Object.assign(row,data);const name=a.id+'-'+viewport.width+'.png';await page.screenshot({path:path.join(out,name),fullPage:true,timeout:30000});files.push(name);
   Object.assign(row,{blocked,errors,failed,resources});assert.equal(data.viewport,viewport.width);assert(data.scrollWidth<=viewport.width+1&&data.within&&data.clipped===0&&data.styles>0);assert.equal(data.canonical,a.url);assert.equal(data.toc.length,a.toc);assert(data.toc.every(x=>x.exists));assert.equal(data.privateLinks,0);if(a.id==='M04')assert(data.masked);assert.equal(blocked.length,0);assert.equal(errors.length,0);assert.equal(failed.length,0);row.pass=true;
  }catch(e){row.error=String(e.message).slice(0,400);Object.assign(row,{blocked,errors,failed,resources});}finally{await context.close();save();}
 }
 const marker=await fetch(ORIGIN+'/release-manifest.json',{method:'GET',redirect:'manual',headers:{'Cache-Control':'no-cache'},signal:AbortSignal.timeout(15000)});assert.equal(marker.status,200);assert.equal(sha(await marker.arrayBuffer().then(b=>Buffer.from(b))),sha(cfg.manifest_raw),'post-browser release marker');save();files.push('responsive-results.json');writeFileSync(path.join(out,'SHA256SUMS-browser'),files.map(n=>sha(readFileSync(path.join(out,n)))+'  '+n).join('\n')+'\n');assert.equal(rows.filter(x=>x.pass).length,2);console.log(JSON.stringify({responsive:'PASS',count:2,playwright:version,post_browser_release:'PASS'}));
}finally{await browser.close();}
