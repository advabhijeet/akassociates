// P03C.1: read-only owner directory. Associates keep the existing assigned
// active-matter directory; no new associate detail permissions.
const BASE="/office/matters",DETAIL=BASE+"/detail",LIMIT=25;
export const OWNER_MATTER_DETAIL=DETAIL;
const escape=value=>String(value??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const stmt=(db,sql,args)=>db.prepare(sql).bind(...args);
const statuses={active:"Active",closed:"Closed",archived:"Archived",all:"All statuses"};
const recordLabel=n=>n+" "+(n===1?"record":"records");
const invalid=()=>({status:400,html:'<section class="panel"><h2>Invalid matter request</h2><p><a href="'+BASE+'">Return to Cases &amp; matters</a></p></section>'});
const missing=()=>({status:404,html:'<section class="panel"><h2>Matter not found</h2><p><a href="'+BASE+'">Return to Cases &amp; matters</a></p></section>'});
function allowedParams(url,keys){
  return [...url.searchParams.keys()].every(k=>keys.includes(k)&&url.searchParams.getAll(k).length===1);
}
function pageValue(url,key){
  const raw=url.searchParams.get(key)??"1";
  return /^[1-9][0-9]{0,6}$/.test(raw)?Number(raw):null;
}
function href(path,values){
  const q=new URLSearchParams(values);
  return path+(q.size?"?"+q.toString():"");
}
const detailHref=(id,page=1)=>href(DETAIL,{id,...(page>1?{client_page:String(page)}:{})});
const listHref=(status,page)=>href(BASE,{...(status!=="active"?{status}:{}),...(page>1?{page:String(page)}:{})});
async function count(db,sql,args){
  const n=(await stmt(db,sql,args).first())?.n;
  if(!Number.isSafeInteger(n)||n<0)throw Error("Matter count unavailable");
  return n;
}
async function rows(db,sql,args){
  const r=await stmt(db,sql,args).all();
  if(!Array.isArray(r?.results))throw Error("Matter records unavailable");
  return r.results;
}
function pagination(total,requested){
  const pages=Math.max(1,Math.ceil(total/LIMIT)),page=Math.min(requested,pages);
  return {page,pages,offset:(page-1)*LIMIT};
}
function nav(page,pages,shown,link,label){
  return '<nav class="client-pagination" aria-label="'+label+'">'+(page>1?'<a rel="prev" href="'+escape(link(page-1))+'">Previous</a>':'')+'<span>Page '+page+' of '+pages+' · '+shown+' shown</span>'+(page<pages?'<a rel="next" href="'+escape(link(page+1))+'">Next</a>':'')+'</nav>';
}
function table(headings,records){
  return '<div class="table-wrap"><table><thead><tr>'+headings.map(h=>'<th scope="col">'+h+'</th>').join("")+'</tr></thead><tbody>'+records.map(cells=>'<tr>'+cells.map(cell=>'<td>'+cell+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';
}
const metadata=[["Matter code","matter_code"],["Matter title","title"],["Case number","case_number"],["CNR number","cnr_number"],["Court / forum","forum"],["Jurisdiction","jurisdiction"],["Category","category"],["Current stage","stage"],["Status","status"],["Created (UTC)","created_at"]];
export async function ownerMatterView(db,p,url){
  if(p?.role!=="owner"||p.status!=="active"||!p.userId)throw Error("Owner required");
  if(url.pathname===DETAIL){
    const id=url.searchParams.get("id"),requested=pageValue(url,"client_page");
    if(!allowedParams(url,["id","client_page"])||!id||id.length>128||/[\u0000-\u001f\u007f]/u.test(id)||requested===null)return invalid();
    const m=await stmt(db,"SELECT id,matter_code,title,case_number,cnr_number,forum,jurisdiction,category,stage,status,created_at FROM matters WHERE id=?",[id]).first();
    if(!m)return missing();
    const base=" FROM matter_clients mc JOIN clients c ON c.id=mc.client_id WHERE mc.matter_id=?";
    const total=await count(db,"SELECT COUNT(*) AS n"+base,[id]);
    const {page,pages,offset}=pagination(total,requested);
    const clients=await rows(db,"SELECT c.id,c.client_code,c.display_name,c.client_type,c.status"+base+" ORDER BY c.display_name COLLATE NOCASE,c.id LIMIT ? OFFSET ?",[id,LIMIT,offset]);
    const details=metadata.map(([label,key])=>'<dt>'+label+'</dt><dd>'+escape(key==="status"?statuses[m.status]:m[key])+'</dd>').join("");
    const linked=clients.length?table(["Client code","Client name","Type","Status"],clients.map(c=>['<a href="'+escape(href("/office/clients/detail",{id:c.id}))+'">'+escape(c.client_code)+'</a>',escape(c.display_name),escape(c.client_type),escape(statuses[c.status])])):'<p class="empty">No linked clients recorded.</p>';
    return {status:200,html:'<section class="panel"><div class="panel-head"><h2>Matter details</h2><a href="'+BASE+'">All matters</a></div><dl class="detail">'+details+'</dl><p class="module-note">Read-only matter record. Case and CNR values are recorded metadata, not court-verified.</p></section><section class="panel"><div class="panel-head"><h2>Associated clients</h2><span class="muted">'+recordLabel(total)+'</span></div>'+linked+nav(page,pages,clients.length,n=>detailHref(id,n),"Associated client pages")+'</section>'};
  }
  const status=url.searchParams.get("status")??"active",requested=pageValue(url,"page");
  if(url.pathname!==BASE||!allowedParams(url,["status","page"])||!Object.hasOwn(statuses,status)||requested===null)return invalid();
  const where=status==="all"?"":" WHERE m.status=?",args=status==="all"?[]:[status];
  const total=await count(db,"SELECT COUNT(*) AS n FROM matters m"+where,args);
  const {page,pages,offset}=pagination(total,requested);
  const records=await rows(db,"SELECT m.id,m.matter_code,m.title,m.case_number,m.forum,m.stage,m.status,(SELECT COUNT(*) FROM matter_clients mc WHERE mc.matter_id=m.id) AS client_count FROM matters m"+where+" ORDER BY m.title COLLATE NOCASE,m.id LIMIT ? OFFSET ?",[...args,LIMIT,offset]);
  const select=Object.entries(statuses).map(([value,label])=>'<option value="'+value+'"'+(value===status?' selected':'')+'>'+label+'</option>').join("");
  const filter='<form class="client-filter" action="'+BASE+'" method="get"><label>Status<select name="status">'+select+'</select></label><button type="submit">Filter</button><a href="'+BASE+'">Clear</a></form>';
  const listing=records.length?table(["Matter code","Title","Case number","Forum","Stage","Status","Clients"],records.map(m=>['<a href="'+escape(detailHref(m.id))+'">'+escape(m.matter_code)+'</a>',escape(m.title),escape(m.case_number),escape(m.forum),escape(m.stage),escape(statuses[m.status]),escape(m.client_count)])):'<p class="empty">No matters match this status.</p>';
  return {status:200,filterForm:true,html:'<section class="panel"><div class="panel-head"><h2>Matter directory</h2><span class="muted">'+recordLabel(total)+'</span></div>'+filter+listing+nav(page,pages,records.length,n=>listHref(status,n),"Matter directory pages")+'<p class="module-note">Owner view · read-only · synthetic data only. Registration and private search are planned separately.</p></section>'};
}
