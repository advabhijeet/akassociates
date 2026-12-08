import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {publishedLibraryRecords} from '../src/data/library-registry.mjs';
const root=new URL('../dist/',import.meta.url);
const records=JSON.parse(await readFile(new URL('../src/data/library-records.json',import.meta.url),'utf8'));
const published=publishedLibraryRecords(records);
if(process.env.AK_BUILD_TARGET==='production'){
 assert.ok(!(await readdir(root)).some(x=>x==='legal-library.html'||x==='library'),'Preview route in production build');
 assert.ok(!(await readFile(new URL('design-system.html',root),'utf8')).includes('href="/legal-library.html"'));
 console.log('LIB-004B: production build excludes preview route and navigation.');
}else{
const page=await readFile(new URL('legal-library.html',root),'utf8');
assert.match(page,/name="robots" content="noindex,nofollow"/);
assert.match(page,/data-library-preview/);
assert.match(page,/Development preview/);
assert.match(page,/id="library-title"/);
assert.ok(page.includes('data-library-count="'+published.length+'"'));
assert.equal((page.match(/data-library-record="/g)||[]).length,published.length);
for(const r of records){
 const rendered=page.includes('data-library-record="'+r.id+'"');
 assert.equal(rendered,r.editorial.state==='published','Record visibility '+r.id);
 if(rendered){
  assert.ok(page.includes('id="record-'+r.slug+'"'));
  assert.ok(page.includes('href="/library/'+r.slug+'.html"'));
  const detail=await readFile(new URL('library/'+r.slug+'.html',root),'utf8');
  assert.match(detail,/name="robots" content="noindex,nofollow"/);
  assert.ok(detail.includes('data-library-detail="'+r.id+'"'));
  for(const v of r.versions)assert.ok(detail.includes('id="version-'+v.number+'"'));
  for(const other of published){
   const linked=r.relations.some(rel=>rel.target===other.id)||other.relations.some(rel=>rel.target===r.id);
   if(linked)assert.ok(detail.includes('href="/library/'+other.slug+'.html"'));
  }
  for(const other of records.filter(x=>x.editorial.state!=='published'))assert.ok(!detail.includes('/library/'+other.slug+'.html'));
 }else{
  await assert.rejects(readFile(new URL('library/'+r.slug+'.html',root)),{code:'ENOENT'});
 }
}
const ids=[...page.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
assert.equal(new Set(ids).size,ids.length,'Duplicate HTML IDs');
for(const m of page.matchAll(/href="#([^"]+)"/g))assert.ok(ids.includes(m[1]),'Broken preview anchor '+m[1]);
for(const id of ['legislation','rules','notifications','decisions','forms','reference'])assert.ok(ids.includes('category-'+id));
assert.ok(!page.includes('\uFFFD'));
assert.doesNotMatch(await readFile(new URL('sitemap.xml',root),'utf8'),/\/legal-library\.html|\/library\//);
assert.ok(!(await readFile(new URL('feed.xml',root),'utf8')).includes('/legal-library.html'));
assert.ok((await readFile(new URL('design-system.html',root),'utf8')).includes('href="/legal-library.html"'));
console.log('LIB-004B: preview directory, '+published.length+' published records, category anchors, release visibility and preview navigation passed.');
}
