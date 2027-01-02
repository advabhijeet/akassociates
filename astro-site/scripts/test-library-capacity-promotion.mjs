import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {PDF_LIMITS,resolveLibraryPdfRelease,resolveLibraryPdfRetention,validatePdfSourceTree,loadLibraryPdfRelease} from '../src/data/library-pdf-release.mjs';
import {recordDigest} from '../src/data/library-release.mjs';
import {PDF_SERVING_LIMITS,serveLibraryPdf} from '../deployment/library-pdf-serving.mjs';
const get=n=>JSON.parse(readFileSync(new URL('../src/data/'+n,import.meta.url),'utf8'));
assert.deepEqual(PDF_LIMITS,PDF_SERVING_LIMITS);
assert.deepEqual(PDF_LIMITS,{files:80,perFile:10485760,total:52428800});
const actual=get('library-records.json'),realRelease=get('library-release.json'),realPdf=get('library-pdf-release.json');
const retained=JSON.parse(readFileSync(new URL('../../docs/cak14a-source-retention.json',import.meta.url),'utf8'));
assert.deepEqual(JSON.parse(readFileSync(new URL('../../docs/cak14-source-promotions.json',import.meta.url),'utf8')),{schemaVersion:1,entries:[]});
assert.equal(resolveLibraryPdfRetention(retained,actual,resolveLibraryPdfRelease(actual,realRelease,realPdf)).length,20);
assert.equal(loadLibraryPdfRelease().length,2);
const day='2027-01-02',sha=b=>createHash('sha256').update(b).digest('hex'),blob=b=>createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
function rec(i,kind='court-source-saved-copy'){
 const id='lib-'+String(900000+i).padStart(6,'0'),docket='TEST '+i+'/2027';
 return {id,slug:'synthetic-capacity-'+i,title:'Synthetic test '+i,type:'judgment',jurisdiction:{country:'India',region:'Synthetic',forum:'Synthetic court'},authority:'Synthetic court',officialNumber:docket,subjects:['other'],tags:['Synthetic'],issuedOn:day,publishedInGazetteOn:null,overview:'Synthetic only.',limitations:'Not an actual judgment.',attribution:'Synthetic court',clearance:{decision:'link-only',approvedOn:day},editorial:{state:'published',publishedAt:day+'T10:00:00Z',modifiedAt:day+'T10:00:00Z'},versions:[{number:1,asOf:day,acquiredOn:day,verifiedOn:day,reviewOn:day,changeNote:'Synthetic only',sources:[{id:'judgment-copy',url:'https://example.gov.in/judgments/'+i+'.pdf',authority:'Synthetic court',citation:docket,kind:'court-order',language:'en',edition:null,pages:1,accessedOn:day,locator:{mode:'direct-document',availability:'accessible',provenance:kind,authenticationNote:'Synthetic only; issuer equivalence not established.',identityVerifiedOn:day,privacyReviewedOn:day}}],status:{state:'verification-pending',scope:'Synthetic only',asOf:day,evidence:['judgment-copy']},effectiveDates:[]}],relations:[],dependencies:[]};
}
const entry=(r,i)=>({instrumentId:r.id,version:1,sourceId:'judgment-copy',sha256:i.toString(16).padStart(64,'0'),byteLength:128,pageCount:1,acquiredOn:day,verifiedOn:day,hostingApprovedOn:day,rightsBasis:'judicial-order',rightsEvidenceUrl:'https://copyright.gov.in/Copyright_Act_1957/chapter_xi.html',rightsScope:'Synthetic only',originalFilename:'synthetic-'+i+'.pdf',copyReview:{privacyApprovedOn:day,copyKind:r.versions[0].sources[0].locator.provenance}});
const approvals=rs=>({schemaVersion:2,enabled:true,records:rs.map(r=>({id:r.id,version:1,sha256:recordDigest(r),approvedOn:day}))});
const rows=Array.from({length:81},(_,i)=>rec(i+1)),files=rows.map(entry);
const plan=resolveLibraryPdfRelease(rows.slice(0,80),approvals(rows.slice(0,80)),{schemaVersion:1,files:files.slice(0,80)});
assert.equal(plan.length,80);
let rejected=0;const reject=fn=>{assert.throws(fn,/Library PDF gate:/);rejected++;};
reject(()=>resolveLibraryPdfRelease(rows,approvals(rows),{schemaVersion:1,files}));
const large=files.slice(0,6).map(f=>({...f,byteLength:PDF_LIMITS.perFile}));
reject(()=>resolveLibraryPdfRelease(rows.slice(0,6),approvals(rows.slice(0,6)),{schemaVersion:1,files:large}));
const index={schemaVersion:1,files:plan.map(({path,canonical,originalFilename,byteLength})=>({path,canonical,originalFilename,byteLength}))};
let data=index;
const origin='https://example.gov.in';
const env={ASSETS:{fetch:async req=>new URL(req.url).pathname==='/_ak-library-pdf-index.json'?Response.json(data):new Response(req.method==='HEAD'?null:Buffer.alloc(128),{headers:{'content-type':'application/pdf','content-length':'128'}})}};
const fetchPath=(path,method='GET')=>serveLibraryPdf(new Request(origin+path,{method}),env);
for(const f of plan){
 const r=await fetchPath(f.path);assert.equal(r.status,200);assert.equal((await r.arrayBuffer()).byteLength,128);
 const h=await fetchPath(f.path,'HEAD');assert.equal(h.status,200);assert.equal(await h.text(),'');assert.match(h.headers.get('x-robots-tag'),/noindex/);
}
for(const mutate of [x=>x.files.push({...x.files[0]}),x=>x.files[79].path=x.files[0].path,x=>x.files[79].byteLength=10485761,x=>x.files.slice(0,6).forEach(f=>f.byteLength=10485760),x=>x.files[79].canonical='https://evil.example/',x=>x.files[79].originalFilename='../x.pdf',x=>x.files[79].unexpected=true]){
 data=structuredClone(index);mutate(data);assert.equal((await fetchPath(plan[0].path)).status,404);rejected++;
}
data=index;assert.equal((await fetchPath(plan[0].path,'POST')).status,405);
assert.equal((await fetchPath(plan[0].path+'?q=1')).status,404);
function pdf(mark){let s='%PDF-1.4\n% '+mark+'\n';const offsets=[];for(const [i,v] of ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 72 72] >>'].entries()){offsets.push(Buffer.byteLength(s));s+=(i+1)+' 0 obj\n'+v+'\nendobj\n';}const at=Buffer.byteLength(s);return Buffer.from(s+'xref\n0 4\n0000000000 65535 f \n'+offsets.map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n'+at+'\n%%EOF\n');}
const bytes=pdf('original'),r=rec(100),original=sha(bytes),rel=r.id+'/v1/judgment-copy-'+original+'.pdf';
const history={status:'proposed IDs; source retention only; not a release manifest',limitations:'Synthetic only',records:[{filename:'synthetic.pdf',sha256:original,bytes:bytes.length,pages:1,citation:['SYNTHETIC'],provenance:'Synthetic only',publication:'not approved',proposed_id:r.id,source_id:'judgment-copy',source_url:r.versions[0].sources[0].url,git_blob_sha:blob(bytes),path:'astro-site/library-pdf-source/'+rel}]};
const e={...entry(r,100),sha256:original,byteLength:bytes.length};
const approved=resolveLibraryPdfRelease([r],approvals([r]),{schemaVersion:1,files:[e]});
const p={instrumentId:r.id,originalSha256:original,originalGitBlobSha:blob(bytes),sourceId:'judgment-copy',version:1,releasedSha256:original,recordSha256:recordDigest(r),approvedOn:day,copyKind:'court-source-saved-copy',evidenceRef:'CAK-SYNTHETIC-100'};
const ledger={schemaVersion:1,entries:[p]};
const before=JSON.stringify(history);
reject(()=>resolveLibraryPdfRetention(history,[r],approved));
for(const mutate of [x=>x.entries[0].recordSha256='0'.repeat(64),x=>x.entries[0].originalSha256='0'.repeat(64),x=>x.entries[0].originalGitBlobSha='0'.repeat(40),x=>x.entries[0].releasedSha256='0'.repeat(64),x=>x.entries[0].approvedOn='2027-01-01',x=>x.entries[0].copyKind='redacted-derivative',x=>x.entries[0].evidenceRef='https://drive.google.com/private',x=>x.entries.push({...p})]){
 const bad=structuredClone(ledger);mutate(bad);reject(()=>resolveLibraryPdfRetention(history,[r],approved,bad));
}
reject(()=>resolveLibraryPdfRetention(history,[],[],ledger));
const held=structuredClone(history);held.records[0].publication='not approved; corrigendum hold';reject(()=>resolveLibraryPdfRetention(held,[r],approved,ledger));
const valid=resolveLibraryPdfRetention(history,[r],approved,ledger);assert.equal(valid[0].releaseStrict,true);assert.equal(JSON.stringify(history),before);
const root=mkdtempSync(join(tmpdir(),'cak14-promotion-'));
try{
 const dest=join(root,...rel.split('/'));mkdirSync(dirname(dest),{recursive:true});writeFileSync(dest,bytes);
 validatePdfSourceTree(root,valid);
 const red=rec(100,'redacted-derivative'),derivative=pdf('redacted'),redFile={...entry(red,100),sha256:sha(derivative),byteLength:derivative.length};
 const redApproved=resolveLibraryPdfRelease([red],approvals([red]),{schemaVersion:1,files:[redFile]});
 const redLedger={schemaVersion:1,entries:[{...p,recordSha256:recordDigest(red),releasedSha256:redFile.sha256,copyKind:'redacted-derivative'}]};
 const redRetention=resolveLibraryPdfRetention(history,[red],redApproved,redLedger);
 assert.equal(redRetention[0].releaseStrict,undefined);
 writeFileSync(join(root,...redApproved[0].relative.split('/')),derivative);
 validatePdfSourceTree(root,[...redApproved,...redRetention]);
 assert.deepEqual(readFileSync(dest),bytes);
}finally{rmSync(root,{recursive:true,force:true});}
console.log('CAK-14 capacity/promotion: 80/80 exact GET and HEAD; '+rejected+' negative cases; immutable originals and empty actual promotion ledger verified.');
