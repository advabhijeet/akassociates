import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdtempSync,renameSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const DIR=path.dirname(fileURLToPath(import.meta.url));
const ORIGIN='https://chambersofak.in';
const sha=b=>createHash('sha256').update(b).digest('hex');
const requireEqual=(a,b,msg)=>assert.deepEqual(a,b,msg);
const sorted=a=>[...a].sort();
const readJSON=b=>JSON.parse(b.toString('utf8'));
const SECURITY={'content-security-policy':"frame-ancestors 'none'; object-src 'none'; base-uri 'self'",'strict-transport-security':'max-age=2592000','x-frame-options':'DENY','x-content-type-options':'nosniff','referrer-policy':'strict-origin-when-cross-origin','permissions-policy':'camera=(), microphone=(), geolocation=(), payment=(), usb=()'};
const INPUT_SHA='eb63f06d2420c6d2db258b996abd8c088d90f9a4d9932c9da08581fca5848747';
const RELEASE='8a90bc7280566d95f3043683495fc661c64fdcc0', TREE='612906469b61cd6f70b50ad7ef89ad77eabb7f92';
const MANIFEST_SHA='021099acdaa79c241e9e388334fe1313d6da12c8210f15dbb92106e13993cf9a', BASELINE_SHA='c8999743a2a9c1270123316b48f974ee85d59b86398d1775f4b753b9d63c6865';
function attrs(tag){const a={};for(const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)){const k=m[1].toLowerCase();assert(!Object.hasOwn(a,k),'duplicate attribute');a[k]=m[2]??m[3]??m[4];}return a;}
function check(c,status,headers,body,manifest){
 requireEqual(status,c.status,'status');for(const [k,v] of Object.entries(SECURITY))requireEqual(headers.get(k),v,`security ${k}`);
 for(const [p,k] of Object.entries({type:'content-type',cache:'cache-control',robots:'x-robots-tag',location:'location',vary:'vary',link:'link',disposition:'content-disposition',contentLength:'content-length',ranges:'accept-ranges'}))if(c[p]!==undefined)requireEqual(headers.get(k),c[p],k);
 requireEqual(sha(body),c.hash,'response bytes');if(c.indexable)assert(!/noindex|nofollow/i.test(headers.get('x-robots-tag')||''),'indexability');
 const s=body.toString('utf8');if(c.canonical){const tags=[...s.matchAll(/<link\b[^>]*>/gi)].map(x=>x[0]); const canon=tags.map(attrs).filter(a=>(a.rel||'').toLowerCase().split(/\s+/).includes('canonical'));requireEqual(canon.length,1,'single canonical');requireEqual(canon[0].href,c.canonical,'canonical URL');assert(/<title>[^<]+<\/title>/i.test(s),'title');const metas=[...s.matchAll(/<meta\b[^>]*>/gi)].map(x=>attrs(x[0]));const descriptions=metas.filter(a=>(a.name||'').toLowerCase()==='description');requireEqual(descriptions.length,1,'single description');assert(descriptions[0].content?.trim(),'description');const og=metas.filter(a=>a.property==='og:url');requireEqual(og.length,1,'single OG URL');requireEqual(og[0].content,c.canonical,'OG URL');assert(![...s.matchAll(/<meta\b[^>]*>/gi)].some(([tag])=>/name=["']robots["']/i.test(tag)&&/noindex|nofollow/i.test(tag)),'meta robots');const ld=[...s.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];assert(ld.length>0,'JSON-LD');ld.forEach(x=>JSON.parse(x[1]));}
 if(c.discovery==='sitemap.xml'){const loc=[...s.matchAll(/<loc>([^<]+)<\/loc>/g)].map(x=>x[1]);requireEqual(sorted(loc),sorted(Object.keys(manifest.urls)),'sitemap inventory');}
 if(c.discovery==='feed.xml')requireEqual((s.match(/<item>/g)||[]).length,91,'RSS count');if(c.discovery==='robots.txt'){let agents=[];let sawRule=false;for(const raw of s.split(/\r?\n/)){const line=raw.split('#')[0].trim();if(!line)continue;const m=line.match(/^([^:]+):\s*(.*)$/);if(!m)continue;const key=m[1].toLowerCase(),value=m[2].trim();if(key==='user-agent'){if(sawRule){agents=[];sawRule=false;}agents.push(value.toLowerCase());}else if(key==='allow'||key==='disallow'){sawRule=true;if(agents.includes('*')&&key==='disallow')assert(value!=='/','wildcard robots disallow');}}}
 if(c.label?.includes('release marker'))requireEqual(readJSON(body),manifest,'release identity');if(c.label==='approved PDF')assert(body.subarray(0,5).equals(Buffer.from('%PDF-')),'PDF signature');
}
function validateTarget(c){const u=new URL(c.url);assert((u.origin===ORIGIN||u.href==='https://www.chambersofak.in/')&&!u.username&&!u.password&&!u.hash,'origin');assert(['GET','HEAD'].includes(c.method),'method');requireEqual(sha(c.url),c.url_sha256,'URL identity');}
const HEADER_FIELDS={type:'content-type',cache:'cache-control',robots:'x-robots-tag',location:'location',vary:'vary',link:'link',disposition:'content-disposition',contentLength:'content-length',ranges:'accept-ranges'};
async function observe(c,m,fetcher,deadline,budget){validateTarget(c);const row={id:c.id,label:c.label,url:c.restricted?undefined:c.url,url_sha256:c.url_sha256,method:c.method,accept:c.accept,expected_status:c.status,expected_sha256:c.hash,started:new Date().toISOString(),result:'FAIL'};
 try{assert(Date.now()<deadline,'deadline');const r=await fetcher(c.url,{method:c.method,redirect:'manual',cache:'no-store',headers:{Accept:c.accept,'Cache-Control':'no-cache','Pragma':'no-cache','Accept-Encoding':'identity'},signal:AbortSignal.timeout(Math.max(1,Math.min(15000,deadline-Date.now())))});row.status=r.status;
 const expected={...SECURITY};for(const [p,k] of Object.entries(HEADER_FIELDS))if(c[p]!==undefined)expected[k]=c[p];row.headers={};row.header_mismatches={};for(const [k,v] of Object.entries(expected)){const actual=r.headers.get(k);if(actual===v)row.headers[k]=actual;else row.header_mismatches[k]=actual===null?null:sha(actual);}
 for(const k of ['date','cf-ray','cf-cache-status']){const v=r.headers.get(k);if(v!==null&&/^[A-Za-z0-9 ,.:+_-]{1,128}$/.test(v))row.headers[k]=v;}
 if(r.status!==c.status){await r.body?.cancel();throw Error('status mismatch; body not retrieved');}
 let n=0;const chunks=[];if(r.body)for await(const chunk of r.body){n+=chunk.length;budget.bytes+=chunk.length;if(n>40*1024*1024||budget.bytes>160*1024*1024)throw Error('response cap');chunks.push(Buffer.from(chunk));}const body=Buffer.concat(chunks);row.bytes=body.length;row.sha256=sha(body);check(c,r.status,r.headers,body,m);row.result='PASS';
 }catch(e){row.error=c.restricted?'Restricted assertion or transport failure; see status and hashes privately':(e instanceof assert.AssertionError?'Assertion failure: '+String(e.message).split('\n')[0].slice(0,120):'Transport or response processing failure');}finally{row.finished=new Date().toISOString();}return row;
}

function inputs(bytes=readFileSync(path.join(DIR,'inputs.json'))){
 requireEqual(sha(bytes),INPUT_SHA,'public input digest');const d=readJSON(bytes);
 requireEqual(d.release,RELEASE);requireEqual(d.tree,TREE);
 requireEqual(sha(d.manifest_raw),MANIFEST_SHA);requireEqual(sha(d.baseline_manifest_raw),BASELINE_SHA);
 const m=JSON.parse(d.manifest_raw),old=JSON.parse(d.baseline_manifest_raw),plan=d.plan;
 requireEqual(m.release,RELEASE);requireEqual(Object.keys(m.urls).length,137);requireEqual(sorted(Object.keys(m.urls)),sorted(Object.keys(old.urls)));
 requireEqual(sorted(Object.keys(m.urls).filter(u=>m.urls[u]!==old.urls[u])),sorted(d.changed_urls));requireEqual(d.changed_urls.length,8);
 requireEqual(plan.length,280);requireEqual(new Set(plan.map(x=>x.id)).size,280);requireEqual(plan[0].id,'K-001');requireEqual(plan.at(-1).id,'K-320');
 requireEqual(plan[0].label,'release marker');requireEqual(plan.at(-1).label,'final release marker');
 requireEqual(plan.filter(c=>c.canonical).length,137);requireEqual(plan.filter(c=>c.label==='amended article').length,8);
 requireEqual(plan.filter(c=>c.label==='negotiated Markdown').length,100);
 for(const c of plan){assert(!c.restricted && c.label!=='held source exclusion','restricted row forbidden');validateTarget(c);if(c.canonical)requireEqual(c.hash,m.urls[c.url]);}
 return {m,plan};
}
async function run({m,plan}){
 const output=path.join(DIR,'public-audit-result-');const target=mkdtempSync(output);const out=path.join(target,'live-results.json');
 const ev={schema:'CAK05-K-R10-R04-public-evidence',release:RELEASE,tree:TREE,scope:'public-280-only',source_package_sha256:'e23b4158ef7571719ea70a79c76f7668dddfac282a51d8aea07a9156686c0678',input_sha256:INPUT_SHA,script_sha256:sha(readFileSync(fileURLToPath(import.meta.url))),workflow_run:process.env.GITHUB_RUN_ID??null,workflow_commit:process.env.GITHUB_SHA??null,started:new Date().toISOString(),planned:plan.length,rows:[],result:'INCOMPLETE',restricted_checks:'NOT_EXECUTED',original_source_equivalence:'UNVERIFIED',cloudflare_control_plane:'HISTORICAL_EVIDENCE_ONLY',formal_closure:'NOT_AUTHORISED'};
 const deadline=Date.now()+11*60*1000,budget={bytes:0};const save=()=>{const tmp=out+'.tmp';writeFileSync(tmp,JSON.stringify({...ev,rows:[...ev.rows].sort((a,b)=>a.id.localeCompare(b.id))},null,2)+'\n',{mode:0o600});renameSync(tmp,out);};save();
 try{const first=await observe(plan[0],m,fetch,deadline,budget);ev.rows.push(first);save();assert(first.result==='PASS','initial release marker failed');let cursor=1;await Promise.all(Array.from({length:4},async()=>{while(cursor<plan.length-1&&Date.now()<deadline){const c=plan[cursor++];ev.rows.push(await observe(c,m,fetch,deadline,budget));save();}}));assert(ev.rows.length===plan.length-1,'incomplete coverage');ev.rows.push(await observe(plan.at(-1),m,fetch,deadline,budget));assert(ev.rows.length===plan.length&&ev.rows.every(r=>r.result==='PASS'),'one or more checks failed');ev.result='PASS_PUBLIC_HTTP_ONLY';}
 finally{ev.finished=new Date().toISOString();ev.passed=ev.rows.filter(r=>r.result==='PASS').length;ev.failed=ev.rows.filter(r=>r.result==='FAIL').length;ev.unattempted=plan.length-ev.rows.length;ev.transferred_bytes=budget.bytes;save();writeFileSync(path.join(target,'SHA256SUMS'),sha(readFileSync(out))+'  live-results.json\n',{mode:0o600});console.log(JSON.stringify({result:ev.result,planned:ev.planned,passed:ev.passed,failed:ev.failed,unattempted:ev.unattempted}));}
}
async function selfTest({m,plan}){const tests=[];const reject=(n,f)=>{assert.throws(f);tests.push(n);};
 reject('tampered public input',()=>inputs(Buffer.from('{}')));reject('external origin',()=>validateTarget({...plan[0],url:'https://example.com'}));reject('write method',()=>validateTarget({...plan[0],method:'POST'}));reject('changed URL',()=>validateTarget({...plan[0],url:ORIGIN+'/wrong'}));
 const u=ORIGIN+'/test.html',s='<title>Test</title><link rel="canonical" href="'+u+'"><meta name="description" content="Test"><meta property="og:url" content="'+u+'"><script type="application/ld+json">{}</script>',b=Buffer.from(s),c={status:200,canonical:u,hash:sha(b),indexable:true},h=new Headers(SECURITY);check(c,200,h,b,m);reject('wrong status',()=>check(c,404,h,b,m));reject('wrong body',()=>check(c,200,h,Buffer.from('bad'),m));let miss=new Headers(h);miss.delete('x-frame-options');reject('missing security header',()=>check(c,200,miss,b,m));reject('wrong redirect',()=>check({...c,location:ORIGIN},200,h,b,m));reject('noindex',()=>check(c,200,new Headers({...SECURITY,'x-robots-tag':'noindex'}),b,m));for(const [n,x] of [['wrong canonical',s.replace('rel="canonical"','rel="alternate"')],['duplicate canonical',s+'<link rel="canonical" href="'+u+'">'],['empty description',s.replace('content="Test"','content=""')],['invalid JSON-LD',s.replace('{}','{')]]){const z=Buffer.from(x);reject(n,()=>check({...c,hash:sha(z)},200,h,z,m));}reject('release drift',()=>check({status:200,hash:sha('{}'),label:'final release marker'},200,h,Buffer.from('{}'),m));reject('invalid PDF',()=>check({status:200,hash:sha('x'),label:'approved PDF'},200,h,Buffer.from('x'),m));

 const marker=plan[0];const fakeGood=async()=>new Response(JSON.parse(readFileSync(path.join(DIR,'inputs.json'),'utf8')).manifest_raw,{status:200,headers:{...SECURITY,'content-type':'application/json','cache-control':'public, max-age=0, must-revalidate'}});const good=await observe(marker,m,fakeGood,Date.now()+1000,{bytes:0});requireEqual(good.result,'PASS');
 let cancelled=false,read=false;const fakeBad=async()=>({status:403,headers:new Headers(),body:{cancel:async()=>{cancelled=true},async *[Symbol.asyncIterator](){read=true;yield Buffer.from('unexpected')}}});const bad=await observe(marker,m,fakeBad,Date.now()+1000,{bytes:0});assert(cancelled&&!read&&bad.result==='FAIL');tests.push('unexpected status body not retrieved');
 console.log(JSON.stringify({result:'PASS_OFFLINE_ONLY',negative_controls:tests.length,tests,positive_mock_marker:'PASS',public_requests:280,network_requests:0,node:process.version},null,2));}
function authorize(){requireEqual(process.env.GITHUB_ACTIONS,'true');requireEqual(process.env.GITHUB_REPOSITORY,'advabhijeet/akassociates');requireEqual(process.env.GITHUB_REF,'refs/heads/audit/cak05-batch-k-live-20261230');requireEqual(process.env.GITHUB_EVENT_NAME,'push');requireEqual(process.env.GITHUB_RUN_ATTEMPT,'1');requireEqual(process.env.CAK_PUBLIC_PREFLIGHT,'verified');assert(/^[a-f0-9]{40}$/.test(process.env.GITHUB_SHA||''));}
async function main(){const data=inputs(),mode=process.argv[2]??'--review';assert(process.argv.length<=3);if(mode==='--review'){console.log(JSON.stringify({result:'REVIEW_ONLY',release:RELEASE,tree:TREE,public:280,restricted:0,network_requests:0}));return;}if(mode==='--self-test'){await selfTest(data);return;}requireEqual(mode,'--live-public');authorize();await run(data);}
main().catch(()=>{console.error('Public audit preflight or execution failed. No closure authorised.');process.exitCode=1;});
