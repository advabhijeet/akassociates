// Display only. SQLite CURRENT_TIMESTAMP and ISO Z timestamps are UTC.
// Civil hearing dates/times, API contracts and stored timestamps are not converted.
export function formatAuditIST(value){
  if(typeof value!=="string")return "—";
  const match=/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(\.\d{1,3})?(Z)?$/.exec(value);
  if(!match||(value.includes("T")&&!match[4]))return "—";
  const normalized=match[1]+"T"+match[2]+(match[3]??"")+"Z";
  const utc=new Date(normalized);
  if(!Number.isFinite(utc.getTime())||utc.toISOString().slice(0,19)!==normalized.slice(0,19))return "—";
  const local=new Date(utc.getTime()+330*60*1000);
  if(!Number.isFinite(local.getTime()))return "—";
  return local.toISOString().slice(0,19).replace("T"," ");
}
