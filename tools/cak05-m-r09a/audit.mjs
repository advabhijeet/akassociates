import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {resolve,join,extname,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
const [candidateDir,outDir]=process.argv.slice(2).map(x=>resolve(x));
const cfg=JSON.parse(await readFile(new URL('./inputs.json',import.meta.url),'utf8'));
const root=join(candidateDir,'astro-site'), dist=join(root,'dist-production');
const require=createRequire(join(root,'package.json'));
const {chromium}=require('playwright');
const {decodeHTML}=require('entities');
const worker=(await import(pathToFileURL(join(root,'deployment/production-worker.mjs')).href)).default;
const {securityHeaders}=await import(pathToFileURL(join(root,'deployment/security-headers.mjs')).href);
const hash=b=>createHash('sha256').update(b).digest('hex');
const norm=s=>s.replace(/\s+/g,' ').trim();
const plain=s=>norm(decodeHTML(s.replace(/<[^>]*>/g,'')));
const mdPlain=s=>norm(s.replace(/!?\[([^\]]*)\]\([^)]*\)/g,'$1').replace(/\*\*|(?<!\\)\*/g,'').replace(/\\([\\[\]*_\x60<>|])/g,'$1'));
const git=(...a)=>execFileSync('git',['-C',candidateDir,...a],{encoding:'utf8'}).trim();
const report={candidate:cfg.candidate,tree:cfg.tree,checks:[],articles:[],links:[],failures:[]};
const check=(id,ok,detail)=>{report.checks.push({id,pass:!!ok,detail});if(!ok)report.failures.push(id);console.log((ok?'PASS ':'FAIL ')+id);};
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff','.ico':'image/x-icon','.json':'application/json','.md':'text/plain; charset=utf-8','.pdf':'application/pdf'};
function assetPath(path){const f=resolve(dist,'.'+(path==='/'?'/index.html':decodeURIComponent(path)));if(!f.startsWith(dist+sep))throw Error('Outside package');return f;}
const env={ASSETS:{fetch:async req=>{try{const f=assetPath(new URL(req.url).pathname),b=await readFile(f);return new Response(req.method==='HEAD'?null:b,{headers:{'Content-Type':mime[extname(f)]||'application/octet-stream'}});}catch{return new Response(null,{status:404});}}}};
const request=(url,accept)=>worker.fetch(new Request(url,{headers:{Accept:accept}}),env);
await mkdir(outDir,{recursive:true});
let browser;
try{
check('exact candidate and tree',git('rev-parse','HEAD')===cfg.candidate&&git('rev-parse','HEAD^{tree}')===cfg.tree);
const manifestBytes=await readFile(join(dist,'release-manifest.json')),manifest=JSON.parse(manifestBytes);
check('CI manifest byte equality',hash(manifestBytes)===cfg.manifestSha,{sha256:hash(manifestBytes)});
check('manifest exact release and 137 canonicals',manifest.release===cfg.candidate&&Object.keys(manifest.urls).length===137);
await writeFile(join(outDir,'release-manifest.json'),manifestBytes);
browser=await chromium.launch({headless:true});
for(const a of cfg.articles){
 const ar={id:a.id,path:a.path,groups:[],viewports:[]};report.articles.push(ar);
 const url=cfg.origin+'/'+a.path;
 const source=await readFile(join(candidateDir,a.path),'utf8');
 check(a.id+' source blob',git('rev-parse','HEAD:'+a.path)===a.blob);
 const article=source.match(/<article\b[^>]*class="[^"]*\barticle-body\b[^"]*"[^>]*>[\s\S]*?<\/article>/i)?.[0]||'';
 const sourceP=[...article.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(m=>plain(m[1]));
 check(a.id+' source paragraph count',sourceP.length===a.paragraphCount);
 const official=[...new Set([...article.matchAll(/href="(https?:\/\/[^"]+)"/g)].map(m=>decodeHTML(m[1])).filter(u=>new URL(u).origin!==cfg.origin))];
 const htmlR=await request(url,'text/html'),mdR=await request(url,'text/markdown');
 const htmlB=Buffer.from(await htmlR.arrayBuffer()),mdB=Buffer.from(await mdR.arrayBuffer());
 const html=htmlB.toString('utf8'),md=mdB.toString('utf8');
 ar.htmlSha=hash(htmlB);ar.markdownSha=hash(mdB);
 await writeFile(join(outDir,a.id+'.html'),htmlB);await writeFile(join(outDir,a.id+'.md'),mdB);
 check(a.id+' HTML status, disk and accepted canonical SHA',htmlR.status===200&&ar.htmlSha===a.htmlSha&&manifest.urls[url]===a.htmlSha&&hash(await readFile(join(dist,a.path)))===a.htmlSha,{sha256:ar.htmlSha});
 check(a.id+' negotiated Markdown status, headers and disk bytes',mdR.status===200&&/^text\/markdown/.test(mdR.headers.get('content-type')||'')&&mdR.headers.get('vary')?.includes('Accept')&&mdR.headers.get('cache-control')==='no-store'&&mdR.headers.get('link')==='<'+url+'>; rel="canonical"'&&md.startsWith('Source: '+url+'\n')&&hash(await readFile(join(dist,'_ak-markdown',a.path+'.md')))===ar.markdownSha,{sha256:ar.markdownSha});
 check(a.id+' Markdown disclaimer',md.includes('General information only; not legal advice or solicitation'));
 check(a.id+' absence of private Drive URLs',!/(?:drive|docs)\.google\.com/i.test(html)&&!/(?:drive|docs)\.google\.com/i.test(md));
 const mdP=md.split(/\n\s*\n/).map(mdPlain);
 for(const vp of cfg.viewports){
  const page=await browser.newPage({viewport:vp,reducedMotion:'reduce'});
  const missing=[],external=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message.slice(0,200)));
  await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!==cfg.origin){external.push(u.origin);return route.abort();}try{const f=assetPath(u.pathname);return route.fulfill({status:200,headers:securityHeaders,contentType:mime[extname(f)]||'application/octet-stream',body:await readFile(f)});}catch{missing.push(u.pathname);return route.fulfill({status:404,body:'missing'});}});
  const nav=await page.goto(url,{waitUntil:'load'});await page.evaluate(()=>document.fonts.ready);
  const data=await page.evaluate(()=>{
   const root=document.querySelector('[data-reading-body]'),body=root?.querySelector('.article-body')||root;
   const bounds=body?.getBoundingClientRect();
   const canon=document.querySelector('link[rel="canonical"]')?.href;
   const meta=k=>document.querySelector('meta[property="'+k+'"]')?.content;
   const schemas=[...document.querySelectorAll('script[type="application/ld+json"]')].flatMap(x=>{try{const v=JSON.parse(x.textContent);return v['@graph']||[v]}catch{return []}});
   const schema=schemas.find(x=>['BlogPosting','Article'].includes(x['@type']));
   const headings=[...body?.querySelectorAll('h2,h3')||[]].map(x=>({text:x.textContent,id:x.id}));
   const toc=[...document.querySelectorAll('.reading-toc a[href^="#"]')].map(x=>({id:x.hash.slice(1),exists:!!document.getElementById(x.hash.slice(1))}));
   const paragraphs=[...body?.querySelectorAll('p')||[]].map(x=>x.textContent);
   const anchors=[...body?.querySelectorAll('a[href]')||[]].map(x=>x.href);
   const within=!!bounds&&bounds.width>0&&bounds.left>=-1&&bounds.right<=innerWidth+1;
   const clipped=[...body?.querySelectorAll('p,h2,h3,li')||[]].filter(x=>{const r=x.getBoundingClientRect();return r.width<=0||r.height<=0||r.left<-1||r.right>innerWidth+1;}).length;
   return {canonical:canon,published:meta('article:published_time'),modified:meta('article:modified_time'),schemaDates:schema?{published:schema.datePublished,modified:schema.dateModified,mainEntity:schema.mainEntityOfPage}:null,byline:[...document.querySelectorAll('.byline time')].map(x=>x.dateTime),title:document.title,h1:document.querySelector('h1')?.textContent,viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,bodyWidth:bounds?.width,within,clipped,headings,toc,paragraphs,anchors,masked:body?.textContent?.includes('XYZ v. Union of India & Ors.'),styles:document.styleSheets.length};
  });
  const label=a.id+' '+vp.width;
  check(label+' rendered viewport and reading body',nav?.status()===200&&data.viewport===vp.width&&data.scrollWidth<=vp.width+1&&data.within&&data.clipped===0&&data.styles>0,{scrollWidth:data.scrollWidth,bodyWidth:data.bodyWidth,clipped:data.clipped,styles:data.styles});
  check(label+' TOC anchors',data.toc.length>0&&data.toc.every(x=>x.exists));
  check(label+' local resources and script errors',missing.length===0&&errors.length===0,{missing,errors,externalOrigins:[...new Set(external)]});
  check(label+' metadata and byline',data.canonical===url&&data.published===a.published&&data.modified===a.modified&&data.schemaDates?.published===a.published&&String(data.schemaDates?.modified).startsWith('2026-12-31')&&data.schemaDates?.mainEntity===url&&data.byline.includes(a.published)&&data.byline.includes(a.modified)&&!!data.h1&&!!data.title,{canonical:data.canonical,published:data.published,modified:data.modified,schemaDates:data.schemaDates,byline:data.byline});
  const groups=a.groups.map(g=>({id:g.id,total:g.indices.length,html:g.indices.filter(i=>data.paragraphs.map(norm).filter(p=>p===sourceP[i]).length===1).length,markdown:g.indices.filter(i=>mdP.filter(p=>p===sourceP[i]).length===1).length}));
  check(label+' all frozen paragraphs HTML and Markdown',groups.every(g=>g.html===g.total&&g.markdown===g.total),groups);
  const encoded=u=>new URL(u).href.replace(/[()<> ]/g,c=>c==='('? '%28':c===')'? '%29':encodeURIComponent(c));
  const links=official.map(u=>({url:u,html:data.anchors.includes(new URL(u).href),markdown:md.includes(']('+encoded(u)+')')}));
  check(label+' all official-source hrefs retained',links.every(x=>x.html&&x.markdown),links);
  if(a.id==='M04')check(label+' masked XYZ citation retained',data.masked&&md.includes('XYZ v. Union of India & Ors.')&&md.includes('W.P.(C) No. 1021/2016'));
  await page.screenshot({path:join(outDir,label.replace(' ','-')+'.png'),fullPage:true});
  ar.groups=groups;ar.officialLinks=links;ar.viewports.push({width:vp.width,scrollWidth:data.scrollWidth,bodyWidth:data.bodyWidth,clipped:data.clipped,metadata:{canonical:data.canonical,published:data.published,modified:data.modified,schema:data.schemaDates,byline:data.byline},tocCount:data.toc.length,groups,missing,errors});
  await page.close();
 }
}
}catch(e){report.failures.push('execution error');report.error=String(e?.stack||e).slice(0,2000);console.error(report.error);}
finally{if(browser)await browser.close();}
report.links=await Promise.all(cfg.links.map(async l=>{const result={id:l.id,url:l.url};try{const r=await fetch(l.url,{method:'GET',redirect:'follow',headers:{Range:'bytes=0-511','User-Agent':'CAK-source-link-verification/1.0'},signal:AbortSignal.timeout(15000)});result.status=r.status;result.contentType=r.headers.get('content-type');result.finalUrl=r.url;let first='';if(r.body){const reader=r.body.getReader();const chunk=await reader.read();first=Buffer.from(chunk.value||[]).subarray(0,512).toString('latin1');await reader.cancel();}result.readable=r.ok&&(!l.pdf||first.includes('%PDF-'));result.qualification=l.pdf?'Prefix/transport check only, no original acquisition or equivalence claim':'Landing-page transport check only, no authenticated session or substantive confirmation';}catch(e){result.readable=false;result.error=String(e.cause?.code||e.message).slice(0,200);}return result;}));
check('candidate tracked files unchanged',git('status','--porcelain','--untracked-files=no')==='');
report.pass=report.failures.length===0;await writeFile(join(outDir,'results.json'),JSON.stringify(report,null,2)+'\n');console.log('R09A summary',JSON.stringify({pass:report.pass,checks:report.checks.length,failures:report.failures,links:report.links.map(x=>({id:x.id,status:x.status,readable:x.readable,error:x.error}))}));if(!report.pass)process.exitCode=1;
