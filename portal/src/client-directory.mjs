import {matterRecords} from "./matter-ui.mjs";
import {clientRecords,clientDirectoryFilter,clientDetailTabs,clientStatusLabel} from "./client-ui.mjs";
import {clientTypeLabels as types,statusPill} from "./office-ui.mjs";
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
const statusLabel=clientStatusLabel;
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
    if(!allowedParams(url,["id","tab","matter_page","matter_status"]))return invalid();
    const tab=url.searchParams.get("tab")??"overview";
    const matterPage=url.searchParams.get("matter_page")??"1",matterStatus=url.searchParams.get("matter_status")??"all";
    if(!["overview","matters","manage"].includes(tab)||!(/^[1-9][0-9]{0,6}$/.test(matterPage))||!["all","active","closed","archived"].includes(matterStatus)||(tab!=="matters"&&(url.searchParams.has("matter_page")||url.searchParams.has("matter_status"))))return invalid();
    const id=url.searchParams.get("id");
    if(!id||id.length>128||/[\u0000-\u001f\u007f]/u.test(id))return invalid();
    const r=await stmt(db,"SELECT id,client_code,display_name,client_type,status,created_at,revision FROM clients WHERE id=?",[id]).first();
    if(!r)return missing();
    const heading='<section class="panel record-summary"><div class="record-summary-head"><div class="record-identity"><strong>'+escape(r.client_code)+'</strong><span class="record-code">'+escape(types[r.client_type])+'</span></div>'+statusPill(statusLabel(r.status))+'</div><div class="record-summary-links"><a class="secondary-action" href="'+BASE+'">← All clients</a><a class="secondary-action" href="/office/billing/profiles/detail?'+escape(new URLSearchParams({id:r.id}).toString())+'">Billing profile</a></div>'+clientDetailTabs(r.id,tab)+'</section>';
    if(tab==="overview"){
      const overview='<section class="panel"><h2>Client information</h2><dl class="record-facts"><div><dt>Client type</dt><dd>'+escape(types[r.client_type])+'</dd></div><div><dt>Created (IST)</dt><dd>'+escape(formatAuditIST(r.created_at))+'</dd></div></dl><p class="module-note">A client record does not create a login account. Client codes are permanent.</p></section>';
      return {status:200,postForms:false,recordTitle:r.display_name,html:heading+overview};
    }
    if(tab==="matters"){
      // Owner-only read projection; include existing associations regardless of
      // matter lifecycle, without joining unrelated client or confidential data.
      const base=" FROM matters m WHERE EXISTS (SELECT 1 FROM matter_clients mc WHERE mc.matter_id=m.id AND mc.client_id=?)"+(matterStatus==="all"?"":" AND m.status=?");
      const args=matterStatus==="all"?[id]:[id,matterStatus];
      const total=(await stmt(db,"SELECT COUNT(*) AS n"+base,args).first())?.n;
      if(!Number.isSafeInteger(total)||total<0)throw Error("Associated matter count unavailable");
      const pages=Math.max(1,Math.ceil(total/LIMIT)),page=Math.min(Number(matterPage),pages);
      const result=await stmt(db,"SELECT m.id,m.matter_code,m.title,m.case_number,m.forum,m.stage,m.status"+base+" ORDER BY m.title COLLATE NOCASE,m.id LIMIT ? OFFSET ?",[...args,LIMIT,(page-1)*LIMIT]).all();
      if(!Array.isArray(result?.results))throw Error("Associated matters unavailable");
      const records=result.results,link=n=>escape(detailHref(id)+"&tab=matters&matter_status="+matterStatus+"&matter_page="+n);
      const filters='<nav class="record-tabs related-filters" aria-label="Associated matter status">'+[["all","All"],["active","Active"],["closed","Closed"],["archived","Archived"]].map(([key,label])=>'<a href="'+escape(detailHref(id)+"&tab=matters&matter_status="+key)+'"'+(matterStatus===key?' aria-current="page"':'')+'>'+label+'</a>').join("")+'</nav>';
      const paging='<nav class="client-pagination" aria-label="Client matter pages">'+(page>1?'<a rel="prev" href="'+link(page-1)+'">Previous</a>':'')+'<span>Page '+page+' of '+pages+' · '+records.length+' shown</span>'+(page<pages?'<a rel="next" href="'+link(page+1)+'">Next</a>':'')+'</nav>';
      return {status:200,postForms:false,recordTitle:r.display_name,html:heading+'<section class="panel"><div class="panel-head"><h2>Associated matters</h2><span class="muted">'+total+' '+(total===1?"matter":"matters")+'</span></div>'+filters+matterRecords(records,{emptyMessage:"No associated matters match this status."})+paging+'</section>'};
    }
    const edit=r.status==="active"?'<section class="panel"><h2>Edit client</h2>'+await clientForm(raw,"edit",r)+'</section>':"";
    const action=r.status==="active"?"archive":"restore";
    const manage='<section class="panel"><h2>'+ (action==="archive"?"Archive client":"Restore client")+'</h2><p class="module-note">'+(action==="archive"?"Archiving preserves the record and its history. Active matters or active client memberships prevent archival.":"Restore this record to the active client directory.")+'</p>'+await clientForm(raw,action,r)+'</section>';
    return {status:200,postForms:true,recordTitle:r.display_name,html:heading+edit+manage};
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
  const filter=clientDirectoryFilter({q,status,choices:{active:"Active",archived:"Archived",all:"All statuses"},filterLabel:"Status"});
  const table=clientRecords(records,{owner:true});
  const previous=page>1?'<a rel="prev" href="'+escape(listHref(q,status,page-1))+'">Previous</a>':'';
  const next=page<pages?'<a rel="next" href="'+escape(listHref(q,status,page+1))+'">Next</a>':'';
  return {status:200,postForms:true,html:'<section class="panel" aria-label="Client records"><div class="panel-head"><span class="muted">'+total+' '+(total===1?'client':'clients')+'</span><a class="primary-action" href="'+NEW+'">Register client</a></div>'+filter+table+(privateQuery?searchNav(BASE+'/search',q,status,page,pages,records.length,'Client directory pages'):'<nav class="client-pagination" aria-label="Client directory pages">'+previous+'<span>Page '+page+' of '+pages+' · '+records.length+' shown</span>'+next+'</nav>')+'</section>'};
}
