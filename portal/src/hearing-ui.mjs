// Pure, scoped-record presentation. The directory supplies only authorized rows.
import {formatCivilDate,formatCivilTime} from "./display-time.mjs";
import {statusPill} from "./office-ui.mjs";
const esc=v=>String(v??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const labels={scheduled:"Scheduled",completed:"Completed",cancelled:"Cancelled"};
const detail=id=>"/office/hearings/detail?"+new URLSearchParams({id:String(id)});
const value=v=>v===null||v===undefined||v===""?"—":v;
function identity(h){
  return '<div class="record-identity"><a class="record-name" href="'+esc(detail(h.id))+'">'+esc(h.title)+'</a><span class="record-code">'+esc(h.matter_code)+'</span><span class="record-code">'+esc(value(h.case_number))+'</span></div>';
}
function status(h){return '<div class="hearing-status">'+statusPill(h.label??(h.disposition==="adjourned"?"Adjourned":labels[h.status]??"Unknown"))+(h.followup_label?'<span class="record-code">'+esc(h.followup_label)+'</span>':"")+'</div>';}
function fact(label,v){return '<div><dt>'+label+'</dt><dd>'+esc(value(v))+'</dd></div>';}
export function hearingRecords(records){
  if(!records.length)return '<p class="empty">No hearings match this filter.</p>';
  // SQL provides date ordering and deterministic within-date ordering.
  const groups=[];
  for(const h of records){
    if(groups.at(-1)?.date!==h.hearing_date)groups.push({date:h.hearing_date,rows:[]});
    groups.at(-1).rows.push(h);
  }
  return groups.map(g=>'<section class="hearing-day"><h3 class="hearing-day-heading">'+esc(formatCivilDate(g.date,{weekday:true}))+'</h3><div class="table-wrap directory-desktop"><table class="directory-table hearing-table"><thead><tr>'+["Matter","Time (IST)","Court / forum","Purpose","Courtroom / bench","Status"].map(v=>'<th scope="col">'+v+'</th>').join("")+'</tr></thead><tbody>'+g.rows.map(h=>'<tr><td>'+identity(h)+'</td><td>'+esc(formatCivilTime(h.hearing_time))+'</td><td>'+esc(value(h.forum))+'</td><td>'+esc(value(h.purpose))+'</td><td>'+esc([h.courtroom,h.bench].filter(Boolean).join(" · ")||"—")+'</td><td>'+status(h)+'</td></tr>').join("")+'</tbody></table></div><ul class="directory-mobile">'+g.rows.map(h=>'<li class="record-card"><div class="record-card-head">'+identity(h)+status(h)+'</div><dl class="record-card-meta hearing-card-meta">'+fact("Time (IST)",formatCivilTime(h.hearing_time))+fact("Court / forum",h.forum)+fact("Purpose",h.purpose)+fact("Courtroom / bench",[h.courtroom,h.bench].filter(Boolean).join(" · "))+'</dl></li>').join("")+'</ul></section>').join("");
}


// Native GET filter: no script, mutation token or pagination carry-over.
export function hearingStatusFilter(options,status,matterId=null){
  return '<form class="client-filter hearing-filters" method="get" action="/office/hearings" aria-label="Hearing status filters">'+(matterId===null?'':'<input type="hidden" name="matter_id" value="'+esc(matterId)+'">')+'<label>Hearing status<select name="status">'+options.map(([key,label])=>'<option value="'+esc(key)+'"'+(key===status?' selected':'')+'>'+esc(label)+'</option>').join("")+'</select></label><button type="submit">Apply</button></form>';
}
