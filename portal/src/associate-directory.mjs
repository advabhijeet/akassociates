import {matterRecords} from "./matter-ui.mjs";
import {clientRecords,clientDirectoryFilter} from "./client-ui.mjs";
// P03D.6 private associate directories. No owner forms or unscoped records.
import {associateMatterScope} from "./associate-scope.mjs";
import {searchNav,searchParams,validPage} from "./private-read.mjs";
const LIMIT=25;
const stmt=(db,sql,args)=>db.prepare(sql).bind(...args);
const statuses={active:"Active",closed:"Closed",all:"Active and closed"};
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
  const filters=clientDirectoryFilter({path,q,status,choices:statuses,filterLabel:"Assigned matter status",...(matter?{searchLabel:"Search title, code, case, CNR or forum",placeholder:"Matter title or case number"}:{})});
  const listing=matter?matterRecords(records,{emptyMessage:"No assigned matters match this filter."}):clientRecords(records,{emptyMessage:"No active clients match this filter."});
  return {status:200,postForms:true,html:'<section class="panel"><div class="panel-head">'+(matter?'<h2>Assigned matters</h2>':'')+'<span class="muted">'+total+' '+(matter?(total===1?"matter":"matters"):(total===1?"client":"clients"))+'</span></div><p class="module-note">'+(matter?"Read-only directory. Assigned active and closed matters only; archived matters are excluded.":"Active clients linked to your assigned matters. Read-only.")+'</p>'+filters+listing+searchNav(path+"/search",q,status,page,pages,records.length,matter?"Associate matter pages":"Associate client pages")+'</section>'};
}
