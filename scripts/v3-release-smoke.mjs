import {readFileSync} from 'node:fs';
const config=JSON.parse(readFileSync('wrangler.jsonc','utf8'));
if(config.vars.LIBRI_V3_CHECKOUT_ENABLED!=='true')process.exit(0);
const base='https://pedidos.libriconvites.com.br';
async function request(path,body){
 const r=await fetch(base+path,{headers:{'cache-control':'no-cache',...(body?{'content-type':'application/json'}:{})},...(body?{method:'POST',body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000)});
 if(!r.ok)throw Error(path+' HTTP '+r.status);return r;
}
const main=await (await request('/pedido')).text();
if(!main.includes('id="v3-app"'))throw Error('Loja principal ainda não é V3.');
// Verify public metadata and actual JPEG with a crawler-like request, without orders.
const previewUrl=base+'/images/libri-store-whatsapp-20261210.jpg';
for(const path of ['/','/pedido','/loja','/pedido/cinematografico-interativo']){
 const response=await fetch(base+path,{headers:{'user-agent':'WhatsApp/2.26.1','cache-control':'no-cache'},signal:AbortSignal.timeout(20000)});
 const html=await response.text();
 if(!response.ok||!html.includes('property="og:image" content="'+previewUrl+'"')||!html.includes('property="og:image:type" content="image/jpeg"'))throw Error('Preview público ausente: '+path+' HTTP '+response.status);
}
const preview=await fetch(previewUrl,{headers:{'user-agent':'WhatsApp/2.26.1','cache-control':'no-cache'},signal:AbortSignal.timeout(20000)});
const image=new Uint8Array(await preview.arrayBuffer());
if(!preview.ok||(preview.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()!=='image/jpeg'||image.length>300*1024||image[0]!==255||image[1]!==216||image[2]!==255)throw Error('JPEG público inválido: HTTP '+preview.status+' / '+image.length+' bytes');
console.log('Preview WhatsApp público validado: '+image.length+' bytes.');
const legacy=await (await request('/pedido?versao=2')).text();
if(legacy.includes('id="v3-app"')||!legacy.includes('client-v2.js'))throw Error('Compatibilidade da loja anterior não confirmada.');
const [atelie,retro]=await Promise.all([request('/api/v2/atelie/catalog').then(r=>r.json()),request('/api/v3/retrospectivas/catalog').then(r=>r.json())]);
if(atelie.packages.filter(p=>p.purchaseAvailable).length!==3||retro.packages.filter(p=>p.purchaseAvailable).length!==6)throw Error('Catálogo incompleto.');
const items=['interactive_essential','atelie_essencia','retrospectiva_070'].map(productCode=>({productCode,variantCode:productCode+'_default',addonCodes:[]}));
const terms=await (await request('/api/v3/cart/terms',{items,eventType:'birthday',eventSubtype:'Aniversário adulto',paymentMethod:'pix'})).json();
if(terms.checkoutEnabled!==true||!terms.terms?.general?.version||terms.terms.services.length!==2)throw Error('Checkout V3 ou aceites não disponíveis.');
console.log('Loja principal V3, compatibilidade V2, catálogos e checkout triplo verificados sem pagamento.');
