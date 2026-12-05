// Private form requests. Auth and Access checks run before this parser.
// Keep confidential terms and selected IDs out of request URLs.
export async function privateFields(request,origin,max=16384){
  if(!Number.isSafeInteger(max)||max<1||max>65536)throw Error("Invalid form limit");
  if(request.method!=="POST"||new URL(request.url).origin!==origin||new URL(request.url).search||request.headers.get("Origin")!==origin)return {status:403};
  if(!/^application\/x-www-form-urlencoded(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get("Content-Type")||""))return {status:400};
  const length=request.headers.get("Content-Length");
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>max)||!request.body)return {status:400};
  const reader=request.body.getReader(),chunks=[];let size=0;
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){await reader.cancel();return {status:400};}chunks.push(value);}
    const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.byteLength;}
    const body=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
    for(const pair of body.split("&")){if(!pair.includes("="))return {status:400};for(const piece of pair.split("="))decodeURIComponent(piece.replace(/\+/g," "));}
    return {status:200,fields:new URLSearchParams(body)};
  }catch{return {status:400};}finally{reader.releaseLock();}
}
export const validTerm=q=>typeof q==="string"&&q.length<=100&&!/[\u0000-\u001f\u007f]/u.test(q);
export const validPage=p=>typeof p==="string"&&/^[1-9][0-9]{0,6}$/.test(p);
export const validId=id=>typeof id==="string"&&id.length>0&&id.length<=128&&!/[\u0000-\u001f\u007f]/u.test(id);
export function searchParams(fields,statuses){
  if([...fields.keys()].some(k=>!["q","status","page"].includes(k))||fields.getAll("q").length!==1||fields.getAll("status").length!==1||fields.getAll("page").length>1)return null;
  const q=fields.get("q"),status=fields.get("status"),page=fields.get("page")??"1";
  return validTerm(q)&&statuses.includes(status)&&validPage(page)?{q:q.trim(),status,page}:null;
}
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export const hiddenField=(key,value)=>'<input type="hidden" name="'+key+'" value="'+esc(value)+'">';
export function searchNav(path,q,status,page,pages,shown,label){
  const button=(n,label)=>'<button class="primary-action" type="submit" name="page" value="'+n+'">'+label+'</button>';
  return '<form class="client-pagination" method="post" action="'+path+'" aria-label="'+label+'">'+hiddenField("q",q)+hiddenField("status",status)+(page>1?button(page-1,"Previous"):"")+'<span>Page '+page+' of '+pages+' · '+shown+' shown</span>'+(page<pages?button(page+1,"Next"):"")+'</form>';
}
