import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from './helpers.mjs';
import {listV3RetrospectivePackages} from '../src/lib/v3-retrospective-catalog.js';
import worker from '../src/index.js';

test('Retrospectivas V3 usam os seis pacotes aprovados, mas sem venda direta',async()=>{
  const db=database();
  const catalog=await listV3RetrospectivePackages(db,{admin:true});
  assert.deepEqual(catalog.map(p=>p.code),[
    'RETRO_050','RETRO_070','RETRO_100','RETRO_150','RETRO_200','RETRO_250'
  ]);
  assert.deepEqual(catalog.map(p=>p.maxVideos),[5,5,7,10,10,10]);
  assert.deepEqual(catalog.map(p=>p.maxPhotos),[50,70,100,150,200,250]);
  assert.deepEqual(catalog.map(p=>p.priceCents),[8900,11900,16900,23900,30900,37900]);
  assert.deepEqual(catalog.map(p=>p.pointsUnits),[200,200,300,500,700,900]);
  assert.ok(catalog.every(p=>p.minimumProductionDays===15 && !p.saleEnabled && !p.purchaseAvailable));
  assert.deepEqual(catalog.map(p=>p.revisionLimit),[1,1,1,1,2,2]);
  assert.deepEqual(catalog.map(p=>p.maxTotalVideoSeconds),[180,180,300,360,480,600]);
  assert.ok(catalog.every(p=>p.maxVideoSeconds===60 && p.materialsChannel==='whatsapp' && p.scopeApproved && p.specificTerms.includes('90 dias')));
  assert.deepEqual(catalog.map(p=>p.captionsIncluded),[false,false,true,true,true,true]);
  assert.deepEqual(db.sqlite.prepare("SELECT price_cents FROM v2_addons WHERE addon_group='retrospectiva' ORDER BY sort_order").all().map(x=>x.price_cents),[8900,11900,16900,23900,30900,37900]);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM v2_products').get().n,8);
  assert.equal(db.sqlite.prepare("SELECT price_cents FROM v2_product_variants WHERE code='premium_default'").get().price_cents,19000);
  assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM v2_orders').get().n,0);
});
test('Catálogo público de Retrospectivas oculta valores internos e não altera adicionais',async()=>{
  const DB=database(),ctx={waitUntil(){}};
  const response=await worker.fetch(new Request('https://test/api/v3/retrospectivas/catalog'),{DB},ctx);
  assert.equal(response.status,200);
  const data=await response.json();
  assert.equal(data.packages.length,6);
  assert.ok(data.packages.every(p=>!('priceCents' in p)&&!('pointsUnits' in p)&&!p.purchaseAvailable));
  assert.ok(data.packages.every(p=>p.minimumProductionDays===15));
  const addons=DB.sqlite.prepare("SELECT count(*) AS n FROM v2_addons WHERE addon_group='retrospectiva'").get();
  assert.equal(addons.n,6);
  const legacy=await worker.fetch(new Request('https://test/api/v2/catalog'),{DB},ctx);
  assert.equal(legacy.status,200);
});

test('Mini Memórias usa o catálogo V3, inclusive checkout quando liberado, sem modificar pedidos existentes',async()=>{
 const DB=database();const {quoteV3Retrospective}=await import('../src/lib/v3-retrospective-catalog.js');
 const item={productCode:'retrospectiva_050',variantCode:'retrospectiva_050_default',addonCodes:[]};
 await assert.rejects(quoteV3Retrospective(DB,item,{requireSale:true}),/não está liberado/);
 DB.sqlite.exec("UPDATE v3_retrospective_packages SET sale_enabled=1 WHERE code='RETRO_050'");
 const q=await quoteV3Retrospective(DB,item,{requireSale:true});
 assert.equal(q.totalCents,8900);assert.equal(q.variant.config.retrospective.maxPhotos,50);assert.equal(q.variant.config.retrospective.maxVideos,5);
 assert.equal(DB.sqlite.prepare('SELECT COUNT(*) AS n FROM v2_orders').get().n,0);
 assert.equal(DB.sqlite.prepare('SELECT COUNT(*) AS n FROM v2_payments').get().n,0);
});
