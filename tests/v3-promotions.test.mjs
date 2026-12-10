import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from './helpers.mjs';
import {quoteV3Cart} from '../src/lib/v3-cart-quote.js';
import {setAtelieSaleStatus} from '../src/lib/v3-atelie-release.js';
import {activeV3CombinedCampaign,createV3CombinedCampaign,pauseV3CombinedCampaign} from '../src/lib/v3-promotions.js';
const invite={productCode:'interactive_essential',variantCode:'interactive_essential_default',addonCodes:[]};
const atelie={productCode:'atelie_essencia',variantCode:'atelie_essencia_default',addonCodes:[],extras:[{code:'atelie_pose',quantity:1}]};
const cart={eventType:'birthday',paymentMethod:'pix',items:[invite,atelie]};
test('best monetary discount wins; eligible coupon cannot discount unrelated services or new extras',async()=>{
 const db=database();await setAtelieSaleStatus(db,'essencia',true);
 db.sqlite.prepare("INSERT INTO v2_coupons(code,discount_type,discount_value,restrictions_json) VALUES('ATELIE10','percent',10,?)").run(JSON.stringify({productCodes:['atelie_essencia'],eventTypes:['birthday']}));
 db.sqlite.exec("INSERT INTO v2_coupons(code,discount_type,discount_value) VALUES('SMALL','fixed',500)");
 let q=await quoteV3Cart(db,{...cart,couponCode:'atelie10'},{includeSnapshots:true});
 assert.equal(q.selectedDiscount,'coupon');assert.equal(q.couponDiscountCents,1490);assert.equal(q.combinedDiscountCents,0);
 assert.equal(q.totalCents,18910);assert.equal(q.pointsUnits,450);
 assert.deepEqual(q.items.map(x=>x.discountCents),[0,1490]);
 assert.equal(q.items[1].commercialSnapshot.coupon.code,'ATELIE10');
 q=await quoteV3Cart(db,{...cart,couponCode:'small'});
 assert.equal(q.selectedDiscount,'combined');assert.equal(q.discountCents,920);assert.equal(q.couponComparison.applied,false);
 assert.equal(q.totalCents,19480);
 await assert.rejects(quoteV3Cart(db,{...cart,eventType:'wedding',couponCode:'ATELIE10'}),/condições/);
 db.sqlite.exec("UPDATE v2_coupons SET max_uses=1 WHERE code='SMALL'");
 assert.equal((await quoteV3Cart(db,{...cart,couponCode:'SMALL'})).selectedDiscount,'combined');
 assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM v2_coupon_uses').get().n,0);
});
test('temporary combined campaigns reject overlap, expire automatically, and can be paused',async()=>{
 const db=database();await setAtelieSaleStatus(db,'essencia',true);
 const now=Date.now(),start=new Date(now-3600000).toISOString(),end=new Date(now+3600000).toISOString();
 const rows=await createV3CombinedCampaign(db,{name:'Semana especial',twoPercent:8,threePercent:12,startsAt:start,endsAt:end});
 assert.equal(rows.length,1);
 await assert.rejects(createV3CombinedCampaign(db,{name:'Sobreposta',twoPercent:8,threePercent:12,startsAt:start,endsAt:end}),/sobreposto/);
 const q=await quoteV3Cart(db,cart);
 assert.equal(q.combinedDiscountPercent,8);assert.equal(q.discountCents,1472);assert.equal(q.campaign.name,'Semana especial');
 assert.equal(await activeV3CombinedCampaign(db,new Date(now+7200000)),null);
 await pauseV3CombinedCampaign(db,rows[0].id);
 const fallback=await quoteV3Cart(db,cart);
 assert.equal(fallback.combinedDiscountPercent,5);assert.equal(fallback.discountCents,920);
});

test('referral coupons cannot be used by their owner and preserve ordinary discounts',async()=>{
 const db=database();
 const owner=Number(db.sqlite.prepare("INSERT INTO v2_customers(name,whatsapp) VALUES('Origem','5561999999001')").run().lastInsertRowid);
 const buyer=Number(db.sqlite.prepare("INSERT INTO v2_customers(name,whatsapp) VALUES('Nova','5561999999002')").run().lastInsertRowid);
 const coupon=Number(db.sqlite.prepare("INSERT INTO v2_coupons(code,discount_type,discount_value,max_uses,max_uses_per_customer) VALUES('IND-TEST','percent',10,5,1)").run().lastInsertRowid);
 db.sqlite.prepare('INSERT INTO v3_referral_coupons(customer_id,coupon_id) VALUES(?,?)').run(owner,coupon);
 const input={eventType:'birthday',paymentMethod:'pix',items:[invite],couponCode:'IND-TEST'};
 await assert.rejects(quoteV3Cart(db,input,{customerId:owner}),/outras clientes/);
 assert.equal((await quoteV3Cart(db,input,{customerId:buyer})).selectedDiscount,'coupon');
 assert.equal(db.sqlite.prepare('SELECT COUNT(*) n FROM v2_coupon_uses').get().n,0);
});

test('indicação vence doze meses após emissão, inclusive em ano bissexto',async()=>{
 const {referralExpiry}=await import('../src/lib/v3-referrals.js');
 assert.equal(referralExpiry(new Date('2026-12-10T13:00:00Z')),'2027-12-10T13:00:00.000Z');
 assert.equal(referralExpiry(new Date('2028-02-29T15:00:00Z')),'2029-02-28T15:00:00.000Z');
});

test('cupons personalizados sem acentos e antigos são aceitos',async()=>{
 const {shortReferralCode}=await import('../src/lib/v3-referrals.js');
 for(let i=0;i<128;i++)assert.match(shortReferralCode('Fábia Teste'),/^FABIA[1-9][0-9]{2}$/);
 assert.match(shortReferralCode('João da Silva'),/^JOAO[1-9][0-9]{2}$/);
 assert.match(shortReferralCode(''),/^LIBRI[1-9][0-9]{2}$/);
 const db=database();
 for(const value of [shortReferralCode('Ana'),'IND-0123456789ABCDEF']){
  db.sqlite.prepare("INSERT INTO v2_coupons(code,discount_type,discount_value,max_uses,max_uses_per_customer) VALUES(?,'percent',5,10,1)").run(value);
  const quote=await quoteV3Cart(db,{eventType:'birthday',paymentMethod:'pix',items:[invite],couponCode:value.toLowerCase()});
  assert.equal(quote.selectedDiscount,'coupon');
  assert.equal(quote.couponDiscountCents,Math.round(quote.items[0].grossCents*.05));
 }
});
test('conversão mantém identidade e condições de cupom e não altera cupons promocionais',async()=>{
 const {renameUnusedReferralCodes}=await import('../src/lib/v3-referrals.js');
 const db=database();
 const owner=Number(db.sqlite.prepare("INSERT INTO v2_customers(name,whatsapp) VALUES('Fábia Teste','5561999999010')").run().lastInsertRowid);
 const coupon=Number(db.sqlite.prepare("INSERT INTO v2_coupons(code,discount_type,discount_value,max_uses,max_uses_per_customer,valid_until) VALUES('IND-0123456789ABCDEF','percent',5,10,1,'2027-12-10T13:00:00Z')").run().lastInsertRowid);
 db.sqlite.prepare('INSERT INTO v3_referral_coupons(customer_id,coupon_id) VALUES(?,?)').run(owner,coupon);
 db.sqlite.exec("INSERT INTO v2_coupons(code,discount_type,discount_value) VALUES('IND-PROMO','percent',5)");
 assert.deepEqual(await renameUnusedReferralCodes(db),{renamed:1,failed:0});
 const row=db.sqlite.prepare('SELECT * FROM v2_coupons WHERE id=?').get(coupon);
 assert.match(row.code,/^FABIA[1-9][0-9]{2}$/);assert.equal(row.discount_value,5);assert.equal(row.max_uses,10);assert.equal(row.valid_until,'2027-12-10T13:00:00Z');
 assert.ok(db.sqlite.prepare("SELECT 1 FROM v2_coupons WHERE code='IND-PROMO'").get());
 assert.deepEqual(await renameUnusedReferralCodes(db),{renamed:0,failed:0});
});
