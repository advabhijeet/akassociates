import {readFile,writeFile,cp,rm,mkdir,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {generateMarkdown} from './generate-markdown.mjs';
import {loadCompleteProvisionRelease} from '../src/data/library-provisions.mjs';
import {provisionNavigation} from '../src/data/library-provision-navigation.mjs';
import {loadLibraryRelease} from '../src/data/library-release.mjs';
import {validatePdfBuildInputs,packageLibraryPdfs} from '../src/data/library-pdf-release.mjs';
validatePdfBuildInputs();
const src=resolve('dist'),out=resolve('dist-production'),origin='https://chambersofak.in';
assert.ok(!(await readdir(src)).some(x=>x==='annotated-reader-preview.html'||x==='annotated-reader-preview'),'Synthetic provision preview must not be packaged');
const release=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();assert.match(release,/^[a-f0-9]{40}$/);
const sitemap=await readFile(resolve(src,'sitemap.xml'),'utf8');
const urls=[...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>m[1]);assert.equal(new Set(urls).size,urls.length);
const libraryRelease=loadLibraryRelease();
const provisionEntries=provisionNavigation(loadCompleteProvisionRelease().orderedRecords,libraryRelease.records,undefined,true);
const approvedPaths=[...libraryRelease.paths,...provisionEntries.map(e=>e.href)];
const isLibraryPath=p=>p==='/legal-library.html'||p.startsWith('/library/');
const libraryPaths=urls.map(u=>new URL(u).pathname).filter(isLibraryPath).sort();
assert.deepEqual(libraryPaths,[...approvedPaths].sort(),'Library sitemap must match exact approved release paths');
const actualLibraryFiles=[];
const entries=await readdir(src);
if(entries.includes('legal-library.html'))actualLibraryFiles.push('/legal-library.html');
async function listLibrary(relative){
 for(const file of await readdir(resolve(src,relative),{withFileTypes:true})){
  const next=relative+'/'+file.name;
  if(file.isDirectory())await listLibrary(next);
  else{assert.ok(file.isFile(),'Unexpected non-file in library');actualLibraryFiles.push('/'+next);}
 }
}
if(entries.includes('library'))await listLibrary('library');
assert.deepEqual(actualLibraryFiles.sort(),[...approvedPaths].sort(),'Unexpected or missing library build files');
for(const path of libraryPaths){const html=await readFile(resolve(src,'.'+path),'utf8');assert.match(html,/data-library-mode="public"/);assert.doesNotMatch(html,/data-editorial-state="approved"|Approved for editorial review|Approved for review — unpublished/);}

await rm(out,{recursive:true,force:true});await cp(src,out,{recursive:true});await rm(resolve(out,'_redirects'),{force:true});
await rm(resolve(out,'design-system.html'),{force:true});
// Only exact approved public routes may survive production packaging.
if(!libraryRelease.enabled)assert.ok(!(await readdir(out)).some(x=>x==='legal-library.html'||x==='library'),'Unexpected preview asset');
// Preserve the published judgment URL from the legacy article source.
const judgment='assets/docs/judgments/reliance-eminent-trading-v-dda-2026-insc-436.pdf';
const judgmentBytes=await readFile(resolve('..',judgment));assert.equal(judgmentBytes.subarray(0,5).toString(),'%PDF-');
await mkdir(resolve(out,'assets/docs/judgments'),{recursive:true});await writeFile(resolve(out,judgment),judgmentBytes);
packageLibraryPdfs(out);
const hashes={};
for(const url of urls){const u=new URL(url);assert.equal(u.origin,origin);assert.ok(!u.search&&!u.hash);const f=resolve(out,'.'+(u.pathname==='/'?'/index.html':u.pathname));assert.ok(f.startsWith(out+'/')||f.startsWith(out+'\\'));let html=await readFile(f,'utf8');assert.ok(html.includes('href="'+url+'"'));assert.ok(html.includes('name="robots" content="noindex,nofollow"'));
 html=html.replace('name="robots" content="noindex,nofollow"','name="robots" content="index,follow"').replace(/<html\b/i,'<html data-ak-release="production"');
 assert.ok(html.includes('data-ak-release="production"'),'Missing release marker for '+url);
 if(u.pathname==='/contact.html'){
 html=html.replace('Prepare and copy a structured first-contact message locally. Direct website delivery is disabled in this preview.','Prepare a structured first-contact message, review it, and send it through EmailJS only if you choose.').replace('<strong>Preview mode:</strong> online enquiry delivery is disabled. Use the local message builder below to prepare a message without sending it.','<strong>Structured enquiry:</strong> prepare the message below. It is not transmitted until you explicitly select Send Enquiry.').replace('Preview only. Information remains local. Do not enter confidential or privileged material. Direct delivery is disabled.','Your enquiry stays in your browser until you choose Send Enquiry. Preparing the message automatically loads Google reCAPTCHA for spam prevention, which may process device and network information under Google’s <a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a> and <a href="https://policies.google.com/terms" target="_blank" rel="noopener noreferrer">Terms</a>. Sending uses EmailJS. Do not enter confidential or privileged material.').replace('Review your prepared message. Preview mode disables direct email delivery and external compose links.','Review the prepared message before sending via EmailJS, or copy it and use the listed contact channels.');
 assert.ok(!html.includes('Preview only. Information remains local.'));
 }
 if(u.pathname==='/privacy-policy.html')html=html.replace('This website uses Google Tag Manager and Google Analytics 4 to understand basic website usage','Optional analytics use Google Tag Manager and Google Analytics 4 only after visitors allow analytics. Analytics preferences can be changed using the control below the footer. These tools help understand basic website usage').replace('EmailJS for direct enquiry email delivery, Google services','EmailJS for direct enquiry email delivery, Google reCAPTCHA for spam prevention (loaded automatically only after a visitor chooses to prepare an enquiry), Google services').replace('When a visitor uses those services,','Google reCAPTCHA may process device and network information under Google’s <a href="https://policies.google.com/privacy">Privacy Policy</a> and <a href="https://policies.google.com/terms">Terms of Service</a>. CAPTCHA verification is separate from optional analytics consent; visitors may copy their prepared message without completing verification. When a visitor uses those services,');
 // The design system is intentionally preview-only; never link to it in production.
 const previewFooter=/<small(?:\s[^>]*)?>Development preview · <a\b[^>]*href="\/design-system\.html"[^>]*>Design system<\/a><\/small>/g;
 assert.equal([...html.matchAll(previewFooter)].length,1,'Expected one preview-only footer on '+url);
 html=html.replace(previewFooter,'');
 await writeFile(f,html);hashes[url]=createHash('sha256').update(html).digest('hex');
}
await generateMarkdown(out,urls);
await writeFile(resolve(out,'robots.txt'),await readFile('../robots.txt','utf8'));
await writeFile(resolve(out,'_headers'),'/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n');
await writeFile(resolve(out,'release-manifest.json'),JSON.stringify({release,urls:hashes},null,2)+'\n');
assert.match(await readFile(resolve(src,'robots.txt'),'utf8'),/Disallow: \//);
assert.match(await readFile(resolve(src,'index.html'),'utf8'),/noindex,nofollow/);
assert.match(await readFile(resolve(out,'404.html'),'utf8'),/noindex,nofollow/);
console.log('Isolated production candidate: '+urls.length+' indexable canonical pages. Staging output unchanged; no deployment.');
