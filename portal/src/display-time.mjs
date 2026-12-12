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

// Civil hearing dates/times are already IST. Format for presentation only,
// never shift the date or change stored values, form fields or API contracts.
const months=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const weekdays=["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"];
export function formatCivilDate(value,{weekday=false}={}){
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return "—";
  const d=new Date(value+"T00:00:00Z");
  if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==value)return "—";
  return (weekday?weekdays[d.getUTCDay()]+", ":"")+d.getUTCDate()+" "+months[d.getUTCMonth()]+" "+d.getUTCFullYear();
}
export function formatCivilTime(value){
  if(typeof value!=="string"||!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))return "—";
  const h=Number(value.slice(0,2));
  return (h%12||12)+":"+value.slice(3)+" "+(h<12?"AM":"PM")+" IST";
}
