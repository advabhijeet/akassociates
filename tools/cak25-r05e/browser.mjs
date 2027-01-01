import {chromium} from 'playwright';
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,extname,sep,join} from 'node:path';
import {createHash} from 'node:crypto';
import worker from './deployment/production-worker.mjs';
import {securityHeaders} from './deployment/security-headers.mjs';
const root=resolve('dist-production'),out=resolve(process.argv[2]),origin='https://chambersofak.in',path='/updates/writ-petition-against-msefc-proceedings.html',url=origin+path;
const sha=b=>createHash('sha256').update(b).digest('hex');
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff','.ico':'image/x-icon','.json':'application/json','.md':'text/plain; charset=utf-8'};
const asset=async req=>{const u=new URL(req.url),f=resolve(root,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));if(!f.startsWith(root+sep))return new Response(null,{status:404});try{return new Response(req.method==='HEAD'?null:await readFile(f),{status:200,headers:{'Content-Type':types[extname(f)]||'application/octet-stream'}});}catch{return new Response(null,{status:404});}};
const env={ASSETS:{fetch:asset}},report={checks:[],viewports:[],failures:[]};let browser;
const check=(id,ok,detail)=>{report.checks.push({id,pass:!!ok,detail});if(!ok)report.failures.push(id);console.log((ok?'PASS ':'FAIL ')+id);};
try{
 const html=await readFile(join(root,path.slice(1))),md=await readFile(join(root,'_ak-markdown',path.slice(1)+'.md'));
 const h=await worker.fetch(new Request(url,{headers:{Accept:'text/html'}}),env),m=await worker.fetch(new Request(url,{headers:{Accept:'text/markdown'}}),env),head=await worker.fetch(new Request(url,{method:'HEAD',headers:{Accept:'text/markdown'}}),env);
 const hb=Buffer.from(await h.arrayBuffer()),mb=Buffer.from(await m.arrayBuffer());
 check('target HTML response exact bytes and headers',h.status===200&&hb.equals(html)&&/^text\/html/.test(h.headers.get('content-type')||'')&&(h.headers.get('vary')||'').includes('Accept')&&h.headers.get('x-frame-options')==='DENY',{sha256:sha(hb),headers:Object.fromEntries(h.headers)});
 check('target Markdown GET response exact bytes and negotiation headers',m.status===200&&mb.equals(md)&&/^text\/markdown/.test(m.headers.get('content-type')||'')&&(m.headers.get('vary')||'').includes('Accept')&&m.headers.get('link')==='<'+url+'>; rel="canonical"'&&m.headers.get('cache-control')==='no-store',{sha256:sha(mb),headers:Object.fromEntries(m.headers)});
 check('target Markdown HEAD body empty and headers',head.status===200&&(await head.arrayBuffer()).byteLength===0&&head.headers.get('link')==='<'+url+'>; rel="canonical"'&&/^text\/markdown/.test(head.headers.get('content-type')||''));
 const direct=await worker.fetch(new Request(origin+'/_ak-markdown'+path+'.md'),env);
 check('direct internal Markdown path denied',direct.status===404);
 browser=await chromium.launch({headless:true});
 for(const vp of [{width:390,height:844},{width:1440,height:900}]){
  const page=await browser.newPage({viewport:vp,reducedMotion:'reduce'}),errors=[],missing=[],blocked=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!==origin){blocked.push(u.origin);return route.abort();}const r=await asset(new Request(u.href));if(r.status!==200)missing.push(u.pathname);return route.fulfill({status:r.status,headers:{...securityHeaders,'content-type':r.headers.get('content-type')||'text/plain'},body:Buffer.from(await r.arrayBuffer())});});
  const response=await page.goto(url,{waitUntil:'load'});await page.evaluate(()=>document.fonts.ready);
  const d=await page.evaluate(()=>{const body=document.querySelector('[data-reading-body]'),r=body.getBoundingClientRect(),toc=[...document.querySelectorAll('.reading-toc a[href^="#"]')];const clipped=[...body.querySelectorAll('p,h2,h3,li')].filter(x=>{const a=x.getBoundingClientRect();return a.left<-1||a.right>innerWidth+1||a.width<=0||a.height<=0}).length;return {viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,bodyWidth:r.width,within:r.left>=-1&&r.right<=innerWidth+1,clipped,headings:body.querySelectorAll('h2,h3').length,paragraphs:body.querySelectorAll('p').length,rows:body.querySelectorAll('tr').length,items:body.querySelectorAll('li').length,links:body.querySelectorAll('a[href]').length,toc:toc.length,tocValid:toc.every(x=>!!document.getElementById(x.hash.slice(1))),canonical:document.querySelector('link[rel=canonical]').href,byline:[...document.querySelectorAll('.byline time')].map(x=>x.dateTime),copyright:document.querySelector('footer .footnote small')?.textContent,styles:document.styleSheets.length};});
  await page.screenshot({path:join(out,'target-'+vp.width+'.png'),fullPage:true});
  check('responsive '+vp.width,response?.status()===200&&d.viewport===vp.width&&d.scrollWidth<=vp.width+1&&d.within&&d.clipped===0&&d.styles>0&&errors.length===0&&missing.length===0,{...d,errors,missing,blocked});
  check('target structural and metadata browser readback '+vp.width,d.headings===28&&d.paragraphs===62&&d.rows===21&&d.items===22&&d.links===35&&d.toc===17&&d.tocValid&&d.canonical===url&&JSON.stringify(d.byline)===JSON.stringify(['2026-12-01T00:00:00+05:30','2027-01-01T00:00:00+05:30'])&&d.copyright.includes('© 2027 Chambers of AK'),d);
  report.viewports.push({width:vp.width,...d,errors,missing,blocked});
  await page.close();
 }
}catch(e){check('execution error',false,String(e.stack||e));}finally{if(browser)await browser.close();}
report.pass=!report.failures.length;
await writeFile(join(out,'browser-results.json'),JSON.stringify(report,null,2)+'\n');
if(!report.pass)process.exitCode=1;
