import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {classifyLanding} from '../public/js/store-funnel.js';
import {handleStoreFunnel,recordStoreStage} from '../src/lib/v3-store-funnel.js';

test('atribuição mantém apenas categorias e não confunde fbclid com anúncio',()=>{
 assert.deepEqual(classifyLanding('?utm_source=instagram&utm_medium=paid_social',''),{source:'instagram',medium:'paid'});
 assert.deepEqual(classifyLanding('?fbclid=abc','https://l.facebook.com/'),{source:'facebook',medium:'referral'});
 assert.deepEqual(classifyLanding('?gclid=abc',''),{source:'google',medium:'paid'});
 assert.deepEqual(classifyLanding('?utm_source=nome-privado',''),{source:'other',medium:'unknown'});
 assert.deepEqual(classifyLanding('','https://evilinstagram.com/'),{source:'other',medium:'referral'});
});

test('origem e modelos: consentimento, primeiro acesso, catálogo e remoção',async()=>{
 const sql=new DatabaseSync(':memory:');
 sql.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE v3_store_journeys(id TEXT PRIMARY KEY,started_at TEXT,last_seen_at TEXT,stage TEXT,stage_mask INTEGER,order_id INTEGER,had_order INTEGER DEFAULT 0);
 CREATE TABLE v2_products(code TEXT PRIMARY KEY);
 INSERT INTO v2_products VALUES('cinematic_video');`);
 sql.exec(readFileSync('migrations/0078_store_attribution.sql','utf8'));
 const db={prepare(query){let values=[];return {bind(...v){values=v;return this},async first(){return sql.prepare(query).get(...values)},async run(){return sql.prepare(query).run(...values)}}},async batch(items){return Promise.all(items.map(x=>x.run()))}};
 const id='a'.repeat(32),url=new URL('https://pedidos.libriconvites.com.br/api/v3/store/stage');
 await recordStoreStage(db,id,'evento');
 const send=async body=>{const request=new Request(url,{method:'POST',headers:{'content-type':'application/json','origin':url.origin,'user-agent':'Mozilla/5.0 iPhone Mobile'},body:JSON.stringify({id,...body})});
 Object.defineProperty(request,'cf',{value:{country:'BR',region:'Goiás',city:'Luziânia'}});
 return handleStoreFunnel(request,{DB:db,ENVIRONMENT:'test'},url);};
 assert.equal((await send({action:'attribution',source:'instagram',medium:'paid'})).status,422);
 assert.equal((await send({action:'attribution',source:'instagram',medium:'paid',consent:'analytics-v2',rawUrl:'not-allowed'})).status,422);
 assert.equal((await send({action:'attribution',source:'instagram',medium:'paid',consent:'analytics-v2'})).status,204);
 assert.equal((await send({action:'attribution',source:'facebook',medium:'organic',consent:'analytics-v2'})).status,204);
 const attr=sql.prepare('SELECT source,medium,country,city,device FROM v3_store_journey_attribution').get();
 assert.equal(attr.source,'instagram');assert.equal(attr.medium,'paid');assert.equal(attr.country,'BR');assert.equal(attr.city,'Luziânia');assert.equal(attr.device,'mobile');
 assert.equal((await send({action:'product',product:'not_catalogued',kind:'view',consent:'analytics-v2'})).status,422);
 for(const kind of ['view','view','select'])assert.equal((await send({action:'product',product:'cinematic_video',kind,consent:'analytics-v2'})).status,204);
 const model=sql.prepare('SELECT viewed,selected FROM v3_store_journey_products').get();
 assert.equal(model.viewed,1);assert.equal(model.selected,1);
 assert.equal((await send({action:'forget_attribution'})).status,204);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM v3_store_journey_attribution').get().n,0);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM v3_store_journey_products').get().n,0);
 sql.close();
});
