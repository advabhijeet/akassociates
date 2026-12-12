import {clientRecords} from "./client-ui.mjs";
import {matterUpcoming,matterUpcomingPanel,summaryCards} from "./workspace-summary.mjs";
import {hearingOperationalPage} from "./hearing-operational-read.mjs";
import {matterRecords} from "./matter-ui.mjs";
import {directoryFilter} from "./client-ui.mjs";
import {statusPill} from "./office-ui.mjs";
import {formatAuditIST} from "./display-time.mjs";
// Owner matter management and independently scoped read-only associate details.
import {associateMatterToken,ASSOCIATE_FIELDS} from "./associate-matter-mutations.mjs";
import {associateMatterScope} from "./associate-scope.mjs";
import {matterFormToken,MATTER_FIELDS,MATTER_CLIENT_LIMIT} from "./matter-mutations.mjs";
import {matterHearingLinks} from "./hearing-directory.mjs";
import {ownerAssignmentSection} from "./assignment-directory.mjs";
import {searchNav,searchParams,validTerm,validPage,validId} from "./private-read.mjs";
const BASE="/office/matters",DETAIL=BASE+"/detail",NEW=BASE+"/new",LIMIT=25,CLIENT_PICKER_LIMIT=200;
export const OWNER_MATTER_DETAIL=DETAIL,OWNER_MATTER_NEW=NEW;
const escape=value=>String(value??"—").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const stmt=(db,sql,args)=>db.prepare(sql).bind(...args);
const statuses={active:"Active",closed:"Closed",archived:"Archived",all:"All statuses"};
const countLabel=(n,singular,plural)=>n+" "+(n===1?singular:plural);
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
export const matterDetailHref=(id,page=1)=>href(DETAIL,{id,...(page>1?{tab:"clients",client_page:String(page)}:{})});
const tabHref=(id,tab,params={})=>href(DETAIL,{id,...(tab==="overview"?{}:{tab}),...params});
const pageGroups={overview:[],clients:["client_page"],hearings:[],assignments:["assigned_page","eligible_page"],history:["history_page","edit_page"],manage:[]};
const ownerTabs=["overview","clients","hearings","assignments","history","manage"],associateTabs=["overview","clients","hearings","manage"];
function detailRequest(url,owner){
  const tabs=owner?ownerTabs:associateTabs;
  const keys=tabs.flatMap(t=>pageGroups[t]);
  if(!allowedParams(url,["id","tab",...keys]))return null;
  const id=url.searchParams.get("id");
  if(!validId(id))return null;
  const supplied=keys.filter(k=>url.searchParams.has(k));
  if(supplied.some(k=>pageValue(url,k)===null))return null;
  // Old pagination links without a tab still resolve to the relevant section.
  const tab=url.searchParams.get("tab")??(["history","assignments","clients"].find(t=>tabs.includes(t)&&pageGroups[t].some(k=>supplied.includes(k)))??"overview");
  if(!tabs.includes(tab)||url.searchParams.has("tab")&&supplied.some(k=>!pageGroups[tab].includes(k)))return null;
  const values=Object.fromEntries(pageGroups[tab].filter(k=>supplied.includes(k)).map(k=>[k,url.searchParams.get(k)]));
  return {id,tab,url:new URL(tabHref(id,tab,values),url.origin)};
}
function matterHeading(m,tab,owner){
  const tabs=(owner?ownerTabs:associateTabs).filter(t=>owner||t!=="manage"||m.status==="active"||tab==="manage");
  return '<section class="panel record-summary"><div class="record-summary-head"><div class="record-identity"><strong>'+escape(m.matter_code)+'</strong><span class="record-code">'+escape(m.category)+'</span></div>'+statusPill(statuses[m.status])+'</div><div class="record-summary-links"><a class="secondary-action" href="'+BASE+'">← '+(owner?"All matters":"Assigned matters")+'</a></div><nav class="record-tabs" aria-label="Matter detail sections">'+tabs.map(t=>'<a href="'+escape(tabHref(m.id,t))+'"'+(t===tab?' aria-current="page"':'')+'>'+t[0].toUpperCase()+t.slice(1)+'</a>').join("")+'</nav></section>';
}
function matterInfo(m,owner){
  const details=metadata.filter(([,key])=>!["title","matter_code","status"].includes(key)).map(([label,key])=>'<div><dt>'+label+'</dt><dd>'+escape(key==="created_at"?formatAuditIST(m[key]):m[key])+'</dd></div>').join("");
  return '<section class="panel"><h2>Case information</h2><dl class="record-facts">'+details+'</dl><p class="module-note">'+(owner?"":"Assigned matter. ")+'Case and CNR values are recorded metadata, not court-verified.'+(owner?"":" Closed matters are read-only.")+'</p></section>';
}
function matterOverview(m,owner,total,upcoming,operational=""){
  const actions='<div class="record-summary-links"><a class="secondary-action" href="'+escape(tabHref(m.id,"hearings"))+'">View hearings</a>'+(m.status==="active"?'<a class="primary-action" href="'+escape(href("/office/hearings/new",{matter_id:m.id}))+'">Schedule hearing</a>':"")+'</div>';
  return '<div class="matter-overview-grid">'+summaryCards([[owner?"Associated clients":"Associated active clients",total,tabHref(m.id,"clients")]])+matterUpcomingPanel(upcoming,{nextOnly:true,actions})+'</div>'+operational+matterInfo(m,owner);
}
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
const metadata=[["Matter code","matter_code"],["Matter title","title"],["Case number","case_number"],["CNR number","cnr_number"],["Court / forum","forum"],["Jurisdiction","jurisdiction"],["Category","category"],["Current stage","stage"],["Status","status"],["Created (IST)","created_at"]];
const hidden=(name,value)=>'<input type="hidden" name="'+name+'" value="'+escape(value)+'">';
const formLabels={title:"Matter title",case_number:"Case number",cnr_number:"CNR number",forum:"Court / forum",jurisdiction:"Jurisdiction",category:"Case category",stage:"Current stage"};
async function matterForm(raw,action,record=null,clients=[],confirmed=false){
  const token=await matterFormToken(raw,action,record?.id??"",record?.revision??"");
  const fields=hidden("csrf",token)+(record?hidden("id",record.id)+hidden("revision",record.revision):"");
  const inputs=Object.entries(MATTER_FIELDS).map(([name,max])=>'<label>'+formLabels[name]+(name==="title"?" (required)":"")+'<input type="text" name="'+name+'" maxlength="'+max+'" value="'+escape(record?.[name]??"")+'"'+(name==="title"?" required":"")+(name==="cnr_number"?' pattern="[A-Za-z0-9]{16}" aria-describedby="cnr-note"':'')+'></label>').join("");
  const picker=action==="create"&&confirmed?selectedSummary(clients):action==="create"?'<fieldset class="matter-picker"><legend>Associated clients (required)</legend><p class="module-note">Select between one and ten active clients.</p><div class="matter-options">'+clients.map(c=>'<label class="matter-option"><input type="checkbox" name="client_id" value="'+escape(c.id)+'"><span>'+escape(c.display_name)+' · '+escape(c.client_code)+'</span></label>').join("")+'</div></fieldset>':"";
  return '<form class="client-edit" method="post" action="'+BASE+'/'+action+'">'+fields+inputs+'<p class="module-note" id="cnr-note">CNR is optional. If supplied, enter 16 alphanumeric characters. This is not court verification.</p>'+picker+'<button class="primary-action" type="submit">'+(action==="create"?"Register matter":"Save matter changes")+'</button></form>';
}
function selectedSummary(clients){
  return '<fieldset class="matter-picker"><legend>Selected clients</legend><ul>'+clients.map(c=>'<li>'+escape(c.display_name)+' · '+escape(c.client_code)+hidden("client_id",c.id)+'</li>').join("")+'</ul></fieldset>';
}
function startPicker(mode,id=""){
  return '<form class="client-edit" method="post" action="'+BASE+'/pick-clients">'+hidden("mode",mode)+hidden("id",id)+hidden("q","")+'<button class="primary-action" type="submit">Search and select clients across pages</button></form>';
}
async function pickerView(db,raw,fields){
  const single=["mode","id","q"],allowed=[...single,"page","selected","choose","command"];
  if([...fields.keys()].some(k=>!allowed.includes(k))||!single.every(k=>fields.getAll(k).length===1)||fields.getAll("page").length>1||fields.getAll("command").length>1)return invalid();
  const mode=fields.get("mode"),id=fields.get("id"),q=fields.get("q"),pageRaw=fields.get("page")??"1",command=fields.get("command")??"browse";
  const retained=fields.getAll("selected"),chosen=fields.getAll("choose"),combined=[...retained,...chosen];
  if(!["create","add-clients"].includes(mode)||(mode==="create"?id!=="":!validId(id))||!validTerm(q)||!validPage(pageRaw)||!["browse","continue","clear"].includes(command)||(command!=="clear"&&combined.length>MATTER_CLIENT_LIMIT)||!combined.every(validId)||new Set(combined).size!==combined.length)return invalid();
  const ids=command==="clear"?[]:combined;
  const m=mode==="add-clients"?await stmt(db,"SELECT id,status,revision FROM matters WHERE id=?",[id]).first():null;
  if(mode==="add-clients"&&(!m||m.status!=="active"))return missing();
  const existing=m?await count(db,"SELECT COUNT(*) AS n FROM matter_clients WHERE matter_id=?",[id]):0;
  const capacity=MATTER_CLIENT_LIMIT-existing;
  if(capacity<=0||ids.length>capacity)return invalid();
  const eligible="c.status='active'"+(m?" AND NOT EXISTS (SELECT 1 FROM matter_clients mc WHERE mc.matter_id=? AND mc.client_id=c.id)":"");
  const args=m?[id]:[];
  const selected=ids.length?await rows(db,"SELECT c.id,c.client_code,c.display_name FROM clients c WHERE "+eligible+" AND c.id IN ("+ids.map(()=>"?").join(",")+") ORDER BY c.display_name COLLATE NOCASE,c.id",[...args,...ids]):[];
  if(selected.length!==ids.length)return {status:409,html:'<section class="panel"><h2>Client selection changed</h2><p>One or more selected clients are no longer eligible. Restart the selection.</p><a href="'+escape(m?tabHref(id,"clients"):NEW)+'">Return to matter</a></section>'};
  const head='<section class="panel"><div class="panel-head"><h2>Choose associated clients</h2><a href="'+escape(m?tabHref(id,"clients"):NEW)+'">Cancel</a></div>';
  if(command==="continue"&&selected.length){
    const final=mode==="create"?await matterForm(raw,"create",null,selected,true):'<form class="client-edit" method="post" action="'+BASE+'/add-clients">'+hidden("csrf",await matterFormToken(raw,"add-clients",id,m.revision))+hidden("id",id)+hidden("revision",m.revision)+selectedSummary(selected)+'<button class="primary-action" type="submit">Add clients</button></form>';
    return {status:200,postForms:true,html:head+'<p class="module-note">Review selected clients before submitting. To change your selection, restart the picker.</p>'+final+startPicker(mode,id)+'</section>'};
  }
  const term=q.trim(),filter=term?" AND (instr(lower(c.display_name),lower(?))>0 OR instr(lower(c.client_code),lower(?))>0)":"";
  // Keep the result set stable across selections so Next never skips a row.
  const exclude="";
  const params=[...args,...(term?[term,term]:[])];
  const total=await count(db,"SELECT COUNT(*) AS n FROM clients c WHERE "+eligible+filter+exclude,params);
  const {page,pages,offset}=pagination(total,Number(pageRaw));
  const options=await rows(db,"SELECT c.id,c.client_code,c.display_name FROM clients c WHERE "+eligible+filter+exclude+" ORDER BY c.display_name COLLATE NOCASE,c.id LIMIT ? OFFSET ?",[...params,LIMIT,offset]);
  const retainedInputs=ids.map(v=>hidden("selected",v)).join("");
  const selectedList=selected.length?'<p>Selected '+selected.length+' of '+capacity+'</p><ul>'+selected.map(c=>'<li>'+escape(c.display_name)+' · '+escape(c.client_code)+'</li>').join("")+'</ul>':'<p>No clients selected.</p>';
  const choices=options.length?'<fieldset class="matter-picker"><legend>Available clients</legend><div class="matter-options">'+options.map(c=>'<label class="matter-option"><input type="checkbox" name="choose" value="'+escape(c.id)+'"'+(ids.includes(c.id)?' checked disabled':'')+'><span>'+escape(c.display_name)+' · '+escape(c.client_code)+'</span></label>').join("")+'</div></fieldset>':'<p class="empty">No eligible clients match.</p>';
  const paging=(page>1?'<button type="submit" name="page" value="'+(page-1)+'">Previous</button>':'')+'<span>Page '+page+' of '+pages+'</span>'+(page<pages?'<button type="submit" name="page" value="'+(page+1)+'">Next</button>':'');
  return {status:200,postForms:true,html:head+'<p class="module-note">Checked clients are retained when searching or moving between pages. Select up to '+capacity+' in total. Clear the selection to start over.</p>'+selectedList+'<form class="client-edit" method="post" action="'+BASE+'/pick-clients">'+hidden("mode",mode)+hidden("id",id)+retainedInputs+'<label>Search name or code<input type="search" name="q" maxlength="100" value="'+escape(term)+'"></label>'+choices+'<div class="client-pagination"><button type="submit">Search / keep checked</button>'+paging+'<button class="primary-action" type="submit" name="command" value="continue">Continue</button><button type="submit" name="command" value="clear">Clear selection</button></div></form></section>'};
}
async function addClientsForm(db,raw,m,total){
  if(m.status!=="active")return "";
  const head='<section class="panel"><h2>Add associated clients</h2>';
  if(total>=MATTER_CLIENT_LIMIT)return head+'<p class="module-note">The initial association limit has been reached. Existing links are preserved.</p></section>';
  const choices=await rows(db,"SELECT c.id,c.client_code,c.display_name FROM clients c WHERE c.status='active' AND NOT EXISTS (SELECT 1 FROM matter_clients mc WHERE mc.client_id=c.id AND mc.matter_id=?) ORDER BY c.display_name COLLATE NOCASE,c.id LIMIT ?",[m.id,CLIENT_PICKER_LIMIT+1]);
  if(!choices.length)return head+'<p class="module-note">No additional active clients are available.</p></section>';
  if(choices.length>CLIENT_PICKER_LIMIT)return head+'<p class="module-note">Use the paginated selector for larger directories.</p>'+startPicker('add-clients',m.id)+'</section>';
  return head+'<form class="client-edit" method="post" action="'+BASE+'/add-clients">'+hidden("csrf",await matterFormToken(raw,"add-clients",m.id,m.revision))+hidden("id",m.id)+hidden("revision",m.revision)+'<fieldset class="matter-picker"><legend>Additional clients</legend><p class="module-note">Select up to '+(MATTER_CLIENT_LIMIT-total)+' more active clients. Existing associations cannot be removed.</p><div class="matter-options">'+choices.map(c=>'<label class="matter-option"><input type="checkbox" name="client_id" value="'+escape(c.id)+'"><span>'+escape(c.display_name)+' · '+escape(c.client_code)+'</span></label>').join("")+'</div></fieldset><button class="primary-action" type="submit">Add clients</button></form>'+startPicker('add-clients',m.id)+'</section>';
}
async function lifecycleForms(raw,m){
  const actions=m.status==="active"?[["close","Close matter","Closes the matter without removing clients, assignments or hearing history."]]:m.status==="closed"?[["reopen","Reopen matter","All associated clients must be active."],["archive","Archive matter","Preserves the closed matter and its history."]]:[["restore","Restore matter","Returns the archived matter to Closed, not Active."]];
  const forms=await Promise.all(actions.map(async ([action,label,note])=>'<form class="client-edit" method="post" action="'+BASE+'/'+action+'">'+hidden("csrf",await matterFormToken(raw,action,m.id,m.revision))+hidden("id",m.id)+hidden("revision",m.revision)+'<p class="module-note">'+note+'</p><button class="'+(action==="close"||action==="archive"?"danger-action":"primary-action")+'" type="submit">'+label+'</button></form>'));
  return '<section class="panel"><h2>Matter lifecycle</h2>'+forms.join("")+'</section>';
}
async function scopedHearingSummary(db,p,id,cfg){
  if(!cfg?.hearingWorkflowV2)return {upcoming:await matterUpcoming(db,p,id),operational:""};
  const page=await hearingOperationalPage(db,p,{matterId:id,status:"upcoming"});
  if(!page)throw Error("Matter hearing summary unavailable");
  const c=page.counts,link=status=>href("/office/hearings",{matter_id:id,status});
  return {upcoming:page.records.slice(0,5),operational:summaryCards([["Pending Update",c.overdue,link("overdue")],["Next Date Awaited",c["date-awaited"],link("date-awaited")],["Order Awaited",c["order-awaited"],link("order-awaited")],["Disposed hearing tracks",c.disposed,link("disposed")]])};
}
export async function ownerMatterView(db,p,url,raw,privateQuery=null,cfg=null){
  if(p?.role!=="owner"||p.status!=="active"||!p.userId)throw Error("Owner required");
  if(url.pathname===NEW){
    if(!allowedParams(url,[]))return invalid();
    if(privateQuery)return pickerView(db,raw,privateQuery);
    const clients=await rows(db,"SELECT id,client_code,display_name FROM clients WHERE status='active' ORDER BY display_name COLLATE NOCASE,id LIMIT ?",[CLIENT_PICKER_LIMIT+1]);
    const head='<section class="panel"><div class="panel-head"><h2>Register a matter</h2><a href="'+BASE+'">All matters</a></div>';
    if(!clients.length)return {status:200,html:head+'<p class="empty">Register or restore an active client before creating a matter.</p><p><a href="/office/clients">Go to Clients</a></p></section>'};
    if(clients.length>CLIENT_PICKER_LIMIT)return {status:200,postForms:true,html:head+'<p class="module-note">Use the paginated selector for larger directories.</p>'+startPicker('create')+'</section>'};
    return {status:200,postForms:true,html:head+'<p class="module-note">Synthetic records only. A unique matter code is assigned automatically. Case number and CNR are optional.</p>'+await matterForm(raw,"create",null,clients)+startPicker('create')+'</section>'};
  }
  if(url.pathname===DETAIL){
    const request=detailRequest(url,true);
    if(!request)return invalid();
    const {id,tab,url:sectionUrl}=request;
    const m=await stmt(db,"SELECT id,matter_code,title,case_number,cnr_number,forum,jurisdiction,category,stage,status,created_at,revision FROM matters WHERE id=?",[id]).first();
    if(!m)return missing();
    const base=" FROM matter_clients mc JOIN clients c ON c.id=mc.client_id WHERE mc.matter_id=?";
    let content="";
    if(tab==="overview"){
      const total=await count(db,"SELECT COUNT(*) AS n"+base,[id]);
      const hearings=await scopedHearingSummary(db,p,id,cfg);content=matterOverview(m,true,total,hearings.upcoming,hearings.operational);
    }else if(tab==="clients"){
      const total=await count(db,"SELECT COUNT(*) AS n"+base,[id]);
      const {page,pages,offset}=pagination(total,pageValue(sectionUrl,"client_page"));
      const clients=await rows(db,"SELECT c.id,c.client_code,c.display_name,c.client_type,c.status"+base+" ORDER BY c.display_name COLLATE NOCASE,c.id LIMIT ? OFFSET ?",[id,LIMIT,offset]);
      const linked=clientRecords(clients,{owner:true,emptyMessage:"No linked clients recorded."});
      content='<section class="panel"><div class="panel-head"><h2>Associated clients</h2><span class="muted">'+countLabel(total,"client","clients")+'</span></div>'+linked+nav(page,pages,clients.length,n=>tabHref(id,"clients",{client_page:String(n)}),"Associated client pages")+'</section>'+await addClientsForm(db,raw,m,total);
    }else if(tab==="hearings"){
      const hearings=await scopedHearingSummary(db,p,id,cfg);content=hearings.operational+matterUpcomingPanel(hearings.upcoming)+matterHearingLinks(p,id,m.status);
    }else if(tab==="assignments"||tab==="history"){
      const assignmentPages={assigned:pageValue(sectionUrl,"assigned_page"),eligible:pageValue(sectionUrl,"eligible_page"),history:pageValue(sectionUrl,"history_page")};
      content=await ownerAssignmentSection(db,p,raw,m,sectionUrl,assignmentPages,tab);
      if(tab==="history")content+=await delegatedEditHistory(db,id,sectionUrl,pageValue(sectionUrl,"edit_page"));
    }else{
      const edit=m.status==="active"?'<section class="panel"><h2>Edit matter</h2><p class="module-note">Editing preserves the matter code and existing client associations.</p>'+await matterForm(raw,"edit",m)+'</section>':"";
      content=edit+await lifecycleForms(raw,m);
    }
    return {status:200,postForms:content.includes("<form "),recordTitle:m.title,html:matterHeading(m,tab,true)+content};
  }
  const query=privateQuery?searchParams(privateQuery,Object.keys(statuses)):{q:"",status:url.searchParams.get("status")??"active",page:url.searchParams.get("page")??"1"};
  if(url.pathname!==BASE||!allowedParams(url,["status","page"])||!query||!Object.hasOwn(statuses,query.status)||!/^[1-9][0-9]{0,6}$/.test(query.page))return invalid();
  const {q,status}=query,requested=Number(query.page),conditions=[],args=[];
  if(status!=="all"){conditions.push("m.status=?");args.push(status);}
  if(q){
    const columns=["m.title","m.matter_code","m.case_number","m.cnr_number","m.forum"];
    conditions.push("("+columns.map(c=>"instr(lower(coalesce("+c+",'')),lower(?))>0").join(" OR ")+")");
    args.push(...columns.map(()=>q));
  }
  const where=conditions.length?" WHERE "+conditions.join(" AND "):"";
  const total=await count(db,"SELECT COUNT(*) AS n FROM matters m"+where,args);
  const {page,pages,offset}=pagination(total,requested);
  const records=await rows(db,"SELECT m.id,m.matter_code,m.title,m.case_number,m.forum,m.stage,m.status,(SELECT COUNT(*) FROM matter_clients mc WHERE mc.matter_id=m.id) AS client_count FROM matters m"+where+" ORDER BY m.title COLLATE NOCASE,m.id LIMIT ? OFFSET ?",[...args,LIMIT,offset]);
  const filter=directoryFilter({path:BASE,q,status,choices:statuses,filterLabel:"Status",searchLabel:"Search title, code, case, CNR or forum",placeholder:"Matter title or case number"});
  const listing=matterRecords(records,{includeClientCount:true});
  return {status:200,filterForm:true,postForms:true,html:'<section class="panel" aria-label="Matter records"><div class="panel-head"><span class="muted">'+countLabel(total,"matter","matters")+'</span><a class="primary-action" href="'+NEW+'">Register matter</a></div>'+filter+listing+(privateQuery?searchNav(BASE+"/search",q,status,page,pages,records.length,"Matter directory pages"):nav(page,pages,records.length,n=>listHref(status,n),"Matter directory pages"))+'</section>'};
}

// P03D.2: never reuse the owner renderer or expose owner form tokens.
// Missing, inactive and unassigned matters are indistinguishable to associates.
export async function associateMatterView(db,p,url,raw,cfg=null){
  if(p?.role!=="associate"||p.status!=="active"||!p.userId)throw Error("Associate required");
  const request=detailRequest(url,false);
  if(url.pathname!==DETAIL||!request)return invalid();
  const {id,tab,url:sectionUrl}=request;
  const scope="m.id=? AND "+associateMatterScope;
  const args=[id,p.userId];
  const m=await stmt(db,"SELECT m.id,m.revision,m.matter_code,m.title,m.case_number,m.cnr_number,m.forum,m.jurisdiction,m.category,m.stage,m.status,m.created_at FROM matters m WHERE "+scope,args).first();
  if(!m)return missing();
  const base=" FROM matter_clients mc JOIN clients c ON c.id=mc.client_id JOIN matters m ON m.id=mc.matter_id WHERE c.status='active' AND "+scope;
  let content="";
  if(tab==="overview"){
    const total=await count(db,"SELECT COUNT(*) AS n"+base,args);
    const hearings=await scopedHearingSummary(db,p,id,cfg);content=matterOverview(m,false,total,hearings.upcoming,hearings.operational);
  }else if(tab==="clients"){
    const total=await count(db,"SELECT COUNT(*) AS n"+base,args);
    const {page,pages,offset}=pagination(total,pageValue(sectionUrl,"client_page"));
    const clients=await rows(db,"SELECT c.client_code,c.display_name,c.client_type"+base+" ORDER BY c.display_name COLLATE NOCASE,c.id LIMIT ? OFFSET ?",[...args,LIMIT,offset]);
    content='<section class="panel"><div class="panel-head"><h2>Associated active clients</h2><span class="muted">'+countLabel(total,"client","clients")+'</span></div>'+clientRecords(clients,{emptyMessage:"No active linked clients in your scope."})+nav(page,pages,clients.length,n=>tabHref(id,"clients",{client_page:String(n)}),"Associated client pages")+'</section>';
  }else if(tab==="hearings"){
    const hearings=await scopedHearingSummary(db,p,id,cfg);content=hearings.operational+matterUpcomingPanel(hearings.upcoming)+matterHearingLinks(p,id,m.status);
  }else{
    content=m.status==="active"?await delegatedEditForm(raw,m):'<section class="panel"><h2>Case management</h2><p>Closed matters are read-only.</p></section>';
  }
  // Recheck effective scope and revision after separately loaded records and form generation.
  // A concurrent lifecycle transition must not leave an editable response for a closed matter.
  if(!await stmt(db,"SELECT 1 AS ok FROM matters m WHERE "+scope+" AND m.status=? AND m.revision=?",[...args,m.status,m.revision]).first())return missing();
  return {status:200,postForms:content.includes("<form "),recordTitle:m.title,html:matterHeading(m,tab,false)+content};
}

async function delegatedEditForm(raw,m){
  const fields=hidden("csrf",await associateMatterToken(raw,"associate-edit",m.id,m.revision))+hidden("id",m.id)+hidden("revision",m.revision);
  const inputs=Object.entries(ASSOCIATE_FIELDS).map(([name,max])=>'<label>'+formLabels[name]+'<input type="text" name="'+name+'" maxlength="'+max+'" value="'+escape(m[name]??"")+'"'+(name==="cnr_number"?' pattern="[A-Za-z0-9]{16}"':'')+'></label>').join("");
  return '<section class="panel"><h2>Update case details</h2><p class="module-note">Only these five fields may be edited. Changes are recorded for Owner review. Matter title, category, client links and lifecycle are protected.</p><form class="client-edit" method="post" action="/office/matters/associate-edit">'+fields+inputs+'<button class="primary-action" type="submit">Save case details</button></form></section>';
}
async function delegatedEditHistory(db,id,url,requested){
  const base=" FROM associate_matter_edit_history h JOIN audit_events a ON a.id=h.audit_id WHERE h.matter_id=?";
  const total=await count(db,"SELECT COUNT(*) AS n"+base,[id]);
  const {page,pages,offset}=pagination(total,requested);
  const cols=Object.keys(ASSOCIATE_FIELDS).flatMap(k=>["h.previous_"+k,"h.resulting_"+k]);
  const history=await rows(db,"SELECT "+cols.join(",")+",h.actor_name,h.actor_email,a.created_at"+base+" ORDER BY a.created_at DESC,h.audit_id DESC LIMIT ? OFFSET ?",[id,LIMIT,offset]);
  const link=n=>{const q=new URLSearchParams(url.searchParams);q.set("edit_page",String(n));return DETAIL+"?"+q.toString();};
  return '<section class="panel"><h2>Associate case edit history</h2>'+(history.length?history.map(h=>'<article><h3>'+escape(h.actor_name??h.actor_email)+' · '+escape(formatAuditIST(h.created_at))+' IST</h3><p>'+escape(h.actor_email)+'</p>'+table(["Field","Previous","Resulting"],Object.keys(ASSOCIATE_FIELDS).map(k=>[formLabels[k],escape(h["previous_"+k]),escape(h["resulting_"+k])]))+'</article>').join(""):'<p class="empty">No delegated case edits recorded.</p>')+nav(page,pages,history.length,link,"Associate edit history pages")+'</section>';
}
