import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {previewEntries} from '../src/previews/provision-fixtures.mjs';
// Test-only dependency installed outside the website's npm dependency tree.
assert.ok(process.env.CAK_BROWSER_MODULE,'Missing isolated browser module');
const {chromium}=await import(pathToFileURL(process.env.CAK_BROWSER_MODULE).href);
const root=resolve('dist'),out=resolve(process.env.CAK_BROWSER_ARTIFACTS??'../.tmp-reader-browser');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
 try{
  const p=new URL(req.url,'http://localhost').pathname, file=resolve(root,'.'+(p==='/'?'/index.html':p));
  if(!file.startsWith(root+sep))throw Error('Unsafe path');
  const body=await readFile(file);
  res.writeHead(200,{'Content-Type':types[extname(file)]??'application/octet-stream','X-Robots-Tag':'noindex, nofollow'});res.end(body);
 }catch{res.writeHead(404);res.end('Not found');}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const {draftPreview,draftEntries}=await import('../src/previews/msmed-draft-preview.mjs');
const entries=draftPreview?draftEntries():previewEntries(),sample=entries.find(x=>x.record.number==='15');
let browser;
try{
 browser=await chromium.launch({headless:true});
 await mkdir(out,{recursive:true});
 for(const width of [1280,768,390]){
  const page=await browser.newPage({viewport:{width,height:900},deviceScaleFactor:1});
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  const response=await page.goto(origin+sample.href,{waitUntil:'load'});assert.equal(response.status(),200);
  assert.equal(await page.locator('[data-statutory-text]').textContent(),sample.snapshot.text);
  const styling=await page.evaluate(()=>{
   const pre=document.querySelector('[data-statutory-text]'),block=pre.closest('.statute-block'),commentary=document.querySelector('#explanation .provision-text');
   return {font:getComputedStyle(pre).fontStyle,commentaryFont:getComputedStyle(commentary).fontStyle,indent:parseFloat(getComputedStyle(block).marginInlineStart),blockWidth:block.getBoundingClientRect().width,sectionWidth:block.closest('section').getBoundingClientRect().width};
  });
  assert.equal(styling.font,'italic','Statutory wording must be italic');
  assert.equal(styling.commentaryFont,'normal','Commentary must remain regular');
  assert.ok(styling.indent>0&&styling.indent<=24,'Responsive statutory indentation');
  assert.ok(styling.blockWidth<=styling.sectionWidth-styling.indent+1,'Indented statutory block overflow');
  console.log('LIB-017 reader typography '+width+'px: italic, regular commentary, indentation '+styling.indent+'px');
  assert.deepEqual(await page.locator('#provision-list [data-provision-item]').allTextContents(),entries.map(e=>e.label));
  assert.equal(await page.locator('#provision-list [aria-current="page"]').textContent(),sample.label);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow at '+width);
  const search=page.locator('#provision-search');
  await search.fill(draftPreview?'liability of buyer to make payment':'payment');
  assert.equal(await page.locator('#provision-list [data-provision-item]:not([hidden])').count(),1);
  assert.equal(await page.locator('#provision-results').textContent(),'1 available');
  await search.fill('15A');
  assert.equal(await page.locator('#provision-list [data-provision-item]:not([hidden])').textContent(),'Section 15A');
  await search.fill('not-found-query');
  assert.equal(await page.locator('#provision-results').textContent(),'0 available');
  await search.fill('');
  assert.equal(await page.locator('#provision-results').textContent(),entries.length+' available');
  const activeInView=()=>page.evaluate(()=>{
   const list=document.querySelector('#provision-list'),item=list.querySelector('[aria-current="page"]');
   const a=item.getBoundingClientRect(),b=list.getBoundingClientRect();
   return a.top>=b.top-1&&a.bottom<=b.bottom+1;
  });
  assert.ok(await activeInView(),'Active section outside sidebar viewport at '+width);
  if(draftPreview)assert.ok(await page.locator('#provision-list').evaluate(el=>el.scrollTop>0),'Long list should scroll to selected section');

  await page.screenshot({path:resolve(out,'reader-'+width+'.png'),fullPage:true});
  await page.locator('#provision-list [data-provision-item]').filter({hasText:/^Section 15A$/}).click();
  await page.waitForURL(origin+entries.find(x=>x.record.number==='15A').href);
  assert.match(await page.locator('h1').textContent(),/Section 15A/);
  await page.locator('.provision-pager a').filter({hasText:/Previous|← Section 15$/}).click();
  await page.waitForURL(origin+sample.href);
  if(draftPreview){
   await page.goto(origin+entries.find(x=>x.record.number==='18').href,{waitUntil:'load'});
   assert.match(await page.locator('[data-msmed-draft] .provision-notice').first().textContent(),/not approved statutory text/);
   await page.locator('#legal-status summary').first().click();
   const alternatives=page.locator('#legal-status pre.statute-block');
   assert.equal(await alternatives.count(),2);
   assert.equal(await alternatives.first().evaluate(el=>getComputedStyle(el).fontStyle),'italic');
   await page.screenshot({path:resolve(out,'versions-'+width+'.png'),fullPage:true});
  }
  await page.close();
  console.log('LIB-017B.2 browser: '+width+'px exact wording, compact sidebar, search, navigation and overflow checks passed.');
 }
}finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
