import {readFileSync,lstatSync,readdirSync,mkdirSync,writeFileSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
import {resolveLibraryRelease} from './library-release.mjs';

// Separate exact file approvals. Metadata clearance is not file clearance.
export const PDF_LIMITS=Object.freeze({files:10,perFile:10*1024*1024,total:50*1024*1024});
export const PDF_PREFIX='/assets/docs/library/';
export const PDF_INDEX='/_ak-library-pdf-index.json';
const fail=m=>{throw Error('Library PDF gate: '+m);};
const keys=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join('|')===k.slice().sort().join('|');
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const positive=n=>Number.isSafeInteger(n)&&n>0;
const localId=s=>typeof s==='string'&&/^[a-z][a-z0-9-]{0,63}$/.test(s);
const digest=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const short=s=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=1000&&!/[\u0000-\u001f\u007f]/.test(s);
const official=s=>{
 if(typeof s!=='string'||s.length>2048||/[\u0000-\u0020\\]/.test(s))return false;
 try{const u=new URL(s),h=u.hostname;return s.startsWith('https://')&&!u.username&&!u.password&&!u.port&&(h.endsWith('.gov.in')||h.endsWith('.nic.in')||['gov.in','nic.in','dslsa.org','www.dslsa.org'].includes(h))&&![...u.searchParams.keys()].some(k=>/token|secret|password|signature|credential|auth|session|key/i.test(k));}catch{return false;}
};
const safeFilename=s=>typeof s==='string'&&/^[a-z0-9][a-z0-9_-]{0,115}\.pdf$/.test(s)&&!/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])\.pdf$/i.test(s);
const sha=b=>createHash('sha256').update(b).digest('hex');
const fields=['instrumentId','version','sourceId','sha256','byteLength','pageCount','acquiredOn','verifiedOn','hostingApprovedOn','rightsBasis','rightsEvidenceUrl','rightsScope','originalFilename'];
const bases=new Set(['gazette-non-act','laid-government-report','judicial-order','documented-permission']);
export function resolveLibraryPdfRelease(records,release,manifest){
 const approved=resolveLibraryRelease(records,release);
 if(!keys(manifest,['schemaVersion','files'])||manifest.schemaVersion!==1||!Array.isArray(manifest.files))fail('invalid file manifest');
 if(manifest.files.length>PDF_LIMITS.files)fail('file count limit');
 const byId=new Map(approved.records.map(r=>[r.id,r]));
 const seen=new Set(),paths=new Set(),files=[];let total=0;
 for(const e of manifest.files){
  if(!keys(e,fields)||typeof e.instrumentId!=='string'||!/^lib-[0-9]{6}$/.test(e.instrumentId)||!positive(e.version)||!localId(e.sourceId)||!digest(e.sha256)||!positive(e.byteLength)||!positive(e.pageCount)||!safeFilename(e.originalFilename))fail('invalid file entry');
  if(e.byteLength>PDF_LIMITS.perFile)fail('per-file size limit');
  total+=e.byteLength;if(total>PDF_LIMITS.total)fail('aggregate size limit');
  const r=byId.get(e.instrumentId),v=r?.versions[e.version-1],s=v?.sources.find(x=>x.id===e.sourceId);
  if(!r||!v||!s)fail('file requires exact released instrument, version and source');
  if(!date(e.acquiredOn)||!date(e.verifiedOn)||!date(e.hostingApprovedOn)||e.acquiredOn>e.verifiedOn||e.verifiedOn>e.hostingApprovedOn||e.acquiredOn<v.acquiredOn||e.verifiedOn<v.verifiedOn||e.hostingApprovedOn<r.clearance.approvedOn)fail('invalid file approval chronology');
  if(!bases.has(e.rightsBasis)||!official(e.rightsEvidenceUrl)||!short(e.rightsScope))fail('invalid reproduction rights evidence');
  if(e.rightsBasis==='gazette-non-act'&&(s.kind!=='gazette'||r.type==='act'))fail('Gazette non-Act exception mismatch');
  if(e.rightsBasis==='laid-government-report'&&r.type!=='report')fail('report exception mismatch');
  if(e.rightsBasis==='judicial-order'&&(!['judgment','order'].includes(r.type)||s.kind!=='court-order'))fail('judicial order exception mismatch');
  // Standalone bare Acts require documented permission in this pilot.
  if(r.type==='act'&&e.rightsBasis!=='documented-permission')fail('standalone Act hosting not cleared');
  const key=e.instrumentId+'/'+e.version+'/'+e.sourceId;
  if(seen.has(key)||paths.has(e.sha256))fail('duplicate source or file digest');
  seen.add(key);paths.add(e.sha256);
  const relative=e.instrumentId+'/v'+e.version+'/'+e.sourceId+'-'+e.sha256+'.pdf';
  files.push({...e,relative,path:PDF_PREFIX+relative,canonical:'/library/'+r.slug+'.html',sourceUrl:s.url});
 }
 return files.sort((a,b)=>a.path.localeCompare(b.path,'en'));
}
function stat(path){try{return lstatSync(path);}catch(e){if(e.code==='ENOENT')return null;throw e;}}
function tree(root){
 const result=[];const st=stat(root);if(!st)return result;
 if(!st.isDirectory()||st.isSymbolicLink())fail('unsafe directory '+root);
 function visit(dir,prefix){
  for(const name of readdirSync(dir)){
   const full=join(dir,name),rel=prefix+name,s=stat(full);
   if(!s||s.isSymbolicLink())fail('symlink or missing entry '+rel);
   if(s.isDirectory())visit(full,rel+'/');
   else if(s.isFile())result.push(rel);
   else fail('non-regular file '+rel);
  }
 }
 visit(root,'');return result.sort();
}
// Conservative envelope checks, NOT a PDF parser, malware scanner or proof of safety.
// Full structural parsing, page inspection and active-content review are mandatory in LIB-014D.
export function assertPdfEnvelope(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<100||!/^%PDF-(?:1\.[0-7]|2\.0)(?:\r\n|\r|\n)/.test(bytes.subarray(0,20).toString('latin1')))fail('invalid PDF header');
 const tail=bytes.subarray(Math.max(0,bytes.length-2048)).toString('latin1');
 const end=tail.match(/startxref\s+([0-9]+)\s+%%EOF[\t\r\n ]*$/);
 if(!end)fail('missing PDF startxref/EOF');
 const offset=Number(end[1]);
 if(!Number.isSafeInteger(offset)||offset<=0||offset>=bytes.length)fail('invalid PDF xref offset');
 const xref=bytes.subarray(offset,Math.min(bytes.length,offset+1024)).toString('latin1');
 if(!/^xref(?:\r|\n|\s)/.test(xref)&&!/^\d+\s+\d+\s+obj\b[\s\S]*?\/Type\s*\/XRef\b/.test(xref))fail('invalid PDF xref target');
 const text=bytes.toString('latin1').replace(/#([a-f0-9]{2})/gi,(_,h)=>String.fromCharCode(parseInt(h,16)));
 if(/\/(?:Encrypt|JavaScript|JS|Launch|EmbeddedFiles|EmbeddedFile|RichMedia|XFA)\b/.test(text))fail('disallowed visible PDF feature');
}
// Archival compatibility only. Never use for public release.
// Preserve the original binary and validate its original digest.
export function assertRetainedPdfEnvelope(bytes){
 if(!Buffer.isBuffer(bytes))
  fail('invalid retained PDF buffer');

 let prefix=0;

 if(bytes.subarray(0,3).equals(Buffer.from([0xef,0xbb,0xbf]))){
  prefix=3;
 }else{
  while(prefix<25&&bytes[prefix]===0x0a)prefix++;
  if(prefix!==0&&prefix!==24)
   fail('unsupported retained PDF prefix');
 }

 if(prefix===0){
  assertPdfEnvelope(bytes);
  return;
 }

 const view=bytes.subarray(prefix);

 // Some producers calculate xref offsets before adding a prefix.
 // First test that representation without modifying the source.
 try{
  assertPdfEnvelope(view);
  return;
 }catch(error){
  if(!/invalid PDF xref target/.test(error.message))
   throw error;
 }

 // Otherwise test offsets relative to the original binary.
 const tail=view.subarray(Math.max(0,view.length-2048)).toString('latin1');
 const end=tail.match(/startxref\s+([0-9]+)\s+%%EOF[\t\r\n ]*$/);

 if(!end)fail('missing retained PDF startxref/EOF');

 const offset=Number(end[1]);
 if(!Number.isSafeInteger(offset)||offset<=prefix||offset>=bytes.length)
  fail('invalid retained PDF xref offset');

 // Temporary validation view only; never written to disk.
 const corrected=Buffer.from(
  view.toString('latin1').replace(
   /startxref\s+[0-9]+(\s+%%EOF[\t\r\n ]*)$/,
   (_,suffix)=>'startxref\n'+(offset-prefix)+suffix
  ),
  'latin1'
 );

 assertPdfEnvelope(corrected);
}

const retentionFields=new Set([
 'filename','sha256','bytes','pages','citation','group',
 'provenance','publication','text_readable','proposed_id',
 'source_id','source_url','git_blob_sha','path','identity',
 'note','case','case_number','date','relevant_pages',
 'id','source','articles'
]);

function retentionInteger(value){
 if(typeof value==='string'&&/^[1-9][0-9]*$/.test(value))
  value=Number(value);
 return positive(value)?value:null;
}

export function resolveLibraryPdfRetention(manifest,records,released){
 if(!keys(manifest,['status','limitations','records'])||
    manifest.status!=='proposed IDs; source retention only; not a release manifest'||
    !short(manifest.limitations)||!Array.isArray(manifest.records))
  fail('invalid retention manifest');

 const ids=new Set(records.map(r=>r.id));
 const digests=new Set(released.map(f=>f.sha256));
 const paths=new Set(released.map(f=>f.relative));
 const citations=new Set();
 const retained=[];

 for(const e of manifest.records){
  if(!e||typeof e!=='object'||Array.isArray(e)||
     Object.keys(e).some(k=>!retentionFields.has(k)))
   fail('invalid retained entry fields');

  if(typeof e.proposed_id!=='string'||
     !/^lib-[0-9]{6}$/.test(e.proposed_id)||
     !localId(e.source_id)||!digest(e.sha256)||
     typeof e.git_blob_sha!=='string'||
     !/^[a-f0-9]{40}$/.test(e.git_blob_sha))
   fail('invalid retained identity');

  if(ids.has(e.proposed_id))
   fail('duplicate retained instrument ID');

  if(!['not approved','not approved; corrigendum hold'].includes(e.publication))
   fail('retention cannot authorize publication');

  if(!short(e.filename)||/[\\/:]/.test(e.filename)||
     !/\.pdf$/i.test(e.filename))
   fail('invalid retained original filename');

  if(e.source_url!==null&&!official(e.source_url))
   fail('invalid retained source URL');

  if(e.source!==undefined&&e.source!==e.source_url)
   fail('inconsistent retained source URL');

  if(!short(e.provenance)&&
     !(short(e.case)&&official(e.source_url)&&e.source===e.source_url))
   fail('missing retained provenance');

  const byteLength=retentionInteger(e.bytes);
  const pageCount=retentionInteger(e.pages);

  if(!byteLength||!pageCount)
   fail('invalid retained PDF dimensions');

  const relative=e.proposed_id+'/v1/'+e.source_id+'-'+e.sha256+'.pdf';

  if(e.path!=='astro-site/library-pdf-source/'+relative)
   fail('unsafe or inconsistent retained path');

  if(paths.has(relative)||digests.has(e.sha256))
   fail('duplicate retained source or file digest');

  const refs=typeof e.citation==='string'?[e.citation]:e.citation;
  if(!Array.isArray(refs)||refs.some(c=>!short(c)))
   fail('invalid retained citation');

  for(const c of refs){
   const normalized=c.toUpperCase().replace(/\s+/g,'');
   if(citations.has(normalized))
    fail('duplicate retained citation');
   citations.add(normalized);
  }

  ids.add(e.proposed_id);
  paths.add(relative);
  digests.add(e.sha256);

  retained.push({
   instrumentId:e.proposed_id,
   version:1,
   sourceId:e.source_id,
   relative,
   sha256:e.sha256,
   byteLength,
   pageCount,
   gitBlobSha:e.git_blob_sha
  });
 }

 return retained.sort((a,b)=>a.relative.localeCompare(b.relative,'en'));
}

export function validatePdfSourceTree(sourceRoot,files){
 const actual=tree(sourceRoot);
 const expected=files.map(f=>f.relative).sort();
 if(JSON.stringify(actual)!==JSON.stringify(expected))fail('missing or undeclared PDF source files');
 for(const f of files){
  // Tree traversal above rejects symlinks at every level beneath sourceRoot.
  const target=join(sourceRoot,...f.relative.split('/')),s=stat(target);
  if(!s?.isFile()||s.isSymbolicLink()||s.size!==f.byteLength)fail('PDF byte length mismatch '+f.instrumentId);
  const b=readFileSync(target);if(b.length!==f.byteLength||sha(b)!==f.sha256)fail('PDF digest mismatch '+f.instrumentId);
  if(f.gitBlobSha){
   const header=Buffer.from('blob '+b.length+'\0');
   const blob=createHash('sha1').update(header).update(b).digest('hex');
   if(blob!==f.gitBlobSha)fail('retained Git blob mismatch '+f.instrumentId);
  }
  if(f.gitBlobSha){
   assertRetainedPdfEnvelope(b);
  }else{
   assertPdfEnvelope(b);
  }
 }
}
const legacyPublic=[
 'assets/judgments/2017-gujhc-1698-non-reportable-judgments-online-publication.pdf',
 'assets/judgments/2026-insc-303-sarfaesi-auction-sale.pdf'
];
const legacyProduction=[...legacyPublic,'assets/docs/judgments/reliance-eminent-trading-v-dda-2026-insc-436.pdf'];
export function assertNoUnapprovedPdfAssets(root,{production=false,files=[]}={}){
 const allowed=new Set(production?[...legacyProduction,...files.map(f=>f.path.slice(1))]:legacyPublic);
 const expected=new Set(production&&files.length?[PDF_INDEX.slice(1),...files.map(f=>f.path.slice(1))]:[]);
 const found=new Set();
 for(const p of tree(root)){
  if(p.toLowerCase().startsWith('assets/docs/library/')||p.toLowerCase()==='assets/docs/library'||p.toLowerCase().startsWith('library-pdf-source/')||p.toLowerCase()===PDF_INDEX.slice(1)){
   if(!expected.has(p))fail('reserved library PDF namespace in static assets: '+p);
   found.add(p);
  }
  if(/\.pdf$/i.test(p)&&!allowed.has(p))fail('unapproved static PDF: '+p);
 }
 if(found.size!==expected.size)fail('missing approved packaged PDF or serving index');
}
export function loadLibraryPdfRelease(root=process.cwd()){
 const data=n=>JSON.parse(readFileSync(resolve(root,'src/data',n),'utf8'));
 const records=data('library-records.json');
 const files=resolveLibraryPdfRelease(records,data('library-release.json'),data('library-pdf-release.json'));
 const retentionPath=resolve(root,'../docs/cak14a-source-retention.json');
 const retentionStat=stat(retentionPath);
 let retained=[];
 if(retentionStat){
  if(!retentionStat.isFile()||retentionStat.isSymbolicLink())
   fail('unsafe retention manifest');
  const manifest=JSON.parse(readFileSync(retentionPath,'utf8'));
  retained=resolveLibraryPdfRetention(manifest,records,files);
 }
 validatePdfSourceTree(resolve(root,'library-pdf-source'),[...files,...retained]);
 return files;
}
// No raw PDF or serving index is ever emitted by the Astro preview build.
export function validatePdfBuildInputs(root=process.cwd()){
 const files=loadLibraryPdfRelease(root);
 assertNoUnapprovedPdfAssets(resolve(root,'public'));
 assertNoUnapprovedPdfAssets(resolve(root,'dist'));
 return files;
}
export function packageLibraryPdfs(out,root=process.cwd()){
 const files=validatePdfBuildInputs(root);
 // Called after clean copy; refuse any pre-existing reserved asset.
 assertNoUnapprovedPdfAssets(out,{production:true});
 for(const f of files){
  const b=readFileSync(join(root,'library-pdf-source',...f.relative.split('/')));
  if(b.length!==f.byteLength||sha(b)!==f.sha256)fail('PDF changed after validation');
  const target=join(out,...f.path.slice(1).split('/'));
  mkdirSync(dirname(target),{recursive:true});writeFileSync(target,b,{flag:'wx'});
 }
 if(files.length)writeFileSync(join(out,PDF_INDEX.slice(1)),JSON.stringify({schemaVersion:1,files:files.map(({path,canonical,byteLength,originalFilename})=>({path,canonical,byteLength,originalFilename}))})+'\n',{flag:'wx'});
 assertNoUnapprovedPdfAssets(out,{production:true,files});
 return files;
}
