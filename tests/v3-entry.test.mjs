import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('V3 preview has a dedicated route; V2 store, admin and customer routes remain intact', () => {
  const worker = source('src/index.js');
  assert.match(worker, /\['\/loja','\/loja\/'/);
  assert.match(worker, /'\/pedido-v3'/);
  assert.match(worker, /'\/client-v3\.html'/);
  assert.match(worker, /isClientV2Page\(/);
  assert.match(worker, /isAdminV2Page\(/);
  assert.match(worker, /handleCustomerV2Api\(/);
});

test('V3 preview is noindex and loads its own assets', () => {
  const html = source('public/client-v3.html');
  assert.match(html, /index,follow/);
  assert.match(html, /rel="canonical"/);
  assert.match(html, /client-v3\.css/);
  assert.match(html, /client-v3\.js/);
  assert.doesNotMatch(html, /versao=2|versão anterior|Loja atual/i);
  assert.doesNotMatch(source('public/js/client-v3.js'), /href="\/pedido\?versao=2"/);
});

test('V3 reads live catalogue and uses integrated checkout for single and combined carts', () => {
  const js = source('public/js/client-v3.js');
  assert.match(js, /\/api\/v2\/catalog/);
  assert.match(js, /\/api\/v2\/quote/);
  assert.match(js, /mountV3Checkout\(root,\{(?:editorial:[^,]+,)?items:state\.cartItems/);
  assert.doesNotMatch(js, /window\.location\.assign\('\/pedido'\)/);
  assert.doesNotMatch(js, /mountAtelieCheckout\(/);
  assert.doesNotMatch(js, /\/api\/v2\/checkout\/start/);
  assert.doesNotMatch(js, /fetch\(['"]\/api\/v2\/payments/);
  assert.match(js, /state\.eventType/);
  assert.match(js, /state\.addonCodes/);
});

test('V3 provides the free WhatsApp confirmation and avoids duplicating Moments filter', () => {
  const js = source('public/js/client-v3.js');
  assert.match(js, /R\$ 0,00/);
  assert.match(js, /Formulário de confirmação de presença personalizado/);
  assert.match(js, /hasGroup\('moments'\)/);
  assert.match(js, /c!=='custom_filter'/);
});

test('V3 excludes commercial claims for non-configured products and supports reduced motion', () => {
  const js = source('public/js/client-v3.js');
  const css = source('public/css/client-v3.css');
  assert.match(js, /Contratação em preparação/);
  assert.match(js, /item\.scopeApproved/);
  assert.match(js, /Não vamos prometer entregas antes disso/);
  assert.match(js, /prefers-reduced-motion: reduce/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});

import worker from '../src/index.js';
test('release switches ordinary storefront links, preserving explicit legacy and direct orders',async()=>{
 const env={LIBRI_V3_CHECKOUT_ENABLED:'true',ASSETS:{fetch:async r=>new Response(new URL(r.url).pathname)}};
 for(const [path,asset] of [['/pedido','/client-v3.html'],['/pedido?utm_source=instagram','/client-v3.html'],['/pedido?catalogo=convites&ocasiao=wedding','/client-v3.html'],['/pedido?lojaEtapa=detail','/client-v3.html'],['/pedido?versao=2&catalogo=convites','/client-v2.html'],['/pedido?versao=2','/client-v2.html'],['/pedido?simular=1','/client-v2.html'],['/pedido?evento=birthday','/client-v2.html'],['/pedido/cinematografico-interativo?cenas=3&versao=2','/client-v2.html'],['/pedido/manual/ord_'+'a'.repeat(36),'/client-v2.html'],['/meu-pedido/ord_'+'a'.repeat(36),'/client-v2.html'],['/admin-v2','/admin-v2.html']]){
  const r=await worker.fetch(new Request('https://test'+path),env,{waitUntil(){}});assert.equal(await r.text(),asset,path);
 }
 const disabled=await worker.fetch(new Request('https://test/pedido'),{...env,LIBRI_V3_CHECKOUT_ENABLED:'false'},{waitUntil(){}});assert.equal(await disabled.text(),'/client-v2.html');
});

test('old public model URLs redirect to V3, preserving scene count and attribution',async()=>{
 const env={LIBRI_V3_CHECKOUT_ENABLED:'true',ASSETS:{fetch:async r=>new Response(new URL(r.url).pathname)}};
 const models={'cinematografico-video':'cinematic_video','cinematografico-interativo':'cinematic_interactive','interativo':'interactive_essential','interativo-animado':'interactive_animated','interativo-gif':'interactive_gif','livro':'book','infinito':'infinite','premium':'premium'};
 for(const [slug,code] of Object.entries(models)){
  const response=await worker.fetch(new Request('https://test/pedido/'+slug+'/?cenas=3&utm_source=whatsapp'),env,{waitUntil(){}});
  assert.equal(response.status,302);const target=new URL(response.headers.get('location'));assert.equal(target.pathname,'/loja');assert.equal(target.searchParams.get('modelo'),code);assert.equal(target.searchParams.get('cenas'),'3');assert.equal(target.searchParams.get('utm_source'),'whatsapp');
 }
 const legacy=await worker.fetch(new Request('https://test/pedido/cinematografico-interativo?cenas=3&versao=2'),env,{waitUntil(){}});assert.equal(await legacy.text(),'/client-v2.html');
});
