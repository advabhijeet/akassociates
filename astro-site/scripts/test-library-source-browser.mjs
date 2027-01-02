// Disposable CI-only projection; never deploy or publish this working tree.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,rmSync,mkdtempSync,existsSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {createServer} from 'node:http';
import {chromium} from 'playwright';
import {recordDigest,resolveLibraryRelease} from '../src/data/library-release.mjs';
import {resolveLibraryPdfRelease,packageLibraryPdfs} from '../src/data/library-pdf-release.mjs';
assert.equal(process.env.CI,'true');
assert.equal(process.env.AK_SYNTHETIC_SOURCE_BROWSER,'YES');
const names=['library-records.json','library-release.json','library-pdf-release.json'].map(n=>resolve('src/data',n));
const original=names.map(p=>readFileSync(p));
const [records,release,manifest]=original.map(b=>JSON.parse(b));
assert.equal(records.length,8);assert.equal(release.schemaVersion,2);assert.equal(manifest.files.length,2);
const day='2027-01-02';
function fixture(id,slug,docket,mode,availability){
 return {id,slug,title:'Synthetic '+slug+' — test only',type:'judgment',jurisdiction:{country:'India',region:'Synthetic',forum:'Synthetic court'},authority:'Synthetic court',officialNumber:docket,subjects:['other'],tags:['Synthetic'],issuedOn:day,publishedInGazetteOn:null,overview:'Disposable synthetic test only.',limitations:'Not an actual judgment.',attribution:'Synthetic court',clearance:{decision:'link-only',approvedOn:day},editorial:{state:'published',publishedAt:day+'T10:00:00Z',modifiedAt:day+'T10:00:00Z'},versions:[{number:1,asOf:day,acquiredOn:day,verifiedOn:day,reviewOn:day,changeNote:'Synthetic only',sources:[{id:'judgment-copy',url:mode==='official-search-portal'?'https://example.gov.in/casemenu.php':'https://example.gov.in/judgments/test.pdf',authority:'Synthetic court',citation:docket,kind:'court-order',language:'en',edition:null,pages:1,accessedOn:day,locator:{mode,availability,provenance:'court-source-saved-copy',authenticationNote:'Archive hash verified; issuer equivalence not established.',identityVerifiedOn:day,privacyReviewedOn:day,...(mode==='official-search-portal'?{caseSearch:{court:'Synthetic court',docket,cnr:'SYNTHETIC-CNR-7721',orderDate:day}}:{})}}],status:{state:'verification-pending',scope:'Synthetic scope',asOf:day,evidence:['judgment-copy']},effectiveDates:[]}],relations:[],dependencies:[]};
}
const portal=fixture('lib-999990','synthetic-portal-test','TEST 1/2027','official-search-portal','accessible');
const unavailable=fixture('lib-999991','synthetic-unavailable-test','TEST 2/2027','direct-document','unavailable');
const classification=fixture('lib-999992','synthetic-classification-test','TEST 3/2027','direct-document','accessible');
classification.type='classification';classification.jurisdiction={country:'International',region:'International',forum:null};classification.authority='WIPO';classification.attribution='WIPO';const s=classification.versions[0].sources[0];s.url='https://nclpub.wipo.int/enfr/';s.authority='WIPO';s.kind='official-guidance';s.edition='Synthetic edition';delete s.locator;
function pdfBytes(mark){
 let pdf='%PDF-1.4\n% Synthetic '+mark+'\n';const offsets=[];
 for(const [i,body] of ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 72 72] /Resources << >> >>'].entries()){offsets.push(Buffer.byteLength(pdf));pdf+=(i+1)+' 0 obj\n'+body+'\nendobj\n';}
 const start=Buffer.byteLength(pdf);pdf+='xref\n0 4\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n';return Buffer.from(pdf);
}
const added=[portal,unavailable,classification],bytes=new Map(),created=[];
for(const r of added){records.push(r);release.records.push({id:r.id,version:1,sha256:recordDigest(r),approvedOn:day});}
for(const r of [portal,unavailable]){
 const b=pdfBytes(r.id),sha256=createHash('sha256').update(b).digest('hex');
 bytes.set(r.id,b);
 manifest.files.push({instrumentId:r.id,version:1,sourceId:'judgment-copy',sha256,byteLength:b.length,pageCount:1,acquiredOn:day,verifiedOn:day,hostingApprovedOn:day,rightsBasis:'judicial-order',rightsEvidenceUrl:'https://copyright.gov.in/Copyright_Act_1957/chapter_xi.html',rightsScope:'Synthetic test only; not an actual rights clearance.',originalFilename:r.slug+'.pdf',copyReview:{privacyApprovedOn:day,copyKind:'court-source-saved-copy'}});
}
assert.equal(resolveLibraryRelease(records,release,manifest).records.length,9);
const plan=resolveLibraryPdfRelease(records,release,manifest);
const scratch=mkdtempSync(join(tmpdir(),'cak14-browser-'));
let server,browser;
try{
 for(const f of plan.filter(f=>bytes.has(f.instrumentId))){
  const root=resolve('library-pdf-source',f.instrumentId);assert.ok(!existsSync(root));created.push(root);
  const dest=resolve('library-pdf-source',f.relative);mkdirSync(dirname(dest),{recursive:true});writeFileSync(dest,bytes.get(f.instrumentId),{flag:'wx'});
 }
 [records,release,manifest].forEach((v,i)=>writeFileSync(names[i],JSON.stringify(v)));
 const pkg=JSON.parse(readFileSync('node_modules/astro/package.json','utf8')),bin=typeof pkg.bin==='string'?pkg.bin:pkg.bin.astro;
 const build=spawnSync(process.execPath,[resolve('node_modules/astro',bin),'build'],{stdio:'inherit',env:{...process.env,AK_BUILD_TARGET:'production'}});
 if(build.error)throw build.error;assert.equal(build.status,0,'Synthetic Astro build');
 assert.equal(packageLibraryPdfs(scratch).length,4);
 const dist=resolve('dist');
 const mime=p=>p.endsWith('.pdf')?'application/pdf':p.endsWith('.html')?'text/html; charset=utf-8':p.endsWith('.css')?'text/css':p.endsWith('.js')||p.endsWith('.mjs')?'application/javascript':p.endsWith('.json')?'application/json':p.endsWith('.svg')?'image/svg+xml':p.endsWith('.png')?'image/png':p.endsWith('.webp')?'image/webp':'application/octet-stream';
 server=createServer((req,res)=>{try{const pathname=new URL(req.url,'http://127.0.0.1').pathname;const root=pathname.startsWith('/assets/docs/library/')?scratch:dist;const path=resolve(root,'.'+pathname);assert.ok(path.startsWith(root+'/'));const b=readFileSync(path);res.writeHead(200,{'content-type':mime(path),'content-length':b.length});res.end(b);}catch{res.writeHead(404);res.end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({headless:true});
 for(const width of [1280,390]){
  const page=await browser.newPage({viewport:{width,height:900},acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  assert.equal((await page.goto(origin+'/legal-library.html')).status(),200);
  assert.equal(await page.locator('[data-library-record]').count(),9);
  const cls=page.locator('#category-classifications');assert.match(await cls.getByRole('heading',{level:3}).textContent(),/Official classifications/);assert.equal(await cls.locator('[data-library-record]').count(),1);
  await page.getByLabel('Search documents').fill('SYNTHETIC-CNR-7721');await page.waitForFunction(()=>document.querySelector('[data-library-result-count]').textContent==='Showing 1 of 9 documents.');
  assert.deepEqual(await page.locator('[data-library-record]:visible').evaluateAll(nodes=>nodes.map(n=>n.dataset.libraryRecord)),[portal.id]);
  for(const r of [portal,unavailable]){
   const f=plan.find(f=>f.instrumentId===r.id);
   assert.equal((await page.goto(origin+f.canonical)).status(),200);
   const panel=page.locator('[data-library-pdf]');assert.equal(await panel.count(),1);assert.match(await panel.textContent(),/Court-source saved copy/);assert.match(await panel.textContent(),/issuer equivalence not established/);
   assert.match(await page.locator('.instrument-pdf-source').textContent(),r===portal?/Official court search portal/:/direct link unavailable/);
   if(r===portal)assert.match(await page.locator('.instrument-pdf-source').textContent(),/SYNTHETIC-CNR-7721/);
   assert.equal(await panel.getByRole('link',{name:/View PDF/}).getAttribute('href'),f.path);
   const [download]=await Promise.all([page.waitForEvent('download'),panel.getByRole('link',{name:/Download PDF/}).click()]);
   assert.equal(download.suggestedFilename(),f.originalFilename);assert.deepEqual(readFileSync(await download.path()),bytes.get(r.id));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow '+width);
  }
  assert.equal((await page.goto(origin+'/library/'+classification.slug+'.html')).status(),200);assert.match(await page.locator('.instrument-mast').textContent(),/Classification/);assert.equal(await page.locator('[data-library-pdf]').count(),0);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);await page.close();console.log('Synthetic source browser '+width+': classification group, docket search, portal/unavailable labels, exact downloads and no overflow PASS');
 }
}finally{
 if(browser)await browser.close();if(server)await new Promise(r=>server.close(r));
 names.forEach((p,i)=>writeFileSync(p,original[i]));for(const path of created)rmSync(path,{recursive:true,force:true});
 rmSync(scratch,{recursive:true,force:true});rmSync('dist',{recursive:true,force:true});rmSync('.astro',{recursive:true,force:true});
}
console.log('Synthetic projection removed; exact tracked manifests restored; no publication or deployment.');
