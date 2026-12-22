// Authenticated admin-only registration of a service negotiated outside checkout.
// The original order pricing, payments, and customer acceptance remain immutable.
import {contextV3Briefing} from './v3-modular-briefing.js';
import {quoteV3Cart} from './v3-cart-quote.js';
import {withV2PaymentLock} from './v2-payment-lock.js';
import {partitionV3Allocations,reconcileManualV3Allocations} from './v3-service-agenda.js';
import {planV2AllocationForWindow,validateV3ManualDeliveryWindow} from './v2-agenda.js';
import {loadV2Settings,v2IntSetting} from './v2-catalog.js';
import {externalV3RetroMedia} from './v3-retro-external-media.js';

const fail=(message,status=422)=>{throw Object.assign(new Error(message),{status});};
const day=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const validDate=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T12:00:00Z'))&&new Date(x+'T12:00:00Z').toISOString().slice(0,10)===x;
const timestamp=x=>x+'T12:00:00.000Z';
const after=(iso,days)=>new Date(Date.parse(iso)+days*86400000).toISOString();
const familyFor=code=>code.startsWith('retrospectiva_')?'retrospectiva':code.startsWith('atelie_')?'identidade_visual':'convite';
const selection=input=>JSON.stringify({productCode:input.productCode,variantCode:input.variantCode,amountCents:input.amountCents,paymentMethod:input.paymentMethod,paymentStatus:input.paymentStatus,paidDate:input.paymentStatus==='paid'?input.paidDate:null,note:input.note,deliveryStatus:input.deliveryStatus,deliveryWindow:input.deliveryStatus==='pending'?input.deliveryWindow:null,externalUrl:input.externalUrl||''});
const availability=ctx=>!!ctx&&!ctx.locked&&!ctx.cancellation&&!ctx.order.archived_at&&ctx.order.status!=='cancelled'&&ctx.finance?.depositConfirmed;

export async function registerV3ManualService(db,token,input={}){
 const initial=await contextV3Briefing(db,token);
 if(!availability(initial))fail('O pedido precisa estar ativo e com o pagamento original confirmado.',409);
 return withV2PaymentLock(db,initial.order.id,async()=>{
  const ctx=await contextV3Briefing(db,token);
  if(!availability(ctx))fail('O pedido mudou. Atualize antes de continuar.',409);
  if(input.confirmed!==true||! /^[a-f0-9]{36}$/.test(input.requestKey||''))fail('Confirme o registro e atualize a tentativa.',422);
  if(typeof input.productCode!=='string'||typeof input.variantCode!=='string'||! /^[a-z0-9_]{3,80}$/.test(input.productCode)||! /^[a-z0-9_]{3,80}$/.test(input.variantCode))fail('Selecione o pacote contratado.',422);
  if(!Number.isSafeInteger(input.amountCents)||input.amountCents<1||input.amountCents>100000000)fail('Informe o valor negociado em centavos.',422);
  if(!['pix','card'].includes(input.paymentMethod)||!['paid','pending'].includes(input.paymentStatus))fail('Confira a forma e a situação do pagamento.',422);
  if(!['pending','delivered'].includes(input.deliveryStatus))fail('Confira a situação da entrega.',422);
  const note=typeof input.note==='string'?input.note.trim():'';
  if(note.length<5||note.length>500)fail('Descreva o acordo com a cliente (5 a 500 caracteres).',422);
  if(input.paymentStatus==='paid'&&(!validDate(input.paidDate)||input.paidDate>day()))fail('Informe a data real do pagamento recebido.',422);
  const delivered=input.deliveryStatus==='delivered';
  if(delivered&&(input.paymentStatus!=='paid'||ctx.finance?.fullyPaid!==true))fail('A entrega já realizada exige o serviço pago e o saldo original integralmente confirmado.',409);
  const family=familyFor(input.productCode);
  const prior=await db.prepare('SELECT a.* FROM v3_service_supplements a JOIN v3_order_services s ON s.id=a.service_id WHERE a.request_key=? AND s.order_id=?').bind(input.requestKey,ctx.order.id).first();
  const canonical=selection({...input,note});
  if(prior){if(prior.selection_json!==canonical)fail('Essa tentativa já foi utilizada com dados diferentes.',409);return {id:prior.id,status:prior.status,recovered:true};}
  if(ctx.services.some(s=>s.family===family))fail('Essa linha de serviço já está no pedido. Não é permitido duplicar.',409);
  if(family==='retrospectiva'&&ctx.services.some(s=>(s.snapshot.addons||[]).some(a=>/^retro_(050|070|100|150|200|250)$/.test(a.code))))fail('A retrospectiva já foi incluída como adicional neste pedido.',409);
  if(await db.prepare("SELECT 1 FROM v3_service_supplements a JOIN v3_order_services s ON s.id=a.service_id WHERE s.order_id=? AND a.status IN ('offered','accepted','payment_pending','review') AND json_extract(a.offer_json,'$.kind')='new_service' AND json_extract(a.offer_json,'$.targetFamily')=?").bind(ctx.order.id,family).first())fail('Já existe uma contratação ou proposta aberta para esse serviço.',409);
  const quote=await quoteV3Cart(db,{items:[{productCode:input.productCode,variantCode:input.variantCode,addonCodes:[]}],eventType:ctx.order.event_type,eventSubtype:ctx.order.event_subtype,paymentMethod:'pix'},{includeSnapshots:true,requireSale:true});
  const line=quote.items[0];
  if(line.family!==family||!line.commercialSnapshot)fail('O pacote escolhido não está disponível.',409);
  const snapshot={...line.commercialSnapshot};
  const amount=input.amountCents,gross=Math.max(line.grossCents,amount);
  snapshot.manualNegotiatedService=true;snapshot.manualNegotiatedCents=amount;
  snapshot.grossCents=gross;snapshot.productCents=amount;snapshot.subtotalCents=amount;snapshot.baseTotalCents=amount;snapshot.totalCents=amount;
  snapshot.payment={...snapshot.payment,method:input.paymentMethod,depositCents:amount,balanceCents:0};
  let external=null;
  if(input.externalUrl){
   if(family!=='retrospectiva')fail('O link direto de entrega manual está disponível para retrospectivas.',422);
   external=externalV3RetroMedia({channel:'drive',url:input.externalUrl});
  }
  if(delivered&&(!external||family!=='retrospectiva'))fail('Para registrar a retrospectiva entregue, informe o link do Google Drive.',422);
  let window=null,allocation=[],original=[];
  if(!delivered){
   window=input.deliveryWindow;
   if(!window||!validDate(window.start)||!validDate(window.end))fail('Informe as datas acordadas de entrega.',422);
   validateV3ManualDeliveryWindow({start:window.start,end:window.end,eventDate:ctx.order.event_date,productionDays:line.productionDays});
   const rows=(await db.prepare('SELECT * FROM v2_agenda_allocations WHERE order_id=? ORDER BY day,id').bind(ctx.order.id).all()).results||[];
   original=ctx.order.source==='manual_whatsapp'&&!ctx.order.urgency_enabled?reconcileManualV3Allocations(ctx.services,rows,{start:ctx.order.delivery_start,end:ctx.order.delivery_end}):partitionV3Allocations(ctx.services,rows);
   const plan=await planV2AllocationForWindow(db,{start:window.start,end:window.end,pointsUnits:line.pointsUnits,productionDays:line.productionDays});
   if(!plan.fits||plan.allocation.reduce((n,r)=>n+r.pointsUnits,0)!==line.pointsUnits)fail('Não há capacidade para esse serviço nas datas informadas. Confira a agenda antes de registrar.',409);
   allocation=plan.allocation;
  }
  const anchor=ctx.services[0];if(!anchor)fail('Pedido sem serviço original.',409);
  if(await db.prepare("SELECT 1 FROM v3_service_supplements WHERE service_id=? AND status IN ('offered','accepted','payment_pending','review')").bind(anchor.id).first())fail('Há uma proposta complementar aberta. Resolva-a antes de registrar o serviço manual.',409);
  const now=new Date().toISOString(),paid=input.paymentStatus==='paid',stamp=delivered?now:null;
  const paidAt=paid?timestamp(input.paidDate):null;
  const offer={kind:'new_service',manualService:true,targetFamily:family,productCode:line.productCode,variantCode:line.variantCode,targetSnapshot:snapshot,deliveryWindow:window,productionDays:line.productionDays,items:[{code:line.productCode,name:'Novo serviço negociado: '+line.productName+' · '+line.variantName,quantity:1,totalCents:amount,totalPointsUnits:line.pointsUnits}],manualPaidAt:paidAt,manualPaymentNote:paid?note:null,manualDeliveryStatus:input.deliveryStatus,manualExternalUrl:external?.url||null};
  const statements=[
   db.prepare("INSERT INTO v3_service_supplements(service_id,request_key,selection_json,offer_json,base_production_version,base_snapshot_json,subtotal_cents,card_fee_cents,total_cents,points_units,payment_method,status,note,created_at,decided_at,applied_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(anchor.id,input.requestKey,canonical,JSON.stringify(offer),anchor.production_version,anchor.effective_snapshot_json||anchor.commercial_snapshot_json,amount,0,amount,line.pointsUnits,input.paymentMethod,paid?'paid':'accepted',note,now,now,paid?now:null,now),
   db.prepare("INSERT INTO v3_order_services(order_id,family,product_code,variant_code,gross_cents,discount_cents,total_cents,points_units,production_days,commercial_snapshot_json,briefing_status,production_status,origin_supplement_id,delivery_start,delivery_end,scheduled_at,delivered_at,download_until,originals_until,external_delivery_channel,external_delivery_url,released_points_units,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,(SELECT id FROM v3_service_supplements WHERE request_key=?),?,?,?,?,?,?,?,?,?,?,?)").bind(ctx.order.id,family,line.productCode,line.variantCode,gross,gross-amount,amount,line.pointsUnits,line.productionDays,JSON.stringify(snapshot),delivered?'completed':'available',delivered?'delivered':'pending',input.requestKey,window?.start||null,window?.end||null,delivered?null:now,stamp,delivered?after(now,90):null,delivered?after(now,30):null,external?.channel||null,external?.url||null,delivered?line.pointsUnits:0,now,now),
   db.prepare("INSERT INTO v2_order_history(order_id,action_code,description,metadata_json,created_at) VALUES(?,'v3_manual_service_added','Novo serviço negociado registrado no pedido existente, sem nova cobrança automática.',?,?)").bind(ctx.order.id,JSON.stringify({family,amountCents:amount,paid,paidDate:paid?input.paidDate:null,delivered,deliveryWindow:window,reference:note,source:'admin_manual'}),now)
  ];
  if(delivered){
   statements.push(db.prepare("INSERT INTO v3_service_production_events(service_id,actor,action,note) VALUES((SELECT id FROM v3_order_services WHERE order_id=? AND family=?),'admin','delivered',?)").bind(ctx.order.id,family,'Entrega anterior registrada manualmente pela administração. Referência: '+note));
  }else{
   const rows=(await db.prepare('SELECT * FROM v2_agenda_allocations WHERE order_id=? ORDER BY day,id').bind(ctx.order.id).all()).results||[];
   const isAssigned=rows.every(r=>r.service_family&&r.allocation_type==='confirmed');
   if(!isAssigned){
    statements.push(db.prepare('DELETE FROM v2_agenda_allocations WHERE order_id=?').bind(ctx.order.id));
    for(const r of original)statements.push(db.prepare("INSERT INTO v2_agenda_allocations(order_id,day,points_units,allocation_type,service_family,manual_override) VALUES(?,?,?,'confirmed',?,?)").bind(ctx.order.id,r.day,r.points_units,r.service_family,ctx.order.source==='manual_whatsapp'?1:0));
   }
   const cap=v2IntSetting(await loadV2Settings(db),'default_sellable_points_per_day_units',400);
   for(const r of allocation){
    statements.push(db.prepare('INSERT OR IGNORE INTO v2_agenda_days(day,sellable_capacity_units) VALUES(?,?)').bind(r.day,cap));
    statements.push(db.prepare("INSERT INTO v2_agenda_allocations(order_id,day,points_units,allocation_type,service_family) VALUES(?,?,?,'confirmed',?)").bind(ctx.order.id,r.day,r.pointsUnits,family));
   }
  }
  try{await db.batch(statements);}catch(e){if(/v3_capacity_changed|v3_manual_points_exceeded/.test(String(e.message)))fail('A capacidade da agenda mudou. Confira as datas e tente novamente.',409);throw e;}
  const created=await db.prepare('SELECT id,status FROM v3_service_supplements WHERE request_key=?').bind(input.requestKey).first();
  if(!created)fail('Não foi possível confirmar a contratação no banco.',503);
  return {...created,recovered:false};
 });
}

export async function receiveV3ManualServicePayment(db,token,id,input={}){
 const initial=await contextV3Briefing(db,token);
 if(!availability(initial))fail('Pedido indisponível.',409);
 if(input.confirmed!==true||!validDate(input.paidDate)||input.paidDate>day()||typeof input.note!=='string'||input.note.trim().length<5||input.note.length>500)fail('Confira a data e a referência do pagamento efetivamente recebido.',422);
 return withV2PaymentLock(db,initial.order.id,async()=>{
  const ctx=await contextV3Briefing(db,token);if(!availability(ctx))fail('Pedido indisponível.',409);
  const row=await db.prepare('SELECT a.* FROM v3_service_supplements a JOIN v3_order_services s ON s.origin_supplement_id=a.id WHERE a.id=? AND s.order_id=?').bind(id,ctx.order.id).first();
  if(!row)fail('Serviço manual não encontrado neste pedido.',404);
  const offer=JSON.parse(row.offer_json||'{}');
  if(offer.manualService!==true)fail('Não é um serviço registrado manualmente.',409);
  if(row.status==='paid')return {id,status:'paid',recovered:true};
  if(row.status!=='accepted')fail('Esse registro não está aguardando um pagamento manual.',409);
  if(await db.prepare('SELECT 1 FROM v3_supplement_payments WHERE supplement_id=?').bind(id).first())fail('Existe uma cobrança automática associada. Faça a conciliação antes.',409);
  const now=new Date().toISOString();
  offer.manualPaidAt=timestamp(input.paidDate);offer.manualPaymentNote=input.note.trim();
  await db.batch([
   db.prepare("UPDATE v3_service_supplements SET status='paid',applied_at=?,offer_json=?,updated_at=? WHERE id=? AND status='accepted'").bind(now,JSON.stringify(offer),now,id),
   db.prepare("INSERT INTO v2_order_history(order_id,action_code,description,metadata_json,created_at) VALUES(?,'v3_manual_service_paid','Pagamento de serviço complementar confirmado manualmente pela administração.',?,?)").bind(ctx.order.id,JSON.stringify({supplementId:id,family:offer.targetFamily,amountCents:row.total_cents,paidDate:input.paidDate,reference:input.note.trim()}),now)
  ]);
  return {id,status:'paid',recovered:false};
 });
}
