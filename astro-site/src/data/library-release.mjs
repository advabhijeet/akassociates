import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {validateLibraryRegistry} from './library-registry.mjs';
import {requiresHostedCopy} from './library-source-policy.mjs';
import {validatePdfApprovalEntries} from './library-pdf-approval.mjs';

const fail=m=>{throw Error('Library release gate: '+m);};
const keys=(x,expected)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join('|')===expected.slice().sort().join('|');
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
export const recordDigest=r=>createHash('sha256').update(JSON.stringify(canonical(r))).digest('hex');
const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
export function resolveLibraryRelease(input,approval,pdfManifest){
 const rows=validateLibraryRegistry(input);
 // Schema 1 retains the original single-batch format. Schema 2 dates each
 // exact record approval independently; older approvals need not be redated.
 const legacy=approval?.schemaVersion===1;
 if((!legacy&&approval?.schemaVersion!==2)||!keys(approval,legacy?['schemaVersion','enabled','approvedOn','records']:['schemaVersion','enabled','records'])||typeof approval.enabled!=='boolean'||!Array.isArray(approval.records))fail('invalid release manifest');
 const published=rows.filter(r=>r.editorial.state==='published');
 if(!approval.enabled){
  if((legacy&&approval.approvedOn!==null)||approval.records.length||published.length)fail('disabled release must contain no public approvals or published records');
  return {enabled:false,records:[],paths:[]};
 }
 if((legacy&&!validDate(approval.approvedOn))||!approval.records.length)fail('enabled release needs a dated nonempty approval list');
 const approved=new Map();
 for(const a of approval.records){
  if(!keys(a,legacy?['id','version','sha256']:['id','version','sha256','approvedOn'])||(!legacy&&!validDate(a.approvedOn))||!/^lib-[0-9]{6}$/.test(a.id)||!Number.isInteger(a.version)||a.version<1||!/^[a-f0-9]{64}$/.test(a.sha256)||approved.has(a.id))fail('invalid or duplicate approval entry');
  approved.set(a.id,a);
 }
 if(approved.size!==published.length)fail('approval list must match the exact published set');
 for(const r of published){
  const a=approved.get(r.id);
  if(!a||a.version!==r.versions.at(-1).number||a.sha256!==recordDigest(r))fail('unapproved or changed record '+r.id);
  const approvedOn=legacy?approval.approvedOn:a.approvedOn;
  if(approvedOn<r.clearance.approvedOn||approvedOn>r.editorial.publishedAt.slice(0,10))fail('approval chronology '+r.id);
 }
 const records=published.slice().sort((a,b)=>a.id.localeCompare(b.id));
 // Fail closed for any published source snapshot that requires a hosted copy.
 const required=records.flatMap(r=>r.versions.flatMap(v=>v.sources.filter(requiresHostedCopy).map(s=>[r.id,v.number,s.id].join('/'))));
 if(required.length){
  if(!pdfManifest)fail('hosted-copy source requires exact PDF approval manifest');
  const files=validatePdfApprovalEntries(records,pdfManifest);
  const approvedCopies=new Set(files.map(f=>[f.instrumentId,f.version,f.sourceId].join('/')));
  if(required.some(k=>!approvedCopies.has(k)))fail('hosted-copy source missing exact approved PDF');
 }
 return {enabled:true,records,paths:['/legal-library.html',...records.map(r=>'/library/'+r.slug+'.html')]};
}
// Build-time only: every caller uses the same on-disk manifest and registry.
// No environment variable can turn a disabled release into an enabled one.
export function loadLibraryRelease(root=process.cwd()){
 const json=name=>JSON.parse(readFileSync(resolve(root,'src/data',name),'utf8'));
 const records=json('library-records.json');
 const needsPdf=Array.isArray(records)&&records.some(r=>r.editorial?.state==='published'&&r.versions?.some(v=>v.sources?.some(requiresHostedCopy)));
 return resolveLibraryRelease(records,json('library-release.json'),needsPdf?json('library-pdf-release.json'):undefined);
}
