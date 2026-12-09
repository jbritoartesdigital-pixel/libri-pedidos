import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from './helpers.mjs';
import {updateV2Variant,updateV2Product,updateV2GalleryItem,createV2GalleryItem} from '../src/lib/v2-store-config.js';
import {listStoreChangeHistory,undoStoreChange} from '../src/lib/v2-store-change-history.js';
import {limitAdminAuthAttempt,requireRecentAdminSession} from '../src/lib/v2-admin-passkey.js';

test('commercial history restores only the current value and never changes orders',async()=>{
 const db=database();
 const row=db.sqlite.prepare('SELECT code,price_cents FROM v2_product_variants WHERE active=1 LIMIT 1').get();
 await updateV2Variant(db,row.code,{priceCents:row.price_cents+100});
 const first=(await listStoreChangeHistory(db)).items.find(x=>x.kind==='variant'&&x.key===row.code);
 assert.equal(first.before.price_cents,row.price_cents);
 await assert.rejects(undoStoreChange(db,first.id,false),/Confirme/);
 await updateV2Variant(db,row.code,{priceCents:row.price_cents+200});
 await assert.rejects(undoStoreChange(db,first.id,true),/mudou/);
 const recent=(await listStoreChangeHistory(db)).items[0];
 await undoStoreChange(db,recent.id,true);
 assert.equal(db.sqlite.prepare('SELECT price_cents FROM v2_product_variants WHERE code=?').get(row.code).price_cents,row.price_cents+100);
 assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM v2_orders').get().n,0);
 const p=db.sqlite.prepare('SELECT code,name FROM v2_products LIMIT 1').get();
 await updateV2Product(db,p.code,{name:p.name,active:true});
});
test('gallery upload is a draft by default and disclosure requires explicit confirmation',async()=>{
 const db=database();const form=new FormData();
 form.set('productCode','interactive_essential');form.set('eventType','birthday');form.set('externalUrl','https://example.com/demo');
 const env={DB:db,FILES:{}};
 const created=await createV2GalleryItem(new Request('https://example.com/gallery',{method:'POST',body:form}),env);
 let row=db.sqlite.prepare('SELECT active,authorization_confirmed_at FROM v2_gallery_items WHERE id=?').get(created.id);
 assert.equal(row.active,0);assert.equal(row.authorization_confirmed_at,null);
 await assert.rejects(updateV2GalleryItem(db,created.id,{active:true}),/autorização/);
 await updateV2GalleryItem(db,created.id,{active:true,authorizationConfirmed:true});
 row=db.sqlite.prepare('SELECT active,authorization_confirmed_at FROM v2_gallery_items WHERE id=?').get(created.id);
 assert.equal(row.active,1);assert.ok(row.authorization_confirmed_at);
 await assert.rejects(updateV2GalleryItem(db,created.id,{externalUrl:'https://example.com/other'}),/autorização/);
 await updateV2GalleryItem(db,created.id,{active:false,externalUrl:'https://example.com/other'});
 assert.equal(db.sqlite.prepare('SELECT authorization_confirmed_at FROM v2_gallery_items WHERE id=?').get(created.id).authorization_confirmed_at,null);
});
test('authentication attempts are atomically limited and fresh session is required',async()=>{
 const db=database(),req=new Request('https://example.com/auth',{headers:{'CF-Connecting-IP':'192.0.2.1'}});
 await limitAdminAuthAttempt(req,{DB:db},'test',2);
 await limitAdminAuthAttempt(req,{DB:db},'test',2);
 await assert.rejects(limitAdminAuthAttempt(req,{DB:db},'test',2),e=>e.status===429);
 assert.equal((await requireRecentAdminSession(req,{DB:db})).status,401);
});
