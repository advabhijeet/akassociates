import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {validateLibraryRegistry,assertLibraryHistory,publishedLibraryRecords} from '../src/data/library-registry.mjs';

const raw=JSON.parse(readFileSync(new URL('../src/data/library-records.json',import.meta.url),'utf8'));
validateLibraryRegistry(raw);
const baseline=process.argv[2];
if(baseline){
 assert.match(baseline,/^[a-f0-9]{40}$/);
 const path='astro-site/src/data/library-records.json';
 const listed=execFileSync('git',['ls-tree','--full-tree','--name-only',baseline,'--',path],{encoding:'utf8'}).trim();
 assert.equal(listed,path,'Accepted registry path must resolve from repository root');
 const old=listed?JSON.parse(execFileSync('git',['show',baseline+':'+path],{encoding:'utf8'})):[];
 assertLibraryHistory(old,raw);
}
const fixture=()=>({
 id:'lib-000001',slug:'synthetic-test-instrument',title:'Synthetic test instrument — not for publication',
 type:'rule',jurisdiction:{country:'India',region:'Delhi',forum:null},
 authority:'Synthetic authority',officialNumber:'TEST-1',subjects:['court-filing'],tags:['Synthetic test'],
 issuedOn:'2025-01-01',publishedInGazetteOn:'2025-01-02',
 overview:'Synthetic fixture for validation only.',limitations:'Not a real legal instrument.',
 attribution:'Synthetic fixture',clearance:{decision:'link-only',approvedOn:'2025-02-02'},
 editorial:{state:'approved',publishedAt:null,modifiedAt:null},
 versions:[{number:1,asOf:'2025-01-02',acquiredOn:'2025-02-01',verifiedOn:'2025-02-02',reviewOn:'2025-03-01',changeNote:'Synthetic initial version.',
 sources:[{id:'source-1',url:'https://example.gov.in/synthetic-test-only',authority:'Synthetic authority',citation:null,kind:'official-text',language:'en',edition:null,pages:null,accessedOn:'2025-02-01'}],
 status:{state:'verification-pending',scope:'Synthetic scope',asOf:'2025-02-02',evidence:['source-1']},effectiveDates:[]}],
 relations:[],dependencies:[]
});
const second=()=>({...fixture(),id:'lib-000002',slug:'synthetic-test-amendment',type:'amendment',officialNumber:'TEST-2'});
const relation=(target,type='amends')=>({type,target,provisions:['Rule 1'],effectiveOn:'2025-01-02',sourceVersion:1,sourceIds:['source-1']});
let count=0;
function rejects(name,change){
 const rows=[fixture(),second()];change(rows);
 assert.throws(()=>validateLibraryRegistry(rows),/Library registry:/,name);count++;
}
assert.equal(validateLibraryRegistry([]).length,0);
assert.equal(validateLibraryRegistry([fixture()]).length,1);
assert.equal(publishedLibraryRecords([fixture()]).length,0);
const published=fixture();published.editorial={state:'published',publishedAt:'2025-02-02T12:00:00+05:30',modifiedAt:'2025-02-02T12:00:00+05:30'};
assert.equal(publishedLibraryRecords([published]).length,1);
const linked=second();linked.relations=[relation('lib-000001')];assert.equal(validateLibraryRegistry([fixture(),linked]).length,2);
rejects('duplicate id',r=>r[1].id=r[0].id);
rejects('duplicate slug',r=>r[1].slug=r[0].slug);
rejects('duplicate official number/date',r=>r[1].officialNumber=r[0].officialNumber);
rejects('invalid calendar date',r=>r[0].issuedOn='2025-02-30');
rejects('issue/Gazette order',r=>r[0].issuedOn='2025-02-01');
rejects('unsafe URL',r=>r[0].versions[0].sources[0].url='javascript:alert(1)');
rejects('HTTP URL',r=>r[0].versions[0].sources[0].url='http://example.gov.in/test');
rejects('misleading host',r=>r[0].versions[0].sources[0].url='https://example.gov.in.example.com/test');
rejects('private URL',r=>r[0].versions[0].sources[0].url='https://drive.google.com/file/d/example');
rejects('credential URL',r=>r[0].versions[0].sources[0].url='https://user@example.gov.in/test');
rejects('token URL',r=>r[0].versions[0].sources[0].url='https://example.gov.in/test?access_token=example');
rejects('unknown private field',r=>r[0].privatePath='not allowed');
rejects('nested unknown field',r=>r[0].versions[0].sources[0].privateId='not allowed');
rejects('embedded private reference',r=>r[0].overview='Internal CAK-LR-0001');
rejects('unapproved editorial state',r=>r[0].editorial.state='draft');
rejects('unapproved hosting',r=>r[0].clearance.decision='cleared-hosting');
rejects('missing publication timestamp',r=>r[0].editorial.state='published');
rejects('timestamp on approved record',r=>r[0].editorial.publishedAt='2025-02-02T12:00:00Z');
rejects('review before verification',r=>r[0].versions[0].reviewOn='2025-01-01');
rejects('clearance before verification',r=>r[0].clearance.approvedOn='2025-01-01');
rejects('missing source',r=>r[0].versions[0].sources=[]);
rejects('unknown evidence',r=>r[0].versions[0].status.evidence=['missing']);
rejects('unknown commencement evidence',r=>r[0].versions[0].effectiveDates=[{provisions:['Rule 1'],effectiveOn:null,sourceIds:['missing']}]);
rejects('duplicate source',r=>r[0].versions[0].sources.push(structuredClone(r[0].versions[0].sources[0])));
rejects('noncontiguous version',r=>r[0].versions[0].number=2);
rejects('broken relationship',r=>r[0].relations=[relation('lib-000099')]);
rejects('self relationship',r=>r[0].relations=[relation('lib-000001')]);
rejects('bad relationship evidence',r=>r[0].relations=[{...relation('lib-000002'),sourceIds:['missing']}]);
rejects('supersession cycle',r=>{r[0].relations=[relation('lib-000002','supersedes')];r[1].relations=[relation('lib-000001','supersedes')]});
rejects('private dependency path',r=>r[0].dependencies=[{type:'article',href:'/private/client.html',provisions:['Rule 1'],reviewReason:'test'}]);
const old=fixture(),fresh=structuredClone(old);fresh.versions.push({...structuredClone(old.versions[0]),number:2,changeNote:'Synthetic correction'});assert.doesNotThrow(()=>assertLibraryHistory([old],[fresh]));
const altered=structuredClone(old);altered.versions[0].changeNote='Changed history';assert.throws(()=>assertLibraryHistory([old],[altered]),/historical version/);
assert.throws(()=>assertLibraryHistory([old],[]),/identity removed/);
const renamed=structuredClone(old);renamed.slug='renamed';assert.throws(()=>assertLibraryHistory([old],[renamed]),/identity/);
const unpublished=structuredClone(published);unpublished.editorial=old.editorial;assert.throws(()=>assertLibraryHistory([published],[unpublished]),/published identity/);
console.log('LIB-004A: registry validation and history tests passed; '+count+' rejected invalid fixtures; '+raw.length+' public-safe registry records. No fixture is included in the registry.');
