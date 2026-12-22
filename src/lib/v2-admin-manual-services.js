// Manual additional services for legacy V2 orders. No rewrite of the original
// contract, customer briefing, production schedule or payment ledger.
import {loadV2Catalog} from './v2-catalog.js';
import {nowIso} from './http.js';

function reject(message,status=422){throw Object.assign(new Error(message),{status});}
const normalizeCode=code=>String(code||'').trim();
async function orderByCode(db,code){
  if(!/^LIBRI-\d+$/.test(code))reject('Código de pedido inválido.');
  const order=await db.prepare('SELECT id,status,order_code FROM v2_orders WHERE order_code=? LIMIT 1').bind(code).first();
  if(!order)reject('Pedido não encontrado.',404);
  if(order.status==='cancelled')reject('Pedido cancelado não aceita novos serviços.',409);
  return order;
}
export async function listV2ManualServices(db,code){
  const order=await orderByCode(db,code);
  const result=await db.prepare(`SELECT id,kind,catalog_code AS catalogCode,
    variant_code AS variantCode,title,agreed_cents AS agreedCents,payment_status AS paymentStatus,delivery_status AS deliveryStatus,delivery_url AS deliveryUrl,paid_at AS paidAt,delivered_at AS deliveredAt,note,created_at AS createdAt,updated_at AS updatedAt
    FROM v2_order_manual_services WHERE order_id=? ORDER BY id`).bind(order.id).all();
  return result.results||[];
}
export async function getV2ManualServiceOptions(db,code){
  const [services,catalog]=await Promise.all([listV2ManualServices(db,code),loadV2Catalog(db)]);
  return {services,products:catalog.products.map(p=>({
    code:p.code,name:p.name,variants:p.variants.map(v=>({code:v.code,label:v.label,priceCents:v.priceCents}))
  })).filter(p=>p.variants.length),
  retrospectives:catalog.addons.filter(a=>a.group==='retrospectiva')
    .map(a=>({code:a.code,name:a.name,priceCents:a.priceCents}))};
}
export async function addV2ManualService(db,code,input={}){
  const order=await orderByCode(db,code);
  const requestKey=normalizeCode(input.requestKey);
  if(!/^[a-f0-9-]{36}$/i.test(requestKey))reject('Atualize o formulário e tente novamente.');
  const kind=normalizeCode(input.kind);
  if(!['product','retrospective'].includes(kind))reject('Selecione o tipo de serviço.');
  const catalogCode=normalizeCode(input.catalogCode);
  const variantCode=normalizeCode(input.variantCode);
  const agreedCents=Number(input.agreedCents);
  if(!Number.isSafeInteger(agreedCents)||agreedCents<=0||agreedCents>100000000)reject('Informe um valor negociado válido.');
  const paymentStatus=normalizeCode(input.paymentStatus)||'pending';
  const deliveryStatus=normalizeCode(input.deliveryStatus)||'pending';
  const deliveryUrl=String(input.deliveryUrl||'').trim();
  if(!['pending','paid'].includes(paymentStatus))reject('Situação de pagamento inválida.');
  if(!['pending','delivered'].includes(deliveryStatus))reject('Situação de entrega inválida.');
  if(deliveryUrl&&(!/^https:\/\//i.test(deliveryUrl)||deliveryUrl.length>1000))reject('Informe um link https válido.');
  if(deliveryStatus==='delivered'&&!deliveryUrl)reject('Informe o link antes de marcar como entregue.');
  const note=String(input.note||'').trim();
  if(note.length<5||note.length>800)reject('Descreva o acordo (5 a 800 caracteres).');
  if(input.confirmed!==true)reject('Confirme a contratação antes de registrar.');
  const catalog=await loadV2Catalog(db);
  let title='';
  if(kind==='product'){
    const product=catalog.products.find(x=>x.code===catalogCode);
    const variant=product?.variants.find(x=>x.code===variantCode);
    if(!product||!variant)reject('Selecione um serviço e um pacote válidos.');
    title=product.name+' · '+variant.label;
  }else{
    const retro=catalog.addons.find(x=>x.group==='retrospectiva'&&x.code===catalogCode);
    if(!retro)reject('Selecione um pacote de retrospectiva válido.');
    if(variantCode)reject('Retrospectiva não aceita variante separada.');
    title=retro.name;
  }
  const previous=await db.prepare('SELECT * FROM v2_order_manual_services WHERE request_key=? LIMIT 1')
    .bind(requestKey).first();
  if(previous){
    if(previous.order_id!==order.id||previous.kind!==kind||previous.catalog_code!==catalogCode
      ||String(previous.variant_code||'')!==variantCode||previous.agreed_cents!==agreedCents
      ||previous.note!==note||previous.payment_status!==paymentStatus||previous.delivery_status!==deliveryStatus
      ||String(previous.delivery_url||'')!==deliveryUrl)reject('Esta tentativa já foi utilizada com dados diferentes.',409);
    return {id:previous.id,title:previous.title,agreedCents:previous.agreed_cents,recovered:true};
  }
  const now=nowIso();
  // Conditional INSERT prevents a concurrent cancellation from accepting a service.
  const writes=await db.batch([
    db.prepare(`INSERT OR IGNORE INTO v2_order_manual_services
      (order_id,request_key,kind,catalog_code,variant_code,title,agreed_cents,payment_status,delivery_status,delivery_url,paid_at,delivered_at,note,created_at,updated_at)
      SELECT id,?,?,?,?,?,?,?,?,?,?,?,?,?,? FROM v2_orders
      WHERE id=? AND status!='cancelled'`)
      .bind(requestKey,kind,catalogCode,variantCode||null,title,agreedCents,paymentStatus,deliveryStatus,deliveryUrl||null,paymentStatus==='paid'?now:null,deliveryStatus==='delivered'?now:null,note,now,now,order.id),
    db.prepare(`INSERT INTO v2_order_history
      (order_id,action_code,description,metadata_json,created_at)
      SELECT ?, 'admin_manual_service_added', 'Serviço complementar registrado pela administração.',
      json_object('requestKey',?,'kind',?,'catalogCode',?,'variantCode',?,
        'title',?,'agreedCents',?,'note',?),?
      WHERE changes()=1 AND EXISTS(SELECT 1 FROM v2_order_manual_services WHERE request_key=?)`)
      .bind(order.id,requestKey,kind,catalogCode,variantCode||null,title,agreedCents,note,now,requestKey)
  ]);
  const created=await db.prepare('SELECT * FROM v2_order_manual_services WHERE request_key=?').bind(requestKey).first();
  if(!created||created.order_id!==order.id||created.kind!==kind
    ||created.catalog_code!==catalogCode||String(created.variant_code||'')!==variantCode
    ||created.agreed_cents!==agreedCents||created.note!==note||created.payment_status!==paymentStatus
    ||created.delivery_status!==deliveryStatus||String(created.delivery_url||'')!==deliveryUrl)
    reject('O pedido mudou. Atualize e tente novamente.',409);
  return {id:created.id,title:created.title,agreedCents:created.agreed_cents,recovered:false};
}

export async function updateV2ManualService(db,code,id,input={}){
  const order=await orderByCode(db,code); const serviceId=Number(id);
  if(!Number.isSafeInteger(serviceId)||serviceId<1)reject('Serviço inválido.');
  const current=await db.prepare('SELECT * FROM v2_order_manual_services WHERE id=? AND order_id=?').bind(serviceId,order.id).first();
  if(!current)reject('Serviço não encontrado.',404);
  const agreedCents=Number(input.agreedCents??current.agreed_cents);
  if(!Number.isSafeInteger(agreedCents)||agreedCents<=0||agreedCents>100000000)reject('Valor inválido.');
  const paymentStatus=normalizeCode(input.paymentStatus||current.payment_status);
  const deliveryStatus=normalizeCode(input.deliveryStatus||current.delivery_status);
  const deliveryUrl=String(input.deliveryUrl??current.delivery_url??'').trim();
  const note=String(input.note??current.note).trim();
  if(!['pending','paid'].includes(paymentStatus)||!['pending','delivered'].includes(deliveryStatus))reject('Situação inválida.');
  if(deliveryUrl&&(!/^https:\/\//i.test(deliveryUrl)||deliveryUrl.length>1000))reject('Informe um link https válido.');
  if(deliveryStatus==='delivered'&&!deliveryUrl)reject('Informe o link antes de marcar como entregue.');
  if(note.length<5||note.length>800)reject('Descreva o acordo (5 a 800 caracteres).');
  const now=nowIso();
  await db.prepare(`UPDATE v2_order_manual_services SET agreed_cents=?,payment_status=?,delivery_status=?,delivery_url=?,
    paid_at=CASE WHEN ?='paid' THEN COALESCE(paid_at,?) ELSE NULL END,
    delivered_at=CASE WHEN ?='delivered' THEN COALESCE(delivered_at,?) ELSE NULL END,note=?,updated_at=? WHERE id=? AND order_id=?`)
    .bind(agreedCents,paymentStatus,deliveryStatus,deliveryUrl||null,paymentStatus,now,deliveryStatus,now,note,now,serviceId,order.id).run();
  await db.prepare(`INSERT INTO v2_order_history(order_id,action_code,description,metadata_json,created_at)
    VALUES (?,'admin_manual_service_updated','Serviço complementar atualizado pela administração.',?,?)`)
    .bind(order.id,JSON.stringify({serviceId,agreedCents,paymentStatus,deliveryStatus,deliveryUrl,note}),now).run();
  return {id:serviceId,agreedCents,paymentStatus,deliveryStatus,deliveryUrl,note};
}
