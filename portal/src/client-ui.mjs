// UI-02B.1: presentation of already-authorized client rows, never a data query.
import {clientTypeLabel,statusPill} from "./office-ui.mjs";

const esc=value=>String(value??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const BASE="/office/clients";
export const clientDetailHref=id=>BASE+"/detail?"+new URLSearchParams({id:String(id)}).toString();
export const clientStatusLabel=status=>status==="active"?"Active":status==="archived"?"Archived":"—";

// A role-selected projection is passed by the caller. Associates never receive
// a client id, an Owner detail link, or an invented status field.
export function clientRecords(records,{owner=false,emptyMessage="No clients match these filters."}={}){
  if(!records.length)return '<p class="empty">'+esc(emptyMessage)+'</p>';
  const rowIdentity=r=>'<div class="record-identity">'+(owner?'<a class="record-name" href="'+esc(clientDetailHref(r.id))+'">'+esc(r.display_name)+'</a>':'<strong class="record-name">'+esc(r.display_name)+'</strong>')+'<span class="record-code">'+esc(r.client_code)+'</span></div>';
  const table='<div class="table-wrap directory-desktop"><table class="directory-table"><thead><tr><th scope="col">Client</th><th scope="col">Type</th>'+(owner?'<th scope="col">Status</th>':'')+'</tr></thead><tbody>'+records.map(r=>'<tr><td>'+rowIdentity(r)+'</td><td>'+esc(clientTypeLabel(r.client_type))+'</td>'+(owner?'<td>'+statusPill(clientStatusLabel(r.status))+'</td>':'')+'</tr>').join("")+'</tbody></table></div>';
  const cards='<ul class="directory-mobile" aria-label="Client records">'+records.map(r=>'<li class="record-card"><div class="record-card-head"><span class="record-avatar" aria-hidden="true">'+(r.client_type==="individual"?'I':r.client_type==="company"?'C':r.client_type==="partnership"?'P':r.client_type==="institution"?'O':'·')+'</span>'+rowIdentity(r)+(owner?'<span class="record-chevron" aria-hidden="true">›</span>':'')+'</div><dl class="record-card-meta"><div><dt>Type</dt><dd>'+esc(clientTypeLabel(r.client_type))+'</dd></div>'+(owner?'<div><dt>Status</dt><dd>'+statusPill(clientStatusLabel(r.status))+'</dd></div>':'')+'</dl></li>').join("")+'</ul>';
  return table+cards;
}

// Simple filters use a single permanently visible native select.
export function directoryFilter({q,status,choices,filterLabel,path=BASE,searchLabel="Search name or code",placeholder="Client name or code"}){
  if(![BASE,"/office/matters"].includes(path))throw Error("Unsupported directory");
  const options=Object.entries(choices).map(([value,label])=>'<option value="'+esc(value)+'"'+(value===status?' selected':'')+'>'+esc(label)+'</option>').join("");
  return '<form class="client-filter directory-toolbar" action="'+path+'/search" method="post"><label class="directory-search">'+esc(searchLabel)+'<input type="search" name="q" maxlength="100" value="'+esc(q)+'" placeholder="'+esc(placeholder)+'"></label><label class="directory-status">'+esc(filterLabel)+'<select name="status">'+options+'</select></label><button type="submit">Search</button><a class="directory-clear" href="'+path+'">Clear</a></form>';
}
export const clientDirectoryFilter=directoryFilter;

export function clientDetailTabs(id,tab){
  const overview=clientDetailHref(id);
  return '<nav class="record-tabs" aria-label="Client detail sections">'+[["overview","Overview"],["matters","Matters"],["manage","Manage"]].map(([key,label])=>'<a href="'+esc(overview+(key==="overview"?"":"&tab="+key))+'"'+(tab===key?' aria-current="page"':'')+'>'+label+'</a>').join("")+'<a href="/office/billing/profiles/detail?'+esc(new URLSearchParams({id:String(id)}).toString())+'">Billing profile</a></nav>';
}
