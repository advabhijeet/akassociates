// Test harness only: write synthetic provision approvals into a disposable
// detached runner worktree, never the checked-out research or production data.
import assert from 'node:assert/strict';
import {readFile,writeFile,stat,readdir} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {execFileSync,spawnSync} from 'node:child_process';
import {parse} from 'ultrahtml';
import {querySelector,querySelectorAll} from 'ultrahtml/selector';
import {decodeHTML} from 'entities';
import {recordDigest,resolveLibraryRelease} from '../src/data/library-release.mjs';
import {textDigest,resolveCompleteProvisionRelease} from '../src/data/library-provisions.mjs';
import {provisionPath} from '../src/data/library-provision-navigation.mjs';
import {markdownPath} from '../deployment/markdown-negotiation.mjs';
assert.equal(process.env.CI,'true');
assert.equal(process.env.AK_EPHEMERAL_PROVISION_TEST,'1');
const worktree=resolve('..'),runner=resolve(process.env.RUNNER_TEMP||'.');
assert.ok(worktree.startsWith(runner+sep+'cak-enabled.'),'Not an isolated fixture worktree');
assert.ok((await stat(resolve(worktree,'.git'))).isFile(),'Must be a git worktree');
assert.equal(spawnSync('git',['symbolic-ref','-q','HEAD']).status,1,'Must be detached');
const names=['library-provisions.json','library-provisions-release.json','library-provision-inventory.json'];
const path=n=>resolve('src/data',n),json=async n=>JSON.parse(await readFile(path(n),'utf8'));
assert.deepEqual(await json(names[0]),[]);
assert.deepEqual(await json(names[1]),{schemaVersion:1,enabled:false,records:[]});
assert.deepEqual(await json(names[2]),{schemaVersion:1,inventories:[]});
const reg=await json('library-records.json'),rel=await json('library-release.json');
const p=resolveLibraryRelease(reg,rel).records.find(x=>x.id==='lib-000010');
assert.ok(p);
const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const pv=p.versions.at(-1),review=pv.reviewOn;
assert.ok(day<=review,'Fixture requires current parent review; do not bypass the legal-currency gate');
const source={type:'instrument-source',instrumentId:p.id,instrumentVersion:pv.number,sourceId:pv.sources[0].id,pinpoint:'SYNTHETIC TEST ONLY — not a citation to real statutory wording'};
const identity=n=>({instrumentId:p.id,kind:'section',number:String(n),territory:'india'});
const rows=Array.from({length:36},(_,i)=>{
 const n=900001+i,wording='SYNTHETIC TEST ONLY — NOT LEGISLATION '+n+'.\n\n(1) Fixture text and exact whitespace.\n    (a) Indented example.\n    (b) Second example.';
 const s={version:1,heading:'Synthetic fixture '+n,language:'en',text:wording,textSha256:textDigest(wording),representation:'source-transcription',formattingNote:'Test-only fictional text.',sourceEvidence:[source],legalEvidence:[source],status:'historical',statusNote:'Synthetic status, not a legal conclusion.',effectiveFrom:null,effectiveUntil:null,verifiedOn:day,reviewOn:review};
 const c={version:1,statutoryVersion:1,statutorySha256:s.textSha256,explanation:'Test-only fictional commentary. This does not interpret any actual legislation.',subsections:[{label:'(1)',explanation:'Synthetic subsection explanation.'}],illustrations:['Test-only illustration.'],judgments:[],qualifications:['Disposable test data only.'],related:i<35?[identity(n+1)]:[],dependencies:[],evidence:[source],verifiedOn:day,reviewOn:review};
 const row={...identity(n),snapshots:[s],commentaries:[c]};
 if(i===0){
  const s2={...s,version:2,text:s.text+'\n\n(2) Synthetic second version.'};s2.textSha256=textDigest(s2.text);
  row.snapshots.push(s2);row.commentaries.push({...c,version:2,statutoryVersion:2,statutorySha256:s2.textSha256,explanation:'Synthetic revised commentary.'});
 }
 if(i===1){
  Object.assign(s,{status:'operative',effectiveFrom:'2006-10-02'});
  const alternative={...s,version:2,status:'awaiting-commencement',effectiveFrom:null,text:s.text+'\n\nSynthetic enacted alternative.'};alternative.textSha256=textDigest(alternative.text);
  row.snapshots.push(alternative);row.primaryStatutoryVersion=1;
 }
 return row;
});
const approval={schemaVersion:1,enabled:true,records:rows.map(r=>({provision:identity(r.number),statutoryVersion:r.primaryStatutoryVersion??r.snapshots.at(-1).version,commentaryVersion:r.commentaries.at(-1).version,provisionSha256:recordDigest(r),parentVersion:pv.number,parentSha256:recordDigest(p),approvedOn:day}))};
const inv={instrumentId:p.id,parentSha256:recordDigest(p),verifiedOn:day,reviewOn:review,evidence:[source],entries:rows.map(r=>({...identity(r.number),disposition:'text'}))};
const catalog={schemaVersion:1,inventories:[{inventory:inv,sha256:recordDigest(inv),approvedOn:day}]};
assert.equal(resolveCompleteProvisionRelease(rows,approval,catalog,reg,rel,day).orderedRecords.length,36);
for(const [i,value] of [rows,approval,catalog].entries())await writeFile(path(names[i]),JSON.stringify(value,null,2)+'\n');
execFileSync('npm',['run','build:production'],{stdio:'inherit',env:{...process.env,AK_PROVISION_PREVIEW:'0',AK_MSMED_DRAFT_PREVIEW:'0'}});
const out=resolve('dist-production'),origin='https://chambersofak.in',manifest=JSON.parse(await readFile(resolve(out,'release-manifest.json'),'utf8'));
const expected=rows.map(r=>provisionPath(r,p));
assert.equal(Object.keys(manifest.urls).length,155);
assert.deepEqual(Object.keys(manifest.urls).filter(u=>u.startsWith(origin+'/library/'+p.slug+'/')).sort(),expected.map(x=>origin+x).sort());
const parent=await readFile(resolve(out,'library',p.slug+'.html'),'utf8');
const text=n=>n?.value!==undefined?decodeHTML(n.value):(n?.children||[]).map(text).join('');
for(const [i,r] of rows.entries()){
 const href=expected[i],html=await readFile(resolve(out,'.'+href),'utf8'),doc=parse(html);
 assert.ok(parent.includes('href="'+href+'"'),'Missing parent navigation');
 assert.match(html,/data-library-mode="public"/);assert.doesNotMatch(html,/data-provision-preview|data-msmed-draft/);
 assert.equal(querySelectorAll(doc,'[data-provision-item]').length,36);
 assert.equal(text(querySelector(doc,'[data-statutory-text]')),r.snapshots[(r.primaryStatutoryVersion??r.snapshots.length)-1].text);
 assert.equal(querySelectorAll(doc,'#legal-status pre.statute-block').length,r.snapshots.length-1);
 const md=await readFile(resolve(out,'.'+markdownPath(href)),'utf8');
 for(const s of r.snapshots)assert.ok(md.includes('~~~\n'+s.text+'\n~~~'),'Exact wording not preserved in Markdown');
}
assert.ok(!(await readdir(out)).some(x=>x.startsWith('annotated-reader-preview')));
console.log('LIB-017 enabled fixture: 36 nested pages, 155 canonicals, parent links, exact HTML/Markdown text and historical versions passed. Test-only workspace; no artifacts or deployment.');
