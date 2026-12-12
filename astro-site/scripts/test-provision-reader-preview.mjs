import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {parse} from 'ultrahtml';
import {querySelector,querySelectorAll} from 'ultrahtml/selector';
import {decodeHTML} from 'entities';
import {previewEntries} from '../src/previews/provision-fixtures.mjs';
const root=new URL('../dist/',import.meta.url),entries=previewEntries();
const text=n=>n?.value!==undefined?decodeHTML(n.value):(n?.children||[]).map(text).join('');
const index=await readFile(new URL('annotated-reader-preview.html',root),'utf8');
assert.match(index,/data-provision-preview="true"/);
assert.deepEqual(entries.map(e=>e.record.number),['1','2','15','15A']);
for(const e of entries){
 assert.ok(index.includes('href="'+e.href+'"'));
 const html=await readFile(new URL(e.href.slice(1),root),'utf8'),doc=parse(html);
 assert.match(html,/name="robots" content="noindex,nofollow"/);
 assert.match(html,/data-provision-preview="true"/);
 assert.doesNotMatch(html,/rel="canonical"/);
 assert.equal(text(querySelector(doc,'[data-statutory-text]')),e.snapshot.text);
 assert.equal(querySelectorAll(doc,'h1').length,1);
 assert.equal(querySelectorAll(doc,'[data-provision-item]').length,4);
 assert.equal(querySelectorAll(doc,'[aria-current="page"]').length,1);
 for(const n of querySelectorAll(doc,'a[href]')){
  const h=decodeHTML(n.attributes.href);
  if(h.startsWith('#'))assert.ok(querySelectorAll(doc,'[id]').some(x=>x.attributes.id===h.slice(1)),'Broken reader anchor '+h);
  if(h.startsWith('/annotated-reader-preview'))await readFile(new URL(h.slice(1),root));
 }
 if(e.previous)assert.ok(html.includes('href="'+e.previous.href+'"'));
 if(e.next)assert.ok(html.includes('href="'+e.next.href+'"'));
}
console.log('LIB-017B.1: four synthetic provision pages, exact text, ordering, links, noindex, and preview isolation verified.');
