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

// Native disclosure controls: hidden-by-disclosure selects remain part of the
// same POST form. The summary reflects the applied filter, not an unsaved choice.
export function clientDirectoryFilter({q,status,choices,filterLabel}){
  const current=Object.hasOwn(choices,status)?choices[status]:"All";
  const options=Object.entries(choices).map(([value,label])=>'<option value="'+esc(value)+'"'+(value===status?' selected':'')+'>'+esc(label)+'</option>').join("");
  return '<form class="client-filter directory-toolbar" action="'+BASE+'/search" method="post"><label class="directory-search">Search name or code<input type="search" name="q" maxlength="100" value="'+esc(q)+'" placeholder="Client name or code"></label><details class="directory-filter"><summary>'+esc(filterLabel)+': '+esc(current)+'</summary><label>'+esc(filterLabel)+'<select name="status">'+options+'</select></label></details><button type="submit">Search</button><a class="directory-clear" href="'+BASE+'">Clear</a></form>';
}

export function clientDetailTabs(id,tab){
  const overview=clientDetailHref(id),manage=overview+"&tab=manage";
  return '<nav class="record-tabs" aria-label="Client detail sections"><a href="'+esc(overview)+'"'+(tab==="overview"?' aria-current="page"':'')+'>Overview</a><a href="'+esc(manage)+'"'+(tab==="manage"?' aria-current="page"':'')+'>Manage</a></nav>';
}
