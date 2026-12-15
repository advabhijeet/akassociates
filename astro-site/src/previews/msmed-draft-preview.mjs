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
 const selection=read('LIB-017D.3-MSMED-EDITORIAL-SELECTIONS.json');
 assert.equal(selection.mode,'editorial-candidate-selection-not-release');assert.equal(selection.releaseEnabled,false);assert.equal(selection.asOf,'2026-12-15');
 const expected=i.entries.map(e=>e.number);
 assert.equal(expected.length,36);assert.equal(new Set(expected).size,36);
 for(const doc of [t,c, {entries:selection.records}])assert.deepEqual(doc.entries.map(e=>e.number),expected);
 const rows=t.entries.map((e,index)=>{
  const x=c.entries[index];assert.equal(e.editorialDecision,'pending');assert.equal(x.editorialDecision,'pending');assert.equal(x.statutoryTextClearance,'pending');
  assert.ok(e.normalizedCandidate&&x.explanation);
  const decision=selection.records[index];assert.equal(decision.publicRelease,false);assert.equal(decision.editorialApproval,'pending');
  const candidates=new Map([['primary',e.normalizedCandidate],...(e.alternativeVersions??[]).map((v,i)=>['alternative:'+i,v.normalizedCandidate])]);
  const primary=candidates.get(decision.selector);assert.ok(primary);
  assert.equal(candidates.size,decision.versions.length);
  const chosen=decision.versions.find(v=>v.selector===decision.selector);assert.ok(chosen);
  const source=evidence(e.number==='21'&&decision.selector==='alternative:0'?selection.sourceAudit.earlierSection21Url:e.number==='18A'?t.amendmentUrl:t.sourceUrl,chosen.source+' — editorial candidate','Source pages '+chosen.sourcePages.join(', ')+'; final clearance pending');
  const sourceRefs=[source];if(e.number==='21'&&decision.selector==='primary')sourceRefs.push(evidence(t.amendmentUrl,'2026 Amendment Act','Section 12; substituted composition'));if(e.number==='7')sourceRefs.push(evidence(t.amendmentUrl,'2026 Amendment Act','Printed p2; marginal Act-number references reconciled'));
  const draftAlternatives=decision.versions.filter(v=>v.selector!==decision.selector).map(v=>({label:v.label,status:(v.statusCandidate==='awaiting-commencement'?'Awaiting commencement review':v.statusCandidate==='historical'?'Historical version':'Separate version candidate')+(v.effectiveUntilCandidate?' · superseded '+v.effectiveUntilCandidate:v.commencementCandidate?' · '+v.commencementCandidate:'')+' — not cleared',text:candidates.get(v.selector)}));
  const legal=evidence(t.commencementUrl,'2026 commencement notification — source reference','15 December commencement review recorded; final clearance pending');
  const identity={instrumentId:'lib-000010',kind:'section',number:e.number,territory:'india'};
  const s={version:1,heading:e.heading,language:'en',text:primary,textSha256:textDigest(primary),representation:e.number==='7'?'editorial-consolidation':'source-transcription',formattingNote:'Normalized extraction candidate; not a verified transcription.',sourceEvidence:sourceRefs,legalEvidence:[legal],status:'verification-pending',statusNote:'Review snapshot '+selection.asOf+' — '+decision.selectionBasis,effectiveFrom:null,effectiveUntil:null,verifiedOn:null,reviewOn:null};
  const commentary={version:1,statutoryVersion:1,statutorySha256:s.textSha256,explanation:x.explanation,subsections:x.subsections,illustrations:x.illustrations,qualifications:x.qualifications,related:x.related.map(number=>({...identity,number})),dependencies:[],judgments:x.judgmentIds.map(id=>{const j=c.judicialAuthorities[id];return {title:j.title,holding:j.finding+' Research status: '+j.verification,source:evidence(j.url,j.citation,j.pinpoint)}}),evidence:[...sourceRefs,legal],verifiedOn:null,reviewOn:null};
  return {...identity,snapshots:[s],commentaries:[commentary],draftAlternatives};
 });
 return provisionNavigation(rows,draftParents,r=>'/annotated-reader-preview/section-'+r.number.toLowerCase()+'.html',true);
}
