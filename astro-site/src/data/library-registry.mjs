import {z} from 'astro/zod';

// This module accepts ONLY already-cleared public metadata. Private intake,
// reviewer records, internal IDs and document bytes must stay outside Git.
const text=z.string().trim().min(1).max(4000);
const short=z.string().trim().min(1).max(240);
const id=z.string().regex(/^lib-[0-9]{6}$/);
const slug=z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(140);
const localId=z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);
const date=z.string().refine(s=>{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
 const t=Date.parse(s+'T00:00:00Z');
 return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===s;
},'Expected real ISO calendar date');
const instant=z.string().refine(s=>/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(s)&&date.safeParse(s.slice(0,10)).success&&Number.isFinite(Date.parse(s))&&Number(s.slice(11,13))<24,'Expected ISO timestamp with timezone');
const maybeDate=date.nullable();
const officialUrl=z.string().max(2048).refine(s=>{
 try{
  const u=new URL(s),h=u.hostname.toLowerCase();
  const allowed=h.endsWith('.gov.in')||h.endsWith('.nic.in')||['gov.in','nic.in','dslsa.org','www.dslsa.org'].includes(h);
  return s.startsWith('https://')&&allowed&&!u.username&&!u.password&&!u.port&&
   !/[\u0000-\u0020\\]/.test(s)&&
   ![...u.searchParams.keys()].some(k=>/token|secret|password|signature|credential|auth|session|key/i.test(k));
 }catch{return false;}
},'Use an authorised official HTTPS source (link-only pilot)');
const unique=(xs)=>new Set(xs).size===xs.length;
const list=z.array(short).min(1).refine(unique,'Duplicate values');
const source=z.object({
 id:localId,url:officialUrl,authority:short,citation:short.nullable(),
 kind:z.enum(['gazette','official-text','court-order','official-form','official-guidance']),
 language:short,edition:short.nullable(),pages:z.number().int().positive().nullable(),accessedOn:date
}).strict();
const status=z.object({
 state:z.enum(['verification-pending','verified-operative','partially-amended','awaiting-commencement','superseded','repealed','historical','not-applicable']),
 scope:text,asOf:date,evidence:z.array(localId).min(1).refine(unique)
}).strict();
const commencement=z.object({
 provisions:list,effectiveOn:maybeDate,sourceIds:z.array(localId).min(1).refine(unique)
}).strict();
const version=z.object({
 number:z.number().int().positive(),asOf:maybeDate,acquiredOn:date,verifiedOn:date,reviewOn:date,
 changeNote:text,sources:z.array(source).min(1),status,
 effectiveDates:z.array(commencement)
}).strict();
const relation=z.object({
 type:z.enum(['amends','commences','repeals','supersedes','consolidates','implements','interprets','related-form']),
 target:id,provisions:list,effectiveOn:maybeDate,sourceVersion:z.number().int().positive(),sourceIds:z.array(localId).min(1).refine(unique)
}).strict();
const dependency=z.object({
 type:z.enum(['article','tool','checklist']),
 href:z.string().regex(/^\/(?:updates\/[a-z0-9-]+|legal-tools|document-checklists)\.html(?:#[a-z0-9-]+)?$/),
 provisions:list,reviewReason:short
}).strict();
export const libraryRecordSchema=z.object({
 id,slug,title:short,
 type:z.enum(['act','amendment','rule','regulation','notification','circular','practice-direction','judgment','order','form','fee-schedule','report','specimen']),
 jurisdiction:z.object({country:z.literal('India'),region:short,forum:short.nullable()}).strict(),
 authority:short,officialNumber:short.nullable(),
 subjects:z.array(z.enum(['commercial-litigation','civil-procedure','msme','arbitration','mediation','court-fees','court-filing','intellectual-property','criminal-law','constitutional-law','consumer-law','property','legal-aid','other'])).min(1).refine(unique),
 tags:list,issuedOn:maybeDate,publishedInGazetteOn:maybeDate,
 overview:text,limitations:text,attribution:short,
 clearance:z.object({decision:z.literal('link-only'),approvedOn:date}).strict(),
 editorial:z.object({state:z.enum(['approved','published']),publishedAt:instant.nullable(),modifiedAt:instant.nullable()}).strict(),
 versions:z.array(version).min(1),relations:z.array(relation),dependencies:z.array(dependency)
}).strict();

function fail(message){throw Error('Library registry: '+message);}
const canonical=(v)=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
// This is a defence-in-depth pattern check, not a confidentiality classifier.
function assertPublicStrings(v){
 if(typeof v==='string'){
  if(/(?:CAK-LR-|CAK-DT-|libfile_|file_000000|chatgpt\.com\/library|drive\.google\.com|sandbox:\/|\/mnt\/data\/|[A-Za-z]:\\Users\\)/i.test(v))fail('private reference marker');
 }else if(Array.isArray(v))v.forEach(assertPublicStrings);
 else if(v&&typeof v==='object')Object.values(v).forEach(assertPublicStrings);
}
export function validateLibraryRegistry(input){
 if(!Array.isArray(input))fail('expected an array');
 const rows=input.map((raw,i)=>{
  const parsed=libraryRecordSchema.safeParse(raw);
  if(!parsed.success)fail('invalid record at index '+i+': '+parsed.error.issues.map(e=>e.path.join('.')+' ('+e.code+')').join('; '));
  assertPublicStrings(parsed.data);
  return parsed.data;
 });
 const ids=new Map(),slugs=new Set(),instrumentKeys=new Set();
 for(const r of rows){
  if(ids.has(r.id))fail('duplicate instrument ID');
  if(slugs.has(r.slug))fail('duplicate slug');
  ids.set(r.id,r);slugs.add(r.slug);
  if(r.officialNumber&&r.issuedOn){
   const key=[r.authority,r.officialNumber,r.issuedOn].map(x=>x.toLowerCase().replace(/\s+/g,' ').trim()).join('|');
   if(instrumentKeys.has(key))fail('duplicate official instrument');instrumentKeys.add(key);
  }
  if(r.issuedOn&&r.publishedInGazetteOn&&r.publishedInGazetteOn<r.issuedOn)fail('Gazette date precedes issue date');
  const e=r.editorial;
  if(e.state==='approved'&&(e.publishedAt!==null||e.modifiedAt!==null))fail('approved record cannot have publication timestamps');
  if(e.state==='published'&&(!e.publishedAt||!e.modifiedAt||Date.parse(e.modifiedAt)<Date.parse(e.publishedAt)||e.publishedAt.slice(0,10)<r.clearance.approvedOn))fail('invalid publication timestamps');
  for(const [i,v] of r.versions.entries()){
   if(v.number!==i+1)fail('versions must be contiguous and ordered');
   if(v.verifiedOn<v.acquiredOn||v.reviewOn<v.verifiedOn||v.status.asOf>v.verifiedOn||(v.asOf&&v.asOf>v.verifiedOn))fail('invalid verification chronology');
   if(i&&v.verifiedOn<r.versions[i-1].verifiedOn)fail('version verification date regressed');
   const keys=v.sources.map(s=>s.id);
   if(!unique(keys)||!unique(v.sources.map(s=>s.url)))fail('duplicate source in version');
   for(const s of v.sources)if(s.accessedOn>v.verifiedOn)fail('source accessed after verification');
   const known=new Set(keys);
   const evidence=(keys)=>{if(keys.some(k=>!known.has(k)))fail('unknown version evidence source');};
   evidence(v.status.evidence);
   for(const d of v.effectiveDates)evidence(d.sourceIds);
  }
  if(r.clearance.approvedOn<r.versions.at(-1).verifiedOn)fail('clearance precedes latest verification');
  const relkeys=r.relations.map(x=>JSON.stringify(canonical(x)));
  if(!unique(relkeys))fail('duplicate relationship');
  for(const x of r.relations){
   if(x.target===r.id)fail('self relationship');
   const v=r.versions[x.sourceVersion-1];
   if(!v||x.sourceIds.some(k=>!v.sources.some(s=>s.id===k)))fail('unknown relationship evidence');
  }
 }
 for(const r of rows)for(const x of r.relations)if(!ids.has(x.target))fail('missing relationship target');
 // Only supersession must be acyclic; reciprocal interpretive links can be valid.
 const visiting=new Set(),done=new Set();
 function walk(k){
  if(visiting.has(k))fail('supersession cycle');
  if(done.has(k))return;
  visiting.add(k);
  for(const x of ids.get(k).relations)if(x.type==='supersedes')walk(x.target);
  visiting.delete(k);done.add(k);
 }
 for(const k of ids.keys())walk(k);
 return rows;
}
// Compare against the previous accepted registry. Existing version snapshots
// and public IDs/slugs are append-only; corrections need a new version.
export function assertLibraryHistory(previous,next){
 const a=validateLibraryRegistry(previous),b=new Map(validateLibraryRegistry(next).map(x=>[x.id,x]));
 for(const old of a){
  const fresh=b.get(old.id);
  if(!fresh||old.slug!==fresh.slug||old.type!==fresh.type)fail('existing identity removed or changed');
  if(old.versions.some((v,i)=>!same(v,fresh.versions[i])))fail('historical version changed or removed');
  if(old.editorial.state==='published'&&(fresh.editorial.state!=='published'||old.editorial.publishedAt!==fresh.editorial.publishedAt||Date.parse(fresh.editorial.modifiedAt)<Date.parse(old.editorial.modifiedAt)))fail('published identity or dates changed');
 }
}
export function publishedLibraryRecords(input){
 return validateLibraryRegistry(input).filter(r=>r.editorial.state==='published');
}
