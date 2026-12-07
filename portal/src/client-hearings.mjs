// Client-safe allowlisted projection. Never join or select internal free text.
import {validId,validPage} from "./private-read.mjs";
const LIMIT=25;
export const CLIENT_HEARINGS="/api/client/hearings";
export const CLIENT_HEARING_DETAIL=CLIENT_HEARINGS+"/detail";
const stmt=(db,sql,args)=>db.prepare(sql).bind(...args);
const legacyScope=" FROM hearings h JOIN hearing_publications pub ON pub.audit_id=h.revision AND pub.hearing_id=h.id JOIN matters m ON m.id=h.matter_id WHERE h.published_at IS NOT NULL AND h.published_by IS NOT NULL AND m.status='active' AND EXISTS (SELECT 1 FROM hearing_publication_clients pc JOIN matter_clients mc ON mc.client_id=pc.client_id AND mc.matter_id=h.matter_id JOIN clients c ON c.id=pc.client_id JOIN client_memberships cm ON cm.client_id=c.id JOIN users u ON u.id=cm.user_id WHERE pc.publication_id=pub.audit_id AND c.status='active' AND cm.status='active' AND u.status='active' AND u.role='client' AND u.id=?)";
const legacyColumns="h.id AS hearing_id,m.matter_code,pub.hearing_date,pub.hearing_status AS status,pub.summary,h.published_at";
const approvedColumns=legacyColumns+",pub.case_title,pub.case_number,pub.forum,pub.hearing_time";
// Legacy projection exists only for migration acceptance before 0013.
export const legacyClientHearingData=(db,p,url)=>read(db,p,url,legacyColumns);
export const clientHearingData=(db,p,url)=>read(db,p,url,approvedColumns);
async function read(db,p,url,columns){
  const scope=columns===legacyColumns?legacyScope:legacyScope.replace("m.status='active'","m.status IN ('active','closed')");
  if(p?.role!=="client"||p.status!=="active"||!p.userId)return {status:403,body:{error:"Access denied"}};
  const detail=url.pathname===CLIENT_HEARING_DETAIL;
  if(!detail&&url.pathname!==CLIENT_HEARINGS)return {status:400,body:{error:"Invalid request"}};
  const keys=detail?["id"]:["page"];
  if([...url.searchParams.keys()].some(k=>!keys.includes(k)||url.searchParams.getAll(k).length!==1))return {status:400,body:{error:"Invalid request"}};
  if(detail){
    const id=url.searchParams.get("id");
    if(!validId(id))return {status:400,body:{error:"Invalid request"}};
    const record=await stmt(db,"SELECT "+columns+scope+" AND h.id=?",[p.userId,id]).first();
    return record?{status:200,body:{hearing:record}}:{status:404,body:{error:"Hearing not found"}};
  }
  const raw=url.searchParams.get("page")??"1";
  if(!validPage(raw))return {status:400,body:{error:"Invalid request"}};
  const page=Number(raw);
  // One scoped statement per list read. No separately loaded count or internal metadata.
  const result=await stmt(db,"SELECT "+columns+scope+" ORDER BY pub.hearing_date DESC,h.id LIMIT ? OFFSET ?",[p.userId,LIMIT+1,(page-1)*LIMIT]).all();
  if(!Array.isArray(result?.results))throw Error("Client hearing records unavailable");
  return {status:200,body:{page,has_more:result.results.length>LIMIT,hearings:result.results.slice(0,LIMIT)}};
}
