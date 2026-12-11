import test from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {orderShareMeta,renderOrderSharePng,orderShareInfo} from '../src/lib/v3-order-share.js';
const token='ord_'+'a'.repeat(36),coupon={code:'TESTE123',discountType:'percent',discountValue:5,validUntil:'2099-12-11T13:00:00Z'};
test('metadata contains shareable coupon, no private order details; neutral when unavailable',()=>{
 const m=orderShareMeta({delivered:true,coupon,customerName:'PRIVATE',honoreeName:'PRIVATE'},token);
 assert.match(m,/Sua criação está pronta!/);assert.match(m,/conferir sua entrega/);assert.match(m,/preview\.png\?entrega=2/);assert.doesNotMatch(m,/PRIVATE|TESTE123/);
 assert.match(orderShareMeta({delivered:false,coupon},token),/Sua área exclusiva/);assert.match(orderShareMeta({delivered:false,coupon},token),/preview\.png\?area=2/);assert.doesNotMatch(orderShareMeta({delivered:false,coupon},token),/TESTE123|Sua criação está pronta/);
 assert.doesNotMatch(orderShareMeta({delivered:true,coupon:{...coupon,validUntil:'2000-01-01'}},token),/TESTE123/);
});
test('coupon preview is a real 1200x630 PNG with distinct content',async()=>{
 const b=Buffer.from(await renderOrderSharePng({delivered:true,coupon})),n=Buffer.from(await renderOrderSharePng({delivered:true,coupon:null}));
 assert.equal(b.subarray(0,8).toString('hex'),'89504e470d0a1a0a');assert.equal(b.readUInt32BE(16),1200);assert.equal(b.readUInt32BE(20),630);
 const len=b.readUInt32BE(33);assert.equal(b.subarray(37,41).toString(),'IDAT');assert.equal(inflateSync(b.subarray(41,41+len)).length,(1200*3+1)*630);assert.notDeepEqual(b,n);
});
test('invalid or inaccessible order fails closed',async()=>{
 assert.deepEqual(await orderShareInfo(null,'invalid',true),{delivered:false,coupon:null});assert.deepEqual(await orderShareInfo(null,token,true),{delivered:false,coupon:null});assert.deepEqual(await orderShareInfo({prepare(){throw new Error('must not query DB before delivery mode');}},token),{delivered:false,coupon:null});
});

test('an ordinary link never renders a coupon even with a delivered coupon payload',async()=>{const a=await renderOrderSharePng({delivered:false,coupon}),b=await renderOrderSharePng({delivered:false,coupon:null});assert.deepEqual(a,b);assert.notDeepEqual(a,await renderOrderSharePng({delivered:true,coupon:null}));});
