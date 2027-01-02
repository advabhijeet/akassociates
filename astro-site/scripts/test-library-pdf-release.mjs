import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,mkdirSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {createHash} from 'node:crypto';
import {PDF_LIMITS,resolveLibraryPdfRelease,validatePdfSourceTree,assertPdfEnvelope,assertRetainedPdfEnvelope,assertNoUnapprovedPdfAssets,loadLibraryPdfRelease,validatePdfBuildInputs,packageLibraryPdfs} from '../src/data/library-pdf-release.mjs';
const get=n=>JSON.parse(readFileSync(new URL('../src/data/'+n,import.meta.url),'utf8'));
const rows=get('library-records.json'),release=get('library-release.json'),empty={schemaVersion:1,files:[]};
assert.deepEqual(loadLibraryPdfRelease(),resolveLibraryPdfRelease(rows,release,get('library-pdf-release.json')));
assert.deepEqual(resolveLibraryPdfRelease(rows,release,empty),[]);
const sha=b=>createHash('sha256').update(b).digest('hex');
// Minimal classic-xref PDF generated in memory; synthetic only, never in Git assets.
function fixture(){
 let pdf='%PDF-1.4\n';const offsets=[0];
 for(const [i,body] of ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 72 72] /Resources << >> >>'].entries()){
  offsets.push(Buffer.byteLength(pdf));pdf+=(i+1)+' 0 obj\n'+body+'\nendobj\n';
 }
 const start=Buffer.byteLength(pdf);
 pdf+='xref\n0 4\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n';
 return Buffer.from(pdf);
}
const bytes=fixture();
const e={instrumentId:'lib-000008',version:2,sourceId:'original-gazette',sha256:sha(bytes),byteLength:bytes.length,pageCount:1,acquiredOn:'2026-12-09',verifiedOn:'2026-12-09',hostingApprovedOn:'2026-12-09',rightsBasis:'gazette-non-act',rightsEvidenceUrl:'https://copyright.gov.in/Copyright_Act_1957/chapter_xi.html',rightsScope:'Synthetic test-only rights assertion; no actual approval.',originalFilename:'synthetic-fixture.pdf'};
const m={schemaVersion:1,files:[e]};
const plan=resolveLibraryPdfRelease(rows,release,m);
assert.equal(plan.length,1);assert.equal(plan[0].canonical,'/library/mediation-act-commencement-so-4384-e-2023.html');
assert.equal(plan[0].path,'/assets/docs/library/lib-000008/v2/original-gazette-'+e.sha256+'.pdf');
assertPdfEnvelope(bytes);
let rejected=0;
function reject(fn){assert.throws(fn,/Library PDF gate:/);rejected++;}
for(const change of [
 x=>x.schemaVersion=2,x=>x.extra=true,x=>x.files[0].path='../bad.pdf',x=>x.files[0].instrumentId='lib-000007',
 x=>x.files[0].instrumentId='lib-000009',x=>x.files[0].version=99,x=>x.files[0].sourceId='missing',
 x=>x.files[0].sourceId='../bad',x=>x.files[0].sha256='bad',x=>x.files[0].pageCount=0,
 x=>x.files[0].byteLength=0,x=>x.files[0].byteLength=PDF_LIMITS.perFile+1,x=>x.files[0].originalFilename='../x.pdf',
 x=>x.files[0].originalFilename='nul.pdf',x=>x.files[0].originalFilename='bad\nname.pdf',
 x=>x.files[0].rightsBasis='public-domain',x=>x.files[0].rightsBasis='judicial-order',
 x=>x.files[0].rightsEvidenceUrl='https://gov.in.evil.example/x',x=>x.files[0].rightsEvidenceUrl='https://gov.in/x?token=a',
 x=>x.files[0].rightsScope='',x=>x.files[0].verifiedOn='2026-02-30',x=>x.files[0].hostingApprovedOn='2026-12-08',
 x=>x.files[0].acquiredOn='2026-12-08',x=>x.files.push({...e}),x=>x.files=Array(PDF_LIMITS.files+1).fill(e)
]){
 const b=structuredClone(m);change(b);reject(()=>resolveLibraryPdfRelease(rows,release,b));
}
// Aggregate cap checked independently of individual cap using six different published sources.
const six=rows.find(r=>r.id==='lib-000004').versions.at(-1).sources.slice(0,6);
assert.equal(six.length,6);
const large={schemaVersion:1,files:six.map((s,i)=>({...e,instrumentId:'lib-000004',sourceId:s.id,sha256:String(i).padStart(64,'0'),byteLength:PDF_LIMITS.perFile,rightsBasis:'documented-permission'}))};
reject(()=>resolveLibraryPdfRelease(rows,release,large));
reject(()=>assertPdfEnvelope(Buffer.from('not a PDF')));
reject(()=>assertPdfEnvelope(Buffer.from(bytes.toString().replace('%%EOF','bad'))));
reject(()=>assertPdfEnvelope(Buffer.from(bytes.toString().replace(/startxref\n\d+/,'startxref\n999999'))));
reject(()=>assertPdfEnvelope(Buffer.from(bytes.toString().replace('/Catalog','/Launch '))));
// CAK-14A: archival-only compatibility for original court PDFs.
const retainedPrefixes=[
 Buffer.alloc(24,0x0a),
 Buffer.from([0xef,0xbb,0xbf])
];

for(const prefix of retainedPrefixes){
 const prefixed=Buffer.concat([prefix,bytes]);

 // Original offset convention.
 assertRetainedPdfEnvelope(prefixed);
 reject(()=>assertPdfEnvelope(prefixed));

 // Offset convention including the leading prefix.
 const adjusted=Buffer.from(
  bytes.toString('latin1').replace(
   /startxref\n([0-9]+)/,
   (_,n)=>'startxref\n'+(Number(n)+prefix.length)
  ),
  'latin1'
 );

 const absolute=Buffer.concat([prefix,adjusted]);
 assertRetainedPdfEnvelope(absolute);
 reject(()=>assertPdfEnvelope(absolute));

 // Invalid content must remain rejected during retention.
 const invalid=Buffer.concat([
  prefix,
  Buffer.from(bytes.toString('latin1').replace('%%EOF','bad'))
 ]);
 reject(()=>assertRetainedPdfEnvelope(invalid));

 const active=Buffer.concat([
  prefix,
  Buffer.from(bytes.toString('latin1').replace('/Catalog','/Launch '))
 ]);
 reject(()=>assertRetainedPdfEnvelope(active));
}

reject(()=>assertRetainedPdfEnvelope(
 Buffer.concat([Buffer.from('unexpected'),bytes])
));

reject(()=>assertRetainedPdfEnvelope(
 Buffer.concat([Buffer.alloc(25,0x0a),bytes])
));

console.log('CAK-14A: archival prefix compatibility and strict release isolation passed.');

const root=mkdtempSync(join(tmpdir(),'library-pdf-test-'));
try{
 const source=join(root,'library-pdf-source'),file=join(source,...plan[0].relative.split('/'));
 reject(()=>validatePdfSourceTree(source,plan));
 mkdirSync(dirname(file),{recursive:true});writeFileSync(file,bytes);validatePdfSourceTree(source,plan);
 writeFileSync(file,Buffer.concat([bytes,Buffer.from('x')]));reject(()=>validatePdfSourceTree(source,plan));
 const tampered=Buffer.from(bytes);tampered[20]^=1;writeFileSync(file,tampered);reject(()=>validatePdfSourceTree(source,plan));
 writeFileSync(file,bytes);writeFileSync(join(source,'extra.txt'),'extra');reject(()=>validatePdfSourceTree(source,plan));rmSync(join(source,'extra.txt'));
 reject(()=>validatePdfSourceTree(source,[]));
 // On Windows, creating symlinks may require developer mode. Directory junctions
 // exercise the same lstat boundary without that privilege.
 const link=join(source,'link');symlinkSync(dirname(file),link,process.platform==='win32'?'junction':'dir');
 reject(()=>validatePdfSourceTree(source,plan));rmSync(link,{recursive:true,force:true});
 const pub=join(root,'public');mkdirSync(join(pub,'assets','judgments'),{recursive:true});
 writeFileSync(join(pub,'assets','judgments','2026-insc-303-sarfaesi-auction-sale.pdf'),bytes);assertNoUnapprovedPdfAssets(pub);
 writeFileSync(join(pub,'extra.PDF'),bytes);reject(()=>assertNoUnapprovedPdfAssets(pub));rmSync(join(pub,'extra.PDF'));
 mkdirSync(join(pub,'assets','docs','library'),{recursive:true});writeFileSync(join(pub,'assets','docs','library','hidden.txt'),'x');reject(()=>assertNoUnapprovedPdfAssets(pub));
 rmSync(pub,{recursive:true,force:true});
 mkdirSync(join(root,'src','data'),{recursive:true});
 for(const [n,v] of [['library-records.json',rows],['library-release.json',release],['library-pdf-release.json',m]])writeFileSync(join(root,'src','data',n),JSON.stringify(v));
 assert.equal(validatePdfBuildInputs(root).length,1);
 const output=join(root,'dist-production');mkdirSync(output);
 assert.equal(packageLibraryPdfs(output,root).length,1);
 assert.deepEqual(readFileSync(join(output,...plan[0].path.slice(1).split('/'))),bytes);
 assert.equal(JSON.parse(readFileSync(join(output,'_ak-library-pdf-index.json'),'utf8')).files[0].path,plan[0].path);
 reject(()=>packageLibraryPdfs(output,root));
 rmSync(output,{recursive:true,force:true});mkdirSync(output);
 rmSync(source,{recursive:true,force:true});writeFileSync(join(root,'src','data','library-pdf-release.json'),JSON.stringify(empty));assert.deepEqual(packageLibraryPdfs(output,root),[]);
}finally{rmSync(root,{recursive:true,force:true});}
console.log('LIB-014B: empty manifest, exact synthetic approval, source integrity, asset isolation, exact packaging and re-packaging refusal and '+rejected+' negative cases passed.');


// CAK-14A: retention manifest regression
{
 const {resolveLibraryPdfRetention}=await import(
  '../src/data/library-pdf-release.mjs'
 );

 const manifest=JSON.parse(readFileSync(
  new URL('../../docs/cak14a-source-retention.json',import.meta.url),
  'utf8'
 ));

 const approved=resolveLibraryPdfRelease(
  rows,release,get('library-pdf-release.json')
 );

 const retained=resolveLibraryPdfRetention(
  manifest,rows,approved
 );

 assert.ok(retained.length>0);
 assert.deepEqual(loadLibraryPdfRelease(),approved);

 let negative=0;

 function rejectRetention(change){
  const candidate=structuredClone(manifest);
  change(candidate);
  assert.throws(
   ()=>resolveLibraryPdfRetention(candidate,rows,approved),
   /Library PDF gate:/
  );
  negative++;
 }

 for(const change of [
  x=>x.status='approved',
  x=>x.extra=true,
  x=>x.records=null,
  x=>x.records[0].publication='approved',
  x=>x.records[0].hostingApprovedOn='2026-12-25',
  x=>x.records[0].proposed_id=rows[0].id,
  x=>x.records[0].proposed_id='../invalid',
  x=>x.records[0].source_id='../invalid',
  x=>x.records[0].path='../invalid.pdf',
  x=>x.records[0].sha256='invalid',
  x=>x.records[0].git_blob_sha='invalid',
  x=>x.records[0].bytes=0,
  x=>x.records[0].pages=-1,
  x=>x.records[0].source_url='https://example.com/file.pdf',
  x=>x.records[0].filename='../invalid.pdf',
  x=>x.records.push(structuredClone(x.records[0])),
  x=>{
   const duplicate=structuredClone(x.records[0]);
   duplicate.proposed_id='lib-999999';
   duplicate.path=duplicate.path.replace(
    x.records[0].proposed_id,'lib-999999'
   );
   x.records.push(duplicate);
  }
 ]){
  rejectRetention(change);
 }

 const sourceRoot=join(process.cwd(),'library-pdf-source');
 validatePdfSourceTree(sourceRoot,[...approved,...retained]);

 assert.throws(
  ()=>validatePdfSourceTree(sourceRoot,approved),
  /Library PDF gate:/
 );

 const badDigest=structuredClone(retained);
 badDigest[0].sha256='0'.repeat(64);

 assert.throws(
  ()=>validatePdfSourceTree(sourceRoot,[...approved,...badDigest]),
  /Library PDF gate:/
 );

 const badBlob=structuredClone(retained);
 badBlob[0].gitBlobSha='0'.repeat(40);

 assert.throws(
  ()=>validatePdfSourceTree(sourceRoot,[...approved,...badBlob]),
  /Library PDF gate:/
 );

 const isolated=mkdtempSync(join(tmpdir(),'cak14a-isolation-'));

 try{
  const output=join(isolated,'production');
  mkdirSync(output);

  const packaged=packageLibraryPdfs(output);

  assert.deepEqual(packaged,approved);

  const index=JSON.parse(readFileSync(
   join(output,'_ak-library-pdf-index.json'),'utf8'
  ));

  assert.equal(index.files.length,approved.length);

  for(const f of retained){
   assert.ok(!index.files.some(
    p=>p.path.includes(f.sha256)
   ));

   assert.throws(
    ()=>readFileSync(join(
     output,'assets/docs/library',f.relative
    )),
    {code:'ENOENT'}
   );
  }

  assertNoUnapprovedPdfAssets(
   output,{production:true,files:approved}
  );

  console.log('CAK-14A retained sources: '+retained.length);
  console.log('CAK-14A approved packaged PDFs: '+packaged.length);
  console.log('CAK-14A retained PDFs packaged: 0');
  console.log('CAK-14A manifest negative cases: '+negative);
  console.log('CAK-14A production packaging isolation: PASS');

 }finally{
  rmSync(isolated,{recursive:true,force:true});
 }
}
