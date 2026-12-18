import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFile,stat,mkdir,readdir} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';
import worker from '../deployment/production-worker.mjs';
const origin='https://chambersofak.in',root=resolve('dist-production'),qa=resolve('qa-calculators');
const duePath='/tools/msme-payment-due-date-calculator.html',interestPath='/tools/msme-interest-calculator.html';
const hub='/legal-tools.html';
const pages=[
 {path:interestPath,id:'msme-interest',title:'MSME Interest Calculator – Section 16 MSMED Act | Chambers of AK',heading:'MSME Delayed Payment Interest Calculator',description:'Calculate MSME delayed-payment interest under Section 16 of the MSMED Act using three times the RBI Bank Rate and monthly compounding.'},
 {path:duePath,id:'msme-due',title:'MSME Payment Due Date & 45-Day Calculator | Chambers of AK',heading:'MSME Payment Due Date Calculator',description:'Calculate MSME payment deadlines under Section 15 of the MSMED Act, including the appointed day, written payment terms and statutory 45-day ceiling.'}
];
assert.deepEqual((await readdir(resolve(root,'tools'))).sort(),['msme-interest-calculator.html','msme-payment-due-date-calculator.html']);
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.xml':'application/xml','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon','.woff2':'font/woff2','.txt':'text/plain'};
const env={ASSETS:{async fetch(request){try{
 const p=new URL(request.url).pathname;const file=resolve(root,'.'+decodeURIComponent(p));
 if(!file.startsWith(root+sep)||!(await stat(file)).isFile())throw Error();
 return new Response(request.method==='HEAD'?null:await readFile(file),{headers:{'Content-Type':types[extname(file)]||'application/octet-stream'}});
}catch{return new Response(null,{status:404});}}}};
for(const p of pages){
 const response=await worker.fetch(new Request(origin+p.path),env);
 assert.equal(response.status,200,p.path);
 assert.doesNotMatch(response.headers.get('X-Robots-Tag')||'',/noindex/i);
 const noSuffix=await worker.fetch(new Request(origin+p.path.replace(/\.html$/,'')),env);
 assert.equal(noSuffix.status,301);assert.equal(noSuffix.headers.get('Location'),origin+p.path);
}
assert.equal((await worker.fetch(new Request(origin+'/tools/validate-insights-registry.js'),env)).status,404,'Developer tools must not be public');
const browser=await chromium.launch();
await mkdir(qa,{recursive:true});
const checkList=[];
async function routeContext(ctx){
 await ctx.route('**/*',async route=>{
 const req=route.request(),u=new URL(req.url());
 if(u.origin!==origin)return route.abort();
 const r=await worker.fetch(new Request(req.url(),{method:req.method(),headers:req.headers()}),env);
 return route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())});
 });
}
async function storage(page){return page.evaluate(()=>({local:Object.entries(localStorage).sort(),session:Object.entries(sessionStorage).sort()}));}
async function noOverflow(page,width){const [client,scroll]=await page.evaluate(()=>[document.documentElement.clientWidth,document.documentElement.scrollWidth]);assert.ok(scroll<=client+2,'Overflow at '+width+'px: '+page.url()+' '+scroll+' > '+client);}
async function goto(page,p){
 const r=await page.goto(origin+p);assert.equal(r?.status(),200,p);
 const consent=page.locator('[data-analytics-deny]');if(await consent.isVisible())await consent.click();
 await page.waitForLoadState('networkidle');
}
async function calculate(page,id,values,expected){
 const form=page.locator('form[data-tool="'+id+'"]');
 const result=form.locator('[data-result]');
 assert.equal(await form.count(),1);await form.locator('fieldset:not([disabled])').waitFor({state:'attached'});
 const beforeUrl=page.url(),beforeStorage=await storage(page),network=[];
 const capture=r=>{const u=new URL(r.url());if(u.origin!==origin||r.method()!=='GET'||['xhr','fetch'].includes(r.resourceType()))network.push(r.method()+' '+r.url());};
 page.on('request',capture);
 try{
  for(const [key,value] of Object.entries(values))await form.locator('[name="'+key+'"]').fill(value);
  assert.equal(await result.isVisible(),false);
  await form.getByRole('button',{name:'Calculate',exact:true}).click();
  await result.waitFor({state:'visible'});
  const body=await result.innerText();
  for(const fragment of expected)assert.ok(body.includes(fragment),id+' expected '+fragment+' in '+body);
  await form.getByRole('button',{name:'Reset',exact:true}).click();
  assert.equal(await result.isVisible(),false);
  const inputs=await form.locator('input').evaluateAll(ns=>ns.map(n=>n.value));assert.ok(inputs.every(v=>v===''),'Reset did not clear '+id);
  assert.equal(page.url(),beforeUrl);assert.deepEqual(await storage(page),beforeStorage);assert.deepEqual(network,[],'Calculator transmitted data');
 }finally{page.off('request',capture);}
}
const dueFields={acceptance:'2026-01-01'},interestFields={principal:'100000',rate:'6',start:'2026-01-01',end:'2026-02-01'};
try{
 for(const width of [1440,390]){
  const ctx=await browser.newContext({viewport:{width,height:900},colorScheme:'light',reducedMotion:'reduce'});await routeContext(ctx);
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  for(const p of pages){
   await goto(page,p.path);
   assert.equal(await page.title(),p.title);assert.equal(await page.locator('h1').count(),1);assert.equal(await page.locator('h1').innerText(),p.heading);
   assert.equal(await page.locator('meta[name="description"]').getAttribute('content'),p.description);
   assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'),origin+p.path);
   assert.equal(await page.locator('meta[name=robots]').getAttribute('content'),'index,follow');
   assert.equal(await page.locator('form[data-tool]').count(),1);
   await noOverflow(page,width);
   if(p.id==='msme-interest'){
    await calculate(page,p.id,interestFields,['₹1,500.00','₹1,01,500.00','18','31']);
    await calculate(page,p.id,{...interestFields,end:'2025-12-31'},['End must follow start']);
   }else{
    await calculate(page,p.id,dueFields,['16 Jan 2026','17 Jan 2026','15 Feb 2026']);
    await calculate(page,p.id,{...dueFields,agreed:'2026-03-01'},['15 Feb 2026','16 Feb 2026']);
    await calculate(page,p.id,{...dueFields,agreed:'2026-01-10'},['10 Jan 2026','11 Jan 2026']);
    await calculate(page,p.id,{...dueFields,agreed:'2025-12-31'},['Agreed date cannot precede acceptance']);
   }
   // Confirm changing an input invalidates old results; retain keyboard-ready labels.
   const form=page.locator('form[data-tool="'+p.id+'"]'),values=p.id==='msme-interest'?interestFields:dueFields;
   for(const [key,value] of Object.entries(values))await form.locator('[name="'+key+'"]').fill(value);
   await form.getByRole('button',{name:'Calculate',exact:true}).focus();await page.keyboard.press('Enter');await form.locator('[data-result]').waitFor({state:'visible'});
   await noOverflow(page,width);
   await page.screenshot({path:resolve(qa,p.id+'-'+width+'.png'),fullPage:true});
   await form.locator('[name="'+(p.id==='msme-interest'?'principal':'acceptance')+'"]').fill(p.id==='msme-interest'?'200000':'2026-01-02');
   assert.equal(await form.locator('[data-result]').isVisible(),false);
   await form.getByRole('button',{name:'Reset',exact:true}).click();
   await page.locator('[data-theme-toggle]').click();
   assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');await noOverflow(page,width);
   await page.screenshot({path:resolve(qa,p.id+'-'+width+'-dark.png'),fullPage:true});
   await page.locator('[data-theme-toggle]').click();
   checkList.push(p.id+' exact metadata, valid/error cases, keyboard, privacy, reset, responsive light/dark at '+width+'px');
  }
  await goto(page,hub+'#msme-due');assert.equal(await page.locator('article#msme-due').count(),1);
  assert.equal(await page.locator('form[data-tool]').count(),6);
  await calculate(page,'msme-due',dueFields,['16 Jan 2026','17 Jan 2026']);
  await page.goto(origin+hub+'#msme-interest');assert.equal(await page.locator('article#msme-interest').count(),1);
  await calculate(page,'msme-interest',interestFields,['₹1,500.00','₹1,01,500.00']);
  await calculate(page,'section34',{start:'2026-01-31'},['30 Apr 2026','30 May 2026']);
  await calculate(page,'cheque',{info:'2026-01-01',sent:'2026-01-10',served:'2026-01-12'},['31 Jan 2026','27 Jan 2026','28 Jan 2026','28 Feb 2026']);
  await calculate(page,'deposit',{award:'100000',paid:'10000'},['₹75,000.00','₹65,000.00']);
  await calculate(page,'rera',{principal:'100000',rate:'10',start:'2025-01-01',end:'2026-01-01'},['₹10,000.00','₹1,10,000.00']);
  const ck=page.locator('[data-checklist]').first();
  await ck.locator('input').first().check();assert.match(await ck.locator('[data-count]').innerText(),/^1 of/);
  await ck.getByRole('button',{name:'Clear checklist'}).click();assert.match(await ck.locator('[data-count]').innerText(),/^0 of/);
  for(const s of ['checklists','glossary','official'])assert.equal(await page.locator('#'+s).count(),1);
  for(const p of pages)assert.ok(await page.locator('a[href="'+p.path+'"]').count()>0);
  await noOverflow(page,width);assert.deepEqual(errors,[]);
  checkList.push('All six hub calculators, old fragments, checklists and resources passed at '+width+'px');
  await ctx.close();
 }
 const ctx=await browser.newContext({javaScriptEnabled:false});await routeContext(ctx);const page=await ctx.newPage();
 for(const p of [hub,...pages.map(x=>x.path)]){
  assert.equal((await page.goto(origin+p))?.status(),200);assert.ok(await page.locator('form[data-tool] button[type=submit]').first().isDisabled());
  if(p!==hub)assert.ok((await page.locator('main').innerText()).includes('Worked example'));
 }
 await ctx.close();checkList.push('No JavaScript: substantive content accessible and form submission disabled');
 console.log(JSON.stringify({checks:checkList,pass:true},null,2));
}finally{await browser.close();}
