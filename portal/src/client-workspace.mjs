import {formatAuditIST} from "./display-time.mjs";
// Minimal client workspace for approved hearing updates; no internal metadata.
import {clientHearingData,CLIENT_HEARINGS,CLIENT_HEARING_DETAIL} from "./client-hearings.mjs";
const esc=v=>String(v??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const css="*{box-sizing:border-box}body{margin:0;background:#f4f3ef;color:#232522;font:16px/1.55 system-ui,sans-serif}header{background:#1c1e1c;color:#fff;padding:18px 24px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}header a{color:#fff}header strong{font-size:20px}main{max-width:800px;margin:0 auto;padding:26px 18px}article,.panel{background:white;border:1px solid #deddd7;border-radius:8px;padding:20px;margin:16px 0}h1,h2{line-height:1.2}h2{font-size:19px}a{color:#3f563d;text-underline-offset:3px}.muted{color:#595d56;font-size:14px}.summary{white-space:pre-wrap;overflow-wrap:anywhere}nav{display:flex;gap:16px;align-items:center;flex-wrap:wrap}a:focus-visible{outline:3px solid #a87b32;outline-offset:3px}";
const statuses={scheduled:"Scheduled",completed:"Completed",cancelled:"Cancelled"};
const card=h=>'<article><h2><a href="/client/hearings/detail?id='+esc(encodeURIComponent(h.hearing_id))+'">'+esc(h.case_title??h.matter_code)+'</a></h2>'+(h.case_title?'<p class="muted">'+esc(h.matter_code)+'</p>':'')+(h.case_number?'<p>Case number: '+esc(h.case_number)+'</p>':'')+(h.forum?'<p>Court / forum: '+esc(h.forum)+'</p>':'')+'<p>'+esc(h.hearing_date)+(h.hearing_time?' · '+esc(h.hearing_time):'')+' (IST) · '+esc(statuses[h.status])+'</p><p class="summary">'+esc(h.summary)+'</p><p class="muted">Published (IST): '+esc(formatAuditIST(h.published_at))+'</p></article>';
export const isClientHearingPage=path=>["/client","/client/hearings","/client/hearings/detail"].includes(path);
export async function clientHearingPage(db,p,url,headers){
  const detail=url.pathname==="/client/hearings/detail";
  const api=new URL((detail?CLIENT_HEARING_DETAIL:CLIENT_HEARINGS)+url.search,url.origin);
  const result=await clientHearingData(db,p,api);
  let content;
  if(result.status!==200)content='<section class="panel"><h2>'+esc(result.body.error)+'</h2><p><a href="/client">Return to my updates</a></p></section>';
  else if(detail)content='<p><a href="/client">All updates</a></p>'+card(result.body.hearing);
  else{
    const {hearings,page,has_more}=result.body;
    content=(hearings.length?hearings.map(card).join(""):'<section class="panel"><p>No approved hearing updates are currently available.</p></section>')+'<nav aria-label="Hearing update pages">'+(page>1?'<a rel="prev" href="/client?page='+(page-1)+'">Previous</a>':'')+'<span>Page '+page+'</span>'+(has_more?'<a rel="next" href="/client?page='+(page+1)+'">Next</a>':'')+'</nav>';
  }
  const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(css)));
  const h=new Headers(headers);h.set("Content-Type","text/html; charset=utf-8");h.set("Cache-Control","no-store");h.set("Referrer-Policy","no-referrer");h.set("X-Robots-Tag","noindex, nofollow, noarchive");h.set("Content-Security-Policy","default-src 'none'; style-src 'sha256-"+btoa(String.fromCharCode(...hash))+"'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  return new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>My case updates | Chambers of AK</title><style>'+css+'</style></head><body><header><strong>Chambers of AK</strong><a href="/logout">Sign out</a></header><main><h1>My case updates</h1><p class="muted">Private staging · Approved hearing updates only</p>'+content+'</main></body></html>',{status:result.status,headers:h});
}
