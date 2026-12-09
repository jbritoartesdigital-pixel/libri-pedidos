const headers={'cache-control':'private, no-store, max-age=0','x-robots-tag':'noindex, nofollow','referrer-policy':'no-referrer'};
const hash=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),x=>x.toString(16).padStart(2,'0')).join('');
const tokenPattern=/^[a-f0-9]{64}$/;
export async function calendarFeedStatus(db){const row=await db.prepare('SELECT created_at FROM v3_calendar_feed WHERE id=1').first();return {active:!!row,createdAt:row?.created_at||null};}
export async function rotateCalendarFeed(db){
 const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
 await db.prepare("INSERT INTO v3_calendar_feed(id,token_hash,created_at) VALUES(1,?,datetime('now')) ON CONFLICT(id) DO UPDATE SET token_hash=excluded.token_hash,created_at=excluded.created_at").bind(await hash(token)).run();
 return {active:true,token};
}
export async function revokeCalendarFeed(db){await db.prepare('DELETE FROM v3_calendar_feed WHERE id=1').run();return {active:false};}
const validDay=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const nextDay=s=>new Date(Date.parse(s+'T00:00:00Z')+86400000).toISOString().slice(0,10);
const compact=s=>s.replace(/-/g,'');
const labels={convite:'Convite',identidade_visual:'Atelie',retrospectiva:'Retrospectiva'};
export function buildCalendarFeed(rows,now=new Date()){
 const stamp=now.toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z');
 const out=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Libri//Agenda privada//PT-BR','CALSCALE:GREGORIAN','X-WR-CALNAME:Libri Pedidos','METHOD:PUBLISH'],seen=new Set();
 for(const row of rows){
  if(!/^LIBRI-\d{1,12}$/.test(row.code||'')||!validDay(row.day)||!['party','delivery'].includes(row.kind))continue;
  const family=row.family||'legacy';if(family!=='legacy'&&!Object.hasOwn(labels,family))continue;
  const uid=row.code+'-'+row.kind+'-'+family+'@libriconvites.com.br';if(seen.has(uid))continue;seen.add(uid);
  const summary=(row.kind==='party'?'Festa':'Entrega'+(labels[family]?' '+labels[family]:''))+' '+row.code;
  out.push('BEGIN:VEVENT','UID:'+uid,'DTSTAMP:'+stamp,'DTSTART;VALUE=DATE:'+compact(row.day),'DTEND;VALUE=DATE:'+compact(nextDay(row.day)),'SUMMARY:'+summary,'CLASS:PRIVATE','END:VEVENT');
 }
 return out.concat('END:VCALENDAR','').join('\r\n');
}
export async function serveCalendarFeed(request,db,url){
 const m=url.pathname.match(/^\/api\/v3\/calendar\/([a-f0-9]{64})\.ics$/);
 if(!m||!tokenPattern.test(m[1])||!['GET','HEAD'].includes(request.method))return new Response(null,{status:404,headers});
 const row=await db.prepare('SELECT 1 FROM v3_calendar_feed WHERE id=1 AND token_hash=?').bind(await hash(m[1])).first();if(!row)return new Response(null,{status:404,headers});
 // Only paid, active orders; no names, addresses, contact details, public tokens or files.
 const rows=(await db.prepare("WITH eligible AS (SELECT o.* FROM v2_orders o WHERE o.archived_at IS NULL AND o.status NOT IN ('cancelled','configuring','awaiting_payment','awaiting_urgency_decision','urgency_approved') AND o.briefing_status!='locked' AND EXISTS(SELECT 1 FROM v2_payments p WHERE p.order_id=o.id AND p.status='approved' AND p.payment_type!='refund') AND NOT EXISTS(SELECT 1 FROM v2_payments p WHERE p.order_id=o.id AND (p.status IN ('pending','refunded') OR (p.payment_type='refund' AND p.status='approved'))) AND NOT EXISTS(SELECT 1 FROM v3_paid_cancellations x WHERE x.order_id=o.id)) SELECT order_code AS code,event_date AS day,'party' AS kind,NULL AS family FROM eligible WHERE date(event_date)>=date('now','-30 days') UNION ALL SELECT o.order_code,COALESCE(s.delivery_end,o.delivery_end),'delivery',s.family FROM eligible o JOIN v3_order_services s ON s.order_id=o.id WHERE s.production_status NOT IN ('delivered','cancelled') AND date(COALESCE(s.delivery_end,o.delivery_end))>=date('now','-30 days') UNION ALL SELECT o.order_code,o.delivery_end,'delivery',NULL FROM eligible o WHERE o.status!='finalized' AND NOT EXISTS(SELECT 1 FROM v3_order_checkout_snapshots snap WHERE snap.order_id=o.id) AND date(o.delivery_end)>=date('now','-30 days') ORDER BY day,code,kind,family LIMIT 2000").all()).results||[];
 return new Response(request.method==='HEAD'?null:buildCalendarFeed(rows),{headers:{...headers,'content-type':'text/calendar; charset=utf-8'}});
}
