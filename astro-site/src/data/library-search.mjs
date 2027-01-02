// Pure, deterministic search over the records visible in the current build.
export const normalizeLibraryText=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLocaleLowerCase('en-IN').replace(/\b(?:[a-z]\.){2,}/g,s=>s.replaceAll('.','')).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function librarySearchEntry(r){
 const v=r.versions.at(-1),date=r.publishedInGazetteOn??r.issuedOn??'';
 return {id:r.id,title:r.title,type:r.type,region:r.jurisdiction.region,authority:r.authority,subjects:[...r.subjects],year:date.slice(0,4),status:v.status.state,issue:r.issuedOn??'',gazette:r.publishedInGazetteOn??'',verified:v.verifiedOn,added:r.editorial.publishedAt?.slice(0,10)??r.clearance.approvedOn,
  search:normalizeLibraryText([r.id,r.title,r.slug,r.type,r.jurisdiction.country,r.jurisdiction.region,r.jurisdiction.forum,r.authority,r.officialNumber,...r.subjects,...r.tags,r.issuedOn,r.publishedInGazetteOn,r.overview,v.status.state,v.status.scope,...v.effectiveDates.flatMap(d=>[...d.provisions,d.effectiveOn]),...r.versions.flatMap(w=>w.sources.flatMap(s=>[s.authority,s.citation,s.edition,s.locator?.caseSearch?.docket,s.locator?.caseSearch?.cnr]))].filter(Boolean).join(' '))
 };
}
const cmpTitle=(a,b)=>a.title.localeCompare(b.title,'en-IN')||a.id.localeCompare(b.id);
const dateDesc=(key)=>(a,b)=>b[key].localeCompare(a[key])||cmpTitle(a,b);
export function filterLibrary(entries,criteria={}){
 const tokens=normalizeLibraryText(criteria.query).split(' ').filter(Boolean);
 const filtered=entries.filter(r=>tokens.every(t=>r.search.includes(t))&&['type','region','authority','year','status'].every(k=>!criteria[k]||criteria[k]===r[k])&&(!criteria.subject||r.subjects.includes(criteria.subject)));
 const sorts={'title':cmpTitle,'gazette':dateDesc('gazette'),'issue':dateDesc('issue'),'verified':dateDesc('verified'),'added':dateDesc('added')};
 return filtered.sort(sorts[criteria.sort]??cmpTitle);
}
