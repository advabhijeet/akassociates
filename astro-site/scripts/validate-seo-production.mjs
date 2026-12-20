import {readFile,stat} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {parse} from 'ultrahtml';
import {querySelector,querySelectorAll} from 'ultrahtml/selector';
import {decodeHTML} from 'entities';

const origin='https://chambersofak.in';
const aliases=new Map(Object.entries({
 '/services/cheque-bounce-lawyer-bihar.html':'/services/cheque-bounce-lawyer-patna.html',
 '/services/civil-litigation-lawyer-bihar.html':'/services/civil-litigation-lawyer-patna.html',
 '/services/msme-recovery-lawyer-delhi.html':'/services/msme-recovery-lawyer-delhi-ncr.html',
 '/services/property-dispute-lawyer-bihar.html':'/services/property-dispute-lawyer-patna.html',
 '/index.html':'/'
}));
const text=n=>n?(n.children||[]).map(c=>c.value??text(c)).join(''):'';
const attr=(n,k)=>decodeHTML(n?.attributes?.[k]||'');
const normalize=s=>decodeHTML(s).replace(/\s+/g,' ').trim();
const digest=s=>createHash('sha256').update(s).digest('hex');
const blocked=p=>p==='/design-system.html'||p==='/404.html'||p.startsWith('/_ak-markdown/')||/\/(?:publishing-example|ak-ci-publishing-smoke)\.html$/.test(p);
const article=p=>/^\/updates\/[a-z0-9-]+\.html$/.test(p);

export async function validateProduction({dir='dist-production',overrides=new Map()}={}){
 const root=resolve(dir),errors=[],warnings=[],counts={pages:0,articles:0,links:0,localImages:0,jsonLd:0,rss:0,sitemap:0};
 const check=(ok,where,msg)=>{if(!ok)errors.push({where,message:msg});return !!ok;};
 const warn=(where,message)=>warnings.push({where,message});
 function filePath(p){
  const path=resolve(root,'.'+(p==='/'?'/index.html':decodeURIComponent(p)));
  if(!path.startsWith(root+sep))throw Error('Unsafe output path '+p);
  return path;
 }
 const read=p=>overrides.has(p)?Promise.resolve(overrides.get(p)):readFile(filePath(p),'utf8');
 const existsCache=new Map();
 async function exists(p){
  if(!existsCache.has(p))existsCache.set(p,(async()=>{try{return (await stat(filePath(p))).isFile();}catch{return false;}})());
  return existsCache.get(p);
 }
 const manifest=JSON.parse(await read('/release-manifest.json'));
 check(/^[a-f0-9]{40}$/.test(manifest.release),'/release-manifest.json','Invalid release SHA');
 const sitemap=await read('/sitemap.xml');
 const locs=[...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m=>decodeHTML(m[1]));
 const urlSet=new Set(locs);counts.sitemap=locs.length;
 check(locs.length>0&&urlSet.size===locs.length,'/sitemap.xml','Empty sitemap or duplicate loc');
 check(Object.keys(manifest.urls).length===urlSet.size&&Object.keys(manifest.urls).every(u=>urlSet.has(u)),'/sitemap.xml','Sitemap and release manifest URL sets differ');
 const inventory=JSON.parse(await readFile(new URL('../migration/legacy-inventory.json',import.meta.url),'utf8'));
 for(const u of [...inventory.sitemap,origin+'/legal-tools.html',origin+'/tools/msme-interest-calculator.html',origin+'/tools/msme-payment-due-date-calculator.html'])check(urlSet.has(u),'/sitemap.xml','Missing migrated canonical '+u);
 const pages=new Map(),titles=new Map(),descriptions=new Map();
 const publicLibrary=[...urlSet].filter(u=>new URL(u).pathname.startsWith('/library/'));
 const publisherId=origin+'/#legalservice',advocateId=origin+'/#abhijeet-kumar',websiteId=origin+'/#website';
 for(const url of urlSet){
  let u;try{u=new URL(url);}catch{check(false,url,'Invalid sitemap URL');continue;}
  if(!check(u.origin===origin&&!u.search&&!u.hash&&(u.pathname==='/'||u.pathname.endsWith('.html'))&&!aliases.has(u.pathname)&&!blocked(u.pathname),url,'Noncanonical or excluded sitemap entry'))continue;
  let html;try{html=await read(u.pathname);}catch{check(false,url,'Missing canonical HTML file');continue;}
  counts.pages++;
  check(digest(html)===manifest.urls[url],url,'HTML checksum differs from manifest');
  const doc=parse(html),head=querySelector(doc,'head');
  if(!check(head,url,'Missing HTML head'))continue;
  const links=querySelectorAll(head,'link'),metas=querySelectorAll(head,'meta');
  const meta=(key)=>metas.filter(n=>(attr(n,'name')||attr(n,'property')).toLowerCase()===key);
  const one=(nodes,label)=>{check(nodes.length===1,url,'Expected exactly one '+label);return nodes[0];};
  const val=(key,required=true)=>{const nodes=meta(key);if(!nodes.length&&!required)return '';const n=one(nodes,key);const v=attr(n,'content').trim();check(v,url,'Empty '+key);return v;};
  const title=normalize(text(one(querySelectorAll(head,'title'),'title')));
  const description=val('description');
  check(title,url,'Empty title');
  if(title){check(!titles.has(title),url,'Duplicate title with '+titles.get(title));titles.set(title,url);}
  if(description){if(descriptions.has(description))warn(url,'Duplicate description with '+descriptions.get(description));descriptions.set(description,url);}
  const canon=one(links.filter(n=>attr(n,'rel').toLowerCase().split(/\s+/).includes('canonical')),'canonical');
  check(attr(canon,'href')===url,url,'Canonical target differs from sitemap URL');
  check(val('robots').toLowerCase().replace(/\s/g,'')==='index,follow',url,'Production robots must be index,follow');
  check(attr(querySelector(doc,'html'),'data-ak-release')==='production',url,'Missing production marker');
  check(!html.includes('\uFFFD'),url,'Replacement character in HTML');
  check(!html.includes('static.cloudflareinsights.com/beacon.min.js'),url,'Unexpected RUM beacon in generated output');
  const schemas=[];
  for(const n of querySelectorAll(doc,'script[type="application/ld+json"]')){
   try{const parsed=JSON.parse(text(n));schemas.push(...(Array.isArray(parsed)?parsed:[parsed]));counts.jsonLd++;}catch{check(false,url,'Invalid JSON-LD');}
  }
  const isArticle=article(u.pathname);
  const og=val('og:url',isArticle);
  if(og)check(og===url,url,'Open Graph URL differs from canonical');
  const imageKeys=['og:image','twitter:image'];
  for(const key of ['og:title','og:description','og:type','twitter:card','twitter:title','twitter:description',...imageKeys]){
   const v=val(key,isArticle);
   if(v&&imageKeys.includes(key)){
    try{const img=new URL(v);check(img.origin===origin&&!img.search&&!img.hash&&await exists(img.pathname),url,'Missing or noncanonical '+key+' asset');}catch{check(false,url,'Invalid '+key+' URL');}
   }
  }
  const nodes=schemas.flatMap(s=>s?.['@graph']||[s]);
  const crumb=nodes.find(s=>s?.['@type']==='BreadcrumbList');
  const checkBreadcrumb=()=>{
   const list=crumb?.itemListElement;
   check(crumb?.['@id']===url+'#breadcrumb'&&Array.isArray(list)&&list.length>=2&&list.at(-1)?.item===url,url,'Invalid scoped breadcrumb identity or canonical');
   if(Array.isArray(list))for(const [i,item] of list.entries())check(item['@type']==='ListItem'&&item.position===i+1&&Boolean(item.name)&&urlSet.has(item.item),url,'Invalid scoped breadcrumb item');
  };
  const checkPage=(type)=>{
   const page=nodes.find(n=>n?.['@type']===type);
   check(page?.['@id']===url&&page?.url===url&&page?.name&&page?.description===description&&page?.publisher?.['@id']===publisherId&&page?.isPartOf?.['@id']===websiteId,url,'Invalid scoped page schema');
   checkBreadcrumb();
   return page;
  };
  if(u.pathname==='/legal-library.html'||u.pathname==='/legal-tools.html'){
   const main=checkPage('CollectionPage')?.mainEntity;
   const items=main?.itemListElement;
   check(main?.['@type']==='ItemList'&&Array.isArray(items)&&main.numberOfItems===items.length,url,'Invalid directory ItemList');
   if(Array.isArray(items)){
    const actual=items.map(x=>x.url),unique=new Set(actual);
    check(actual.length===unique.size&&items.every((x,i)=>x.position===i+1&&x.name&&x['@type']==='ListItem'),url,'Invalid directory items or duplicate');
    if(u.pathname==='/legal-library.html')check(actual.length===publicLibrary.length&&actual.every(x=>publicLibrary.includes(x)),url,'Library schema differs from approved public canonicals');
    else {
     const expected=['/tools/msme-payment-due-date-calculator.html','/tools/msme-interest-calculator.html','/legal-tools.html#section34','/legal-tools.html#cheque','/legal-tools.html#deposit','/legal-tools.html#rera'].map(x=>origin+x);
     check(actual.length===6&&expected.every(x=>unique.has(x)),url,'Tools schema must preserve six calculator destinations');
    }
    for(const item of items){
     const to=new URL(item.url);
     if(to.hash)check(querySelectorAll(doc,'[id]').some(n=>attr(n,'id')===to.hash.slice(1)),url,'Schema fragment missing on page');
     else check(querySelectorAll(doc,'a[href]').some(n=>new URL(attr(n,'href'),url).href===item.url),url,'Schema directory destination not visibly linked');
    }
   }
  }else if(u.pathname.startsWith('/library/')){
   const page=checkPage('WebPage'),subject=page?.about;
   check(subject?.['@id']===url+'#instrument'&&['Legislation','CreativeWork'].includes(subject?.['@type'])&&subject?.name&&subject?.creditText&&subject?.creditText!=='Chambers of AK'&&!subject?.publisher,url,'Missing distinct instrument/source attribution');
   check(page&&Number.isFinite(Date.parse(page.datePublished))&&Number.isFinite(Date.parse(page.dateModified))&&Date.parse(page.dateModified)>=Date.parse(page.datePublished),url,'Invalid library editorial chronology');
   check(Array.isArray(subject?.citation)&&subject.citation.length>0&&subject.citation.every(h=>querySelectorAll(doc,'a[href]').some(n=>attr(n,'href')===h)),url,'Instrument citation not visibly linked');
  }else if(u.pathname.startsWith('/tools/msme-')){
   const app=checkPage('WebPage')?.mainEntity;
   check(app?.['@type']==='WebApplication'&&app?.['@id']===url+'#calculator'&&app?.url===url&&app?.name&&app?.description&&app?.isAccessibleForFree===true&&!app?.aggregateRating&&!app?.review,url,'Invalid scoped calculator application');
  }
  if(isArticle){
   counts.articles++;
   check(val('og:type')==='article',url,'Article og:type must be article');
   check(val('twitter:card')==='summary_large_image',url,'Article Twitter card must be summary_large_image');
   const post=nodes.find(s=>s?.['@type']==='BlogPosting'||s?.['@type']==='Article');
   const crumbs=crumb;
   check(post&&post.headline&&post.author&&post.datePublished&&post.dateModified,url,'Incomplete article JSON-LD');
   if(post){const main=typeof post.mainEntityOfPage==='string'?post.mainEntityOfPage:post.mainEntityOfPage?.['@id'];check(main===url,url,'Article JSON-LD mainEntityOfPage mismatch');check(Number.isFinite(Date.parse(post.datePublished))&&Number.isFinite(Date.parse(post.dateModified))&&Date.parse(post.dateModified)>=Date.parse(post.datePublished),url,'Invalid article schema dates');}
   check(crumbs?.itemListElement?.at(-1)?.item===url,url,'Article breadcrumb final target mismatch');
   checkBreadcrumb();
   if(post){
    check(post['@id']===url+'#article'&&post.publisher?.['@id']===publisherId&&post.publisher?.name==='Chambers of AK',url,'Article identity or publisher mismatch');
    check(post.author?.name&&((post.author.name==='Chambers of AK'&&post.author['@id']===publisherId)||(post.author.name==='Abhijeet Kumar'&&post.author['@id']===advocateId)||(post.author.name!=='Chambers of AK'&&post.author.name!=='Abhijeet Kumar')),url,'Article author identity mismatch');
    check(normalize(post.headline)===normalize(text(querySelector(doc,'h1')))&&post.description===description&&post.image===val('og:image'),url,'Article schema differs from visible heading or metadata');
    for(const [key,prop] of [['article:published_time','datePublished'],['article:modified_time','dateModified']]){
     const date=val(key,false);
     if(date&&date.slice(0,10)!==post[prop]?.slice(0,10))warn(url,'Legacy date discrepancy '+key+'; preserve recorded dates pending editorial review');
    }
   }
   const faq=nodes.find(n=>n?.['@type']==='FAQPage');
   if(faq){
    const visible=normalize(text(querySelector(doc,'[data-reading-body]')));
    check(faq['@id']===url+'#faq'&&Array.isArray(faq.mainEntity)&&faq.mainEntity.length>0&&faq.mainEntity.every(q=>q['@type']==='Question'&&q.name&&q.acceptedAnswer?.['@type']==='Answer'&&q.acceptedAnswer.text&&visible.includes(normalize(q.name))&&visible.includes(normalize(q.acceptedAnswer.text))),url,'FAQ markup is not supported by visible article content');
   }
  }else if(!schemas.length)warn(url,'No JSON-LD; review applicability');
  pages.set(url,{doc,path:u.pathname});
 }
 for(const [url,{doc}] of pages){
  for(const n of querySelectorAll(doc,'a[href]')){
   const href=attr(n,'href');if(!href||href.startsWith('#'))continue;
   let u;try{u=new URL(href,url);}catch{check(false,url,'Invalid hyperlink '+href);continue;}
   if(!['http:','https:'].includes(u.protocol)||!['chambersofak.in','www.chambersofak.in'].includes(u.hostname))continue;
   counts.links++;
   const target=u.origin+u.pathname;
   if(!check(u.origin===origin&&!aliases.has(u.pathname)&&!blocked(u.pathname),url,'Retired, excluded or noncanonical-host link '+href))continue;
   if(u.pathname==='/legal-updates.html')check(!['q','tag','category'].some(k=>u.searchParams.has(k)),url,'Crawlable archive filter query '+href);
   if(urlSet.has(target))continue;
   check(!u.pathname.endsWith('.html')&&await exists(u.pathname),url,'Noncanonical or missing internal link '+href);
  }
  for(const n of querySelectorAll(doc,'img[src]')){
   const src=attr(n,'src');if(!src)continue;
   let u;try{u=new URL(src,url);}catch{check(false,url,'Invalid image URL '+src);continue;}
   if(u.origin===origin){counts.localImages++;check(await exists(u.pathname),url,'Missing local image '+src);}
  }
 }
 // Every MSME-tagged article has an explicit return link, and the hub must
 // list it in a curated reading group. Update the hub when publishing new MSME articles.
 const hubUrl=origin+'/practice/msme-disputes.html';
 const hub=pages.get(hubUrl)?.doc;
 const hubLinks=new Set(hub?querySelectorAll(hub,'a[href]').map(n=>{try{return new URL(attr(n,'href'),hubUrl).href;}catch{return '';}}):[]);
 const toolHub=origin+'/legal-tools.html';
 const section15=origin+'/updates/msme-45-days-payment-rule.html',section16=origin+'/updates/section-16-msmed-act-compound-interest.html';
 function linked(from,to){
  const doc=pages.get(from)?.doc;
  return !!doc&&querySelectorAll(doc,'a[href]').some(n=>{try{return new URL(attr(n,'href'),from).href===to;}catch{return false;}});
 }
 for(const [url,guide] of [[origin+'/tools/msme-interest-calculator.html',section16],[origin+'/tools/msme-payment-due-date-calculator.html',section15]]){
  for(const parent of [hubUrl,toolHub,guide]){
   check(linked(parent,url),parent,'Missing calculator link '+url);
   check(linked(url,parent),url,'Missing reciprocal resource link '+parent);
  }
 }
 counts.msmeHubArticles=0;
 for(const [url,{doc,path}] of pages){
  if(!article(path))continue;
  const tags=querySelectorAll(doc,'meta[property="article:tag"]').map(n=>attr(n,'content').trim().toLowerCase());
  const links=querySelectorAll(doc,'a[data-msme-hub-link]');
  const isMsme=tags.includes('msme')||links.length>0;
  if(!isMsme)continue;
  counts.msmeHubArticles++;
  check(links.length===1&&attr(links[0],'href')==='/practice/msme-disputes.html',url,'Missing or incorrect MSME hub return link');
  check(hubLinks.has(url),hubUrl,'Missing MSME reading-cluster entry '+url);
 }
 check(counts.msmeHubArticles>=28,hubUrl,'MSME article coverage fell below established baseline');
 const feed=await read('/feed.xml');
 const items=[...feed.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(m=>m[1]);
 const articleUrls=[...urlSet].filter(u=>article(new URL(u).pathname));
 const guids=new Set();counts.rss=items.length;
 for(const item of items){
  const guid=decodeHTML(item.match(/<guid[^>]*>(.*?)<\/guid>/)?.[1]||'');
  const link=decodeHTML(item.match(/<link>(.*?)<\/link>/)?.[1]||'');
  const date=item.match(/<pubDate>(.*?)<\/pubDate>/)?.[1]||'';
  check(guid&&link===guid&&articleUrls.includes(guid)&&!guids.has(guid),'/feed.xml','Invalid, duplicate or noncanonical RSS GUID '+guid);
  check(Number.isFinite(Date.parse(date)),'/feed.xml','Invalid publication date '+guid);guids.add(guid);
 }
 const archive=pages.get(origin+'/legal-updates.html')?.doc;
 const archiveLinks=new Set(archive?querySelectorAll(archive,'a[href]').map(n=>new URL(attr(n,'href'),origin).href):[]);
 for(const url of articleUrls){
  check(guids.has(url),'/feed.xml','Missing article '+url);
  check(archiveLinks.has(url),'/legal-updates.html','Missing crawlable article link '+url);
 }
 check(items.length===articleUrls.length,'/feed.xml','RSS article count differs from sitemap');
 const robots=await read('/robots.txt');
 check(!/^Disallow:\s*\/\s*$/mi.test(robots),'/robots.txt','Global crawl block in production');
 check(/^Sitemap:\s*https:\/\/chambersofak\.in\/sitemap\.xml\s*$/mi.test(robots),'/robots.txt','Missing canonical sitemap directive');
 check(!(await exists('/design-system.html')),'/design-system.html','Preview design system leaked');
 for(const p of ['/updates/publishing-example.html','/updates/ak-ci-publishing-smoke.html'])check(!(await exists(p)),p,'Draft or fixture leaked');
 return {release:manifest.release,counts,errors,warnings};
}

const report=await validateProduction();
console.log(JSON.stringify(report,null,2));
assert.equal(report.errors.length,0,'SEO production validation failed; inspect errors above');
if(process.argv.includes('--self-test')){
 const page='/about.html',html=await readFile(resolve('dist-production','about.html'),'utf8');
 const broken=html.replace('rel="canonical"','rel="alternate"').replace('name="robots" content="index,follow"','name="robots" content="noindex,nofollow"').replace('</main>','<a href="/services/property-dispute-lawyer-bihar.html">Retired test</a></main>');
 assert.notEqual(broken,html);
 const bad=await validateProduction({overrides:new Map([[page,broken]])});
 for(const expected of ['HTML checksum differs','exactly one canonical','Production robots','Retired, excluded'])assert.ok(bad.errors.some(e=>e.message.includes(expected)),'Validator did not detect '+expected);
 const toolsPage='/legal-tools.html',toolsHtml=await readFile(resolve('dist-production','legal-tools.html'),'utf8');
 const invalidTools=toolsHtml.replace('"numberOfItems":6','"numberOfItems":5');
 assert.notEqual(invalidTools,toolsHtml);
 const schemaBad=await validateProduction({overrides:new Map([[toolsPage,invalidTools]])});
 assert.ok(schemaBad.errors.some(e=>e.message.includes('Invalid directory ItemList')),'Validator did not reject invalid ItemList count');
 console.log('SEO-023 structured-data negative fixture passed.');
 console.log('SEO negative regression fixture passed (in-memory only; production files unchanged).');
}
console.log('SEO production validation passed for '+report.counts.pages+' canonical pages and '+report.counts.articles+' articles.');
