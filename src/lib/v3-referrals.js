import {contextV3Briefing} from './v3-modular-briefing.js';
import {withV2PaymentLock} from './v2-payment-lock.js';
export async function referralForCustomer(db,customerId){
 const r=await db.prepare(`SELECT c.code,c.active,c.discount_type AS discountType,c.discount_value AS discountValue,
  (SELECT COUNT(DISTINCT u.order_id) FROM v2_coupon_uses u JOIN v2_orders o ON o.id=u.order_id WHERE u.coupon_id=c.id AND o.customer_id!=r.customer_id AND o.status!='cancelled'
  AND EXISTS(SELECT 1 FROM v2_payments p WHERE p.order_id=o.id AND p.status='approved' AND p.payment_type!='refund')
  AND NOT EXISTS(SELECT 1 FROM v2_payments p WHERE p.order_id=o.id AND (p.status='refunded' OR (p.payment_type='refund' AND p.status='approved')))
  AND NOT EXISTS(SELECT 1 FROM v3_paid_cancellations x WHERE x.order_id=o.id)) AS confirmedSales
  FROM v3_referral_coupons r JOIN v2_coupons c ON c.id=r.coupon_id WHERE r.customer_id=?`).bind(customerId).first();
 return r||null;
}
export async function assertReferralNotSelf(db,couponId,customerId){
 if(customerId==null)return;
 if(await db.prepare('SELECT 1 FROM v3_referral_coupons WHERE coupon_id=? AND customer_id=?').bind(couponId,customerId).first())throw new Error('O cupom de indicação é exclusivo para outras clientes.');
}
export async function createReferralForOrder(db,orderCode,input={}){
 if(input.confirmed!==true||!['percent','fixed'].includes(input.discountType)||!Number.isSafeInteger(input.discountValue)||input.discountValue<=0||input.discountValue>(input.discountType==='percent'?99:100000000)||!Number.isSafeInteger(input.maxUses)||input.maxUses<1||input.maxUses>1000000)throw new Error('Defina e confirme o desconto e o limite de usos.');
 const order=await db.prepare('SELECT id,public_token FROM v2_orders WHERE order_code=?').bind(orderCode).first();
 if(!order)throw new Error('Pedido não encontrado.');
 return withV2PaymentLock(db,order.id,async()=>{
  const ctx=await contextV3Briefing(db,order.public_token);
  if(!ctx||ctx.locked||ctx.cancellation||ctx.order.archived_at||!ctx.finance?.fullyPaid||ctx.order.status==='cancelled')throw new Error('O pedido precisa estar pago e ativo.');
  const existing=await referralForCustomer(db,ctx.order.customer_id);if(existing)return existing;
  const code='IND-'+crypto.randomUUID().replace(/-/g,'').slice(0,16).toUpperCase();
  try{await db.batch([
   db.prepare('INSERT INTO v2_coupons(code,discount_type,discount_value,max_uses,max_uses_per_customer,active) VALUES(?,?,?,?,1,1)').bind(code,input.discountType,input.discountValue,input.maxUses),
   db.prepare('INSERT INTO v3_referral_coupons(customer_id,coupon_id,source_order_id) SELECT ?,id,? FROM v2_coupons WHERE code=?').bind(ctx.order.customer_id,ctx.order.id,code)
  ]);}catch(e){const current=await referralForCustomer(db,ctx.order.customer_id);if(current)return current;throw e;}
  return referralForCustomer(db,ctx.order.customer_id);
 });
}
