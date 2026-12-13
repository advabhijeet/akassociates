import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {recordDigest,resolveLibraryRelease} from '../src/data/library-release.mjs';
import {textDigest,validateProvisionRegistry,assertProvisionHistory,resolveProvisionRelease,resolveCompleteProvisionRelease} from '../src/data/library-provisions.mjs';
const json=name=>JSON.parse(readFileSync(new URL('../src/data/'+name,import.meta.url),'utf8'));
const registry=json('library-records.json'),release=json('library-release.json');
const parent=resolveLibraryRelease(registry,release).records.find(r=>r.id==='lib-000010');
assert.ok(parent,'MSMED parent must already be released');
const pv=parent.versions.at(-1);
const verified=pv.verifiedOn,review=pv.reviewOn;
const evidence={type:'instrument-source',instrumentId:parent.id,instrumentVersion:pv.number,sourceId:pv.sources[0].id,pinpoint:'Synthetic test pinpoint; not an assertion about real law.'};
const fixture=()=>({
 instrumentId:parent.id,kind:'section',number:'999999A',territory:'india',
 snapshots:[{version:1,heading:'Synthetic test only',language:'en',text:'Synthetic statutory text.\n(1) Synthetic subsection.',textSha256:textDigest('Synthetic statutory text.\n(1) Synthetic subsection.'),representation:'source-transcription',formattingNote:'Synthetic fixture; no real statutory text.',sourceEvidence:[structuredClone(evidence)],legalEvidence:[structuredClone(evidence)],status:'historical',statusNote:'Synthetic status only.',effectiveFrom:null,effectiveUntil:null,verifiedOn:verified,reviewOn:review}],
 commentaries:[{version:1,statutoryVersion:1,statutorySha256:textDigest('Synthetic statutory text.\n(1) Synthetic subsection.'),explanation:'Original synthetic explanation for tests.',subsections:[{label:'(1)',explanation:'Synthetic explanation.'}],illustrations:[],judgments:[],qualifications:[],related:[],dependencies:[],evidence:[structuredClone(evidence)],verifiedOn:verified,reviewOn:review}]
});
const approval=(r,p=parent)=>({schemaVersion:1,enabled:true,records:[{provision:{instrumentId:r.instrumentId,kind:r.kind,number:r.number,territory:r.territory},statutoryVersion:r.snapshots.at(-1).version,commentaryVersion:r.commentaries.at(-1).version,provisionSha256:recordDigest(r),parentVersion:p.versions.at(-1).number,parentSha256:recordDigest(p),approvedOn:p.clearance.approvedOn}]});
const validate=rows=>validateProvisionRegistry(rows,registry,release);
const resolve=(rows,a)=>resolveProvisionRelease(rows,a,registry,release);
const reject=(name,change)=>test(name,()=>{const r=fixture();change(r);assert.throws(()=>validate([r]),/Provision registry:/);});
test('on-disk complete release is internally valid',()=>{
 const rows=json('library-provisions.json'),a=json('library-provisions-release.json'),i=json('library-provision-inventory.json');
 const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 assert.equal(resolveCompleteProvisionRelease(rows,a,i,registry,release,day).enabled,a.enabled);
});
test('synthetic exact approval works without altering parent',()=>{const r=fixture();assert.equal(validate([r]).length,1);assert.equal(resolve([r],approval(r)).records.length,1);});
test('disabled manifest rejects content and approvals',()=>{const r=fixture();assert.throws(()=>resolve([r],{schemaVersion:1,enabled:false,records:[]}),/disabled release/);assert.throws(()=>resolve([], {...approval(r),enabled:false}),/disabled release/);});
test('duplicate identities rejected',()=>assert.throws(()=>validate([fixture(),fixture()]),/duplicate provision/));
test('typed numbers and territorial variants are distinct',()=>{const r=fixture(),s=fixture(),t=fixture();s.number='43-I';t.territory='bihar';assert.equal(validate([r,s,t]).length,3);});
reject('missing parent',r=>r.instrumentId='lib-999999');
reject('approved but unreleased parent',r=>r.instrumentId='lib-000007');
reject('noncontiguous statute version',r=>r.snapshots[0].version=2);
reject('noncontiguous commentary version',r=>r.commentaries[0].version=2);
reject('changed exact statutory wording',r=>r.snapshots[0].text+=' ');
reject('CR line endings rejected',r=>{r.snapshots[0].text+='\\r'.replace('\\r','\r');r.snapshots[0].textSha256=textDigest(r.snapshots[0].text);});
reject('bad calendar date',r=>r.snapshots[0].verifiedOn='2025-02-30');
reject('review before verification',r=>r.snapshots[0].reviewOn='1900-01-01');
reject('impossible effective interval',r=>{r.snapshots[0].effectiveFrom='2025-01-02';r.snapshots[0].effectiveUntil='2025-01-01';});
reject('operative without commencement',r=>r.snapshots[0].status='operative');
reject('future operative commencement',r=>{r.snapshots[0].status='operative';r.snapshots[0].effectiveFrom='2099-01-01';});
reject('unknown evidence source',r=>r.snapshots[0].sourceEvidence[0].sourceId='missing');
reject('unknown evidence version',r=>r.snapshots[0].legalEvidence[0].instrumentVersion=999);
reject('duplicate evidence',r=>r.snapshots[0].sourceEvidence.push(structuredClone(evidence)));
reject('unsafe external source',r=>r.commentaries[0].evidence=[{type:'official-source',url:'https://example.gov.in.example.com/test',title:'Test',pinpoint:'p1',accessedOn:verified}]);
reject('credential URL',r=>r.commentaries[0].evidence=[{type:'official-source',url:'https://user@example.gov.in/test',title:'Test',pinpoint:'p1',accessedOn:verified}]);
reject('future source access',r=>r.commentaries[0].evidence=[{type:'official-source',url:'https://example.gov.in/test',title:'Test',pinpoint:'p1',accessedOn:'2099-01-01'}]);
reject('private path marker',r=>r.commentaries[0].explanation='sandbox:/mnt/data/example');
reject('unknown private field',r=>r.privatePath='hidden');
reject('raw HTML',r=>r.commentaries[0].explanation='<script>alert(1)</script>');
reject('wrong commentary snapshot digest',r=>r.commentaries[0].statutorySha256='0'.repeat(64));
reject('unknown commentary snapshot',r=>r.commentaries[0].statutoryVersion=2);
reject('copied statutory text is not commentary',r=>r.commentaries[0].explanation=r.snapshots[0].text);
reject('self related provision',r=>r.commentaries[0].related=[approval(r).records[0].provision]);
reject('unknown related provision',r=>r.commentaries[0].related=[{instrumentId:parent.id,kind:'section',number:'999998',territory:'india'}]);
reject('private dependency route',r=>r.commentaries[0].dependencies=[{href:'/private/client.html',reason:'Test'}]);
test('commentary may append independently',()=>{const r=fixture(),n=structuredClone(r);n.commentaries.push({...structuredClone(r.commentaries[0]),version:2,explanation:'Revised synthetic explanation.'});assert.doesNotThrow(()=>assertProvisionHistory([r],[n],registry,release));assert.throws(()=>resolve([n],approval(r)),/stale provision approval/);assert.equal(resolve([n],approval(n)).records.length,1);});
test('statute may append but needs newly bound commentary',()=>{const r=fixture(),n=structuredClone(r),s={...structuredClone(r.snapshots[0]),version:2,text:'New synthetic wording.'};s.textSha256=textDigest(s.text);n.snapshots.push(s);assert.doesNotThrow(()=>assertProvisionHistory([r],[n],registry,release));assert.throws(()=>resolve([n],approval(n)),/stale provision approval/);n.commentaries.push({...structuredClone(r.commentaries[0]),version:2,statutoryVersion:2,statutorySha256:s.textSha256});assert.equal(resolve([n],approval(n)).records.length,1);});
test('historical text or commentary cannot be rewritten',()=>{const r=fixture(),n=structuredClone(r);n.commentaries[0].explanation='Silent change.';assert.throws(()=>assertProvisionHistory([r],[n],registry,release),/historical snapshot/);const v=structuredClone(r);v.snapshots[0].statusNote='Silent status change.';assert.throws(()=>assertProvisionHistory([r],[v],registry,release),/historical snapshot/);assert.throws(()=>assertProvisionHistory([r],[],registry,release),/identity removed/);});
test('unresolved status cannot be released even with matching hash',()=>{const r=fixture();r.snapshots[0].status='verification-pending';assert.throws(()=>resolve([r],approval(r)),/unresolved statutory status/);});
test('approval date cannot precede verification',()=>{const r=fixture(),a=approval(r);a.records[0].approvedOn='1900-01-01';assert.throws(()=>resolve([r],a),/approval outside/);});
test('duplicate and mismatched release entries fail',()=>{const r=fixture(),a=approval(r);a.records.push(structuredClone(a.records[0]));assert.throws(()=>resolve([r],a),/exact provision set/);const b=approval(r);b.records[0].parentSha256='0'.repeat(64);assert.throws(()=>resolve([r],b),/stale parent/);});
test('parent digest change invalidates provision release even if parent remains published',()=>{const r=fixture(),a=approval(r),next=structuredClone(registry),nextRelease=structuredClone(release),p=next.find(x=>x.id===parent.id);p.overview+=' Synthetic test change.';nextRelease.records.find(x=>x.id===p.id).sha256=recordDigest(p);assert.throws(()=>resolveProvisionRelease([r],a,next,nextRelease),/stale parent approval/);});
test('related approved provision resolves',()=>{const r=fixture(),s=fixture();s.number='999998';r.commentaries[0].related=[approval(s).records[0].provision];assert.equal(validate([r,s]).length,2);});

const asOf=parent.clearance.approvedOn;
const identity=r=>({instrumentId:r.instrumentId,kind:r.kind,number:r.number,territory:r.territory});
const batchApproval=rows=>({schemaVersion:1,enabled:true,records:rows.flatMap(r=>approval(r).records)});
const catalog=rows=>{
 const inventory={instrumentId:parent.id,parentSha256:recordDigest(parent),verifiedOn:verified,reviewOn:review,evidence:[structuredClone(evidence)],entries:rows.map(r=>({...identity(r),disposition:r.snapshots.at(-1).status==='omitted'?'omission':'text'}))};
 return {schemaVersion:1,inventories:[{inventory,sha256:recordDigest(inventory),approvedOn:asOf}]};
};
const complete=(rows,a,i,day=asOf)=>resolveCompleteProvisionRelease(rows,a,i,registry,release,day);
test('complete inventory preserves reviewed sequence including schedule',()=>{const r=fixture(),s=fixture();s.kind='schedule';s.number='II';assert.deepEqual(complete([r,s],batchApproval([r,s]),catalog([s,r])).orderedRecords.map(x=>x.kind),['schedule','section']);});
test('incomplete edition cannot publish even with valid page approval',()=>{const r=fixture(),s=fixture();s.number='999998';assert.throws(()=>complete([r],batchApproval([r]),catalog([r,s])),/missing, duplicate or foreign expected provision/);});
test('unlisted section rejected',()=>{const r=fixture(),s=fixture();s.number='999998';assert.throws(()=>complete([r,s],batchApproval([r,s]),catalog([r])),/unexpected provision/);});
test('inventory tampering rejected',()=>{const r=fixture(),i=catalog([r]);i.inventories[0].inventory.entries[0].number='999998';assert.throws(()=>complete([r],batchApproval([r]),i),/stale Act inventory/);});
test('stale inventory or parent review rejects release',()=>{const r=fixture(),i=catalog([r]);assert.throws(()=>complete([r],batchApproval([r]),i,'2099-12-31'),/review window/);});
test('omitted provisions require explicit omission representation and inventory entry',()=>{const r=fixture();r.snapshots[0].status='omitted';assert.throws(()=>validate([r]),/omission notice/);r.snapshots[0].representation='omission-notice';assert.equal(complete([r],batchApproval([r]),catalog([r])).orderedRecords.length,1);const i=catalog([r]);i.inventories[0].inventory.entries[0].disposition='text';i.inventories[0].sha256=recordDigest(i.inventories[0].inventory);assert.throws(()=>complete([r],batchApproval([r]),i),/disposition mismatch/);});
test('disabled release rejects approved Act inventory',()=>{assert.throws(()=>complete([],{schemaVersion:1,enabled:false,records:[]},catalog([fixture()])),/disabled release/);});

function withFuture(){
 const r=fixture();
 Object.assign(r.snapshots[0],{status:'operative',effectiveFrom:'2006-10-02'});
 const s={...structuredClone(r.snapshots[0]),version:2,status:'awaiting-commencement',effectiveFrom:null,text:'Synthetic enacted alternative.'};s.textSha256=textDigest(s.text);
 r.snapshots.push(s);r.primaryStatutoryVersion=1;
 return r;
}
const selectedApproval=r=>{const a=approval(r);a.records[0].statutoryVersion=r.primaryStatutoryVersion??r.snapshots.length;return a;};
test('operative main wording survives newer enacted alternative',()=>{const r=withFuture();const resolved=complete([r],selectedApproval(r),catalog([r]));assert.equal(resolved.orderedRecords[0].primaryStatutoryVersion,1);});
test('uncommenced alternative cannot replace operative main wording',()=>{const r=withFuture();delete r.primaryStatutoryVersion;const s=r.snapshots[1];r.commentaries.push({...structuredClone(r.commentaries[0]),version:2,statutoryVersion:2,statutorySha256:s.textSha256});assert.throws(()=>complete([r],approval(r),catalog([r])),/cannot displace operative/);});
test('older primary cannot hide a newer operative version',()=>{const r=withFuture();Object.assign(r.snapshots[1],{status:'operative',effectiveFrom:'2006-10-02'});assert.throws(()=>validate([r]),/older primary/);});
test('scheduled alternative on effective date requires review',()=>{const r=withFuture();r.snapshots[1].effectiveFrom=asOf;assert.throws(()=>complete([r],selectedApproval(r),catalog([r])),/alternative version requires commencement review/);});
test('unknown primary version rejected',()=>{const r=withFuture();r.primaryStatutoryVersion=3;assert.throws(()=>validate([r]),/unknown primary statutory version/);});
