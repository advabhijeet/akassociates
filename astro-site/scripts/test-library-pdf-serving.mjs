import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import production from '../deployment/production-worker.mjs';
import preview from '../deployment/worker.mjs';
const root=resolve('dist-production'),origin='https://chambersofak.in',index='/_ak-library-pdf-index.json';
const get=(file)=>readFileSync(resolve(root,'.'+file));
const plan=existsSync(resolve(root,'.'+index))?JSON.parse(get(index)).files:[];
const fake='/assets/docs/library/lib-000008/v2/original-gazette-'+'0'.repeat(64)+'.pdf';
const active=plan[0]?.path||fake;
let mode='normal';
const calls=[];
const env={ASSETS:{fetch:async req=>{
 const p=new URL(req.url).pathname;calls.push(p);
 if(mode==='missing-index'&&p===index)return new Response(null,{status:404});
 if(mode==='corrupt-index'&&p===index)return new Response('invalid');
 if(mode==='duplicate-index'&&p===index)return Response.json({schemaVersion:1,files:[plan[0],plan[0]]});
 if(p===active&&mode==='wrong-type')return new Response('not PDF',{headers:{'content-type':'text/html'}});
 if(p===active&&mode==='wrong-length')return new Response('wrong length',{headers:{'content-type':'application/pdf','content-length':'12'}});
 // Simulate an accidental file exposed by the asset binding, even when no approval exists.
 if(p===fake)return new Response('accidental',{headers:{'content-type':'application/pdf'}});
 try{const b=get(p);return new Response(req.method==='HEAD'?null:b,{headers:{'content-type':p.endsWith('.pdf')?'application/pdf':p.endsWith('.html')?'text/html':'application/json','content-length':String(b.length)}});}catch{return new Response(null,{status:404});}
}}};
const request=(path,opts={})=>production.fetch(new Request(origin+path,opts),env);
async function blocked(path,opts={}){const r=await request(path,opts);assert.equal(r.status,404,path);assert.match(r.headers.get('x-robots-tag'),/noindex/);assert.equal(r.headers.get('cache-control'),'no-store');}
for(const path of [index,index+'?q=1','/%5fak-library-pdf-index.json','/_AK-LIBRARY-PDF-INDEX.JSON','/assets/docs/library','/assets/docs/library/','/assets/docs/library/unknown.pdf',fake,active+'?download=1',active.replace('/library/','/%6cibrary/'),active.replace('/library/','/LIBRARY/'),active.replace('/library/','//library/'),active.replace('/library/','/foo%2f..%2flibrary/'),'/library-pdf-source/private.pdf']){
 calls.length=0;await blocked(path);
 if(path===index||path.startsWith('/%5f')||path.startsWith('/_AK'))assert.equal(calls.length,0,'Internal index must not reach binding');
}
assert.equal((await preview.fetch(new Request(origin+active),env)).status,404);
assert.equal((await request(active,{method:'POST'})).status,405);
if(plan.length){
 const f=plan[0],bytes=get(f.path);
 for(const options of [{},{headers:{Accept:'text/markdown'}},{headers:{Range:'bytes=0-9'}}]){
  const r=await request(f.path,options);
  assert.equal(r.status,200);assert.equal(r.headers.get('content-type'),'application/pdf');
  assert.equal(r.headers.get('content-disposition'),'inline; filename="'+f.originalFilename+'"');
  assert.equal(r.headers.get('link'),'<'+origin+f.canonical+'>; rel="canonical"');
  assert.equal(r.headers.get('cache-control'),'no-store');assert.equal(r.headers.get('accept-ranges'),'none');
  assert.match(r.headers.get('x-robots-tag'),/noindex/);assert.equal(r.headers.get('x-content-type-options'),'nosniff');
  assert.deepEqual(Buffer.from(await r.arrayBuffer()),bytes);
 }
 const head=await request(f.path,{method:'HEAD'});assert.equal(head.status,200);assert.equal(head.headers.get('content-length'),String(bytes.length));assert.equal(await head.text(),'');
 for(const m of ['missing-index','corrupt-index','duplicate-index','wrong-type','wrong-length']){mode=m;await blocked(f.path);}
 mode='normal';
 const html=get(f.canonical).toString(),md=get('/_ak-markdown'+f.canonical+'.md').toString();
 assert.ok(html.includes('data-library-pdf=')&&html.includes('href="'+f.path+'"')&&html.includes('download="'+f.originalFilename+'"'));
 assert.ok(md.includes(origin+f.path));assert.ok(!get('/sitemap.xml').toString().includes(f.path));assert.ok(!get('/feed.xml').toString().includes(f.path));
}else await blocked(active);
console.log('LIB-014C: Worker exact path and internal index guards, preview refusal, '+(plan.length?'synthetic byte delivery and withdrawal simulation':'empty manifest refusal')+' passed.');
