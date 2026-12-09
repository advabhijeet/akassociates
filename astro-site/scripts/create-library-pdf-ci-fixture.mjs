// Disposable CI-only test projection; never invoke from a release build.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {createHash} from 'node:crypto';
import {resolveLibraryPdfRelease} from '../src/data/library-pdf-release.mjs';
assert.equal(process.env.CI,'true');assert.equal(process.env.AK_SYNTHETIC_PDF_PROJECTION,'YES');
const data='src/data/',name=data+'library-pdf-release.json',j=p=>JSON.parse(readFileSync(p,'utf8'));
assert.deepEqual(j(name),{schemaVersion:1,files:[]});assert.ok(!existsSync('library-pdf-source'));
let pdf='%PDF-1.4\n';const offsets=[0];
for(const [i,body] of ['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 72 72] /Resources << >> >>'].entries()){
 offsets.push(Buffer.byteLength(pdf));pdf+=(i+1)+' 0 obj\n'+body+'\nendobj\n';
}
const start=Buffer.byteLength(pdf);
pdf+='xref\n0 4\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n';
const bytes=Buffer.from(pdf),sha256=createHash('sha256').update(bytes).digest('hex');
const manifest={schemaVersion:1,files:[{instrumentId:'lib-000008',version:2,sourceId:'original-gazette',sha256,byteLength:bytes.length,pageCount:1,acquiredOn:'2026-12-09',verifiedOn:'2026-12-09',hostingApprovedOn:'2026-12-09',rightsBasis:'gazette-non-act',rightsEvidenceUrl:'https://copyright.gov.in/Copyright_Act_1957/chapter_xi.html',rightsScope:'SYNTHETIC CI FIXTURE ONLY. Not an official PDF and not an actual approval.',originalFilename:'synthetic-fixture.pdf'}]};
const f=resolveLibraryPdfRelease(j(data+'library-records.json'),j(data+'library-release.json'),manifest)[0];
const file=join('library-pdf-source',...f.relative.split('/'));mkdirSync(dirname(file),{recursive:true});writeFileSync(file,bytes,{flag:'wx'});writeFileSync(name,JSON.stringify(manifest));
console.log('Disposable synthetic fixture created; never deploy this working tree.');
