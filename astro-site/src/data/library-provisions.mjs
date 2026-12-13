import {z} from 'astro/zod';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {resolveLibraryRelease,recordDigest} from './library-release.mjs';

// LIB-017A: build-time only. No reader imports, public routes or real text yet.
// Keep drafts outside this approved-public-data model.
const fail=m=>{throw Error('Provision registry: '+m);};
const date=z.string().refine(s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s,'Invalid calendar date');
const digest=z.string().regex(/^[a-f0-9]{64}$/);
const id=z.string().regex(/^lib-[0-9]{6}$/);
const number=z.string().regex(/^(?:[1-9][0-9]*[A-Z]*(?:-[A-Z0-9]+)*|[IVXLCDM]+)$/).max(32);
const kind=z.enum(['section','article','rule','schedule']);
const territory=z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);
const positive=z.number().int().positive();
const plain=(max)=>z.string().min(1).max(max).refine(s=>s.trim().length>0&&!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(s)&&!/<\/?[A-Za-z][^>]*>/.test(s),'Use plain LF text, no HTML or control characters');
const short=plain(240),long=plain(24000);
const status=z.enum(['operative','historical','awaiting-commencement','judicially-invalidated','repealed','omitted','verification-pending']);
const officialUrl=z.string().max(2048).refine(s=>{
 try{
  const u=new URL(s),h=u.hostname.toLowerCase();
  return s.startsWith('https://')&&(h.endsWith('.gov.in')||h.endsWith('.nic.in')||['gov.in','nic.in','dslsa.org','www.dslsa.org'].includes(h))&&!u.username&&!u.password&&!u.port&&!/[\u0000-\u0020\\]/.test(s)&&![...u.searchParams.keys()].some(k=>/token|secret|password|signature|credential|auth|session|key/i.test(k));
 }catch{return false;}
},'Use approved official HTTPS locator');
const ref=z.discriminatedUnion('type',[
 z.object({type:z.literal('instrument-source'),instrumentId:id,instrumentVersion:positive,sourceId:z.string().regex(/^[a-z][a-z0-9-]{0,63}$/),pinpoint:short}).strict(),
 z.object({type:z.literal('official-source'),url:officialUrl,title:short,pinpoint:short,accessedOn:date}).strict()
]);
const refs=z.array(ref).min(1).max(50);
const identity=z.object({instrumentId:id,kind,number,territory}).strict();
const snapshot=z.object({
 version:positive,heading:short,language:z.enum(['en','hi']),text:long,
 textSha256:digest,representation:z.enum(['source-transcription','editorial-consolidation','omission-notice']),
 formattingNote:short,sourceEvidence:refs,legalEvidence:refs,status,statusNote:long,
 effectiveFrom:date.nullable(),effectiveUntil:date.nullable(),
 verifiedOn:date,reviewOn:date
}).strict();
const commentary=z.object({
 version:positive,statutoryVersion:positive,statutorySha256:digest,
 explanation:long,subsections:z.array(z.object({label:short,explanation:long}).strict()).max(100),
 illustrations:z.array(long).max(20),
 judgments:z.array(z.object({title:short,holding:long,source:ref}).strict()).max(30),
 qualifications:z.array(long).max(30),related:z.array(identity).max(50),
 dependencies:z.array(z.object({href:z.string().regex(/^\/(?:updates\/[a-z0-9-]+|legal-tools|document-checklists)\.html(?:#[a-z0-9-]+)?$/),reason:short}).strict()).max(50),
 evidence:refs,verifiedOn:date,reviewOn:date
}).strict();
export const provisionSchema=identity.extend({
 snapshots:z.array(snapshot).min(1),commentaries:z.array(commentary).min(1),
 primaryStatutoryVersion:positive.optional()
}).strict();
const approval=z.object({
 provision:identity,statutoryVersion:positive,commentaryVersion:positive,
 provisionSha256:digest,parentVersion:positive,parentSha256:digest,approvedOn:date
}).strict();
const manifest=z.object({schemaVersion:z.literal(1),enabled:z.boolean(),records:z.array(approval)}).strict();
export const provisionKey=r=>[r.instrumentId,r.kind,r.number,r.territory].join(':');
export const textDigest=s=>createHash('sha256').update(s,'utf8').digest('hex');
// Explicit main version permits newer enacted alternatives without displacing current law.
export const primarySnapshot=r=>r.snapshots[(r.primaryStatutoryVersion??r.snapshots.length)-1];
export const primaryCommentary=r=>r.commentaries.findLast(c=>c.statutoryVersion===primarySnapshot(r)?.version);
const unique=xs=>new Set(xs).size===xs.length;
function checkPrivate(v){
 if(typeof v==='string'&&/(?:CAK-LR-|CAK-DT-|libfile_|file_000000|chatgpt\.com\/library|drive\.google\.com|sandbox:|\/mnt\/data\/|[A-Za-z]:\\Users\\)/i.test(v))fail('private reference marker');
 if(Array.isArray(v))v.forEach(checkPrivate);
 else if(v&&typeof v==='object')Object.values(v).forEach(checkPrivate);
}
function parsed(schema,value,label){
 const r=schema.safeParse(value);
 if(!r.success)fail(label+': '+r.error.issues.map(e=>e.path.join('.')+' ('+e.code+')').join('; '));
 checkPrivate(r.data);return r.data;
}
function verifyRefs(evidence,parents,verifiedOn){
 if(!unique(evidence.map(recordDigest)))fail('duplicate evidence');
 for(const e of evidence){
  if(e.type==='official-source'){
   if(e.accessedOn>verifiedOn)fail('evidence accessed after verification');
  }else{
   const parent=parents.get(e.instrumentId),v=parent?.versions[e.instrumentVersion-1];
   const s=v?.sources.find(s=>s.id===e.sourceId);
   if(!s||v.verifiedOn>verifiedOn||s.accessedOn>verifiedOn)fail('unknown or future instrument evidence');
  }
 }
}
function validateRows(input,parents){
 if(!Array.isArray(input))fail('expected provision array');
 const rows=input.map((r,i)=>parsed(provisionSchema,r,'invalid provision '+i));
 const byKey=new Map();
 for(const r of rows){
  const k=provisionKey(r),parent=parents.get(r.instrumentId);
  if(byKey.has(k))fail('duplicate provision identity');
  if(!parent||!['act','amendment','rule','regulation'].includes(parent.type))fail('missing released legislative parent');
  byKey.set(k,r);
  for(const [i,s] of r.snapshots.entries()){
   if(s.version!==i+1||i&&s.verifiedOn<r.snapshots[i-1].verifiedOn)fail('invalid statutory history');
   if((s.representation==='omission-notice')!==(s.status==='omitted'))fail('omission notice must be explicitly labelled');
   if(s.textSha256!==textDigest(s.text))fail('statutory text digest mismatch');
   if(s.reviewOn<s.verifiedOn||s.effectiveFrom&&s.effectiveUntil&&s.effectiveUntil<=s.effectiveFrom)fail('invalid statutory dates');
   if(s.status==='operative'&&(!s.effectiveFrom||s.effectiveFrom>s.verifiedOn||s.effectiveUntil&&s.effectiveUntil<=s.verifiedOn))fail('operative status outside effective interval');
   verifyRefs(s.sourceEvidence,parents,s.verifiedOn);
   verifyRefs(s.legalEvidence,parents,s.verifiedOn);
  }
  const main=primarySnapshot(r);
  if(!main)fail('unknown primary statutory version');
  if(main.version<r.snapshots.length&&(main.status!=='operative'||r.snapshots.slice(main.version).some(v=>v.status!=='awaiting-commencement')))fail('older primary requires operative text and only awaiting-commencement alternatives');
  for(const [i,c] of r.commentaries.entries()){
   const s=r.snapshots[c.statutoryVersion-1];
   if(c.version!==i+1||i&&c.verifiedOn<r.commentaries[i-1].verifiedOn)fail('invalid commentary history');
   if(!s||c.statutorySha256!==s.textSha256||c.verifiedOn<s.verifiedOn||c.reviewOn<c.verifiedOn)fail('commentary is not bound to verified statutory text');
   if(c.explanation===s.text||c.explanation.trim()===s.text.trim())fail('commentary must not duplicate statutory wording');
   verifyRefs(c.evidence,parents,c.verifiedOn);
   for(const j of c.judgments)verifyRefs([j.source],parents,c.verifiedOn);
   if(!unique(c.related.map(provisionKey))||c.related.some(x=>provisionKey(x)===k))fail('duplicate or self related provision');
   if(!unique(c.dependencies.map(x=>x.href)))fail('duplicate dependency');
  }
 }
 // Related provision targets must exist. Readers must additionally restrict links to
 // released pages; LIB-017A does not generate any hrefs or public routes.
 for(const r of rows)for(const c of r.commentaries)for(const x of c.related)if(!byKey.has(provisionKey(x)))fail('unknown related provision');
 return rows;
}
function parentMap(registry,release){
 const result=resolveLibraryRelease(registry,release);
 return new Map(result.records.map(p=>[p.id,p]));
}
export function validateProvisionRegistry(input,registry,release){
 return validateRows(input,parentMap(registry,release));
}
// Old wording, status evidence and commentary snapshots cannot be silently rewritten.
export function assertProvisionHistory(previous,next,registry,release){
 const parents=parentMap(registry,release),a=validateRows(previous,parents),b=new Map(validateRows(next,parents).map(r=>[provisionKey(r),r]));
 for(const r of a){
  const n=b.get(provisionKey(r));
  if(!n)fail('provision identity removed');
  for(const field of ['snapshots','commentaries'])if(r[field].some((v,i)=>!n[field][i]||recordDigest(v)!==recordDigest(n[field][i])))fail('historical snapshot changed or removed');
 }
}
// Fail closed: exact latest statutory/commentary selection and current approved parent.
// No environment flag can bypass the manifest. No routes are produced here.
export function resolveProvisionRelease(input,approvalInput,registry,release){
 const parents=parentMap(registry,release),rows=validateRows(input,parents),a=parsed(manifest,approvalInput,'invalid provision manifest');
 if(!a.enabled){
  if(rows.length||a.records.length)fail('disabled release must contain no provision content or approvals');
  return {enabled:false,records:[]};
 }
 if(!rows.length||rows.length!==a.records.length)fail('enabled manifest must match exact provision set');
 const approved=new Map(a.records.map(x=>[provisionKey(x.provision),x]));
 if(approved.size!==a.records.length)fail('duplicate provision approval');
 for(const r of rows){
  const x=approved.get(provisionKey(r)),p=parents.get(r.instrumentId),s=primarySnapshot(r),c=primaryCommentary(r);
  if(!x||x.parentVersion!==p.versions.at(-1).number||x.parentSha256!==recordDigest(p))fail('missing or stale parent approval');
  if(!c||x.provisionSha256!==recordDigest(r)||x.statutoryVersion!==s.version||x.commentaryVersion!==c.version||c.statutoryVersion!==s.version)fail('missing or stale provision approval');
  if(s.status==='verification-pending')fail('unresolved statutory status cannot be released');
  if(x.approvedOn<s.verifiedOn||x.approvedOn<c.verifiedOn||x.approvedOn<p.clearance.approvedOn||x.approvedOn>s.reviewOn||x.approvedOn>c.reviewOn)fail('approval outside verification/review window');
 }
 return {enabled:true,records:rows};
}

// An independently reviewed Act inventory is required in addition to per-page approvals.
// The array order is the verified statutory sequence, not inferred from page slugs.
const inventory=z.object({
 instrumentId:id,parentSha256:digest,verifiedOn:date,reviewOn:date,
 evidence:refs,entries:z.array(identity.extend({disposition:z.enum(['text','omission'])}).strict()).min(1)
}).strict();
const inventoryFile=z.object({schemaVersion:z.literal(1),inventories:z.array(z.object({
 inventory,sha256:digest,approvedOn:date
}).strict())}).strict();
export function resolveCompleteProvisionRelease(input,approvalInput,inventoryInput,registry,release,asOf){
 const day=parsed(date,asOf,'invalid release date');
 const base=resolveProvisionRelease(input,approvalInput,registry,release);
 const catalog=parsed(inventoryFile,inventoryInput,'invalid complete Act inventory');
 if(!base.enabled){
  if(catalog.inventories.length)fail('disabled release must contain no approved inventory');
  return {...base,orderedRecords:[],inventories:[]};
 }
 const parents=parentMap(registry,release),byKey=new Map(base.records.map(r=>[provisionKey(r),r])),seen=new Set(),acts=new Set(),orderedRecords=[];
 for(const a of catalog.inventories){
  const inv=a.inventory,p=parents.get(inv.instrumentId);
  if(acts.has(inv.instrumentId)||!p||inv.parentSha256!==recordDigest(p)||a.sha256!==recordDigest(inv))fail('duplicate or stale Act inventory approval');
  acts.add(inv.instrumentId);
  if(inv.verifiedOn>day||a.approvedOn<inv.verifiedOn||a.approvedOn<p.clearance.approvedOn||a.approvedOn>day||inv.reviewOn<day||p.versions.at(-1).reviewOn<day)fail('Act inventory outside review window');
  verifyRefs(inv.evidence,parents,inv.verifiedOn);
  // A parent inventory must include its home territory. Supplemental territories
  // are explicitly enumerated; completeness is an editorial source review.
  if(!inv.entries.some(e=>e.territory===p.jurisdiction.region.toLowerCase().replace(/[^a-z0-9]+/g,'-')))fail('missing home territory inventory');
  for(const e of inv.entries){
   const k=provisionKey(e),r=byKey.get(k);
   if(e.instrumentId!==inv.instrumentId||seen.has(k)||!r)fail('missing, duplicate or foreign expected provision '+k);
   const s=primarySnapshot(r),c=primaryCommentary(r),ap=approvalInput.records.find(x=>provisionKey(x.provision)===k);
   if((e.disposition==='omission')!==(s.status==='omitted'))fail('inventory disposition mismatch '+k);
   if(s.verifiedOn>day||c.verifiedOn>day||ap.approvedOn>day||s.reviewOn<day||c.reviewOn<day||s.status==='operative'&&s.effectiveUntil&&s.effectiveUntil<=day||s.status==='awaiting-commencement'&&s.effectiveFrom&&s.effectiveFrom<=day)fail('provision outside current review window '+k);
   for(const v of r.snapshots){
    if(v.verifiedOn>day)fail('future statutory verification');
    if(v.status==='verification-pending')fail('unresolved statutory alternative cannot be released');
    if(s.status==='awaiting-commencement'&&v.version<s.version&&v.status==='operative'&&v.effectiveFrom<=day&&(!v.effectiveUntil||v.effectiveUntil>day))fail('awaiting-commencement version cannot displace operative wording');
    if(v.version>s.version&&(v.reviewOn<day||v.effectiveFrom&&v.effectiveFrom<=day))fail('alternative version requires commencement review');
   }
   seen.add(k);orderedRecords.push(r);
  }
 }
 if(seen.size!==byKey.size)fail('unexpected provision outside approved Act inventory');
 return {...base,orderedRecords,inventories:catalog.inventories};
}
export function loadCompleteProvisionRelease(root=process.cwd()){
 const json=name=>JSON.parse(readFileSync(resolve(root,'src/data',name),'utf8'));
 const asOf=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 return resolveCompleteProvisionRelease(json('library-provisions.json'),json('library-provisions-release.json'),json('library-provision-inventory.json'),json('library-records.json'),json('library-release.json'),asOf);
}
