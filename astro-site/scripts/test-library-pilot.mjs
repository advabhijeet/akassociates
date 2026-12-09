import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {libraryRecordSchema,validateLibraryRegistry,assertLibraryHistory,publishedLibraryRecords} from '../src/data/library-registry.mjs';
import {loadLibraryRelease} from '../src/data/library-release.mjs';

const pilot=JSON.parse(readFileSync(new URL('../../docs/library-pilot-records.json',import.meta.url),'utf8'));
const actual=JSON.parse(readFileSync(new URL('../src/data/library-records.json',import.meta.url),'utf8'));
assert.deepEqual(Object.keys(pilot).sort(),['approvedOn','editorialState','proposedClearance','publishedAt','records','reviewedOn','schemaVersion'].sort());
assert.equal(pilot.schemaVersion,1);
assert.equal(pilot.editorialState,'review-pending');
assert.equal(pilot.proposedClearance,'link-only');
assert.equal(pilot.approvedOn,null);
assert.equal(pilot.publishedAt,null);
assert.match(pilot.reviewedOn,/^\d{4}-\d{2}-\d{2}$/);
const draftSchema=libraryRecordSchema.omit({clearance:true,editorial:true}).strict();
const rows=pilot.records.map(r=>draftSchema.parse(r));
assert.deepEqual(rows.map(r=>r.id),['lib-000004','lib-000005','lib-000007','lib-000008','lib-000009']);
// The original five-record pilot is immutable evidence. Compare all substantive fields
// with the approved baseline, while checking live editorial state against the exact release manifest.
const original=validateLibraryRegistry(rows.map(r=>({...r,clearance:{decision:'link-only',approvedOn:'2026-12-08'},editorial:{state:'approved',publishedAt:null,modifiedAt:null}})));
const accepted=validateLibraryRegistry(actual);
assertLibraryHistory(original,accepted);
const revised=new Set(['lib-000004','lib-000008']);
for(const old of original){
 const fresh=accepted.find(r=>r.id===old.id);
 if(!revised.has(old.id))assert.deepEqual({...fresh,editorial:old.editorial},old);
 else{
  assert.equal(fresh.versions.length,2);
  assert.deepEqual(fresh.versions[0],old.versions[0]);
  assert.equal(fresh.clearance.decision,'link-only');
  assert.equal(fresh.clearance.approvedOn,'2026-12-09');
  assert.deepEqual(fresh.relations,old.relations);
  assert.ok(fresh.dependencies.some(d=>d.href==='/updates/commercial-suit-filing-procedure-delhi.html'));
 }
}
const release=loadLibraryRelease();
assert.deepEqual(publishedLibraryRecords(actual).map(r=>r.id).sort(),release.records.map(r=>r.id).sort());
// Test-only in-memory projection exercises the existing registry constraints.
// Neither real clearance nor publication is inferred, recorded or written.
const projection=rows.map(r=>({...r,clearance:{decision:'link-only',approvedOn:pilot.reviewedOn},editorial:{state:'approved',publishedAt:null,modifiedAt:null}}));
const checked=validateLibraryRegistry(projection);
assert.equal(checked.length,5);
assert.equal(publishedLibraryRecords(projection).length,0);
const byId=new Map(checked.map(r=>[r.id,r]));
for(const [from,target,type,effectiveOn] of [['lib-000005','lib-000004','amends','2026-01-27'],['lib-000008','lib-000007','commences','2023-10-09'],['lib-000009','lib-000004','amends','2025-11-18']]){
 const links=byId.get(from).relations;
 assert.equal(links.length,1);
 assert.ok(links.some(x=>x.target===target&&x.type===type&&x.effectiveOn===effectiveOn));
}
assert.deepEqual(byId.get('lib-000008').relations[0].provisions,['Section 1','Section 3','Section 26','Sections 31–38','Sections 45–47','Sections 50–54','Sections 56–57']);
assert.deepEqual(byId.get('lib-000007').versions[0].effectiveDates[0].provisions,byId.get('lib-000008').relations[0].provisions);
console.log('LIB-005B: five immutable pilot records preserved; actual published subset verified against the release gate.');
