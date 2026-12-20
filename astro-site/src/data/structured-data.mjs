// SEO-023: use existing public metadata; never disclose unpublished records.
export const origin='https://chambersofak.in';
const ctx='https://schema.org';
export const websiteId=origin+'/#website', publisherId=origin+'/#legalservice', advocateId=origin+'/#abhijeet-kumar';
export const schemaJson=x=>JSON.stringify(x).replace(/</g,'\\u003c');
export const publisher=()=>({'@type':'Organization','@id':publisherId,name:'Chambers of AK',url:origin+'/',logo:{'@type':'ImageObject',url:origin+'/assets/img/logo-navbar.png'}});
export function author(name){
 if(name==='Chambers of AK')return {'@type':'Organization','@id':publisherId,name,url:origin+'/'};
 if(name==='Abhijeet Kumar')return {'@type':'Person','@id':advocateId,name,url:origin+'/about.html'};
 return {'@type':'Person',name};
}
export const page=(url,name,description,type='WebPage',extra={})=>({'@context':ctx,'@type':type,'@id':url,name,description:description.trim(),url,inLanguage:'en-IN',isPartOf:{'@id':websiteId},publisher:publisher(),...extra});
export const breadcrumbs=(url,items)=>({'@context':ctx,'@type':'BreadcrumbList','@id':url+'#breadcrumb',itemListElement:items.map(([name,item],i)=>({'@type':'ListItem',position:i+1,name,item}))});
export const itemList=(id,items)=>({'@type':'ItemList','@id':id,numberOfItems:items.length,itemListElement:items.map(([name,url],i)=>({'@type':'ListItem',position:i+1,name,url}))});
export const libraryUrl=origin+'/legal-library.html';
export const instrumentUrl=r=>origin+'/library/'+r.slug+'.html';
export const libraryDirectory=(records,description)=>[
 page(libraryUrl,'Legal Library',description,'CollectionPage',{mainEntity:itemList(libraryUrl+'#directory',records.map(r=>[r.title,instrumentUrl(r)]))}),
 breadcrumbs(libraryUrl,[['Home',origin+'/'],['Legal Library',libraryUrl]])
];
export function libraryInstrument(r,description){
 const url=instrumentUrl(r),latest=r.versions.at(-1);
 // Chambers publishes the reference, not the legislation. The source authority is credited separately.
 const legislative=['act','amendment','rule','regulation'].includes(r.type)||['lib-000008','lib-000012'].includes(r.id);
 const subject={'@type':legislative?'Legislation':'CreativeWork','@id':url+'#instrument',name:r.title,creditText:r.authority,
  ...(legislative?{legislationJurisdiction:[...new Set([r.jurisdiction.country,r.jurisdiction.region].filter(Boolean))].join(' · '),...(r.officialNumber?{legislationIdentifier:r.officialNumber}:{})}:r.officialNumber?{identifier:r.officialNumber}:{}),
  ...(r.publishedInGazetteOn?{datePublished:r.publishedInGazetteOn}:{}),
  citation:latest.sources.map(s=>s.url)
 };
 return [page(url,r.title,description,'WebPage',{datePublished:r.editorial.publishedAt,dateModified:r.editorial.modifiedAt,about:subject}),
  breadcrumbs(url,[['Home',origin+'/'],['Legal Library',libraryUrl],[r.title,url]])];
}
export const toolsUrl=origin+'/legal-tools.html';
export function toolsDirectory(tools,description){
 return [page(toolsUrl,'Legal tools & resources',description,'CollectionPage',{mainEntity:itemList(toolsUrl+'#calculators',tools.map(t=>[t.title,t.standalone?origin+t.standalone:toolsUrl+'#'+t.id]))}),
 breadcrumbs(toolsUrl,[['Home',origin+'/'],['Legal tools & resources',toolsUrl]])];
}
export function calculatorPage(tool,heading,description){
 const url=origin+tool.standalone;
 return [page(url,heading,description,'WebPage',{mainEntity:{'@type':'WebApplication','@id':url+'#calculator',name:tool.title,description:tool.desc,url,applicationCategory:'UtilitiesApplication',browserRequirements:'Requires JavaScript',isAccessibleForFree:true,publisher:publisher()}}),
 breadcrumbs(url,[['Home',origin+'/'],['Legal tools',toolsUrl],[heading,url]])];
}
