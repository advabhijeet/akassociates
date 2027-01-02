// Worker-side exact path gate. The index is an internal static binding asset,
// not a public API. Never expose an arbitrary path or forward query parameters.
const prefix='/assets/docs/library/',index='/_ak-library-pdf-index.json';
// Synchronized with build PDF_LIMITS; regression asserts both boundaries.
export const PDF_SERVING_LIMITS=Object.freeze({files:80,perFile:10*1024*1024,total:50*1024*1024});
const filename=/^[a-z0-9][a-z0-9_-]{0,115}\.pdf$/;
const pathPattern=/^\/assets\/docs\/library\/lib-[0-9]{6}\/v[1-9][0-9]*\/[a-z][a-z0-9-]{0,63}-[a-f0-9]{64}\.pdf$/;
const canonical=/^\/library\/[a-z0-9-]+\.html$/;
const blocked=()=>new Response('Not found',{status:404,headers:{'X-Robots-Tag':'noindex, nofollow','Cache-Control':'no-store'}});
export function isPdfReserved(path){
 // Treat encoded, case and duplicated-separator variants as reserved too.
 let p=path;
 for(let i=0;i<4;i++){try{const next=decodeURIComponent(p);if(next===p)break;p=next;}catch{break;}}
 p=p.replace(/\\/g,'/').replace(/\/+/g,'/').toLowerCase();
 const segments=[];for(const part of p.split('/')){if(part==='..')segments.pop();else if(part&&part!=='.')segments.push(part);}
 p='/'+segments.join('/');
 return p===prefix.slice(0,-1)||p.startsWith(prefix)||p===index||p.startsWith(index+'/')||p.startsWith('/library-pdf-source/')||p==='/library-pdf-source';
}
export async function serveLibraryPdf(request,env){
 const u=new URL(request.url),path=u.pathname;
 if(!pathPattern.test(path)||u.search)return blocked();
 if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405,headers:{Allow:'GET, HEAD','X-Robots-Tag':'noindex, nofollow','Cache-Control':'no-store'}});
 try{
  const manifest=await env.ASSETS.fetch(new Request(new URL(index,u.origin)));
  if(manifest.status!==200)return blocked();
  const data=await manifest.json();
  if(data?.schemaVersion!==1||!Array.isArray(data.files)||data.files.length>PDF_SERVING_LIMITS.files)return blocked();
  const paths=new Set(),digests=new Set();let total=0,f;
  for(const entry of data.files){
   if(!entry||Object.keys(entry).sort().join('|')!=='byteLength|canonical|originalFilename|path'||typeof entry.path!=='string'||!pathPattern.test(entry.path)||typeof entry.canonical!=='string'||!canonical.test(entry.canonical)||typeof entry.originalFilename!=='string'||!filename.test(entry.originalFilename)||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])\.pdf$/i.test(entry.originalFilename)||!Number.isSafeInteger(entry.byteLength)||entry.byteLength<1||entry.byteLength>PDF_SERVING_LIMITS.perFile)return blocked();
   const digest=entry.path.slice(-68,-4);
   if(paths.has(entry.path)||digests.has(digest))return blocked();
   paths.add(entry.path);digests.add(digest);total+=entry.byteLength;
   if(total>PDF_SERVING_LIMITS.total)return blocked();
   if(entry.path===path)f=entry;
  }
  if(!f)return blocked();
  // Pilot serves full small files. Ignore Range and conditionals deliberately;
  // do not assert 206 support before a real provider test.
  const r=await env.ASSETS.fetch(new Request(new URL(path,u.origin),{method:request.method}));
  if(r.status!==200)return blocked();
  const type=r.headers.get('content-type')||'';
  if(!/^application\/pdf(?:;|$)/i.test(type)){if(r.body)await r.body.cancel();return blocked();}
  const length=r.headers.get('content-length');
  if(length!==null&&Number(length)!==f.byteLength){if(r.body)await r.body.cancel();return blocked();}
  return new Response(request.method==='HEAD'?null:r.body,{status:200,headers:{
   'Content-Type':'application/pdf','Content-Disposition':'inline; filename="'+f.originalFilename+'"',
   'Content-Length':String(f.byteLength),'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow',
   'Link':'<'+u.origin+f.canonical+'>; rel="canonical"','Accept-Ranges':'none'
  }});
 }catch{return blocked();}
}
