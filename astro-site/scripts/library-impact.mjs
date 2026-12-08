import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {parse} from 'ultrahtml';
import {querySelectorAll} from 'ultrahtml/selector';
import {decodeHTML} from 'entities';
import {validateLibraryRegistry} from '../src/data/library-registry.mjs';

// Offline editorial aid, never imported by the site. Direction matters: a
// changed amending/commencing instrument leads to its target, not all siblings.
// Interpretive, implementation and related-form links require manual review.
const propagates=new Set(['amends','commences','repeals','supersedes']);
const origin='https://chambersofak.in';
const compare=(a,b)=>a<b?-1:a>b?1:0;
const sorted=xs=>[...xs].sort(compare);
const key=x=>JSON.stringify(x);
function validateDependency(d){
 const [path]=d.href.split('#');
 if(d.type==='article'?!path.startsWith('/updates/'):d.type==='tool'?path!=='/legal-tools.html':!['/document-checklists.html','/legal-tools.html'].includes(path))throw Error('Dependency type/path mismatch: '+d.href);
}
export function buildImpact(input,selected){
 const rows=validateLibraryRegistry(input), byId=new Map(rows.map(r=>[r.id,r]));
 for(const r of rows)for(const d of r.dependencies)validateDependency(d);
 if(!Array.isArray(selected)||!selected.length)throw Error('Select at least one instrument');
 const seeds=sorted(new Set(selected));
 for(const id of seeds)if(!byId.has(id))throw Error('Unknown instrument: '+id);
 const resources=new Map(), instruments=new Map(), manualRelations=new Map();
 for(const seed of seeds){
  const queue=[seed],seen=new Set();
  while(queue.length){
   const id=queue.shift();if(seen.has(id))continue;seen.add(id);
   const r=byId.get(id),v=r.versions.at(-1);
   if(!instruments.has(id))instruments.set(id,{id,title:r.title,version:v.number,status:v.status.state,reviewOn:v.reviewOn,triggerIds:new Set(),directDependencyCount:r.dependencies.length});
   instruments.get(id).triggerIds.add(seed);
   for(const d of r.dependencies){
    const k=d.href;
    if(!resources.has(k))resources.set(k,{href:k,types:new Set(),reasons:new Map()});
    const target=resources.get(k);target.types.add(d.type);
    const reason={triggerId:seed,instrumentId:id,version:v.number,provisions:sorted(d.provisions),reviewReason:d.reviewReason,kind:seed===id?'direct':'related-instrument'};
    target.reasons.set(key(reason),reason);
   }
   for(const rel of r.relations){
    const edge={triggerId:seed,from:id,target:rel.target,type:rel.type,provisions:sorted(rel.provisions),effectiveOn:rel.effectiveOn,sourceVersion:rel.sourceVersion,sourceIds:sorted(rel.sourceIds)};
    if(propagates.has(rel.type))queue.push(rel.target);
    else manualRelations.set(key(edge),edge);
   }
  }
 }
 return {status:'review-candidates-only',triggerIds:seeds,
  instruments:[...instruments.values()].sort((a,b)=>compare(a.id,b.id)).map(r=>({...r,triggerIds:sorted(r.triggerIds)})),
  resources:[...resources.values()].sort((a,b)=>compare(a.href,b.href)).map(r=>({href:r.href,types:sorted(r.types),reasons:[...r.reasons.values()].sort((a,b)=>compare(key(a),key(b)))})),
  manualRelations:[...manualRelations.values()].sort((a,b)=>compare(key(a),key(b))),
  limitations:['No legal conclusion, coverage guarantee or automatic edits.','Unregistered changes and incoming/non-propagating relationships require manual mapping.','Private drafting masters remain outside this registry.']};
}
export async function verifyImpactRoutes(report,dir){
 const manifest=JSON.parse(await readFile(resolve(dir,'release-manifest.json'),'utf8'));
 if(!manifest.urls||typeof manifest.urls!=='object')throw Error('Missing release manifest URL inventory');
 for(const resource of report.resources){
  const [path,fragment]=resource.href.split('#');
  if(!/^\/(?:updates\/[a-z0-9-]+|legal-tools|document-checklists)\.html$/.test(path))throw Error('Unsafe dependency path: '+path);
  if(!Object.hasOwn(manifest.urls,origin+path))throw Error('Noncanonical or missing dependency: '+resource.href);
  const html=await readFile(resolve(dir,'.'+path),'utf8');
  if(fragment){
   const matches=querySelectorAll(parse(html),'[id]').filter(n=>decodeHTML(n.attributes.id)===fragment);
   if(matches.length!==1)throw Error('Missing or ambiguous dependency fragment: '+resource.href);
  }
 }
}
async function main(){
 const args=process.argv.slice(2),check=args.includes('--check-build'),ids=args.filter(x=>x!=='--check-build');
 const raw=JSON.parse(await readFile(new URL('../src/data/library-records.json',import.meta.url),'utf8'));
 if(!ids.length||ids.some(x=>x.startsWith('--')&&x!=='--all')||(ids.includes('--all')&&ids.length!==1))throw Error('Usage: node scripts/library-impact.mjs --all|lib-000001 [lib-000002 ...] [--check-build]');
 const report=ids[0]==='--all'&&!raw.length?{status:'review-candidates-only',triggerIds:[],instruments:[],resources:[],manualRelations:[],limitations:['Empty registry; no coverage implied.']}:buildImpact(raw,ids[0]==='--all'?raw.map(r=>r.id):ids);
 if(check)await verifyImpactRoutes(report,resolve('dist-production'));
 console.log(JSON.stringify({...report,buildRoutesChecked:check},null,2));
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)main().catch(e=>{console.error(e.message);process.exitCode=1;});
