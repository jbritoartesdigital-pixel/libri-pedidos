import test from 'node:test';
import assert from 'node:assert/strict';
import {commercialEntryCode,commercialEventAllowed,storeEventAllowed} from '../public/js/client-v3-commercial-entry.js';
import {readFileSync} from 'node:fs';
test('commercial links only select live invitation products, never prices or hidden items',()=>{
 const rows=[{code:'cinematic_video',variants:[{code:'cinematic_video_1'}]},{code:'book',variants:[]},{code:'atelie_essencia',variants:[{}]}];
 assert.equal(commercialEntryCode('cinematic_video',rows),'cinematic_video');
 for(const c of ['book','atelie_essencia','cinematic_video_1','<script>',null])assert.equal(commercialEntryCode(c,rows),'');
});
test('commercial links respect existing event restrictions',()=>{
 assert.equal(commercialEventAllowed('book','birthday'),false);
 assert.equal(commercialEventAllowed('book','wedding'),true);
 assert.equal(commercialEventAllowed('infinite','15_years'),true);
 assert.equal(commercialEventAllowed('infinite','celebration'),false);
 assert.equal(commercialEventAllowed('cinematic_video','birthday'),true);
 assert.equal(commercialEventAllowed('cinematic_video','invalid'),false);
});
test('commercial projection is read-only and allows only the institutional origins',()=>{
 const s=readFileSync(new URL('../src/routes/public-v2.js',import.meta.url),'utf8');
 const code=s.slice(s.indexOf("path === '/api/v2/commercial-catalog'"),s.indexOf('CATÁLOGO V2',s.indexOf("path === '/api/v2/commercial-catalog'")));
 assert.match(code,/loadV2Catalog\(env.DB\)/);
 assert.match(code,/priceCents:v.priceCents/);
 assert.match(code,/https:\/\/libriconvites\.com\.br/);
 assert.doesNotMatch(code,/pointsUnits|INSERT|UPDATE|DELETE|Access-Control-Allow-Credentials/);
});

import worker from '../src/index.js';
import {database} from './helpers.mjs';
test('live catalogue projection reflects the active database, never internal settings or customers',async()=>{
 const DB=database(),env={DB},ctx={waitUntil(){}};
 try{
  const get=async origin=>worker.fetch(new Request('https://test/api/v2/commercial-catalog',{headers:{origin}}),env,ctx);
  let response=await get('https://libriconvites.com.br');assert.equal(response.status,200);
  assert.equal(response.headers.get('access-control-allow-origin'),'https://libriconvites.com.br');
  assert.equal(response.headers.get('access-control-allow-credentials'),null);
  const data=await response.json();
  assert.equal(data.products.length,8);
  assert.equal(data.products.find(p=>p.code==='premium').variants[0].priceCents,19000);
  assert.deepEqual(Object.keys(data).sort(),['ok','products']);
  const essential=data.products.find(p=>p.code==='interactive_essential');
  assert.equal(essential.variants[0].priceCents,3500);
  assert.deepEqual(Object.keys(essential.variants[0]).sort(),['code','label','priceCents','sceneCount']);
  DB.sqlite.prepare("UPDATE v2_product_variants SET price_cents=4321 WHERE code='interactive_essential_default'").run();
  const changed=await (await get('https://libriconvites.com.br')).json();
  assert.equal(changed.products.find(p=>p.code==='interactive_essential').variants[0].priceCents,4321);
  response=await get('https://untrusted.example');assert.equal(response.headers.get('access-control-allow-origin'),null);
  assert.equal(DB.sqlite.prepare('SELECT COUNT(*) AS n FROM v2_orders').get().n,0);
  assert.equal(DB.sqlite.prepare('SELECT COUNT(*) AS n FROM v2_payments').get().n,0);
 }finally{DB.sqlite.close();}
});

test('storefront assortment follows the four approved categories without altering legacy rules',()=>{
 const codes=['cinematic_video','cinematic_interactive','interactive_essential','interactive_gif','interactive_animated','book','infinite','premium'];
 const list=e=>codes.filter(c=>storeEventAllowed(c,e));
 assert.deepEqual(list('birthday'),['cinematic_video','cinematic_interactive','interactive_essential','interactive_gif','interactive_animated']);
 assert.deepEqual(list('15_years'),['cinematic_video','cinematic_interactive','interactive_essential','interactive_animated','infinite']);
 assert.deepEqual(list('wedding'),['interactive_essential','book','infinite','premium']);
 for(const e of ['birthday_adult','celebration','baptism','graduation','corporate','other'])assert.deepEqual(list(e),codes.slice(0,7));
 assert.deepEqual(list('unknown'),[]);
 assert.equal(commercialEventAllowed('book','birthday'),false);
});
