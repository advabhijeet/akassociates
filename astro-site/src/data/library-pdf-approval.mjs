// Separate exact file approvals. Metadata clearance is not file clearance.
export const PDF_LIMITS=Object.freeze({files:10,perFile:10*1024*1024,total:50*1024*1024});
export const PDF_PREFIX='/assets/docs/library/';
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

const fields=['instrumentId','version','sourceId','sha256','byteLength','pageCount','acquiredOn','verifiedOn','hostingApprovedOn','rightsBasis','rightsEvidenceUrl','rightsScope','originalFilename'];
const bases=new Set(['gazette-non-act','laid-government-report','judicial-order','documented-permission']);
export function validatePdfApprovalEntries(releasedRecords,manifest){
 if(!keys(manifest,['schemaVersion','files'])||manifest.schemaVersion!==1||!Array.isArray(manifest.files))fail('invalid file manifest');
 if(manifest.files.length>PDF_LIMITS.files)fail('file count limit');
 const byId=new Map(releasedRecords.map(r=>[r.id,r]));
 const seen=new Set(),paths=new Set(),files=[];let total=0;
 for(const e of manifest.files){
  if(!(keys(e,fields)||keys(e,[...fields,'copyReview']))||typeof e.instrumentId!=='string'||!/^lib-[0-9]{6}$/.test(e.instrumentId)||!positive(e.version)||!localId(e.sourceId)||!digest(e.sha256)||!positive(e.byteLength)||!positive(e.pageCount)||!safeFilename(e.originalFilename))fail('invalid file entry');
  if(e.byteLength>PDF_LIMITS.perFile)fail('per-file size limit');
  total+=e.byteLength;if(total>PDF_LIMITS.total)fail('aggregate size limit');
  const r=byId.get(e.instrumentId),v=r?.versions[e.version-1],s=v?.sources.find(x=>x.id===e.sourceId);
  if(!r||!v||!s)fail('file requires exact released instrument, version and source');
  if(r.type==='classification')fail('classification file hosting not approved');
  // New source routes require an exact file-specific privacy and provenance approval.
  // Legacy files retain their original approval records unchanged.
  if(s.locator){
   const review=e.copyReview;
   if(!keys(review,['privacyApprovedOn','copyKind'])||!date(review.privacyApprovedOn)||review.privacyApprovedOn<e.verifiedOn||review.privacyApprovedOn>e.hostingApprovedOn||review.copyKind!==s.locator.provenance||!['court-source-saved-copy','official-gazette-copy','issuer-byte-matched','redacted-derivative'].includes(review.copyKind))fail('exact copy privacy/provenance approval required');
   if(s.pages!==null&&s.pages!==e.pageCount)fail('copy page count differs from source evidence');
  }else if(e.copyReview!==undefined)fail('copy review requires explicit source provenance');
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
