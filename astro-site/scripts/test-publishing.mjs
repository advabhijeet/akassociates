import {readFile,writeFile,rm,access,readdir} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';
const fixture=new URL('../src/content/articles/ak-ci-publishing-smoke.md',import.meta.url);
const example=new URL('../src/content/articles/publishing-example.md',import.meta.url);
const output=new URL('../dist/',import.meta.url);
const slug='ak-ci-publishing-smoke';
let text=await readFile(example,'utf8');
text=text.replace('slug: publishing-example','slug: '+slug).replace('draft: true','draft: false').replace('Article title — replace before publishing','CI publishing smoke test').replace('Article SEO title | Chambers of AK','CI publishing smoke test | Chambers of AK').replace('## Article section','## CI fixture heading');
// The homepage displays only the five most recent articles. Give the disposable
// fixture a date strictly later than the newest real publication, without
// changing any real article or depending on the CI runner's clock.
const articlesDir=new URL('../src/content/articles/',import.meta.url);
const legacyFeed=await readFile(new URL('../../feed.xml',import.meta.url),'utf8');
const dates=[...legacyFeed.matchAll(/<pubDate>(.*?)<\/pubDate>/g)].map(m=>Date.parse(m[1]));
for(const file of await readdir(articlesDir,{recursive:true})){
 if(!file.endsWith('.md'))continue;
 const source=await readFile(new URL(file,articlesDir),'utf8');
 const frontmatter=source.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];
 assert.ok(frontmatter,'Missing frontmatter in '+file);
 if(/^draft:\s*true\s*$/m.test(frontmatter))continue;
 const published=frontmatter.match(/^published:\s*["']([^"']+)["']\s*$/m)?.[1];
 assert.ok(published,'Missing publication date in '+file);
 dates.push(Date.parse(published));
}
assert.ok(dates.length>0&&dates.every(Number.isFinite),'Invalid existing publication dates');
const fixtureDate=new Date(Math.floor(Math.max(...dates)/1000)*1000+1000).toISOString().replace(/\.000Z$/,'Z');
for(const field of ['published','modified']){
 const pattern=new RegExp('^'+field+': "[^"]+"
try{
 const build=spawnSync('npm',['run','build'],{stdio:'inherit',shell:process.platform==='win32'});
 assert.equal(build.status,0,'Markdown publication build failed');
 const page=await readFile(new URL('updates/'+slug+'.html',output),'utf8');
 assert.match(page,/CI fixture heading/);
 assert.match(page,/id="ci-fixture-heading"/);
 assert.match(page,/href="#ci-fixture-heading"/);
 assert.match(page,/name="robots" content="noindex,nofollow"/);
 for(const file of ['index.html','legal-updates.html','feed.xml','sitemap.xml'])assert.ok((await readFile(new URL(file,output),'utf8')).includes(slug),'Fixture missing from '+file);
 await assert.rejects(access(new URL('updates/publishing-example.html',output)));
 console.log('New Markdown publication smoke test passed. CI only; never deploy this fixture.');
}finally{
 await rm(fixture,{force:true});
 await rm(output,{recursive:true,force:true});
 await rm(new URL('../.astro/',import.meta.url),{recursive:true,force:true});
}
,'m');
 assert.match(text,pattern);
 text=text.replace(pattern,field+': "'+fixtureDate+'"');
}
await writeFile(fixture,text,{flag:'wx'});
try{
 const build=spawnSync('npm',['run','build'],{stdio:'inherit',shell:process.platform==='win32'});
 assert.equal(build.status,0,'Markdown publication build failed');
 const page=await readFile(new URL('updates/'+slug+'.html',output),'utf8');
 assert.match(page,/CI fixture heading/);
 assert.match(page,/id="ci-fixture-heading"/);
 assert.match(page,/href="#ci-fixture-heading"/);
 assert.match(page,/name="robots" content="noindex,nofollow"/);
 for(const file of ['index.html','legal-updates.html','feed.xml','sitemap.xml'])assert.ok((await readFile(new URL(file,output),'utf8')).includes(slug),'Fixture missing from '+file);
 await assert.rejects(access(new URL('updates/publishing-example.html',output)));
 console.log('New Markdown publication smoke test passed. CI only; never deploy this fixture.');
}finally{
 await rm(fixture,{force:true});
 await rm(output,{recursive:true,force:true});
 await rm(new URL('../.astro/',import.meta.url),{recursive:true,force:true});
}
