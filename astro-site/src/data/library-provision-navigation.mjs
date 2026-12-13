import {provisionKey,primarySnapshot,primaryCommentary} from './library-provisions.mjs';
// Build-time presentation mapping; caller supplies only validated released rows.
export const provisionLabel=r=>r.kind[0].toUpperCase()+r.kind.slice(1)+' '+r.number;
export const provisionPath=(r,parent)=>'/library/'+parent.slug+'/'+r.kind+'-'+r.number.toLowerCase()+(r.territory==='india'?'':'--'+r.territory)+'.html';
const cmp=new Intl.Collator('en',{numeric:true,sensitivity:'base'});
export function provisionNavigation(rows,parents,pathFor=provisionPath,preserveOrder=false){
 const map=new Map(parents.map(p=>[p.id,p])),seen=new Set(),keys=new Set();
 const result=rows.map(r=>{
  const p=map.get(r.instrumentId);
  if(!p)throw Error('Missing provision parent');
  const key=provisionKey(r),href=pathFor(r,p);
  if(seen.has(href)||keys.has(key))throw Error('Duplicate provision route or identity');
  seen.add(href);keys.add(key);
  return {key,record:r,parent:p,href,label:provisionLabel(r),snapshot:primarySnapshot(r),commentary:primaryCommentary(r)};
 });
 if(!preserveOrder)result.sort((a,b)=>cmp.compare(a.parent.slug,b.parent.slug)||cmp.compare(a.record.territory,b.record.territory)||cmp.compare(a.record.kind,b.record.kind)||cmp.compare(a.record.number,b.record.number));
 const byKey=new Map(result.map(x=>[x.key,x]));
 return result.map(x=>{
  const group=result.filter(y=>y.parent.id===x.parent.id&&y.record.territory===x.record.territory);
  const index=group.findIndex(y=>y.key===x.key);
  return {...x,previous:group[index-1]||null,next:group[index+1]||null,siblings:group,related:x.commentary.related.map(r=>byKey.get(provisionKey(r))).filter(Boolean)};
 });
}
export function presentationEvidence(e,parents){
 if(e.type==='official-source')return {url:e.url,title:e.title,pinpoint:e.pinpoint};
 const p=parents.find(x=>x.id===e.instrumentId),v=p?.versions[e.instrumentVersion-1],s=v?.sources.find(x=>x.id===e.sourceId);
 if(!s)throw Error('Missing presentation evidence');
 return {url:s.url,title:s.citation??s.authority,pinpoint:e.pinpoint};
}
