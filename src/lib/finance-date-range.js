// The financial calendar follows Sao Paulo; persisted receipt timestamps are UTC.
// Keep display dates unchanged and compare instants, including SQLite UTC strings.
const offsetFormat=new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',timeZoneName:'longOffset',hour:'2-digit'});
export function financeUtcBoundary(day){
 // Internal report callers may supply explicit UTC instants instead of local days.
 if(typeof day==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(day)){
  const instant=Date.parse(day);
  if(Number.isFinite(instant))return new Date(instant).toISOString();
 }
 const nominal=Date.parse(day+'T00:00:00Z');
 if(!Number.isFinite(nominal))throw new Error('Limite de período financeiro inválido.');
 let instant=nominal;
 for(let i=0;i<3;i++){
  const zone=offsetFormat.formatToParts(new Date(instant)).find(p=>p.type==='timeZoneName')?.value;
  const m=zone?.match(/^GMT([+-])(\d{2}):(\d{2})$/);
  if(!m)throw new Error('Fuso financeiro indisponível.');
  const offset=(m[1]==='-'?-1:1)*(Number(m[2])*60+Number(m[3]))*60000;
  const next=nominal-offset;
  if(next===instant)break;
  instant=next;
 }
 return new Date(instant).toISOString();
}
export function financeTimestampInRange(value,range){
 if(!value)return false;
 const s=String(value).trim().replace(' ','T');
 const utc=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(s)?s+'Z':s;
 const time=Date.parse(utc);
 return Number.isFinite(time)&&time>=Date.parse(financeUtcBoundary(range.start))&&time<Date.parse(financeUtcBoundary(range.endExclusive));
}
