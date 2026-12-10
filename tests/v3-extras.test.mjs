import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from './helpers.mjs';
import {quoteV3Extras,listV3Extras} from '../src/lib/v3-extras-catalog.js';
import {quoteV3Cart} from '../src/lib/v3-cart-quote.js';
import {setAtelieSaleStatus} from '../src/lib/v3-atelie-release.js';
import worker from '../src/index.js';
test('approved extras are family scoped, quantity priced and exclude included features',()=>{
  const items=quoteV3Extras('identidade_visual','atelie_essencia',[{code:'atelie_pose',quantity:3,priceCents:1},{code:'atelie_child',quantity:2}]);
  assert.equal(items.reduce((n,x)=>n+x.totalCents,0),12000);
  assert.equal(items.reduce((n,x)=>n+x.totalPointsUnits,0),350);
  assert.ok(!listV3Extras('retrospectiva','retrospectiva_250').some(x=>['retro_narration','retro_trailer','retro_captions'].includes(x.code)));
  assert.ok(listV3Extras('retrospectiva','retrospectiva_070').some(x=>x.code==='retro_captions'));
  const mini=listV3Extras('retrospectiva','retrospectiva_050');
  assert.equal(mini.find(x=>x.code==='retro_captions').priceCents,2500);
  assert.ok(!mini.some(x=>['retro_animation','retro_narration','retro_revision'].includes(x.code)));
  assert.throws(()=>quoteV3Extras('convite','interactive_essential',[{code:'atelie_pose',quantity:1}]),/incompatível/);
  assert.throws(()=>quoteV3Extras('identidade_visual','atelie_essencia',[{code:'atelie_pose',quantity:0}]),/Quantidade/);
  assert.throws(()=>quoteV3Extras('identidade_visual','atelie_essencia',[{code:'atelie_pose',quantity:1},{code:'atelie_pose',quantity:1}]),/Quantidade/);
});
test('V3 cart extras affect totals and capacity without changing V2 checkout',async()=>{
  const db=database();await setAtelieSaleStatus(db,'essencia',true);
  const items=[{productCode:'atelie_essencia',variantCode:'atelie_essencia_default',addonCodes:[],extras:[{code:'atelie_pose',quantity:3}]}];
  const q=await quoteV3Cart(db,{items,eventType:'birthday',paymentMethod:'pix'},{includeSnapshots:true});
  assert.equal(q.totalCents,20900);
  assert.equal(q.pointsUnits,450);
  assert.equal(q.items[0].extrasCents,6000);
  assert.equal(q.items[0].commercialSnapshot.v3Extras[0].quantity,3);
  assert.equal(q.canCheckout,false);
  const response=await worker.fetch(new Request('https://test/api/v3/extras/catalog?productCode=atelie_essencia'),{DB:db},{waitUntil(){}});
  assert.equal(response.status,200);
  assert.equal((await response.json()).extras.length,10);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM v2_payments').get().n,0);
});

test('birthday additional honorees use the approved per-person price and are reflected in the contracted briefing',async()=>{
 const db=database(),extra={code:'invite_extra_honoree',quantity:2};
 for(const [code,price] of [['interactive_essential',2000],['interactive_gif',2000],['interactive_animated',2000],['cinematic_video',4000],['cinematic_interactive',4000]]){
  const list=listV3Extras('convite',code,'birthday');assert.equal(list[0].priceCents,price);
  assert.equal(quoteV3Extras('convite',code,[extra],'birthday')[0].totalCents,price*2);
  assert.ok(!listV3Extras('convite',code,'wedding').some(x=>x.code==='invite_extra_honoree'));
 }
 const q=await quoteV3Cart(db,{items:[{productCode:'interactive_essential',variantCode:'interactive_essential_default',addonCodes:[],extras:[extra]}],eventType:'birthday',paymentMethod:'pix'},{includeSnapshots:true});
 assert.equal(q.items[0].extrasCents,4000);assert.equal(q.items[0].commercialSnapshot.honoreeCountContracted,3);
 const {buildV3ModuleSchema}=await import('../public/js/briefing-schema-v3.v119.js');
 const order={event_type:'birthday'},services=[{family:'convite',product_code:'interactive_essential',snapshot:q.items[0].commercialSnapshot}];
 const shared=buildV3ModuleSchema(order,services,'shared');const keys=shared.sections.flatMap(x=>x.fields.map(f=>f.key));
 assert.ok(!keys.includes('joint_celebration'));assert.ok(keys.includes('extra_honoree_name_2'));assert.ok(!keys.includes('extra_honoree_name_3'));
 const upload=buildV3ModuleSchema(order,services,'convite',{convite:{appearance_choice:'yes'}}).uploadRules;
 assert.deepEqual(upload.filter(x=>x.min>0).map(x=>x.fieldKey),['person_photos','extra_honoree_face_1','extra_honoree_face_2']);
 assert.throws(()=>quoteV3Extras('convite','interactive_essential',[extra],'wedding'),/incompatível/);
});

test('personalized gift list is sold once for approved celebrations and never for a birthday',()=>{
 const gift={code:'invite_gift_list',quantity:1};
 for(const [type,subtype] of [['wedding',''],['celebration','Chá de casa nova'],['celebration','Chá de panela'],['celebration','Chá de bebê'],['other','Bodas']]){
  const extra=quoteV3Extras('convite','interactive_essential',[gift],type,subtype)[0];assert.equal(extra.totalCents,3500);assert.equal(extra.maxQuantity,1);
 }
 for(const [type,subtype] of [['birthday','Aniversário infantil'],['birthday','Aniversário adulto'],['15_years',''],['celebration','Chá revelação'],['other','Formatura']])assert.throws(()=>quoteV3Extras('convite','interactive_essential',[gift],type,subtype),/incompatível/);
 assert.throws(()=>quoteV3Extras('convite','interactive_essential',[{...gift,quantity:2}],'wedding'),/incompatível/);
});

test('gift list survives the public cart quote for a celebration subtype',async()=>{
 const db=database(),items=[{productCode:'interactive_essential',variantCode:'interactive_essential_default',addonCodes:[],extras:[{code:'invite_gift_list',quantity:1}]}];
 const quote=await quoteV3Cart(db,{items,eventType:'celebration',eventSubtype:'Chá de casa nova',paymentMethod:'pix'},{includeSnapshots:true});
 assert.equal(quote.items[0].extrasCents,3500);assert.equal(quote.items[0].commercialSnapshot.v3Extras[0].code,'invite_gift_list');
 await assert.rejects(quoteV3Cart(db,{items,eventType:'birthday',eventSubtype:'Aniversário infantil',paymentMethod:'pix'}),/incompatível/);
});
