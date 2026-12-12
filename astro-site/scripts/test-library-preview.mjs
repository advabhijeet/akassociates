import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {publishedLibraryRecords} from '../src/data/library-registry.mjs';
import {loadCompleteProvisionRelease} from '../src/data/library-provisions.mjs';
import {provisionNavigation} from '../src/data/library-provision-navigation.mjs';
import {loadLibraryRelease} from '../src/data/library-release.mjs';
const root=new URL('../dist/',import.meta.url);
const records=JSON.parse(await readFile(new URL('../src/data/library-records.json',import.meta.url),'utf8'));
const reviewMode=process.env.AK_LIBRARY_REVIEW==='1'&&process.env.AK_BUILD_TARGET!=='production';
const visible=reviewMode?records:publishedLibraryRecords(records);
const production=process.env.AK_BUILD_TARGET==='production';
const release=loadLibraryRelease();
if(production&&!release.enabled){
 assert.ok(!(await readdir(root)).some(x=>x==='legal-library.html'||x==='library'),'Preview route in production build');
 assert.ok(!(await readFile(new URL('design-system.html',root),'utf8')).includes('href="/legal-library.html"'));
 console.log('LIB-004B: production build excludes preview route and navigation.');
}else{
const page=await readFile(new URL('legal-library.html',root),'utf8');
assert.match(page,/name="robots" content="noindex,nofollow"/);
assert.match(page,/data-library-preview/);
assert.ok(page.includes('data-library-mode="'+(production?'public':reviewMode?'review':'published-only')+'"'));
if(production){assert.match(page,/rel="canonical" href="https:\/\/chambersofak\.in\/legal-library\.html"/);assert.match(page,/Selected legal references/);}else assert.match(page,/Development preview/);
assert.match(page,/id="library-title"/);
assert.ok(page.includes('data-library-count="'+visible.length+'"'));
assert.equal((page.match(/data-library-record="/g)||[]).length,visible.length);
for(const r of records){
 const rendered=page.includes('data-library-record="'+r.id+'"');
 assert.equal(rendered,visible.some(x=>x.id===r.id),'Record visibility '+r.id);
 if(rendered){
  assert.ok(page.includes('id="record-'+r.slug+'"'));
  assert.ok(page.includes('href="/library/'+r.slug+'.html"'));
  const detail=await readFile(new URL('library/'+r.slug+'.html',root),'utf8');
  assert.match(detail,/name="robots" content="noindex,nofollow"/);
  assert.ok(detail.includes('data-library-detail="'+r.id+'"'));
  assert.ok(detail.includes('data-editorial-state="'+r.editorial.state+'"'));
  if(r.editorial.state==='approved')assert.ok(detail.includes('Approved for editorial review'));
  if(production){assert.match(detail,/data-library-mode="public"/);assert.ok(detail.includes('href="https://chambersofak.in/library/'+r.slug+'.html"'));}
  for(const v of r.versions)assert.ok(detail.includes('id="version-'+v.number+'"'));
  for(const other of visible){
   const linked=r.relations.some(rel=>rel.target===other.id)||other.relations.some(rel=>rel.target===r.id);
   if(linked)assert.ok(detail.includes('href="/library/'+other.slug+'.html"'));
  }
  for(const other of records.filter(x=>!visible.some(v=>v.id===x.id)))assert.ok(!detail.includes('/library/'+other.slug+'.html'));
 }else{
  await assert.rejects(readFile(new URL('library/'+r.slug+'.html',root)),{code:'ENOENT'});
 }
}
const ids=[...page.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length,'Duplicate HTML IDs');
for(const m of page.matchAll(/href="#([^"]+)"/g))assert.ok(ids.includes(m[1]),'Broken preview anchor '+m[1]);
// The compact list emits only populated groups; empty category cards/tabs are retired.
const types={legislation:['act','amendment'],rules:['rule','regulation'],notifications:['notification','circular','practice-direction'],decisions:['judgment','order'],forms:['form','specimen'],reference:['fee-schedule','report']};
const groupType=r=>{
 if(r.type!=='amendment')return r.type;
 const targets=r.relations.filter(rel=>rel.type==='amends').map(rel=>records.find(x=>x.id===rel.target)?.type);
 return targets.length&&targets.every(t=>t==='rule'||t==='regulation')?'rule':'amendment';
};
for(const [id,allowed] of Object.entries(types))assert.equal(ids.includes('category-'+id),visible.some(r=>allowed.includes(groupType(r))),'Populated category '+id);
assert.doesNotMatch(page,/data-library-category=|class="library-category-grid/);
assert.equal((page.match(/class="library-record-details"/g)||[]).length,visible.length);
assert.ok(!page.includes('\uFFFD'));
const sitemap=await readFile(new URL('sitemap.xml',root),'utf8');
if(production){const paths=[...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>new URL(m[1]).pathname).filter(p=>p==='/legal-library.html'||p.startsWith('/library/')).sort();assert.deepEqual(paths,[...release.paths,...provisionNavigation(loadCompleteProvisionRelease().orderedRecords,release.records,undefined,true).map(e=>e.href)].sort());}else assert.doesNotMatch(sitemap,/\/legal-library\.html|\/library\//);
assert.ok(!(await readFile(new URL('feed.xml',root),'utf8')).includes('/legal-library.html'));
if(!production)assert.ok((await readFile(new URL('design-system.html',root),'utf8')).includes('href="/legal-library.html"'));
if(production){const tools=await readFile(new URL('legal-tools.html',root),'utf8');assert.ok(tools.includes('href="/legal-library.html"'));}
console.log('LIB-004B: preview directory, '+visible.length+ ' visible records, populated category anchors, tab-free list, release visibility and preview navigation passed.');
}
