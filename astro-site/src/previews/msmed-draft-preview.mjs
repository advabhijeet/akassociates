import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {textDigest} from '../data/library-provisions.mjs';
import {provisionNavigation} from '../data/library-provision-navigation.mjs';
export const draftPreview=process.env.AK_MSMED_DRAFT_PREVIEW==='1';
export const draftParents=[{id:'lib-000010',slug:'micro-small-and-medium-enterprises-development-act-2006',title:'Micro, Small and Medium Enterprises Development Act, 2006',officialNumber:'Act 27 of 2006'}];
const evidence=(url,title,pinpoint)=>({type:'official-source',url,title,pinpoint});
export function draftEntries(){
 if(!draftPreview||process.env.AK_PROVISION_PREVIEW!=='1'||process.env.AK_BUILD_TARGET!=='review')throw Error('MSMED draft requires isolated review');
 const read=n=>JSON.parse(readFileSync(resolve(process.cwd(),'../docs/planning',n),'utf8'));
 const t=read('LIB-017C-MSMED-TRANSCRIPTION-DRAFT.json'),c=read('LIB-017C-MSMED-COMMENTARY-DRAFT.json'),i=read('LIB-017C-MSMED-INVENTORY-DRAFT.json');
 const expected=i.entries.map(e=>e.number);
 assert.equal(expected.length,36);assert.equal(new Set(expected).size,36);
 for(const doc of [t,c])assert.deepEqual(doc.entries.map(e=>e.number),expected);
 const rows=t.entries.map((e,index)=>{
  const x=c.entries[index];assert.equal(e.editorialDecision,'pending');assert.equal(x.editorialDecision,'pending');assert.equal(x.statutoryTextClearance,'pending');
  assert.ok(e.normalizedCandidate&&x.explanation);
  const source=evidence(e.number==='18A'?t.amendmentUrl:t.sourceUrl,e.number==='18A'?'2026 Amendment Act — enacted insertion':'October 2026 India Code consolidation — indexed draft', 'Source pages '+e.sourcePages.join(', ')+'; visual clearance pending');
  const legal=evidence(t.commencementUrl,'2026 commencement notification — source reference','Commencement and subsequent legal currency pending review');
  const identity={instrumentId:'lib-000010',kind:'section',number:e.number,territory:'india'};
  const s={version:1,heading:e.heading,language:'en',text:e.normalizedCandidate,textSha256:textDigest(e.normalizedCandidate),representation:'source-transcription',formattingNote:'Normalized extraction candidate; not a verified transcription.',sourceEvidence:[source],legalEvidence:[legal],status:'verification-pending',statusNote:e.versionQualification,effectiveFrom:null,effectiveUntil:null,verifiedOn:null,reviewOn:null};
  const commentary={version:1,statutoryVersion:1,statutorySha256:s.textSha256,explanation:x.explanation,subsections:x.subsections,illustrations:x.illustrations,qualifications:x.qualifications,related:x.related.map(number=>({...identity,number})),dependencies:[],judgments:x.judgmentIds.map(id=>{const j=c.judicialAuthorities[id];return {title:j.title,holding:j.finding+' Research status: '+j.verification,source:evidence(j.url,j.citation,j.pinpoint)}}),evidence:[source,legal],verifiedOn:null,reviewOn:null};
  return {...identity,snapshots:[s],commentaries:[commentary],draftAlternatives:(e.alternativeVersions??[]).map(v=>({label:v.label,status:v.status,text:v.normalizedCandidate??null}))};
 });
 return provisionNavigation(rows,draftParents,r=>'/annotated-reader-preview/section-'+r.number.toLowerCase()+'.html',true);
}
