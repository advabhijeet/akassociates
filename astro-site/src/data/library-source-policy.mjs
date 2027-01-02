// Public source presentation and publication requirements; no private intake data.
export const WIPO_HOSTS=Object.freeze(['wipo.int','www.wipo.int','nclpub.wipo.int']);
export function isWipoSource(url){
 try{return WIPO_HOSTS.includes(new URL(url).hostname.toLowerCase());}catch{return false;}
}
export function requiresHostedCopy(source){
 return !!source.locator&&(source.locator.mode==='official-search-portal'||source.locator.availability!=='accessible');
}
const provenanceLabels={
 'court-source-saved-copy':'Court-source saved copy',
 'official-gazette-copy':'Official Gazette copy',
 'issuer-byte-matched':'Issuer-byte-matched copy',
 'redacted-derivative':'Separately approved redacted copy',
 'official-link-reference':'Official link reference'
};
export function sourceLinkLabel(source,legacy){
 const l=source.locator;
 if(!l)return legacy;
 if(l.mode==='official-search-portal')return 'Official court search portal — '+legacy;
 if(l.availability==='unavailable')return legacy+' — direct link unavailable at last check';
 if(l.availability==='not-retested')return legacy+' — direct link not re-tested';
 return legacy;
}
export function sourceDetails(source){
 const l=source.locator;if(!l)return '';
 const s=l.caseSearch;
 return [provenanceLabels[l.provenance],l.authenticationNote,s&&('Search '+s.court+' by '+s.docket+(s.cnr?' (CNR '+s.cnr+')':'')+', order date '+s.orderDate)].filter(Boolean).join(' · ');
}
export function pdfCopyNote(source){
 if(!source.locator)return 'Original bytes, not a certified copy or current consolidation.';
 return provenanceLabels[source.locator.provenance]+'; exact approved file integrity checked. Not a certified copy or current consolidation. '+source.locator.authenticationNote;
}
