// Isolated, opt-in Google Drive bridge. No production Worker binding or writes.
import { getV2MarketingReport } from '../src/lib/v2-finance.js';
import { v2IntSetting } from '../src/lib/v2-catalog.js';
import { createHmac } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { buildMarketingLayer,parseMarketingEvidence } from './libri-marketing-layer.mjs';

const MARKER='libri-intelligence-v1';
const MAX_ORDERS=500;
const MAX_READS=200000;
const DAY=86400000;
const THEME_ALLOWLIST=new Set(['safari','rei leão','jardim encantado','jardim','fada','cinderela','branca de neve','espaço','pool party','fórmula 1','f1','dos rosa','carreta da alegria','botânico','fazendinha','princesas','sereia','dinossauro','futebol','borboletas','circo','floral','astronauta','casamento','batizado']);
const cleanCode=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(v)?v:null;
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:null;
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})?)?$/.test(v)?v:null;
const integer=v=>Number.isSafeInteger(v)?v:null;
const elapsedHours=(start,end)=>{const timestamp=v=>typeof v==='string'?Date.parse(v.includes('T')?v:(v.replace(' ','T')+'Z')):NaN;const a=timestamp(start),b=timestamp(end);return Number.isFinite(a)&&Number.isFinite(b)&&b>=a?Math.round((b-a)/360000)/10:null;};
const todaySP=(now)=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const shift=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*DAY).toISOString().slice(0,10);
// Map free-text inputs to fixed public categories only; never return the input.
const norm=v=>typeof v==='string'?v.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim():'';
const themeAliases=new Map([...THEME_ALLOWLIST].map(t=>[norm(t),t]));
for(const [alias,t] of Object.entries({'fadas':'fada','f1':'fórmula 1','formula 1':'fórmula 1','rei leao':'rei leão','piscina':'pool party','carreta furacao':'carreta da alegria','jardim das fadas':'jardim encantado','pequeno principe':'pequeno príncipe','mickey':'mickey','minnie':'minnie','stitch':'stitch','frozen':'frozen','homem aranha':'homem-aranha','patrulha canina':'patrulha canina','carros':'carros','unicornios':'unicórnio','unicornio':'unicórnio','dinossauros':'dinossauro','princesa':'princesas','fazenda':'fazendinha','bailarina':'bailarina','borboleta':'borboletas','videogame':'videogame','video game':'videogame','snoopy':'snoopy','chapeuzinho vermelho':'chapeuzinho vermelho'}))themeAliases.set(alias,t);
// Operational evidence, not the stale V2 parent briefing flag. Never mutate orders.
export function serviceBriefingState(service){
 if(service.production_status==='cancelled'||service.production_status==='delivered'||service.delivered_at)return 'closed';
 if(service.briefing_status==='completed')return 'completed';
 if(['ready','in_production','waiting_customer','adjustments','approved'].includes(service.production_status))return 'advanced_production';
 if(service.production_status==='pending'&&['available','in_progress'].includes(service.briefing_status))return 'awaiting_briefing';
 if(service.production_status==='pending'&&service.briefing_status==='locked')return 'locked';
 return 'unknown';
}
export function operationalBriefingState(order,services=[]){
 if(order.cancellation||order.status==='cancelled')return 'closed';
 if(order.modular){
  if(!services.length)return 'unknown';
  const states=services.map(serviceBriefingState);
  if(states.includes('awaiting_briefing'))return 'awaiting_briefing';
  if(states.every(s=>s==='closed'))return 'closed';
  if(states.includes('unknown'))return 'unknown';
  if(states.includes('locked'))return 'locked';
  if(states.includes('advanced_production'))return 'advanced_production';
  return 'completed';
 }
 if(order.status==='finalized'||order.finalized_at)return 'closed';
 if(order.briefing_status==='completed')return 'completed';
 if(['ready_for_production','in_production','waiting_customer','adjustments','approved','balance_pending','ready_for_delivery'].includes(order.status))return 'advanced_production';
 if(order.status==='briefing_pending'&&['available','in_progress'].includes(order.briefing_status))return 'awaiting_briefing';
 if(order.briefing_status==='locked')return 'locked';
 return 'unknown';
}
export function summarizeBriefings(orders,services){
 const records=orders.map(o=>{
  const state=operationalBriefingState(o,services.filter(s=>s.order_id===o.id));
  const hasPayment=o.approved_receipts>0;
  const previousFlag=hasPayment&&o.briefing_status!=='completed'&&o.status!=='cancelled'&&!o.cancellation;
  return {order:o,state,hasPayment,previousFlag};
 });
 const pending=records.filter(x=>x.hasPayment&&x.state==='awaiting_briefing');
 return {
  paid_briefing_not_completed:pending.length,
  paid_briefing_pending_order_codes:pending.map(x=>cleanCode(x.order.order_code)).filter(Boolean),
  paid_briefing_closed_with_stale_status:records.filter(x=>x.previousFlag&&x.state==='closed').length,
  paid_briefing_needs_record_review:records.filter(x=>x.hasPayment&&['unknown','locked','advanced_production'].includes(x.state)).length,
  basis:'operational_v2_order_or_v3_active_service_not_raw_parent_status'
 };
}
export function classifyTheme(...values){
 const matches=new Set();
 let hasInput=false;
 for(const v of values){
  const t=norm(v);if(!t)continue;hasInput=true;
  const hits=[...themeAliases].filter(([alias])=>(' '+t+' ').includes(' '+alias+' '));
  for(const [alias,category] of hits){
   if(!hits.some(([other])=>other!==alias&&(' '+other+' ').includes(' '+alias+' ')))matches.add(category);
  }
 }
 return {theme:matches.size===1?[...matches][0]:null,theme_status:matches.size>1?'ambiguous':matches.size===1?'classified':hasInput?'unclassified':'missing'};
}
export function assertReadOnly(sql){
 const s=sql.trim().replace(/'(?:''|[^'])*'/g,"''");
 if(!/^(SELECT|WITH)\b/i.test(s)||/[;]|--|\/\*/.test(s)||/\b(INSERT|UPDATE|DELETE|REPLACE|CREATE|DROP|ALTER|ATTACH|DETACH|PRAGMA|VACUUM|REINDEX|ANALYZE|RETURNING)\b/i.test(s))throw Error('Consulta não autorizada');
}
async function jsonRequest(url,opts={},request=fetch){
 const response=await request(url,{...opts,redirect:'error',signal:AbortSignal.timeout(30000)});
 if(!response.ok)throw Error('Falha HTTP '+response.status);
 try{return await response.json();}catch{throw Error('Resposta inválida');}
}
export function readOnlyD1({account,database,token,request=fetch,maxReads=MAX_READS}){
 if(!/^[a-f0-9]{32}$/i.test(account||'')||!/^[a-f0-9-]{36}$/i.test(database||'')||!token)throw Error('Configuração D1 incompleta');
 let reads=0;
 const execute=async(sql,params)=>{
  assertReadOnly(sql);
  if(reads>=maxReads)throw Error('Limite de leitura atingido');
  const response=await jsonRequest('https://api.cloudflare.com/client/v4/accounts/'+account+'/d1/database/'+database+'/query',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({sql,params})},request);
  const result=response.result?.[0];
  if(response.success!==true||result?.success!==true||!Array.isArray(result.results)||!Number.isFinite(result.meta?.rows_read))throw Error('Consulta D1 não confirmada');
  reads+=result.meta.rows_read;
  if(reads>maxReads)throw Error('Limite de leitura atingido');
  return {results:result.results};
 };
 return {getRowsRead:()=>reads,prepare(sql){
  assertReadOnly(sql);
  const statement=params=>({all:()=>execute(sql,params),first:async()=>((await execute(sql,params)).results[0]??null)});
  return {...statement([]),bind:(...params)=>statement(params)};
 }};
}
const read=(db,sql,...params)=>db.prepare(sql).bind(...params).all().then(x=>x.results);
// Deliberately separate identity index: never add names to order or marketing rows.
export function buildPrivateCustomerIndex(rawOrders,exportedOrders){
 const byCode=new Map(rawOrders.map(o=>[o.order_code,o]));
 const customers=new Map();
 for(const order of exportedOrders){
  const raw=byCode.get(order.order_code);
  if(!raw||!order.customer_ref)continue;
  const ref=order.customer_ref;
  const name=typeof raw.private_customer==='string'?raw.private_customer.normalize('NFC').trim().replace(/\s+/gu,' '):'';
  // Dedicated customer name only; reject phone, email, document and instruction-like fields.
  const valid=name.length>=2&&name.length<=150&&/^[\p{L}\p{M}][\p{L}\p{M} .’'-]*$/u.test(name)&&!/\b(?:whatsapp|telefone|cpf|email|endereco|cliente sem nome|nao informado|não informado)\b/iu.test(name);
  const candidate=valid?name:null;
  if(!customers.has(ref))customers.set(ref,{customer_ref:ref,customer_name:candidate,instagram_handle:null,order_codes:[]});
  const row=customers.get(ref);
  if(row.customer_name!==candidate)row.customer_name=null;
  if(order.order_code&&!row.order_codes.includes(order.order_code))row.order_codes.push(order.order_code);
 }
 const rows=[...customers.values()];
 const key=v=>v?.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR').replace(/[^\p{L}]+/gu,' ').trim()||null;
 const counts=new Map();
 for(const r of rows){const k=key(r.customer_name);if(k)counts.set(k,(counts.get(k)||0)+1);}
 return {schema:'libri-private-customer-matching-v1',purpose:'internal_follower_matching_only',source:'v2_customers.name_current',instagram_source:'no_verified_customer_handle_field',notice:'Dados pessoais, uso interno restrito. Nome cadastrado da contratante, não do aniversariante. Coincidência de nome é hipótese, não identidade confirmada. Não autoriza contato, publicação ou segmentação de anúncios. Não compartilhar esta seção.',customers:rows.map(r=>({...r,name_status:r.customer_name?(counts.get(key(r.customer_name))>1?'homonym_review':'recorded_unverified_identity'):'missing_or_withheld',match_status:'not_matched'}))};
}
export async function buildSnapshot(db,{now=new Date(),salt,evidence=parseMarketingEvidence(null),privateFolderIds=new Set()}={}){
 if(typeof salt!=='string'||salt.length<32)throw Error('Chave de pseudonimização ausente');
 const today=todaySP(now),start=shift(today,-179),capacityEnd=shift(today,29),startTime=start+'T00:00:00-03:00';
 const refs=id=>createHmac('sha256',salt).update('customer:'+id).digest('hex').slice(0,24);
 const orders=await read(db,"SELECT o.id,o.order_code,o.customer_id,o.honoree_display_name AS private_honoree,(SELECT name FROM v2_customers WHERE id=o.customer_id) AS private_customer,o.source,o.event_type,o.event_subtype,o.event_date,o.created_at,o.status,o.briefing_status,o.delivery_start,o.delivery_end,o.finalized_at,o.archived_at,p.total_cents,CASE WHEN EXISTS(SELECT 1 FROM v3_order_checkout_snapshots x WHERE x.order_id=o.id) THEN 1 ELSE 0 END AS modular,(SELECT status FROM v3_paid_cancellations c WHERE c.order_id=o.id) AS cancellation, (SELECT COALESCE(SUM(CASE WHEN pay.payment_type='refund' THEN -pay.amount_cents ELSE pay.amount_cents END),0) FROM v2_payments pay WHERE pay.order_id=o.id AND pay.status='approved') AS original_paid_cents, (SELECT CASE WHEN json_valid(d.data_json) THEN json_extract(d.data_json,'$.theme_or_style') END FROM v3_order_briefing_drafts d WHERE d.order_id=o.id AND d.module='shared') AS shared_theme,CASE WHEN json_valid(b.data_json) THEN json_extract(b.data_json,'$.theme_or_style') END AS legacy_theme,(SELECT CASE WHEN json_valid(d.data_json) THEN json_extract(d.data_json,'$.theme_or_style') END FROM v3_order_briefing_drafts d WHERE d.order_id=o.id AND d.module='convite') AS invite_theme,(SELECT CASE WHEN json_valid(d.data_json) THEN json_extract(d.data_json,'$.age') END FROM v3_order_briefing_drafts d WHERE d.order_id=o.id AND d.module='shared') AS shared_age,(SELECT CASE WHEN json_valid(d.data_json) THEN json_extract(d.data_json,'$.age') END FROM v3_order_briefing_drafts d WHERE d.order_id=o.id AND d.module='convite') AS invite_age,CASE WHEN json_valid(b.data_json) THEN json_extract(b.data_json,'$.age') END AS legacy_age,(SELECT CASE WHEN json_valid(d.data_json) THEN json_extract(d.data_json,'$.event_time') END FROM v3_order_briefing_drafts d WHERE d.order_id=o.id AND d.module='shared') AS shared_time,(SELECT CASE WHEN json_valid(d.data_json) THEN json_extract(d.data_json,'$.event_time') END FROM v3_order_briefing_drafts d WHERE d.order_id=o.id AND d.module='convite') AS invite_time,CASE WHEN json_valid(b.data_json) THEN json_extract(b.data_json,'$.event_time') END AS legacy_time,CASE WHEN json_valid(b.data_json) THEN json_extract(b.data_json,'$._legacy_v1.format') END AS legacy_format,(SELECT COUNT(*) FROM v2_payments pay WHERE pay.order_id=o.id AND pay.payment_type!='refund' AND pay.status='approved') AS approved_receipts,(SELECT COUNT(*) FROM v2_payments pay WHERE pay.order_id=o.id AND pay.payment_type!='refund' AND pay.status='refunded' AND pay.paid_at IS NOT NULL AND EXISTS(SELECT 1 FROM v3_cancellation_charges cc WHERE cc.order_id=pay.order_id AND cc.charge_key='original:'||pay.id AND cc.status='refunded' AND cc.refund_confirmed_at IS NOT NULL)) AS confirmed_refunded_receipts,(SELECT MIN(pay.paid_at) FROM v2_payments pay WHERE pay.order_id=o.id AND pay.payment_type!='refund' AND pay.paid_at IS NOT NULL AND (pay.status='approved' OR (pay.status='refunded' AND EXISTS(SELECT 1 FROM v3_cancellation_charges cc WHERE cc.order_id=pay.order_id AND cc.charge_key='original:'||pay.id AND cc.status='refunded' AND cc.refund_confirmed_at IS NOT NULL)))) AS first_confirmed_original_payment_at,(SELECT a.approved_at FROM v2_previews pv LEFT JOIN v2_preview_approvals a ON a.preview_id=pv.id AND a.order_id=o.id WHERE pv.order_id=o.id ORDER BY pv.version_number DESC,pv.id DESC LIMIT 1) AS legacy_latest_preview_approved_at FROM v2_orders o LEFT JOIN v2_order_pricing p ON p.order_id=o.id LEFT JOIN v2_briefings b ON b.order_id=o.id WHERE o.archived_at IS NULL AND (o.created_at>=? OR o.event_date>=?) ORDER BY o.id LIMIT ?",start,start,MAX_ORDERS+1);
 if(orders.length>MAX_ORDERS)throw Error('Janela excede limite de pedidos; não publicar amostra parcial');
 const selected=orders.map(o=>o.id);
 let services=[],items=[];
 if(selected.length){
  // Query in chunks, never interpolate identifiers or personal data into SQL.
  for(let i=0;i<selected.length;i+=50){
   const ids=selected.slice(i,i+50),q=ids.map(()=>'?').join(',');
   services.push(...await read(db,"SELECT s.order_id,s.family,s.product_code,s.variant_code,s.briefing_status,s.production_status,s.delivery_start,s.delivery_end,s.delivered_at,(SELECT MIN(e.created_at) FROM v3_service_production_events e WHERE e.service_id=s.id AND e.action='started' AND e.actor='admin') AS production_started_at,(SELECT p.approved_at FROM v3_service_previews p WHERE p.service_id=s.id ORDER BY p.version DESC LIMIT 1) AS last_preview_approved_at FROM v3_order_services s WHERE s.order_id IN ("+q+") ORDER BY s.order_id,s.id",...ids));
   items.push(...await read(db,"SELECT order_id,item_type,item_code,quantity,CASE WHEN json_valid(configuration_json) THEN json_extract(configuration_json,'$.productCode') END AS product_code,CASE WHEN json_valid(configuration_json) THEN json_extract(configuration_json,'$.libriProductVersion') END AS product_version,CASE WHEN json_valid(configuration_json) THEN json_extract(configuration_json,'$.variantCode') END AS variant_code,CASE WHEN json_valid(configuration_json) THEN json_extract(configuration_json,'$.format') END AS format,CASE WHEN json_valid(configuration_json) THEN json_extract(configuration_json,'$.sceneCount') END AS scene_count,CASE WHEN json_valid(configuration_json) THEN json_extract(configuration_json,'$.serviceFamily') END AS service_family FROM v2_order_items WHERE order_id IN ("+q+") AND item_type IN ('product','addon') ORDER BY order_id,id",...ids));
  }
 }
 const [capacity,allocations,holds,setting]=await Promise.all([
  read(db,"SELECT day,blocked,sellable_capacity_units FROM v2_agenda_days WHERE day>=? AND day<=? ORDER BY day",today,capacityEnd),
  read(db,"SELECT day,SUM(points_units) AS units FROM v2_agenda_allocations WHERE day>=? AND day<=? GROUP BY day",today,capacityEnd),
  read(db,"SELECT a.day,SUM(a.points_units) AS units FROM v2_checkout_hold_allocations a JOIN v2_checkout_holds h ON h.id=a.hold_id WHERE a.day>=? AND a.day<=? AND h.status='active' AND h.expires_at>? GROUP BY a.day",today,capacityEnd,now.toISOString()),
  db.prepare("SELECT value FROM v2_settings WHERE key='default_sellable_points_per_day_units'").first()
 ]);
 const defaultCapacity=v2IntSetting({default_sellable_points_per_day_units:setting?.value},'default_sellable_points_per_day_units',400);
 const agenda=Array.from({length:30},(_,i)=>{
  const d=shift(today,i),x=capacity.find(y=>y.day===d);
  const limit=integer(x?x.sellable_capacity_units:defaultCapacity),used=integer(allocations.find(y=>y.day===d)?.units??0),held=integer(holds.find(y=>y.day===d)?.units??0);
  return {day:d,capacity_source:x?'explicit_day':setting?'configured_default':'system_default',blocked:x?.blocked===1,capacity_units:limit,allocated_units:used,held_units:held,free_units:x?.blocked===1?0:limit===null||used===null||held===null?null:Math.max(0,limit-used-held)};
 });
 // Reconcile the official creation-date cohort without exporting archived records.
 const reconciliation=async from=>{
  const bounds=[from+'T00:00:00-03:00',shift(today,1)+'T00:00:00-03:00'];
  const rows=await db.prepare("SELECT COUNT(*) AS total,COALESCE(SUM(CASE WHEN archived_at IS NOT NULL THEN 1 ELSE 0 END),0) AS archived,COALESCE(SUM(CASE WHEN archived_at IS NULL AND (created_at>=? OR event_date>=?) THEN 1 ELSE 0 END),0) AS in_snapshot_window FROM v2_orders WHERE julianday(created_at)>=julianday(?) AND julianday(created_at)<julianday(?)").bind(start,start,...bounds).first();
  return {from,to:today,created_total:integer(rows?.total),archived_excluded:integer(rows?.archived),in_snapshot_window:integer(rows?.in_snapshot_window)};
 };
 const [monthCoverage,last30Coverage]=await Promise.all([reconciliation(today.slice(0,7)+'-01'),reconciliation(shift(today,-29))]);
 // Current configured standard costs only; never treat them as actual historical costs.
 const [costSetting,catalog]=await Promise.all([
  db.prepare("SELECT value FROM v2_settings WHERE key='production_costs_json'").first(),
  read(db,"SELECT code FROM v2_products ORDER BY code")
 ]);
 let costMap={};
 try{const parsed=JSON.parse(costSetting?.value||'{}');if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))costMap=parsed;}catch{}
 const configuredCosts=catalog.map(row=>{
  const code=cleanCode(row.code),value=code&&Object.hasOwn(costMap,code)?costMap[code]:null;
  const amount=typeof value==='number'||(typeof value==='string'&&/^\d+$/.test(value))?Number(value):null;
  return {product:code,configured_unit_cost_cents:Number.isSafeInteger(amount)&&amount>=0?amount:null};
 }).filter(row=>row.product!==null);

 const funnel=await read(db,"SELECT stage,CASE WHEN EXISTS(SELECT 1 FROM v2_payments p WHERE p.order_id=j.order_id AND p.payment_type!='refund' AND (p.status='approved' OR (p.status='refunded' AND p.paid_at IS NOT NULL))) THEN 'paid' WHEN o.status='cancelled' OR (j.had_order=1 AND j.order_id IS NULL) THEN 'cancelled' WHEN j.order_id IS NOT NULL THEN 'order_pending' WHEN j.last_seen_at<=? THEN 'inactive' ELSE 'active' END AS outcome,COUNT(*) AS n FROM v3_store_journeys j LEFT JOIN v2_orders o ON o.id=j.order_id WHERE j.started_at>=? GROUP BY stage,outcome",new Date(now.getTime()-DAY).toISOString(),new Date(now.getTime()-30*DAY).toISOString());
 const recoveryCounts=await read(db,"SELECT COUNT(*) AS n FROM v3_store_recovery_contacts r WHERE r.active=1 AND r.contacted_at IS NULL AND r.last_seen_at<=? AND r.last_seen_at>=? AND NOT EXISTS (SELECT 1 FROM v2_customers c JOIN v2_orders o ON o.customer_id=c.id WHERE (c.whatsapp=r.whatsapp OR c.whatsapp='55'||r.whatsapp OR '55'||c.whatsapp=r.whatsapp) AND julianday(o.created_at)>=julianday(r.consented_at))",new Date(now.getTime()-DAY).toISOString(),new Date(now.getTime()-30*DAY).toISOString());
 // Use the official commercial report (no customer rows are exported).
 const month=await getV2MarketingReport(db,{preset:'custom',start:today.slice(0,7)+'-01',end:today});
 const last30=await getV2MarketingReport(db,{preset:'custom',start:shift(today,-29),end:today});
 const snapshot={
  schema:MARKER,environment:'production',generated_at:now.toISOString(),timezone:'America/Sao_Paulo',
  coverage:{orders_start:start,event_date_from:start,orders_max:MAX_ORDERS,capacity_start:today,capacity_end:capacityEnd,funnel_days:30},
  limitations:['Pedidos e marketing pseudonimizados. A seção private_customer_matching contém nomes cadastrados, exclusivamente para conciliação interna com seguidores; não compartilhar, publicar ou contatar clientes.','Consentimento específico de divulgação não validado: nenhum pedido elegível.','Campo theme original mantém classificação controlada; marketing.theme_exact usa apenas rótulos curtos dos campos dedicados, com bloqueio de nomes conhecidos e padrões de dados pessoais. Não exporta briefing livre; casos conflitantes ou inválidos ficam nulos. Uso interno somente.','Aprovação V2/V3 não é autorização de divulgação. Nomes de aniversariantes, fotos, telefones, emails, documentos, endereços, links e briefing integral omitidos. Nomes de contratantes somente na seção privada autorizada.','Tempo de produção V3 mede intervalo corrido entre início registrado e entrega, não horas trabalhadas. Custos configurados são estimativas atuais, não custos reais ou históricos.','Origem de venda por canal/campanha não registrada no funil consultado.','Status financeiro por pedido inclui apenas pagamentos originais; complementos e devoluções V3 constam no relatório oficial.','Agenda segue a capacidade padrão do sistema e as alocações/reservas vigentes; não é promessa de entrega e deve ser conferida no Admin.','Jornadas anônimas não são orçamentos identificados nem autorização de contato.','Consulta por períodos financeiros apenas mês corrente e últimos 30 dias neste piloto.','Para pendências de briefing, usar paid_awaiting_briefing e reconciliation.paid_briefing_pending_order_codes; briefing_status é histórico bruto, não fila operacional. V3 usa serviços ativos, não o status do pedido-pai. Fechados, bloqueados e desconhecidos não são pendências confirmadas.','Instantâneo não transacional; conferir Admin antes de agir.'],
  orders:orders.map(o=>{
   const total=integer(o.total_cents),paid=integer(o.original_paid_cents);
   const orderServices=services.filter(s=>s.order_id===o.id),operationalState=operationalBriefingState(o,orderServices);
   return {order_code:cleanCode(o.order_code),customer_ref:refs(o.customer_id),version:o.modular?'V3':'V2',event_type:cleanCode(o.event_type),event_date:day(o.event_date),created_at:date(o.created_at),...classifyTheme(o.shared_theme,o.legacy_theme),order_status:cleanCode(o.status),briefing_status:cleanCode(o.briefing_status),operational_briefing_status:operationalState,paid_awaiting_briefing:o.approved_receipts>0&&operationalState==='awaiting_briefing',delivery_start:day(o.delivery_start),delivery_end:day(o.delivery_end),legacy_finalized_at:o.modular?null:date(o.finalized_at),legacy_latest_preview_approved_at:o.modular?null:date(o.legacy_latest_preview_approved_at),first_confirmed_original_payment_at:date(o.first_confirmed_original_payment_at),original_total_cents:total,original_approved_balance_cents:paid,original_payment_evidence: o.approved_receipts>0?'approved_receipt_recorded':o.confirmed_refunded_receipts>0?'historical_refund_confirmed':'no_confirmed_original_receipt',original_payment_status:o.cancellation||o.status==='cancelled'?'review_or_cancelled':total===null||paid===null?'unknown':total>0&&paid>=total?'fully_paid':paid>0?'partially_paid':'no_approved_payment',portfolio_eligibility:false,portfolio_permission:'unverified',services:orderServices.map(s=>({family:cleanCode(s.family),product:cleanCode(s.product_code),variant:cleanCode(s.variant_code),briefing_status:cleanCode(s.briefing_status),operational_briefing_status:serviceBriefingState(s),production_status:cleanCode(s.production_status),delivery_start:day(s.delivery_start),delivery_end:day(s.delivery_end),last_preview_approved_at:date(s.last_preview_approved_at),production_started_at:date(s.production_started_at),delivered_at:date(s.delivered_at),elapsed_production_to_delivery_hours:elapsedHours(s.production_started_at,s.delivered_at)})),catalog_items:items.filter(s=>s.order_id===o.id).map(s=>({type:cleanCode(s.item_type),code:cleanCode(s.item_code),quantity:integer(s.quantity),commercial_category:s.item_type==='product'&&s.product_code==='interactive_gif'?(s.product_version==='animated_reminder_v1'?'animated_reminder_product':'historical_gif'):s.item_type==='addon'&&s.item_code==='reminder_animated'?'animated_reminder_addon':cleanCode(s.product_code||s.item_code)}))};
  }),
  capacity:agenda,
  reconciliation:{current_month:monthCoverage,last_30_days:last30Coverage,finalized_without_confirmed_receipt:orders.filter(o=>o.status==='finalized'&&o.approved_receipts===0&&o.confirmed_refunded_receipts===0).length,...summarizeBriefings(orders,services),notice:'Indicadores de revisão de registros, não prova de inadimplência ou atraso. Dados arquivados são contados apenas de forma agregada. Verificar Admin e registros externos.'},
  funnel:funnel.map(x=>({stage:cleanCode(x.stage),outcome:cleanCode(x.outcome),count:integer(x.n)})),
  checkout_recovery:{eligible_opt_in_contacts:integer(recoveryCounts[0]?.n??0),basis:'voluntary_whatsapp_consent_24h_inactive_no_order_created',contact_details:'admin_only_not_exported'},
  configured_product_costs:{basis:'current_admin_standard_estimates_not_actual_costs',products:configuredCosts},
  funnel_coverage:{basis:'recorded_journeys_by_start_date_last_30_days',journeys:funnel.reduce((sum,x)=>sum+Number(x.n||0),0),channel_attribution:'not_available'},
  finance:{current_month:month.text,last_30_days:last30.text}
 };
 snapshot.reform03={effective_public_date:null,notice:'Registrar data efetiva após autorização e publicação; comparar janelas equivalentes de 30 dias sem inferir causalidade.',paid_original_orders:orders.filter(o=>o.approved_receipts>0&&!o.cancellation&&o.status!=='cancelled').length,child_public_and_manual:orders.filter(o=>o.event_type==='birthday'&&!/adulto/i.test(o.event_subtype||'')).map(o=>({order_code:cleanCode(o.order_code),source:o.source==='store'?'store':o.source==='manual_whatsapp'?'manual':'other',paid:o.approved_receipts>0&&!o.cancellation&&o.status!=='cancelled',first_paid_at:date(o.first_confirmed_original_payment_at)}))};
 snapshot.marketing=buildMarketingLayer({orders:snapshot.orders,rawOrders:orders,rawItems:items,capacity:agenda,finance:snapshot.finance,today,classifyTheme,evidence,privateFolderIds});
 snapshot.private_customer_matching=buildPrivateCustomerIndex(orders,snapshot.orders);
 return snapshot;
}
export function assertPrivateFile(file){
 if(file.trashed!==false||file.shared!==false||file.driveId||file.mimeType!=='text/plain'||file.appProperties?.libriIntelligence!==MARKER||file.ownedByMe!==true||!Array.isArray(file.permissions)||file.permissions.length!==1||file.permissions[0].type!=='user'||file.permissions[0].role!=='owner')throw Error('Arquivo não é privado e exclusivo desta integração');
}
const FIELDS='id,name,mimeType,trashed,shared,ownedByMe,driveId,appProperties,permissions(type,role)';
async function driveBridge(env,mode,snapshot,request=fetch){
 const oauth=await jsonRequest('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:env.LIBRI_GOOGLE_CLIENT_ID,client_secret:env.LIBRI_GOOGLE_CLIENT_SECRET,refresh_token:env.LIBRI_GOOGLE_REFRESH_TOKEN,grant_type:'refresh_token'})},request);
 if(!oauth.access_token)throw Error('Token Google não confirmado');
 if(typeof oauth.scope==='string'&&oauth.scope.trim()!=='https://www.googleapis.com/auth/drive.file')throw Error('Escopo OAuth não exclusivo');
 const auth={Authorization:'Bearer '+oauth.access_token};
 const base='https://www.googleapis.com/drive/v3/files';
 const fields=encodeURIComponent(FIELDS);
 const query=new URLSearchParams({q:"trashed = false and appProperties has { key='libriIntelligence' and value='"+MARKER+"' }",spaces:'drive',fields:'nextPageToken,files('+FIELDS+')',pageSize:'10'});
 const listing=await jsonRequest(base+'?'+query,{headers:auth},request);
 if(listing.nextPageToken||!Array.isArray(listing.files)||listing.files.length>1)throw Error('Destino ambíguo');
 let file=listing.files[0];
 if(mode==='initialize'&&file)throw Error('Destino já inicializado; não sobrescrever');
 if(mode==='initialize'&&!file){
  const metadata={name:'LIBRI_INTELLIGENCE_SNAPSHOT.txt',mimeType:'text/plain',appProperties:{libriIntelligence:MARKER}};
  file=await jsonRequest(base+'?fields='+fields,{method:'POST',headers:{...auth,'Content-Type':'application/json'},body:JSON.stringify(metadata)},request);
 }
 if(mode==='preflight'&&!file){console.log('Google OAuth: autenticado; arquivo privado ainda não inicializado.');return;}
 if(!file?.id)throw Error('Inicialize o arquivo privado primeiro');
 const verify=()=>jsonRequest(base+'/'+encodeURIComponent(file.id)+'?fields='+fields,{headers:auth},request);
 assertPrivateFile(await verify());
 if(mode==='preflight'||mode==='validate'||mode==='read_evidence'){
  console.log('Google OAuth e arquivo privado: verificados.');
  const id=env.LIBRI_MARKETING_EVIDENCE_FILE_ID;
  if(!id||mode==='preflight')return {evidence:parseMarketingEvidence(null),privateFolderIds:new Set()};
  if(!/^[A-Za-z0-9_-]{1,80}$/.test(id)||id===file.id)throw Error('Fonte de marketing inválida');
  const meta=await jsonRequest(base+'/'+encodeURIComponent(id)+'?fields='+fields,{headers:auth},request);
  const ownerOnly=x=>x.trashed===false&&x.shared===false&&!x.driveId&&x.ownedByMe===true&&Array.isArray(x.permissions)&&x.permissions.length===1&&x.permissions[0].type==='user'&&x.permissions[0].role==='owner';
  if(!ownerOnly(meta)||meta.mimeType!=='text/plain'||meta.appProperties?.libriMarketingEvidence!=='libri-marketing-evidence-v1')throw Error('Fonte de marketing não privada ou não autorizada');
  const response=await request(base+'/'+encodeURIComponent(id)+'?alt=media',{headers:auth,redirect:'error',signal:AbortSignal.timeout(30000)});
  if(!response.ok)throw Error('Falha na leitura da fonte de marketing');
  const body=await response.text();if(body.length>1000000)throw Error('Fonte de marketing excede limite');
  const evidence=parseMarketingEvidence(JSON.parse(body)),privateFolderIds=new Set();
  // Folder access remains restricted to drive.file; never broaden OAuth or share a folder.
  for(const folderId of [...new Set([...evidence.rows.values()].map(x=>x.folder_candidate).filter(Boolean))].slice(0,100)){
   try{const folder=await jsonRequest(base+'/'+encodeURIComponent(folderId)+'?fields='+fields,{headers:auth},request);if(ownerOnly(folder)&&folder.mimeType==='application/vnd.google-apps.folder')privateFolderIds.add(folderId);}catch{/* unavailable, never export an unverified reference */}
  }
  return {evidence,privateFolderIds};
 }
 const response=await request('https://www.googleapis.com/upload/drive/v3/files/'+encodeURIComponent(file.id)+'?uploadType=media',{method:'PATCH',headers:{...auth,'Content-Type':'text/plain; charset=UTF-8'},body:JSON.stringify(snapshot,null,2),redirect:'error',signal:AbortSignal.timeout(30000)});
 if(!response.ok)throw Error('Falha ao atualizar arquivo privado');
 assertPrivateFile(await verify());
 // Read back exact bytes; never print file content or credential.
 const readback=await request(base+'/'+encodeURIComponent(file.id)+'?alt=media',{headers:auth,redirect:'error',signal:AbortSignal.timeout(30000)});
 if(!readback.ok||await readback.text()!==JSON.stringify(snapshot,null,2))throw Error('Leitura de confirmação falhou');
}
export async function main(env=process.env,{request=fetch}={}){
 const mode=env.LIBRI_INTELLIGENCE_MODE||'disabled';
 if(mode==='disabled')return;
 if(!['preflight','initialize','validate','live'].includes(mode))throw Error('Modo inválido');
 for(const key of ['LIBRI_GOOGLE_CLIENT_ID','LIBRI_GOOGLE_CLIENT_SECRET','LIBRI_GOOGLE_REFRESH_TOKEN'])if(!env[key])throw Error('Configuração Google incompleta');
 let snapshot;
 if(mode==='preflight'){
  const db=readOnlyD1({account:env.LIBRI_CF_ACCOUNT_ID,database:env.LIBRI_CF_DATABASE_ID,token:env.LIBRI_CF_D1_READ_TOKEN,request});
  const probe=await db.prepare('SELECT 1 AS ok').first();
  if(probe?.ok!==1)throw Error('Consulta de autenticação D1 falhou');
  console.log('D1: consulta de autenticação sem dados pessoais aprovada.');
  await driveBridge(env,mode,null,request);
  return;
 }
 if(mode==='validate'){
  // Manual dry-run: require the existing private destination, then build in memory.
  // No Drive write, artifact upload, data values or record counts in public logs.
  const marketingSources=await driveBridge(env,mode,null,request);
  console.log('Homologação: verificando consultas completas sem exportação.');
  const db=readOnlyD1({account:env.LIBRI_CF_ACCOUNT_ID,database:env.LIBRI_CF_DATABASE_ID,token:env.LIBRI_CF_D1_READ_TOKEN,request});
  const candidate=await buildSnapshot(db,{salt:env.LIBRI_CUSTOMER_PSEUDONYM_KEY,...marketingSources});
  if(candidate.environment!=='production'||!Array.isArray(candidate.orders)||!candidate.finance?.current_month||!candidate.finance?.last_30_days||candidate.orders.some(o=>o.portfolio_eligibility!==false||o.portfolio_permission!=='unverified')||candidate.marketing?.orders.length!==candidate.orders.length||candidate.marketing.orders.some(o=>o.authorization.publication_eligible!==false)||candidate.private_customer_matching?.schema!=='libri-private-customer-matching-v1'||!Array.isArray(candidate.private_customer_matching.customers))throw Error('Validação do instantâneo falhou');
  console.log('Homologação: consultas e estrutura aprovadas; nenhuma exportação ou gravação no Drive. Linhas lidas no D1: '+db.getRowsRead());
  return;
 }
 if(mode==='initialize'){
  // No D1 access. Never overwrite a production snapshot in initialize mode:
  // initialization is allowed only with a new OAuth app/destination.
  snapshot={schema:MARKER,environment:'test',generated_at:new Date().toISOString(),orders:[],finance:null,notice:'DADOS FICTÍCIOS. Nenhum dado de produção.'};
 }else{
  if(env.LIBRI_INTELLIGENCE_ENABLED!=='true')throw Error('Produção desativada');
  const db=readOnlyD1({account:env.LIBRI_CF_ACCOUNT_ID,database:env.LIBRI_CF_DATABASE_ID,token:env.LIBRI_CF_D1_READ_TOKEN,request});
  const marketingSources=await driveBridge(env,'read_evidence',null,request);
  snapshot=await buildSnapshot(db,{salt:env.LIBRI_CUSTOMER_PSEUDONYM_KEY,...marketingSources});
 }
 await driveBridge(env,mode,snapshot,request);
 console.log('Libri Intelligence: atualização e leitura de confirmação concluídas.');
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 main().catch(()=>{console.error('Libri Intelligence: falha segura; consulte configuração e permissões. Nenhum detalhe privado registrado.');process.exitCode=1;});
}
