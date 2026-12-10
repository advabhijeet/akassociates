import {formatAuditIST} from "./display-time.mjs";
// P03B owner directory and management forms. The auth handler verifies both staff
// identities before invoking this module; role is checked again here.
import {clientFormToken} from "./client-mutations.mjs";
import {searchNav,searchParams} from "./private-read.mjs";
const BASE="/office/clients", DETAIL=BASE+"/detail", NEW=BASE+"/new", LIMIT=25;
export const OWNER_CLIENT_DETAIL=DETAIL, OWNER_CLIENT_NEW=NEW;
const escape=value=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const stmt=(db,sql,args)=>db.prepare(sql).bind(...args);
const invalid=()=>({status:400,html:'<section class="panel"><h2>Invalid client request</h2><p><a href="'+BASE+'">Return to Clients</a></p></section>'});
const missing=()=>({status:404,html:'<section class="panel"><h2>Client not found</h2><p><a href="'+BASE+'">Return to Clients</a></p></section>'});
function allowedParams(url,keys){
  return [...url.searchParams.keys()].every(k=>keys.includes(k)&&url.searchParams.getAll(k).length===1);
}
function listHref(q,status,page){
  const params=new URLSearchParams();
  if(status!=="active")params.set("status",status);
  if(page>1)params.set("page",String(page));
  return BASE+(params.size?"?"+params.toString():"");
}
export function detailHref(id){return DETAIL+"?"+new URLSearchParams({id:String(id)}).toString();}
const statusLabel=s=>s==="active"?"Active":"Archived";
const types={individual:"Individual",company:"Company",partnership:"Partnership",institution:"Institution",other:"Other"};
const hidden=(name,value)=>'<input type="hidden" name="'+name+'" value="'+escape(value)+'">';
const typeSelect=type=>'<select name="client_type" required>'+Object.entries(types).map(([value,label])=>'<option value="'+value+'"'+(value===type?' selected':'')+'>'+label+'</option>').join("")+'</select>';
async function clientForm(raw,action,record=null){
  const token=await clientFormToken(raw,action,record?.id??"",record?.revision??"");
  const fields=hidden("csrf",token)+(record?hidden("id",record.id)+hidden("revision",record.revision):"");
  const labels={create:"Register client",edit:"Save changes",archive:"Archive client",restore:"Restore client"};
  const details=action==="create"||action==="edit"?'<label>Client name<input name="display_name" type="text" maxlength="200" required value="'+escape(record?.display_name??"")+'"></label><label>Client type'+typeSelect(record?.client_type??"individual")+'</label>':"";
  return '<form class="client-edit" method="post" action="'+BASE+'/'+action+'">'+fields+details+'<button class="'+(action==="archive"?"danger-action":"primary-action")+'" type="submit">'+labels[action]+'</button></form>';
}
export async function ownerClientView(db,p,url,raw,privateQuery=null){
  if(p?.role!=="owner"||p.status!=="active")throw Error("Owner required");
  if(url.pathname===NEW){
    if(!allowedParams(url,[]))return invalid();
    return {status:200,postForms:true,html:'<section class="panel"><div class="panel-head"><h2>Register a client</h2><a href="'+BASE+'">All clients</a></div><p class="module-note">Synthetic records only. A unique client code will be assigned automatically. Registration does not create a login account.</p>'+await clientForm(raw,"create")+'</section>'};
  }
  if(url.pathname===DETAIL){
    if(!allowedParams(url,["id"]))return invalid();
    const id=url.searchParams.get("id");
    if(!id||id.length>128||/[\u0000-\u001f\u007f]/u.test(id))return invalid();
    const r=await stmt(db,"SELECT id,client_code,display_name,client_type,status,created_at,revision FROM clients WHERE id=?",[id]).first();
    if(!r)return missing();
    const edit=r.status==="active"?'<section class="panel"><h2>Edit client</h2>'+await clientForm(raw,"edit",r)+'</section>':"";
    const action=r.status==="active"?"archive":"restore";
    const manage='<section class="panel"><h2>'+ (action==="archive"?"Archive client":"Restore client")+'</h2><p class="module-note">'+(action==="archive"?"Archiving preserves the record and its history. Active matters or active client memberships prevent archival.":"Restore this record to the active client directory.")+'</p>'+await clientForm(raw,action,r)+'</section>';
    return {status:200,postForms:true,html:'<section class="panel"><div class="panel-head"><h2>Client details</h2><a href="'+BASE+'">All clients</a></div><dl class="detail"><dt>Client code</dt><dd>'+escape(r.client_code)+'</dd><dt>Client name</dt><dd>'+escape(r.display_name)+'</dd><dt>Type</dt><dd>'+escape(types[r.client_type])+'</dd><dt>Status</dt><dd>'+escape(statusLabel(r.status))+'</dd><dt>Created (IST)</dt><dd>'+escape(formatAuditIST(r.created_at))+'</dd></dl><p class="module-note">A client record does not create a login account. Client codes are permanent.</p></section>'+edit+manage};
  }
  if(url.pathname!==BASE||!allowedParams(url,["status","page"]))return invalid();
  const query=privateQuery?searchParams(privateQuery,["active","archived","all"]):{q:"",status:url.searchParams.get("status")??"active",page:url.searchParams.get("page")??"1"};
  if(!query)return invalid();
  const {q,status,page:rawPage}=query;
  if(q.length>100||/[\u0000-\u001f\u007f]/u.test(q)||!["active","archived","all"].includes(status)||!/^[1-9][0-9]{0,6}$/.test(rawPage))return invalid();
  const requested=Number(rawPage),conditions=[],args=[];
  if(status!=="all"){conditions.push("c.status=?");args.push(status);}
  // instr avoids LIKE wildcards and binds the literal search term.
  // SQLite lower() performs ASCII case folding; non-ASCII text matches literally.
  if(q){conditions.push("(instr(lower(c.display_name),lower(?))>0 OR instr(lower(c.client_code),lower(?))>0)");args.push(q,q);}
  const where=conditions.length?" WHERE "+conditions.join(" AND "):"";
  const total=(await stmt(db,"SELECT COUNT(*) AS n FROM clients c"+where,args).first())?.n;
  if(!Number.isSafeInteger(total)||total<0)throw Error("Client count unavailable");
  const pages=Math.max(1,Math.ceil(total/LIMIT)),page=Math.min(requested,pages);
  const result=await stmt(db,"SELECT c.id,c.client_code,c.display_name,c.client_type,c.status FROM clients c"+where+" ORDER BY c.display_name COLLATE NOCASE,c.id LIMIT ? OFFSET ?",[...args,LIMIT,(page-1)*LIMIT]).all();
  if(!Array.isArray(result?.results))throw Error("Client records unavailable");
  const records=result.results;
  const select=["active","archived","all"].map(s=>'<option value="'+s+'"'+(s===status?' selected':'')+'>'+ (s==="all"?"All statuses":statusLabel(s))+'</option>').join("");
  const filter='<form class="client-filter" action="'+BASE+'/search" method="post"><label>Search name or code<input type="search" name="q" maxlength="100" value="'+escape(q)+'"></label><label>Status<select name="status">'+select+'</select></label><button type="submit">Search</button><a href="'+BASE+'">Clear</a></form>';
  const table=records.length?'<div class="table-wrap"><table><thead><tr><th scope="col">Client code</th><th scope="col">Client name</th><th scope="col">Type</th><th scope="col">Status</th></tr></thead><tbody>'+records.map(r=>'<tr><td><a href="'+escape(detailHref(r.id))+'">'+escape(r.client_code)+'</a></td><td>'+escape(r.display_name)+'</td><td>'+escape(types[r.client_type])+'</td><td>'+escape(statusLabel(r.status))+'</td></tr>').join("")+'</tbody></table></div>':'<p class="empty">No clients match these filters.</p>';
  const previous=page>1?'<a rel="prev" href="'+escape(listHref(q,status,page-1))+'">Previous</a>':'';
  const next=page<pages?'<a rel="next" href="'+escape(listHref(q,status,page+1))+'">Next</a>':'';
  return {status:200,postForms:true,html:'<section class="panel" aria-label="Client records"><div class="panel-head"><span class="muted">'+total+' '+(total===1?'record':'records')+'</span><a class="primary-action" href="'+NEW+'">Register client</a></div>'+filter+table+(privateQuery?searchNav(BASE+'/search',q,status,page,pages,records.length,'Client directory pages'):'<nav class="client-pagination" aria-label="Client directory pages">'+previous+'<span>Page '+page+' of '+pages+' · '+records.length+' shown</span>'+next+'</nav>')+'<p class="module-note">Owner view · synthetic data only</p></section>'};
}
