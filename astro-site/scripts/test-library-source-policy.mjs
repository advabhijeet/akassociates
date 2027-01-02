import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateLibraryRegistry,assertLibraryHistory} from '../src/data/library-registry.mjs';
import {resolveLibraryRelease,recordDigest} from '../src/data/library-release.mjs';
import {resolveLibraryPdfRelease,PDF_LIMITS} from '../src/data/library-pdf-release.mjs';
import {sourceLinkLabel,sourceDetails,pdfCopyNote} from '../src/data/library-source-policy.mjs';
import {librarySearchEntry,filterLibrary} from '../src/data/library-search.mjs';
const get=n=>JSON.parse(readFileSync(new URL('../src/data/'+n,import.meta.url),'utf8'));
const rows=get('library-records.json'),release=get('library-release.json'),manifest=get('library-pdf-release.json');
const parsed=validateLibraryRegistry(rows);
assert.deepEqual(parsed,rows);
assertLibraryHistory(rows,parsed);
assert.equal(rows.length,8);
assert.equal(resolveLibraryRelease(rows,release).records.length,6);
assert.equal(resolveLibraryPdfRelease(rows,release,manifest).length,2);
assert.deepEqual(PDF_LIMITS,{files:80,perFile:10*1024*1024,total:50*1024*1024});
const day='2027-01-02';
function fixture(){
 const x={id:'lib-999990',slug:'synthetic-portal-test',title:'Synthetic portal fixture',type:'judgment',jurisdiction:{country:'India',region:'Synthetic',forum:'Synthetic court'},authority:'Synthetic court',officialNumber:'TEST 1/2027',subjects:['other'],tags:['Synthetic'],issuedOn:day,publishedInGazetteOn:null,overview:'Synthetic test only.',limitations:'Not an actual judgment.',attribution:'Synthetic court',clearance:{decision:'link-only',approvedOn:day},editorial:{state:'published',publishedAt:day+'T10:00:00Z',modifiedAt:day+'T10:00:00Z'},versions:[{number:1,asOf:day,acquiredOn:day,verifiedOn:day,reviewOn:day,changeNote:'Synthetic only',sources:[{id:'judgment-copy',url:'https://example.gov.in/casemenu.php',authority:'Synthetic court',citation:'TEST 1/2027',kind:'court-order',language:'en',edition:null,pages:1,accessedOn:day,locator:{mode:'official-search-portal',availability:'accessible',provenance:'court-source-saved-copy',authenticationNote:'Archive hash verified; issuer equivalence not established.',identityVerifiedOn:day,privacyReviewedOn:day,caseSearch:{court:'Synthetic court',docket:'TEST 1/2027',cnr:'SYNTHETIC-CNR',orderDate:day}}}],status:{state:'verification-pending',scope:'Synthetic scope',asOf:day,evidence:['judgment-copy']},effectiveDates:[]}],relations:[],dependencies:[]};
 return x;
}
const source=x=>x.versions[0].sources[0];
const approval=x=>({schemaVersion:2,enabled:true,records:[{id:x.id,version:1,sha256:recordDigest(x),approvedOn:day}]});
const file=x=>({schemaVersion:1,files:[{instrumentId:x.id,version:1,sourceId:'judgment-copy',sha256:'a'.repeat(64),byteLength:100,pageCount:1,acquiredOn:day,verifiedOn:day,hostingApprovedOn:day,rightsBasis:'judicial-order',rightsEvidenceUrl:'https://copyright.gov.in/Copyright_Act_1957/chapter_xi.html',rightsScope:'Synthetic approval only',originalFilename:'synthetic-test.pdf',copyReview:{privacyApprovedOn:day,copyKind:source(x).locator.provenance}}]});
let n=0;
const reject=(fn,pattern=/Library (?:registry|release gate|PDF gate):/)=>{assert.throws(fn,pattern);n++;};
const x=fixture(),a=approval(x),f=file(x);
assert.equal(resolveLibraryRelease([x],a,f).records.length,1);
assert.equal(resolveLibraryPdfRelease([x],a,f).length,1);
reject(()=>resolveLibraryRelease([x],a));
reject(()=>resolveLibraryRelease([x],a,{schemaVersion:1,files:[]}));
for(const mutate of [m=>delete m.files[0].copyReview,m=>m.files[0].copyReview.copyKind='issuer-byte-matched',m=>m.files[0].copyReview.privacyApprovedOn='2027-01-03',m=>m.files[0].pageCount=2,m=>m.files[0].sha256='bad',m=>m.files[0].rightsBasis='public-domain',m=>m.files[0].sourceId='wrong',m=>m.files[0].byteLength=PDF_LIMITS.perFile+1,m=>m.files.push(structuredClone(m.files[0]))]){
 const bad=structuredClone(f);mutate(bad);reject(()=>resolveLibraryRelease([x],a,bad));
}
for(const mutate of [y=>delete source(y).locator,y=>delete source(y).locator.caseSearch,y=>source(y).locator.caseSearch.court='Other court',y=>source(y).locator.caseSearch.orderDate='2027-01-01',y=>source(y).locator.provenance='official-link-reference',y=>source(y).locator.privacyReviewedOn='2027-01-03',y=>source(y).url='https://example.com/mirror',y=>source(y).url='https://user@example.gov.in/search',y=>source(y).url='https://example.gov.in/search?token=secret',y=>source(y).locator.authenticationNote='https://drive.google.com/file/d/private',y=>{source(y).locator.mode='direct-document';delete source(y).locator.caseSearch;},y=>source(y).url='https://www.wipo.int/']){
 const bad=fixture();mutate(bad);reject(()=>validateLibraryRegistry([bad]));
}
const direct=fixture();source(direct).url='https://example.gov.in/judgments/test.pdf';source(direct).locator.mode='direct-document';delete source(direct).locator.caseSearch;
assert.equal(resolveLibraryRelease([direct],approval(direct)).records.length,1);
source(direct).locator.availability='unavailable';
reject(()=>resolveLibraryRelease([direct],approval(direct)));
assert.equal(resolveLibraryRelease([direct],approval(direct),file(direct)).records.length,1);
source(direct).locator.availability='not-retested';reject(()=>resolveLibraryRelease([direct],approval(direct)));
const redacted=fixture();source(redacted).locator.provenance='redacted-derivative';assert.equal(resolveLibraryPdfRelease([redacted],approval(redacted),file(redacted)).length,1);assert.match(pdfCopyNote(source(redacted)),/redacted copy/);
assert.match(sourceLinkLabel(source(x),'Official source'),/search portal/);
assert.match(sourceDetails(source(x)),/SYNTHETIC-CNR/);
assert.equal(filterLibrary([librarySearchEntry(x)],{query:'SYNTHETIC-CNR'}).length,1);
const w=fixture();w.type='classification';w.jurisdiction={country:'International',region:'International',forum:null};w.authority='WIPO';w.attribution='WIPO';source(w).url='https://nclpub.wipo.int/enfr/';source(w).authority='WIPO';source(w).kind='official-guidance';source(w).edition='Synthetic edition';delete source(w).locator;
assert.equal(resolveLibraryRelease([w],approval(w)).records.length,1);
reject(()=>resolveLibraryPdfRelease([w],approval(w),file(x)));
for(const mutate of [y=>y.jurisdiction.country='India',y=>source(y).edition=null,y=>source(y).url='https://nclpub.wipo.int.example.com/',y=>y.attribution='Unknown']){
 const bad=structuredClone(w);mutate(bad);reject(()=>validateLibraryRegistry([bad]));
}
console.log('CAK-14 source routes: old records and hosted approvals unchanged; portal and inaccessible link gates, provenance, privacy approval, search and WIPO restrictions; '+n+' negative cases passed. Synthetic fixtures only.');
