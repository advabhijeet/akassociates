// Present only records supplied by the authorized directory or client projection.
import {statusPill} from "./office-ui.mjs";
const esc=v=>String(v??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const labels=Object.freeze({active:"Active",closed:"Closed",archived:"Archived"});
export function matterRecords(records,{includeClientCount=false,emptyMessage="No matters match this search and status."}={}){
  if(!records.length)return '<p class="empty">'+esc(emptyMessage)+'</p>';
  const identity=m=>'<div class="record-identity"><a class="record-name" href="/office/matters/detail?'+esc(new URLSearchParams({id:String(m.id)}).toString())+'">'+esc(m.title)+'</a><span class="record-code">'+esc(m.matter_code)+'</span></div>';
  const fields=m=>[["Case number",m.case_number],["Court / forum",m.forum],["Stage",m.stage]];
  const status=m=>statusPill(Object.hasOwn(labels,m.status)?labels[m.status]:"—");
  const table='<div class="table-wrap directory-desktop"><table class="directory-table matter-table"><thead><tr>'+["Matter","Case number","Court / forum","Stage","Status",...(includeClientCount?["Clients"]:[])].map(h=>'<th scope="col">'+h+'</th>').join("")+'</tr></thead><tbody>'+records.map(m=>'<tr><td>'+identity(m)+'</td>'+fields(m).map(([,v])=>'<td>'+esc(v)+'</td>').join("")+'<td>'+status(m)+'</td>'+(includeClientCount?'<td>'+esc(m.client_count)+'</td>':"")+'</tr>').join("")+'</tbody></table></div>';
  const cards='<ul class="directory-mobile" aria-label="Matter records">'+records.map(m=>'<li class="record-card"><div class="record-card-head">'+identity(m)+status(m)+'</div><dl class="record-card-meta matter-card-meta">'+[...fields(m),...(includeClientCount?[["Clients",m.client_count]]:[])].map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+esc(value)+'</dd></div>').join("")+'</dl></li>').join("")+'</ul>';
  return table+cards;
}
