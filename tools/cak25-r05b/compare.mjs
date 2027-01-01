import {readFile,writeFile,mkdir,cp,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import {resolve,join,dirname} from 'node:path';
import {execFileSync} from 'node:child_process';
const [baseDir,headDir,out]=process.argv.slice(2).map(x=>resolve(x));
const BASE='fa112dcd3d189d2fe14b540585a5b66894d8897c', HEAD='ccf7d8c5fa9ad47d144c1787c20a79e52d288c32';
const BASE_SHA='9d1b53b5cc4dd6954fa9defa40ad462150919d530f9989bae0515188d1dee55e',HEAD_SHA='321495cf0fc6cd7f8d09fb8c93f3083a50943109e95827263a2c0c48c9c5b117';
const target='https://chambersofak.in/updates/writ-petition-against-msefc-proceedings.html', sourcePath='astro-site/src/content/articles/writ-petition-against-msefc-proceedings.md';
const report={base:BASE,head:HEAD,node:process.version,tz:process.env.TZ,checks:[],rows:[],markdownRows:[],failures:[]};
const check=(id,pass,detail={})=>{report.checks.push({id,pass:!!pass,detail});if(!pass)report.failures.push(id);console.log((pass?'PASS ':'FAIL ')+id);};
const hash=b=>createHash('sha256').update(b).digest('hex');
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const git=(dir,...a)=>execFileSync('git',['-C',dir,...a],{encoding:'utf8'}).trim();
const dist=d=>join(d,'astro-site/dist-production');
const pathOf=u=>new URL(u).pathname==='/'?'index.html':new URL(u).pathname.slice(1);
const save=async(name,b)=>{const p=join(out,name);await mkdir(dirname(p),{recursive:true});await writeFile(p,b);};
const manifest=async d=>{const bytes=await readFile(join(dist(d),'release-manifest.json'));return {bytes,json:JSON.parse(bytes)};};
const marker=/(?:©|&copy;|&#169;|&#xA9;) 2027 Chambers of AK\. General information only; not legal advice or solicitation\./g;
function undoYear(b){const s=b.toString('utf8');if(!Buffer.from(s).equals(b))throw Error('Non-roundtrip UTF8');const matches=[...s.matchAll(marker)];return {count:matches.length,bytes:Buffer.from(s.replace(marker,m=>m.replace('2027','2026')))};}
async function files(root,rel=''){let a=[];for(const e of await readdir(join(root,rel),{withFileTypes:true})){const p=join(rel,e.name);if(e.isDirectory())a.push(...await files(root,p));else if(e.isFile())a.push(p);}return a.sort();}
function comparison(expected,actual){return {expected:expected.length,actual:actual.length,equal:eq(expected,actual),differences:Array.from({length:Math.max(expected.length,actual.length)},(_,i)=>({i,expected:expected[i],actual:actual[i]})).filter(x=>!eq(x.expected,x.actual)).slice(0,25)};}
try{
 check('exact detached revisions and source blobs',git(baseDir,'rev-parse','HEAD')===BASE&&git(headDir,'rev-parse','HEAD')===HEAD&&git(baseDir,'rev-parse','HEAD:'+sourcePath)==='c256b7bc2815b165b83fcf3b898038087c732b3e'&&git(headDir,'rev-parse','HEAD:'+sourcePath)==='970953d51098b63473334898aa71d9f528827a21');
 const b=await manifest(baseDir),h=await manifest(headDir),keys=Object.keys(b.json.urls),hkeys=Object.keys(h.json.urls);
 await save('base-current-manifest.json',b.bytes);await save('candidate-manifest.json',h.bytes);
 check('manifest identities and canonical keys',b.json.release===BASE&&h.json.release===HEAD&&keys.length===137&&eq([...keys].sort(),[...hkeys].sort())&&keys.includes(target));
 check('candidate exact archived manifest bytes',hash(h.bytes)===HEAD_SHA,{expected:HEAD_SHA,actual:hash(h.bytes)});
 const old={release:BASE,urls:{}};
 for(const url of keys){
  const p=pathOf(url),bb=await readFile(join(dist(baseDir),p)),hb=await readFile(join(dist(headDir),p)),bn=undoYear(bb),hn=undoYear(hb);
  old.urls[url]=hash(bn.bytes);
  report.rows.push({url,base:hash(bb),candidate:hash(hb),base2026:hash(bn.bytes),candidate2026:hash(hn.bytes),baseMarker:bn.count,candidateMarker:hn.count,baseManifestOK:hash(bb)===b.json.urls[url],candidateManifestOK:hash(hb)===h.json.urls[url],sameCurrent:bb.equals(hb),sameNormalized:bn.bytes.equals(hn.bytes)});
  await save('raw-base-html/'+p,bb);await save('raw-candidate-html/'+p,hb);
 }
 const oldBytes=Buffer.from(JSON.stringify(old,null,2)+'\n');await save('reconstructed-2026-manifest.json',oldBytes);
 check('exact 2026 archive manifest recovered by footer substitution',hash(oldBytes)===BASE_SHA,{expected:BASE_SHA,actual:hash(oldBytes)});
 check('137 raw HTML hashes and exactly one copyright marker per side',report.rows.length===137&&report.rows.every(r=>r.baseManifestOK&&r.candidateManifestOK&&r.baseMarker===1&&r.candidateMarker===1));
 const delta=report.rows.filter(r=>!r.sameNormalized).map(r=>r.url);
 check('136 non-target canonical payloads exact after sole year normalization',eq(delta,[target]),{changed:delta,unchanged:137-delta.length});
 check('same-year raw HTML diff limited to target',eq(report.rows.filter(r=>!r.sameCurrent).map(r=>r.url),[target]));
 const bm=join(dist(baseDir),'_ak-markdown'),hm=join(dist(headDir),'_ak-markdown'),mk=await files(bm),hk=await files(hm);
 check('100 Markdown paths preserved',mk.length===100&&eq(mk,hk));
 for(const p of mk){const x=await readFile(join(bm,p)),y=await readFile(join(hm,p));report.markdownRows.push({path:p,base:hash(x),candidate:hash(y),same:x.equals(y)});await save('raw-base-markdown/'+p,x);await save('raw-candidate-markdown/'+p,y);}
 check('99 non-target Markdown representations identical',eq(report.markdownRows.filter(r=>!r.same).map(r=>r.path),[pathOf(target)+'.md']));
 const root=join(headDir,'astro-site'),req=createRequire(join(root,'package.json'));
 const load=async name=>import(pathToFileURL(req.resolve(name)).href);
 const {parse,TEXT_NODE}=await load('ultrahtml'),{querySelector:one,querySelectorAll:all}=await load('ultrahtml/selector'),{decodeHTML}=await load('entities');
 const text=n=>!n?'':n.type===TEXT_NODE?decodeHTML(n.value):(n.children||[]).map(text).join('');
 const norm=s=>s.replace(/[\u2018\u2019]/g,"'").replace(/[\u201c\u201d]/g,'"').replace(/\s+/g,' ').trim();
 const mdPlain=s=>norm(s.replace(/!?\\?\[([^\]]*)\\?\]\([^)]*\)/g,'$1').replace(/(?<!\\)\*\*|(?<!\\)\*/g,'').replace(/\\([\\[\]*_\x60<>|])/g,'$1'));
 const source=await readFile(join(headDir,sourcePath),'utf8');await save('target-source.md',source);
 const front=source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);if(!front)throw Error('Missing front matter');
 const meta=Object.fromEntries(front[1].split('\n').map(line=>{const i=line.indexOf(':');const v=line.slice(i+1).trim();let value;try{value=JSON.parse(v);}catch{value=v;}return [line.slice(0,i),value];}));
 const article=source.slice(front[0].length).trim(),html=await readFile(join(dist(headDir),pathOf(target)),'utf8'),markdown=await readFile(join(hm,pathOf(target)+'.md'),'utf8');
 const doc=parse(html),body=one(doc,'[data-reading-body]');if(!body)throw Error('Missing article reading body');
 const start=markdown.indexOf('\n## Answer in brief'),end=markdown.indexOf('\nExplore the ',start);
 check('Markdown source section boundaries',start>=0&&end>start,{start,end});
 const md=markdown.slice(start>=0?start:0,end>start?end:undefined).trim();
 const extract=s=>({paragraphs:s.split(/\n\s*\n/).map(x=>x.trim()).filter(x=>x&&!/^(?:#|\||- |\d+\. |---|!\[)/.test(x)).map(mdPlain),headings:s.split('\n').filter(x=>/^#{2,6} /.test(x)).map(x=>[x.match(/^#+/)[0].length,mdPlain(x.replace(/^#+ /,''))]),rows:s.split('\n').filter(x=>/^\|/.test(x)&&! /^\|\s*:?-{3}/.test(x)).map(x=>x.split('|').slice(1,-1).map(mdPlain)),items:s.split('\n').filter(x=>/^(?:- |\d+\. )/.test(x)).map(x=>mdPlain(x.replace(/^(?:- |\d+\. )/,'')))});
 const expected=extract(article),actualMD=extract(md);
 const actualHTML={paragraphs:all(body,'p').map(n=>norm(text(n))),headings:all(body,'h2,h3,h4,h5,h6').map(n=>[Number(n.name[1]),norm(text(n))]),rows:all(body,'tr').map(n=>all(n,'th,td').map(c=>norm(text(c)))),items:all(body,'li').map(n=>norm(text(n)))};
 for(const k of Object.keys(expected)){const hc=comparison(expected[k],actualHTML[k]),mc=comparison(expected[k],actualMD[k]);check('target '+k+' ordered source/HTML/Markdown parity',hc.equal&&mc.equal,{html:hc,markdown:mc});}
 const dest=u=>new URL(u,target).href.replace(/[()<> ]/g,c=>c==='('? '%28':c===')'? '%29':encodeURIComponent(c));
 const sourceLinks=[...article.matchAll(/\]\(([^)\s]+)\)/g)].map(m=>dest(m[1]));
 const htmlLinks=all(body,'a[href]').map(n=>dest(decodeHTML(n.attributes.href)));
 const mdLinks=[...md.matchAll(/(?<!!)\]\(([^)\s]+)\)/g)].map(m=>dest(m[1]));
 check('35 exact ordered source link destinations preserved',sourceLinks.length===35&&eq(sourceLinks,htmlLinks)&&eq(sourceLinks,mdLinks),{source:sourceLinks,html:htmlLinks,markdown:mdLinks});
 const attr=(n,k)=>n?.attributes?.[k],getMeta=(key)=>decodeHTML(attr(one(doc,'meta[property="'+key+'"],meta[name="'+key+'"]'),'content')||'');
 const schema=all(doc,'script[type="application/ld+json"]').map(n=>JSON.parse((n.children||[]).map(x=>x.value||'').join(''))).find(x=>x['@type']==='BlogPosting');
 const byline=all(doc,'.byline time').map(n=>({date:attr(n,'datetime'),text:norm(text(n))}));
 const actual={canonical:attr(one(doc,'link[rel="canonical"]'),'href'),title:norm(text(one(doc,'title'))),h1:norm(text(one(doc,'h1'))),description:getMeta('description'),ogTitle:getMeta('og:title'),ogDescription:getMeta('og:description'),ogUrl:getMeta('og:url'),ogImage:getMeta('og:image'),twitterTitle:getMeta('twitter:title'),twitterDescription:getMeta('twitter:description'),twitterImage:getMeta('twitter:image'),published:getMeta('article:published_time'),modified:getMeta('article:modified_time'),author:getMeta('author'),section:getMeta('article:section'),tags:all(doc,'meta[property="article:tag"]').map(n=>decodeHTML(attr(n,'content')||'')),schema,byline};
 await save('target-metadata.json',JSON.stringify(actual,null,2)+'\n');
 const image=new URL('/'+meta.thumbnail,target).href,dates=[meta.published,meta.modified];
 check('target exact canonical and metadata values',actual.canonical===target&&actual.title===meta.seoTitle&&actual.h1===meta.title&&actual.description===meta.description&&actual.ogTitle===meta.seoTitle&&actual.ogDescription===meta.description&&actual.ogUrl===target&&actual.ogImage===image&&actual.twitterTitle===meta.seoTitle&&actual.twitterDescription===meta.description&&actual.twitterImage===image&&actual.published===meta.published&&actual.modified===meta.modified&&actual.author===meta.author&&actual.section===meta.category&&eq(actual.tags,meta.tags),{canonical:actual.canonical,published:actual.published,modified:actual.modified});
 check('target JSON-LD and visible byline exact',schema?.headline===meta.title&&schema?.description===meta.description&&schema?.mainEntityOfPage===target&&schema?.datePublished===meta.published&&schema?.dateModified===meta.modified&&schema?.image===image&&eq(byline.map(x=>x.date),dates)&&eq(byline.map(x=>x.text),dates.map(d=>norm(new Date(d).toLocaleDateString('en-IN',{day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Kolkata'})))),{schema,byline});
 const worker=(await import(pathToFileURL(join(root,'deployment/production-worker.mjs')).href)).default;
 const env={ASSETS:{fetch:async req=>{try{const p=pathOf(req.url),bytes=await readFile(join(dist(headDir),p));return new Response(req.method==='HEAD'?null:bytes,{headers:{'Content-Type':p.endsWith('.md')?'text/plain; charset=utf-8':'text/html; charset=utf-8'}});}catch{return new Response(null,{status:404});}}}};
 const response=await worker.fetch(new Request(target,{headers:{Accept:'text/markdown'}}),env);
 check('target negotiated Markdown exact bytes and headers',response.status===200&&/^text\/markdown/.test(response.headers.get('content-type')||'')&&response.headers.get('link')==='<'+target+'>; rel="canonical"'&&response.headers.get('cache-control')==='no-store'&&(response.headers.get('vary')||'').includes('Accept')&&Buffer.from(await response.arrayBuffer()).equals(Buffer.from(markdown)));
 check('target disclaimer and no private Drive locators',markdown.includes('General information only; not legal advice or solicitation')&&!/(?:drive|docs)\.google\.com/i.test(html+'\n'+markdown));
 check('both detached tracked worktrees unchanged',git(baseDir,'status','--porcelain','--untracked-files=no')===''&&git(headDir,'status','--porcelain','--untracked-files=no')==='');
}catch(e){report.error=String(e?.stack||e);check('execution error',false,{error:report.error});}
report.pass=report.failures.length===0;
await save('results.json',JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({pass:report.pass,checks:report.checks.length,failures:report.failures,rows:report.rows.length,markdownRows:report.markdownRows.length}));
if(!report.pass)process.exitCode=1;
