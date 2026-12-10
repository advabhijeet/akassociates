import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolveLibraryRelease,recordDigest,loadLibraryRelease} from '../src/data/library-release.mjs';
const actual=JSON.parse(readFileSync(new URL('../src/data/library-records.json',import.meta.url),'utf8'));
const disabled={schemaVersion:1,enabled:false,approvedOn:null,records:[]};
const real=loadLibraryRelease();
assert.deepEqual(real.records.map(r=>r.id),actual.filter(r=>r.editorial.state==='published').map(r=>r.id).sort());
const unpublished=actual.map(r=>({...structuredClone(r),editorial:{state:'approved',publishedAt:null,modifiedAt:null}}));
assert.deepEqual(resolveLibraryRelease(unpublished,disabled),{enabled:false,records:[],paths:[]});
// In-memory fixture only. Neither registry nor approval file is changed.
const rows=structuredClone(unpublished);
const picks=new Set(['lib-000005','lib-000008','lib-000009']);
for(const r of rows)if(picks.has(r.id))r.editorial={state:'published',publishedAt:'2027-01-08T10:00:00+05:30',modifiedAt:'2027-01-08T10:00:00+05:30'};
const approval={schemaVersion:1,enabled:true,approvedOn:'2027-01-08',records:rows.filter(r=>picks.has(r.id)).map(r=>({id:r.id,version:r.versions.at(-1).number,sha256:recordDigest(r)}))};
const plan=resolveLibraryRelease(rows,approval);
assert.deepEqual(plan.records.map(r=>r.id),[...picks].sort());
assert.equal(plan.paths.length,4);
assert.throws(()=>resolveLibraryRelease(rows,disabled),/disabled release/);
assert.throws(()=>resolveLibraryRelease(unpublished,approval),/exact published set/);
for(const mutate of [x=>x.records.pop(),x=>x.records[0].sha256='0'.repeat(64),x=>x.records[0].version++,x=>x.records[0].id='lib-999999',x=>x.records.push(x.records[0]),x=>x.approvedOn='2026-12-07',x=>x.approvedOn='2027-02-30',x=>x.extra=true]){
 const bad=structuredClone(approval);mutate(bad);assert.throws(()=>resolveLibraryRelease(rows,bad),/Library release gate:/);
}
const changed=structuredClone(rows);changed.find(r=>r.id==='lib-000005').overview+=' Changed summary.';
assert.throws(()=>resolveLibraryRelease(changed,approval),/changed record/);
assert.equal(recordDigest({a:1,b:2}),recordDigest({b:2,a:1}));
console.log('LIB-012B: actual manifest, disabled fixture, exact published set, snapshot integrity, version and chronology checks passed (test-only projection).');

 // LIB-013A: staggered approvals with the existing published snapshot preserved.
 const stored=JSON.parse(readFileSync(new URL('../src/data/library-release.json',import.meta.url),'utf8'));
 const staggered=structuredClone(actual).map(r=>['lib-000004','lib-000005','lib-000008'].includes(r.id)?r:{...r,editorial:{state:'approved',publishedAt:null,modifiedAt:null}});
 const original=staggered.find(r=>r.id==='lib-000005');
 const existing=stored.records.find(r=>r.id===original.id);
 const oldApproval=stored.schemaVersion===1?stored.approvedOn:existing.approvedOn;
 const batch={schemaVersion:2,enabled:true,records:[{...existing,approvedOn:oldApproval}]};
 assert.equal(recordDigest(original),existing.sha256);
 for(const r of staggered.filter(r=>['lib-000004','lib-000008'].includes(r.id))){
  r.editorial={state:'published',publishedAt:'2027-01-08T10:00:00+05:30',modifiedAt:'2027-01-08T10:00:00+05:30'};
  batch.records.push({id:r.id,version:r.versions.at(-1).number,sha256:recordDigest(r),approvedOn:'2027-01-08'});
 }
 assert.deepEqual(resolveLibraryRelease(staggered,batch).records.map(r=>r.id),['lib-000004','lib-000005','lib-000008']);
 assert.deepEqual(resolveLibraryRelease(unpublished,{schemaVersion:2,enabled:false,records:[]}),{enabled:false,records:[],paths:[]});
 for(const mutate of [x=>delete x.records[1].approvedOn,x=>x.records[1].approvedOn='2027-02-30',x=>x.records[1].approvedOn='2026-12-08',x=>x.records[0].approvedOn='2027-01-08',x=>x.records[1].approvedOn='2027-01-09',x=>x.records[1].sha256='0'.repeat(64),x=>x.records[1].version++,x=>x.records.push(x.records[1]),x=>x.records.pop(),x=>x.approvedOn='2027-01-08',x=>x.schemaVersion=3]){
  const bad=structuredClone(batch);mutate(bad);assert.throws(()=>resolveLibraryRelease(staggered,bad),/Library release gate:/);
 }
 assert.throws(()=>resolveLibraryRelease(staggered,{schemaVersion:1,enabled:true,approvedOn:'2027-01-08',records:batch.records.map(({approvedOn,...r})=>r)}),/approval chronology/);
 console.log('LIB-013A: staggered exact approvals, original snapshot preservation and invalid approval rejection passed.');

// LIB-015E: the approved live projection must contain the exact three additional snapshots.
const current=loadLibraryRelease();
assert.deepEqual(current.records.map(r=>r.id),['lib-000004','lib-000005','lib-000008','lib-000010','lib-000011','lib-000012']);
for(const id of ['lib-000010','lib-000011','lib-000012']){
 const entry=stored.records.find(r=>r.id===id),record=actual.find(r=>r.id===id);
 assert.equal(entry.version,1);assert.equal(entry.sha256,recordDigest(record));assert.equal(entry.approvedOn,'2026-12-10');
}
