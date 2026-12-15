import assert from 'node:assert/strict';
import {readFile,mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {generateMarkdown} from './generate-markdown.mjs';
import productionWorker from '../deployment/production-worker.mjs';
import {parse} from 'ultrahtml';
import {querySelector,querySelectorAll} from 'ultrahtml/selector';
import {decodeHTML} from 'entities';
import {previewEntries} from '../src/previews/provision-fixtures.mjs';
import {draftPreview,draftEntries} from '../src/previews/msmed-draft-preview.mjs';
const root=new URL('../dist/',import.meta.url),entries=draftPreview?draftEntries():previewEntries();
const text=n=>n?.value!==undefined?decodeHTML(n.value):(n?.children||[]).map(text).join('');
const index=await readFile(new URL('annotated-reader-preview.html',root),'utf8');
assert.match(index,/data-provision-preview="true"/);
assert.equal(entries.length,draftPreview?36:4);
if(!draftPreview)assert.deepEqual(entries.map(e=>e.record.number),['1','2','15','15A']);
if(draftPreview){
 const byNumber=n=>entries.find(e=>e.record.number===n);
 const s21=byNumber('21');
 assert.match(s21.snapshot.text,/Joint Director/);
 assert.doesNotMatch(s21.snapshot.text,/Director of Industries/);
 assert.match(s21.snapshot.statusNote,/Review snapshot 2026-12-15/);
 assert.equal(s21.record.draftAlternatives.length,1);
 assert.match(s21.record.draftAlternatives[0].text,/Director of Industries/);
 assert.match(s21.record.draftAlternatives[0].status,/Historical version/);
 assert.match(s21.record.draftAlternatives[0].status,/2026-12-15/);
 assert.match(byNumber('18').snapshot.text,/conduct conciliation/);
 assert.equal(byNumber('18').record.draftAlternatives.length,2);
 assert.equal(byNumber('19').record.draftAlternatives.length,1);
 assert.match(byNumber('18A').snapshot.statusNote,/Do not describe as available remedy/);
 assert.equal(entries.reduce((n,e)=>n+1+e.record.draftAlternatives.length,0),40);
 assert.ok(entries.every(e=>e.snapshot.status==='verification-pending'&&e.snapshot.verifiedOn===null));
}

for(const e of entries){
 assert.ok(index.includes('href="'+e.href+'"'));
 const html=await readFile(new URL(e.href.slice(1),root),'utf8'),doc=parse(html);
 assert.match(html,/name="robots" content="noindex,nofollow"/);
 assert.match(html,/data-provision-preview="true"/);
 assert.doesNotMatch(html,/rel="canonical"/);
 assert.equal(text(querySelector(doc,'[data-statutory-text]')),e.snapshot.text);
 assert.equal(querySelectorAll(doc,'h1').length,1);
 assert.equal(querySelectorAll(doc,'[data-provision-item]').length,entries.length);
 if(draftPreview){assert.match(html,/data-msmed-draft="true"/);assert.match(html,/Editorial draft — not approved statutory text/);assert.doesNotMatch(html,/· Verified <time/);assert.equal(querySelectorAll(doc,'#legal-status pre.statute-block').length,e.record.draftAlternatives.filter(v=>v.text).length);}
 assert.deepEqual(querySelectorAll(doc,'[data-provision-item]').map(n=>text(n).trim()),entries.map(p=>p.label),'Sidebar must show section numbers only');
 assert.equal(querySelectorAll(doc,'[aria-current="page"]').length,1);
 for(const n of querySelectorAll(doc,'a[href]')){
  const h=decodeHTML(n.attributes.href);
  if(h.startsWith('#'))assert.ok(querySelectorAll(doc,'[id]').some(x=>x.attributes.id===h.slice(1)),'Broken reader anchor '+h);
  if(h.startsWith('/annotated-reader-preview'))await readFile(new URL(h.slice(1),root));
 }
 if(e.previous)assert.ok(html.includes('href="'+e.previous.href+'"'));
 if(e.next)assert.ok(html.includes('href="'+e.next.href+'"'));
}
console.log('LIB-017 reader: '+entries.length+' review pages, exact candidate text, ordering, links, noindex and isolation verified.');

// Exercise nested Markdown and worker negotiation entirely in an ephemeral
// directory/mock asset binding. No synthetic public release is built.
const dir=await mkdtemp(resolve(tmpdir(),'cak-provision-md-'));
try{
 const path='/library/synthetic-reader-example/section-15.html',url='https://chambersofak.in'+path;
 const e=entries.find(x=>x.record.number==='15');
 const html=await readFile(new URL(e.href.slice(1),root),'utf8');
 await mkdir(resolve(dir,'library/synthetic-reader-example'),{recursive:true});
 await writeFile(resolve(dir,'.'+path),html);
 await generateMarkdown(dir,[url]);
 const mdPath='/_ak-markdown'+path+'.md',md=await readFile(resolve(dir,'.'+mdPath),'utf8');
 assert.ok(md.includes('~~~\n'+e.snapshot.text+'\n~~~'),'Exact statutory wording in Markdown');
 assert.ok(md.includes(e.commentary.explanation));
 const assets=new Map([[path,html],[mdPath,md],['/404.html','Not found'],['/annotated-reader-preview/section-15.html','Synthetic leak test']]);
 const env={ASSETS:{fetch:async req=>{const p=new URL(req.url).pathname;return new Response(req.method==='HEAD'?null:assets.get(p)??'Not found',{status:assets.has(p)?200:404,headers:{'Content-Type':'text/html'}});}}};
 const fetch=(p,accept='text/html',method='GET')=>productionWorker.fetch(new Request('https://chambersofak.in'+p,{method,headers:{Accept:accept}}),env);
 assert.equal((await fetch(path)).status,200);
 const negotiated=await fetch(path,'text/markdown');assert.equal(negotiated.status,200);assert.match(negotiated.headers.get('Content-Type'),/text\/markdown/);assert.equal(await negotiated.text(),md);
 const head=await fetch(path,'text/markdown','HEAD');assert.equal(head.status,200);assert.equal(await head.text(),'');
 assert.equal((await fetch(path.replace(/\.html$/,''))).status,301);
 assert.equal((await fetch(mdPath)).status,404);
 assert.equal((await fetch('/annotated-reader-preview/section-15.html')).status,404);
 console.log('LIB-017B.2: nested Markdown exact-text parity, GET/HEAD negotiation, canonical redirect and preview isolation passed (mock assets only).');
}finally{await rm(dir,{recursive:true,force:true});}
