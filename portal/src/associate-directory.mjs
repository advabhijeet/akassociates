import {statusPill} from "./office-ui.mjs";
import {clientRecords,clientDirectoryFilter} from "./client-ui.mjs";
// P03D.6 private associate directories. No owner forms or unscoped records.
import {associateMatterScope} from "./associate-scope.mjs";
import {searchNav,searchParams,validPage} from "./private-read.mjs";
import {matterDetailHref} from "./matter-directory.mjs";
const LIMIT=25;
const esc=v=>String(v??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const stmt=(db,sql,args)=>db.prepare(sql).bind(...args);
const statuses={active:"Active",closed:"Closed",all:"Active and closed"};
const table=(headers,records)=>'<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+h+'</th>').join("")+'</tr></thead><tbody>'+records.map(r=>'<tr>'+r.map(v=>'<td>'+v+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';
export async function associateDirectory(db,p,url,privateQuery=null){
  if(p?.role!=="associate"||p.status!=="active"||!p.userId)throw Error("Associate required");
  const matter=url.pathname==="/office/matters",path=matter?"/office/matters":"/office/clients";
  const invalid=()=>({status:400,html:'<section class="panel"><h2>Invalid directory request</h2><a href="'+path+'">Return to directory</a></section>'});
  if(url.pathname!==path||[...url.searchParams.keys()].some(k=>!["status","page"].includes(k)||url.searchParams.getAll(k).length!==1))return invalid();
  const query=privateQuery?searchParams(privateQuery,Object.keys(statuses)):{q:"",status:url.searchParams.get("status")??(matter?"active":"all"),page:url.searchParams.get("page")??"1"};
  if(!query||!Object.hasOwn(statuses,query.status)||!validPage(query.page))return invalid();
  const {q,status}=query;
  const args=[p.userId],statusScope=status==="all"?"":" AND m.status=?";
  if(status!=="all")args.push(status);
  let base=matter?" FROM matters m WHERE "+associateMatterScope+statusScope:" FROM clients c WHERE c.status='active' AND EXISTS (SELECT 1 FROM matter_clients mc JOIN matters m ON m.id=mc.matter_id WHERE mc.client_id=c.id AND "+associateMatterScope+statusScope+")";
  const fields=matter?["m.title","m.matter_code","m.case_number","m.cnr_number","m.forum"]:["c.display_name","c.client_code"];
  if(q){base+=" AND ("+fields.map(f=>"instr(lower(coalesce("+f+",'')),lower(?))>0").join(" OR ")+")";args.push(...fields.map(()=>q));}
  const total=(await stmt(db,"SELECT COUNT(*) n"+base,args).first())?.n;
  if(!Number.isSafeInteger(total)||total<0)throw Error("Associate directory count unavailable");
  const pages=Math.max(1,Math.ceil(total/LIMIT)),page=Math.min(Number(query.page),pages);
  const select=matter?"m.id,m.matter_code,m.title,m.case_number,m.forum,m.stage,m.status":"c.client_code,c.display_name,c.client_type";
  const order=matter?"m.title COLLATE NOCASE,m.id":"c.display_name COLLATE NOCASE,c.id";
  const records=(await stmt(db,"SELECT "+select+base+" ORDER BY "+order+" LIMIT ? OFFSET ?",[...args,LIMIT,(page-1)*LIMIT]).all())?.results;
  if(!Array.isArray(records))throw Error("Associate directory unavailable");
  const filters=!matter?clientDirectoryFilter({q,status,choices:statuses,filterLabel:"Assigned matter status"}):'<form class="client-edit" method="post" action="'+path+'/search"><label>Search '+(matter?"matter title, code, case number, CNR or forum":"client name or code")+'<input name="q" maxlength="100" value="'+esc(q)+'"></label><label>Assigned matter status<select name="status">'+Object.entries(statuses).map(([k,v])=>'<option value="'+k+'"'+(k===status?' selected':'')+'>'+v+'</option>').join("")+'</select></label><button class="primary-action" type="submit">Filter</button><a href="'+path+'">Clear filters</a></form>';
  const listing=records.length?(matter?table(["Matter code","Title","Case number","Forum","Stage","Status"],records.map(m=>['<a href="'+esc(matterDetailHref(m.id))+'">'+esc(m.matter_code)+'</a>',esc(m.title),esc(m.case_number),esc(m.forum),esc(m.stage),statusPill(statuses[m.status])])):clientRecords(records,{emptyMessage:"No active clients match this filter."})):'<p class="empty">'+(matter?"No assigned matters match this filter.":"No active clients match this filter.")+'</p>';
  return {status:200,postForms:true,html:'<section class="panel"><div class="panel-head">'+(matter?'<h2>Assigned matters</h2>':'')+'<span class="muted">'+total+' '+(matter?(total===1?"matter":"matters"):(total===1?"client":"clients"))+'</span></div><p class="module-note">'+(matter?"Read-only directory. Assigned active and closed matters only; archived matters are excluded.":"Active clients linked to your assigned matters. Read-only.")+'</p>'+filters+listing+searchNav(path+"/search",q,status,page,pages,records.length,matter?"Associate matter pages":"Associate client pages")+'</section>'};
}
