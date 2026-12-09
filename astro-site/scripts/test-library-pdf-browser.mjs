import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {chromium} from 'playwright';
import production from '../deployment/production-worker.mjs';
const root=resolve('dist-production'),origin='https://chambersofak.in',index=JSON.parse(readFileSync(resolve(root,'_ak-library-pdf-index.json'),'utf8'));
assert.equal(index.files.length,1);const f=index.files[0],pdf=readFileSync(resolve(root,'.'+f.path));
const mime=p=>p.endsWith('.pdf')?'application/pdf':p.endsWith('.html')?'text/html':p.endsWith('.css')?'text/css':p.endsWith('.js')?'application/javascript':p.endsWith('.json')?'application/json':p.endsWith('.png')?'image/png':p.endsWith('.jpg')?'image/jpeg':p.endsWith('.webp')?'image/webp':'application/octet-stream';
const env={ASSETS:{fetch:async req=>{const p=new URL(req.url).pathname;try{const b=readFileSync(resolve(root,'.'+p));return new Response(req.method==='HEAD'?null:b,{headers:{'content-type':mime(p),'content-length':String(b.length)}});}catch{return new Response(null,{status:404});}}}};
const server=createServer(async(req,res)=>{try{const r=await production.fetch(new Request(origin+req.url,{method:req.method,headers:req.headers}),env);res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));}catch{res.writeHead(500);res.end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const local='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
try{
 for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:900},acceptDownloads:true});
  await page.route('**/*',r=>r.request().url().startsWith(local+'/')?r.continue():r.abort());
  assert.equal((await page.goto(local+f.canonical)).status(),200);
  const panel=page.locator('[data-library-pdf]');assert.equal(await panel.count(),1);
  const view=panel.getByRole('link',{name:/View PDF/}),download=panel.getByRole('link',{name:/Download PDF/});
  assert.equal(await view.getAttribute('href'),f.path);assert.equal(await view.getAttribute('target'),'_blank');
  await panel.scrollIntoViewIfNeeded();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  const [file]=await Promise.all([page.waitForEvent('download'),download.click()]);
  assert.equal(file.suggestedFilename(),f.originalFilename);assert.deepEqual(readFileSync(await file.path()),pdf);
  await page.close();
 }
 console.log('LIB-014C: desktop/mobile download verified with exact synthetic bytes through local Worker adapter.');
}finally{await browser.close();await new Promise(r=>server.close(r));}
