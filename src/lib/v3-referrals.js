import {contextV3Briefing} from './v3-modular-briefing.js';
import {withV2PaymentLock} from './v2-payment-lock.js';
export function shortReferralCode(name){
 const first=String(name||'').trim().split(/\s+/)[0].normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z]/g,'').slice(0,8)||'LIBRI';
 // Rejection sampling avoids modulo bias.
 let n;do{n=crypto.getRandomValues(new Uint16Array(1))[0];}while(n>=65000);
 return first+String(100+n%900);
}
export function referralExpiry(issuedAt=new Date()){
 const end=new Date(issuedAt);const day=end.getUTCDate();end.setUTCDate(1);end.setUTCFullYear(end.getUTCFullYear()+1);const last=new Date(end);last.setUTCMonth(last.getUTCMonth()+1,0);end.setUTCDate(Math.min(day,last.getUTCDate()));return end.toISOString();
}
export async function referralForCustomer(db,customerId){
 const r=await db.prepare(`SELECT c.code,c.active,c.valid_until AS validUntil,c.discount_type AS discountType,c.discount_value AS discountValue,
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
  // Retry only on a real code collision; preserve one coupon per customer and
  // propagate unrelated database errors instead of masking them.
  const owner=await db.prepare('SELECT name FROM v2_customers WHERE id=?').bind(ctx.order.customer_id).first();
  const expiry=referralExpiry();
  for(let attempt=0;attempt<8;attempt++){
   const code=shortReferralCode(owner?.name);
   try{await db.batch([
    db.prepare('INSERT INTO v2_coupons(code,discount_type,discount_value,max_uses,max_uses_per_customer,active,valid_until) VALUES(?,?,?,?,1,1,?)').bind(code,input.discountType,input.discountValue,input.maxUses,expiry),
    db.prepare('INSERT INTO v3_referral_coupons(customer_id,coupon_id,source_order_id) SELECT ?,id,? FROM v2_coupons WHERE code=?').bind(ctx.order.customer_id,ctx.order.id,code)
   ]);}catch(e){const current=await referralForCustomer(db,ctx.order.customer_id);if(current)return current;if(await db.prepare('SELECT 1 FROM v2_coupons WHERE code=?').bind(code).first())continue;throw e;}
   return referralForCustomer(db,ctx.order.customer_id);
  }
  throw new Error('Não foi possível gerar um código de indicação único. Tente novamente.');
 });
}

const PROGRAM_KEY='v3_referral_program';
export async function referralProgram(db){
 const row=await db.prepare('SELECT value FROM v2_settings WHERE key=?').bind(PROGRAM_KEY).first();
 try{const v=JSON.parse(row?.value||'null');if(v&&['percent','fixed'].includes(v.discountType)&&Number.isSafeInteger(v.discountValue)&&v.discountValue>0&&v.discountValue<=(v.discountType==='percent'?99:100000000)&&Number.isSafeInteger(v.maxUses)&&v.maxUses>0&&v.maxUses<=1000000)return v;}catch{}
 return null;
}
export async function saveReferralProgram(db,input={}){
 if(input.confirmed!==true||!['percent','fixed'].includes(input.discountType)||!Number.isSafeInteger(input.discountValue)||input.discountValue<1||input.discountValue>(input.discountType==='percent'?99:100000000)||!Number.isSafeInteger(input.maxUses)||input.maxUses<1||input.maxUses>1000000)throw new Error('Informe um benefício e um limite de usos válidos.');
 const value={discountType:input.discountType,discountValue:input.discountValue,maxUses:input.maxUses};
 await db.prepare("INSERT INTO v2_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(PROGRAM_KEY,JSON.stringify(value)).run();
 return value;
}
// One-way conversion of previously generated, unused random codes. A coupon
// keeps its identity and terms; purchases and reserved discounts are untouched.
export async function renameUnusedReferralCodes(db,{limit=20}={}){
 const rows=(await db.prepare("SELECT c.id,c.code,u.name FROM v3_referral_coupons r JOIN v2_coupons c ON c.id=r.coupon_id JOIN v2_customers u ON u.id=r.customer_id WHERE c.code LIKE 'IND-%' AND NOT EXISTS(SELECT 1 FROM v2_coupon_uses a WHERE a.coupon_id=c.id) AND NOT EXISTS(SELECT 1 FROM v3_coupon_reservations a WHERE a.coupon_id=c.id) ORDER BY c.id LIMIT ?").bind(Math.max(1,Math.min(100,Number(limit)||20))).all()).results||[];
 let renamed=0,failed=0;
 for(const row of rows){
  try{
   let completed=false;
   for(let attempt=0;attempt<16;attempt++){
    const code=shortReferralCode(row.name);
    try{
     const result=await db.prepare("UPDATE v2_coupons SET code=?,updated_at=datetime('now') WHERE id=? AND code=? AND NOT EXISTS(SELECT 1 FROM v2_coupon_uses WHERE coupon_id=?) AND NOT EXISTS(SELECT 1 FROM v3_coupon_reservations WHERE coupon_id=?)").bind(code,row.id,row.code,row.id,row.id).run();
     renamed+=Number(result.meta?.changes||0);completed=true;break;
    }catch(e){if(await db.prepare('SELECT 1 FROM v2_coupons WHERE code=?').bind(code).first())continue;throw e;}
   }
   if(!completed)failed++;
  }catch(e){failed++;}
 }
 return {renamed,failed};
}
export async function runAutomaticReferrals(db,{limit=20}={}){
 const policy=await referralProgram(db);if(!policy)return {created:0,configured:false};
 const renamed=await renameUnusedReferralCodes(db,{limit});
 // Skip cancelled, archived and not-yet-paid orders. The actual payment lock and
 // exact financial evaluation in createReferralForOrder are the final gate.
 const rows=(await db.prepare("SELECT o.order_code AS code FROM v2_orders o JOIN v3_order_checkout_snapshots s ON s.order_id=o.id JOIN v2_order_pricing p ON p.order_id=o.id WHERE o.archived_at IS NULL AND o.status NOT IN ('cancelled','configuring','awaiting_payment') AND o.briefing_status!='locked' AND NOT EXISTS(SELECT 1 FROM v3_referral_coupons r WHERE r.customer_id=o.customer_id) AND NOT EXISTS(SELECT 1 FROM v3_paid_cancellations x WHERE x.order_id=o.id) AND NOT EXISTS(SELECT 1 FROM v2_payments a WHERE a.order_id=o.id AND (a.status IN ('pending','refunded') OR (a.payment_type='refund' AND a.status='approved'))) AND (SELECT COALESCE(SUM(a.amount_cents),0) FROM v2_payments a WHERE a.order_id=o.id AND a.status='approved' AND a.payment_type!='refund')=p.total_cents GROUP BY o.customer_id ORDER BY o.id DESC LIMIT ?").bind(Math.max(1,Math.min(50,Number(limit)||20))).all()).results||[];
 let created=0,failed=0;
 for(const row of rows){try{await createReferralForOrder(db,row.code,{...policy,confirmed:true});created++;}catch{failed++;}}
 return {created,failed:failed+renamed.failed,renamed:renamed.renamed,configured:true};
}
export async function customerReferral(db,token){
 const ctx=await contextV3Briefing(db,token);
 if(!ctx||ctx.locked||ctx.cancellation||ctx.order.archived_at||!ctx.finance?.fullyPaid||ctx.order.status==='cancelled')return null;
 const existing=await referralForCustomer(db,ctx.order.customer_id);
 // Read-only customer endpoint. Automatic issuance is handled by the existing scheduler.
 if(!existing||!existing.active)return null;
 const coupon=await db.prepare("SELECT max_uses,valid_until,valid_from FROM v2_coupons WHERE code=?").bind(existing.code).first();
 if(!coupon||(coupon.valid_until&&Date.parse(coupon.valid_until)<Date.now())||(coupon.valid_from&&Date.parse(coupon.valid_from)>Date.now()))return null;
 return {code:existing.code,discountType:existing.discountType,discountValue:existing.discountValue,validUntil:coupon.valid_until||null};
}
