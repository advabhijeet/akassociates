import {textDigest} from '../data/library-provisions.mjs';
import {provisionNavigation} from '../data/library-provision-navigation.mjs';
// No real legal text or citations. Isolated preview only; not in public registry.
export const previewParents=[{id:'lib-999999',slug:'synthetic-reader-example',title:'Synthetic Demonstration Act — not legislation',officialNumber:'DEMO ONLY'}];
const source={type:'official-source',url:'https://example.gov.in/synthetic-reader-fixture',title:'Synthetic source placeholder (not a real citation)',pinpoint:'Demonstration only',accessedOn:'2026-12-13'};
const create=(number,heading,text,explanation,status='historical')=>{
 const identity={instrumentId:'lib-999999',kind:'section',number,territory:'india'};
 const snapshot={version:1,heading,language:'en',text,textSha256:textDigest(text),representation:'source-transcription',formattingNote:'Synthetic wording; formatting preserved for demonstration.',sourceEvidence:[source],legalEvidence:[source],status,statusNote:'Synthetic status for interface testing only.',effectiveFrom:null,effectiveUntil:null,verifiedOn:'2026-12-13',reviewOn:'2027-01-13'};
 return {...identity,snapshots:[snapshot],commentaries:[{version:1,statutoryVersion:1,statutorySha256:snapshot.textSha256,explanation,subsections:[{label:'Subsection (1)',explanation:'A sample clause-level explanation. This is not legal advice.'}],illustrations:['Illustrative scenario: Party A sends a sample record to Party B. This example has no legal effect.'],judgments:[],qualifications:['All wording, status and references on this demonstration are synthetic.'],related:[],dependencies:[],evidence:[source],verifiedOn:'2026-12-13',reviewOn:'2027-01-13'}]};
};
export function previewEntries(){
 const rows=[
 create('1','Short title and demonstration scope','(1) This is synthetic demonstration wording.\n\n(2) No legislative effect is intended.','This sample shows how a short title and scope could be explained separately from statutory wording.'),
 create('2','Sample definitions','(1) “Record” means a synthetic example.\n\n(2) “Reader” means a demonstration interface.','This sample shows how a definition can be explained without rewriting the source text.','awaiting-commencement'),
 create('15','Sample payment provision','(1) Party A may send a demonstration record.\n\n(2) The sample record may contain a number, date and reference.\n    (a) Example item one;\n    (b) example item two.','This synthetic example demonstrates subsection indentation, separate commentary and a practical illustration.'),
 create('15A','Sample supplementary provision','(1) A sample supplementary provision is provided solely for testing.','This sample demonstrates alphanumeric section ordering.','judicially-invalidated')
 ];
 rows[2].commentaries[0].related=[{instrumentId:'lib-999999',kind:'section',number:'15A',territory:'india'}];
 return provisionNavigation(rows,previewParents,r=>'/annotated-reader-preview/section-'+r.number.toLowerCase()+'.html');
}
