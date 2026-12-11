import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveV3InvitePreview} from '../src/lib/v3-service-delivery.js';
const url='https://convites.libriconvites.com.br/festa';
const html=body=>new Response('<html><head>'+body+'</head></html>',{headers:{'content-type':'text/html; charset=utf-8'}});
test('prévia real do convite usa apenas metadados da mesma origem',async()=>{
 let calls=0;
 const image=await resolveV3InvitePreview(url,async(target,opts)=>{
  calls++;assert.equal(target,url);assert.equal(opts.redirect,'error');assert.equal(opts.headers.accept,'text/html');
  return html('<meta content="/festa/capa.webp?a=1&amp;b=2" property="og:image">');
 });
 assert.equal(calls,1);
 assert.equal(image,'https://convites.libriconvites.com.br/festa/capa.webp?a=1&b=2');
});
test('prévia rejeita terceiros, portal de pedidos e redirecionamentos',async()=>{
 let calls=0;
 for(const value of ['http://convites.libriconvites.com.br/festa','https://libriconvites.com.br.evil.test/festa','https://pedidos.libriconvites.com.br/meu-pedido/exemplo']){
  assert.equal(await resolveV3InvitePreview(value,async()=>{calls++;return html('');}),null);
 }
 assert.equal(calls,0);
 for(const body of ['<meta property="og:image" content="https://outro.example/foto.jpg">','<meta property="og:image" content="/api/privado">','<meta property="og:image" content="javascript:alert(1)">','<meta property="og:title" content="Festa">']){
  assert.equal(await resolveV3InvitePreview(url,async()=>html(body)),null);
 }
 assert.equal(await resolveV3InvitePreview(url,async()=>new Response(null,{status:302,headers:{location:'https://outro.example'}})),null);
});
