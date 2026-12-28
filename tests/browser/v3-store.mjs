import {handleAdminContractsV2Api} from '../../src/routes/admin-contracts-v2.js';
import {startV2Checkout} from '../../src/lib/v2-checkout.js';
import {guardV3LegacyAdmin} from '../../src/lib/v3-legacy-guard.js';
import {handleAdminOrderZipV2Api} from '../../src/routes/admin-order-zip-v2.js';
import {handleStoreFunnel,getStoreFunnel} from '../../src/lib/v3-store-funnel.js';
// Real Chromium, actual public JS/CSS and server catalogue, isolated SQLite.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {mkdir,copyFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {database,day,providerMock} from '../helpers.mjs';
import {handleCustomerBriefingV3Api,handleAdminBriefingV3Api} from '../../src/routes/briefing-v3.js';
import {handleAdminV2CoreApi} from '../../src/routes/admin-v2-core.js';
import {handleAdminStoreConfigV2Api} from '../../src/routes/admin-store-config-v2.js';
import {handleAdminFinanceV2Api} from '../../src/routes/admin-finance-v2.js';
import {handleAdminAgendaV2Api} from '../../src/routes/admin-agenda-v2.js';
import {handleAdminNotificationsV2Api} from '../../src/routes/admin-notifications-v2.js';
import {previewV3ManualOrder,createV3ManualOrder} from '../../src/lib/v3-order-revisions.js';
import {getV3CheckoutTerms,startV3Checkout} from '../../src/lib/v3-checkout.js';
import {previewV3CartDelivery} from '../../src/lib/v3-cart-delivery.js';
import {syncMercadoPagoOrder} from '../../src/lib/v2-mercadopago.js';
import {randomToken} from '../../src/lib/http.js';
import {handlePublicV2Api} from '../../src/routes/public-v2.js';
import {handlePublicCartV3Api} from '../../src/routes/public-cart-v3.js';
import {setAtelieSaleStatus} from '../../src/lib/v3-atelie-release.js';
import {saveBlackLibriCampaign} from '../../src/lib/v2-black-libri-admin.js';
const {chromium}=await import(pathToFileURL(process.env.LIBRI_PLAYWRIGHT_MODULE).href);
const db=database();await setAtelieSaleStatus(db,'essencia',true);
db.sqlite.exec("INSERT INTO v2_settings(key,value) VALUES('libri_whatsapp','5561000000000') ON CONFLICT(key) DO UPDATE SET value=excluded.value");
db.sqlite.exec("UPDATE v3_retrospective_packages SET sale_enabled=1 WHERE code IN ('RETRO_050','RETRO_070')");
const env={DB:db,LIBRI_V3_CHECKOUT_ENABLED:'false'};
// Isolated, synthetic campaign; never touches production or a payment provider.
const blackDb=database();const blackEnv={DB:blackDb,LIBRI_V3_CHECKOUT_ENABLED:'true',LIBRI_V3_BLACK_LIBRI_ENABLED:'true'};
await saveBlackLibriCampaign(blackEnv,{adminEnabled:true,complianceConfirmed:true,authorizationReference:'TESTE-INTERNO',adminNote:'Dados sintéticos',validFrom:'2020-01-01',validUntil:'2030-12-31'});
blackDb.sqlite.exec("UPDATE v2_black_libri_prizes SET enabled=CASE WHEN code='save_static' THEN 1 ELSE 0 END");
const allowed=new Set(['/api/v2/catalog','/api/v2/gallery','/api/v2/atelie/catalog','/api/v2/quote','/api/v3/retrospectivas/catalog','/api/v3/extras/catalog','/api/v3/cart/quote','/api/v3/cart/terms','/api/v3/cart/delivery-options','/api/v3/store/stage']);
// Separate fixture database: actual checkout and payment synchronizer, but
// the provider is fully mocked and fetch is restored before serving Chromium.
const fixtureDb=database();await setAtelieSaleStatus(fixtureDb,'essencia',true);
fixtureDb.sqlite.exec("UPDATE v3_retrospective_packages SET sale_enabled=1 WHERE code='RETRO_070'");
const fixtureEnv={DB:fixtureDb,LIBRI_V3_CHECKOUT_ENABLED:'true',LIBRI_V3_ADMIN_PAYMENT_ENABLED:'true',MERCADO_PAGO_ACCESS_TOKEN:'TEST-token'};
const items=[{productCode:'interactive_essential',variantCode:'interactive_essential_default',addonCodes:[]},{productCode:'atelie_essencia',variantCode:'atelie_essencia_default',addonCodes:[]},{productCode:'retrospectiva_070',variantCode:'retrospectiva_070_default',addonCodes:[]}];
const selection={items,eventType:'birthday',eventSubtype:'Aniversário adulto',eventDate:day(65),paymentMethod:'pix'};
const terms=await getV3CheckoutTerms(fixtureDb,selection),preview=await previewV3CartDelivery(fixtureDb,selection);
const originalFetch=globalThis.fetch;let paidFixture,unpaidFixture,mockFetch;
try{
 const mp=providerMock({mock:{method:(obj,key,fn)=>{obj[key]=fn;}}});
 const make=async(name,phone)=>startV3Checkout(new Request('https://test/api/v3/cart/checkout'),fixtureEnv,{...selection,customer:{name,whatsapp:phone,email:''},honoreeName:name,clientRequestId:randomToken(),termsAccepted:true,termsVersion:terms.general.version,atelieTermsAccepted:true,atelieTermsVersion:terms.services.find(x=>x.family==='identidade_visual').version,retrospectiveTermsAccepted:true,retrospectiveTermsVersion:terms.services.find(x=>x.family==='retrospectiva').version,deliveryWindow:preview.delivery.options[0],expectedTotalCents:preview.quote.totalCents});
 paidFixture=await make('Festa teste integrada','5561999999999');mp.approve(paidFixture.providerOrderId);await syncMercadoPagoOrder(fixtureEnv,paidFixture.providerOrderId);
 unpaidFixture=await make('Festa teste pendente','5561888888888');assert.equal(mp.posts,2);mockFetch=globalThis.fetch;
}finally{globalThis.fetch=originalFetch;}
const storedUploads=new Map();
const readEnv={DB:fixtureDb,LIBRI_V3_ADMIN_PAYMENT_ENABLED:'true',FILES:{put:async(key,stream)=>storedUploads.set(key,await new Response(stream).arrayBuffer()),delete:async key=>storedUploads.delete(key),get:async key=>storedUploads.has(key)?{body:storedUploads.get(key)}:null}};
const legacyDb=database(),legacyEnv={DB:legacyDb,MERCADO_PAGO_ACCESS_TOKEN:'TEST-token'};let legacyFixture;
try{
 const mp=providerMock({mock:{method:(obj,key,fn)=>{obj[key]=fn;}}});
 const termsVersion=legacyDb.sqlite.prepare('SELECT version FROM v2_terms_versions WHERE active=1').get().version;
 legacyFixture=await startV2Checkout(new Request('https://test/api/v2/checkout/start'),legacyEnv,{clientRequestId:randomToken(),customer:{name:'Cliente legado',whatsapp:'5561777777777',email:'legacy@example.com'},event:{honoreeName:'Festa teste legada',type:'birthday',subtype:'Aniversário adulto',date:day(65)},selection:{productCode:'interactive_essential',paymentMethod:'pix'},deliveryWindow:{start:day(10),end:day(12)},termsAccepted:true,termsVersion,paymentMethod:'pix'});
 mp.approve(legacyFixture.payment.providerOrderId);await syncMercadoPagoOrder(legacyEnv,legacyFixture.payment.providerOrderId);
 // Avoid a code collision with the V3 fixture database.
 legacyDb.sqlite.prepare("UPDATE v2_orders SET order_code='LIBRI-987654' WHERE order_code=?").run(legacyFixture.order.code);
}finally{globalThis.fetch=originalFetch;}
const manualDb=database();
const manualEnv={DB:manualDb,LIBRI_V3_CHECKOUT_ENABLED:'true',LIBRI_V3_BLACK_LIBRI_ENABLED:'true',LIBRI_V3_ADMIN_PAYMENT_ENABLED:'true',MERCADO_PAGO_ACCESS_TOKEN:'TEST-token'};
await saveBlackLibriCampaign(manualEnv,{adminEnabled:true,complianceConfirmed:true,authorizationReference:'TESTE-INTERNO',adminNote:'Dados sintéticos',validFrom:'2020-01-01',validUntil:'2030-12-31'});
manualDb.sqlite.exec("UPDATE v2_black_libri_prizes SET enabled=CASE WHEN code='save_static' THEN 1 ELSE 0 END");
const manualInput={customer:{name:'Cliente manual',whatsapp:'+351 912345678',email:''},event:{type:'birthday',honoreeName:'Vicente teste',date:day(65)},items:[{productCode:'interactive_essential',variantCode:'interactive_essential_default',addonCodes:[]}],paymentMethod:'pix',depositPercent:50,reason:'Entrada autorizada pelo atendimento'};
manualInput.manualDiscountCents=500;
 const manualPreview=await previewV3ManualOrder(manualDb,manualInput);
 assert.equal(manualPreview.manualDiscountAppliedCents,500);
const manualFixture=await createV3ManualOrder(manualEnv,{...manualInput,deliveryWindow:manualPreview.options[0],expectedTotalCents:manualPreview.totalCents,requestKey:randomToken(),confirmed:true});
manualFixture.publicToken=manualFixture.customerAreaPath.split('/').pop();
let manualMP,manualFetch;
try{manualMP=providerMock({mock:{method:(obj,key,fn)=>{obj[key]=fn;}}});manualFetch=globalThis.fetch;}finally{globalThis.fetch=originalFetch;}

let blocked=0;
const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://127.0.0.1:'+server.address().port);
  if(url.pathname.startsWith('/api/')){
   const chunks=[];for await(const c of req)chunks.push(c);
   const request=new Request(url,{method:req.method,headers:req.headers,...(req.method==='GET'?{}:{body:Buffer.concat(chunks)})});
   let result;
   if(url.pathname==='/api/v3/store/stage')result=await handleStoreFunnel(request,readEnv,url);
   else if(req.headers['x-libri-test-black']==='1'&&['/api/v3/cart/quote','/api/v3/cart/terms','/api/v3/cart/delivery-options','/api/v3/cart/black/status','/api/v3/cart/black/reveal','/api/v3/cart/black/preview'].includes(url.pathname))result=await handlePublicCartV3Api(request,blackEnv,url);
   else if(allowed.has(url.pathname))result=await (url.pathname.startsWith('/api/v3/')?handlePublicCartV3Api(request,env,url):handlePublicV2Api(request,env,url));
   else if(url.pathname==='/api/admin/v2/auth/status'&&req.method==='GET')result=Response.json({ok:true,auth:{authenticated:true}});
   // Test-only authentication fixture, never in the Worker. Restrict local
   // administrative access to read-only central, notifications and fixture.
   else if(req.method==='GET'&&['/api/admin/v2/central','/api/admin/v2/production','/api/admin/v2/orders/search','/api/admin/v2/followups'].includes(url.pathname))result=await handleAdminV2CoreApi(request,readEnv,url);
   else if(['/api/admin/v2/store-config/storefront','/api/admin/v2/store-config/storefront/publish'].includes(url.pathname))result=await handleAdminStoreConfigV2Api(request,env,url);
   else if(req.method==='GET'&&['/api/admin/v2/store-config','/api/admin/v2/store-config/v3/retrospectives','/api/admin/v2/store-config/history'].includes(url.pathname))result=await handleAdminStoreConfigV2Api(request,readEnv,url);
   else if(req.method==='GET'&&url.pathname==='/api/admin/v2/finance')result=await handleAdminFinanceV2Api(request,readEnv,url);
   else if(req.method==='GET'&&['/api/admin/v2/agenda','/api/admin/v2/agenda/cascade'].includes(url.pathname))result=await handleAdminAgendaV2Api(request,readEnv,url);
   else if(req.method==='GET'&&url.pathname==='/api/admin/v2/orders/v3/manual/catalog')result=await handleAdminBriefingV3Api(request,readEnv,url);
   else if(req.method==='GET'&&url.pathname==='/api/admin/v2/notifications')result=await handleAdminNotificationsV2Api(request,readEnv,url);
   else if(req.method==='GET'&&url.pathname==='/api/admin/v2/orders/'+paidFixture.orderCode+'/download-folder'){
     const zipEnv={...readEnv,FILES:{get:async()=>null}};
     result=await guardV3LegacyAdmin(request,zipEnv.DB,url)||await handleAdminOrderZipV2Api(request,zipEnv,url);
   }
   else if(req.method==='GET'&&url.pathname==='/api/admin/v2/orders/LIBRI-987654/v3/briefing')result=await handleAdminBriefingV3Api(request,legacyEnv,url);
   else if(req.method==='GET'&&url.pathname==='/api/admin/v2/orders/LIBRI-987654')result=await handleAdminV2CoreApi(request,legacyEnv,url);
   else if(req.method==='GET'&&url.pathname==='/api/admin/v2/orders/LIBRI-987654/contracts')result=await handleAdminContractsV2Api(request,legacyEnv,url);
   else if(req.method==='GET'&&url.pathname==='/api/admin/v2/orders/'+paidFixture.orderCode+'/v3/briefing')result=await handleAdminBriefingV3Api(request,readEnv,url);
   else if(url.pathname.startsWith('/api/v2/customer-area/'+manualFixture.publicToken+'/v3/')){globalThis.fetch=manualFetch;try{result=await handleCustomerBriefingV3Api(request,manualEnv,url);}finally{globalThis.fetch=originalFetch;}}
   else if([paidFixture,unpaidFixture].some(o=>url.pathname==='/api/v2/customer-area/'+o.publicToken+'/v3/briefing')&&req.method==='GET')result=await handleCustomerBriefingV3Api(request,readEnv,url);
   else if(url.pathname.startsWith('/api/v2/customer-area/'+paidFixture.publicToken+'/v3/briefing/convite/uploads')&&['POST','DELETE'].includes(req.method)){if(req.method==='POST')await new Promise(r=>setTimeout(r,500));result=await handleCustomerBriefingV3Api(request,readEnv,url);}
   else if(['/shared','/convite'].some(s=>url.pathname==='/api/v2/customer-area/'+paidFixture.publicToken+'/v3/briefing'+s)&&req.method==='PATCH'){if(req.headers['x-libri-test-slow-draft']==='1')await new Promise(r=>setTimeout(r,650));result=await handleCustomerBriefingV3Api(request,readEnv,url);}
   else if(url.pathname==='/api/v3/cart/recover'&&req.method==='POST'){const body=await request.clone().json();assert.ok([paidFixture,unpaidFixture,manualFixture].some(o=>o.publicToken===body.publicToken));const manual=body.publicToken===manualFixture.publicToken;globalThis.fetch=manual?manualFetch:mockFetch;try{result=await handlePublicCartV3Api(request,manual?manualEnv:fixtureEnv,url);}finally{globalThis.fetch=originalFetch;}}
   else {blocked++;console.error('Unexpected test API',req.method,url.pathname);res.writeHead(403);res.end('Test: route not allowed');return;}
   res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));return;
  }
  const p=url.pathname==='/loja'?'client-v3.html':url.pathname==='/admin-v2'?'admin-v2.html':url.pathname.startsWith('/meu-pedido/')?'client-v2.html':url.pathname.slice(1);
  if(!/^images\/libri-capas-20261211\/[a-z-]+\.webp$/.test(p)&&!/^images\/store-gallery\/(?:manifest\.json|[a-z0-9-]+\.(?:mp4|webp))$/.test(p)&&!/^images\/store-covers\/[a-z0-9-]+\/[a-z0-9_-]+\.webp$/.test(p)&&!/^(client-v[23]\.html|admin-v2\.html|admin-manifest-v2\.webmanifest|(?:js|css|images|fonts)\/[a-z0-9_.-]+)$/.test(p)){res.writeHead(404);res.end();return;}
  const mime=p.endsWith('.json')?'application/json':p.endsWith('.js')?'text/javascript':p.endsWith('.css')?'text/css':p.endsWith('.png')?'image/png':/\.jpe?g$/i.test(p)?'image/jpeg':p.endsWith('.avif')?'image/avif':p.endsWith('.webp')?'image/webp':p.endsWith('.mp4')?'video/mp4':p.endsWith('.ttf')?'font/ttf':'text/html';
  res.writeHead(200,{'content-type':mime});res.end(await readFile(path.join('public',p)));
 }catch(e){console.error(e);if(!res.headersSent)res.writeHead(500);res.end('fixture error');}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true});
const errors=[];await mkdir('artifacts/v3-browser',{recursive:true});await copyFile('public/images/libri-store-whatsapp-20261210.jpg','artifacts/v3-browser/libri-store-whatsapp-20261210.jpg');
async function pageFor(width,height,preferredName='',consent='deny'){
 const context=await browser.newContext({viewport:{width,height},reducedMotion:'reduce'});
 // No outgoing requests to production or payment providers.
 await context.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
 if(consent==='allow_named')await context.addInitScript(()=>localStorage.setItem('libriPrivacyV1','allow_named'));const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/loja?fluxo=guiado');await page.locator('.libri-showcase').waitFor();if(preferredName){await page.locator('.libri-showcase-personal summary').click();await page.locator('#v3-welcome-name').fill(preferredName);await page.locator('#v3-welcome-form button[type="submit"]').click();await page.locator('.v3-title').filter({hasText:preferredName}).waitFor();assert.equal(await page.evaluate(name=>JSON.stringify(localStorage.getItem('libriV3Draft')).includes(name),preferredName),false);}else await page.locator('[data-action="welcome-skip"]').click();await page.locator('[data-action="event"]').first().waitFor();assert.equal(await page.locator('a[href*="versao=2"]').count(),0);assert.equal(await page.locator('#v3-live-basket').isVisible(),false);
 if(consent!=='allow_named'){assert.equal(await page.locator('.libri-privacy-banner .libri-privacy-actions button').count(),2);await page.locator('.libri-privacy-banner [data-privacy="'+consent+'"]').click();}
 assert.equal(await page.evaluate(()=>localStorage.getItem('libriPrivacyV1')),consent);
 return {context,page};
}
const click=(p,a,v)=>p.locator('[data-action="'+a+'"]'+(v?'[data-value="'+v+'"]':'')).first().click();
async function invite(p,fromCreation=false){
 if(!fromCreation){await click(p,'event','birthday');}await click(p,'creation','invitation');await click(p,'intent','simple');
 await click(p,'product','interactive_essential');
 await p.locator('[data-action="guided-options"]').first().waitFor();
 await click(p,'guided-options');await p.locator('#v3-modal [data-action="guided-addon"]').first().waitFor();
 const question=await p.locator('.v3-title').innerText();
 await p.locator('#v3-modal [data-action="guided-addon"]').first().click();
 await p.locator('#v3-modal').waitFor({state:'hidden'});
 await p.locator('.v3-optional-card.is-selected').waitFor();assert.equal(await p.locator('.v3-title').innerText(),question);
 // Optional additions stay on one screen; no sequential upsell.
 const confirmation=p.locator('[data-action="guided-options"][data-value="confirmation"]');await confirmation.click();await confirmation.and(p.locator('[aria-pressed="true"]')).waitFor();assert.equal(await p.locator('#v3-modal').isVisible(),false);await confirmation.click();await confirmation.and(p.locator('[aria-pressed="false"]')).waitFor();
 await p.locator('[data-action="guided-back"]').waitFor();await click(p,'guided-finish');
 await p.locator('#v3-modal [data-action="dismiss-offer"],#v3-modal [data-action="added-view"]').first().waitFor();if(await p.locator('[data-action="dismiss-offer"]').count())await click(p,'dismiss-offer');await click(p,'added-view');
 await p.locator('[data-action="cart-unified-checkout"]').waitFor();
}
async function checkout(p){
 assert.equal(await p.locator('[data-action="cart-delivery"]').count(),0);
 assert.equal(await p.locator('#v3CartEventDate').count(),0);
 await click(p,'cart-unified-checkout');
 await p.locator('#v3-unified-checkout, [data-action="shop-suggestions-skip"], [data-action="shop-addons-continue"]').first().waitFor();if(await p.locator('[data-action="shop-addons-continue"]').isVisible()){await click(p,'shop-addons-continue');await p.locator('#v3-unified-checkout, [data-action="shop-suggestions-skip"]').first().waitFor();}if(await p.locator('[data-action="shop-suggestions-skip"]').isVisible())await click(p,'shop-suggestions-skip');
 await p.locator('#v3-unified-checkout').waitFor();await p.locator('#v3-app[aria-busy="false"]').waitFor();
 if(await p.locator('.shop-checkout-editorial').count()){
  assert.equal(await p.locator('.shop-checkout-column').count(),2);
  assert.equal(await p.locator('#v3-unified-checkout>fieldset').evaluate(el=>getComputedStyle(el).overflowY),'visible');
  assert.equal(await p.locator('#v3-coupon-details summary').innerText(),'Tenho um cupom de desconto');
  assert.ok(await p.locator('#v3-coupon-details').evaluate(el=>parseFloat(getComputedStyle(el).borderTopWidth)>0));
 }
 await p.locator('#v3c-eventDate').fill(day(65));
 await p.locator('#v3-app[aria-busy="false"]').waitFor();
 await p.screenshot({path:'artifacts/v3-browser/checkout-before-agenda-'+p.viewportSize().width+'.png',fullPage:true});
 assert.equal(await p.locator('[data-v3-checkout="agenda"]').count(),0);
 assert.equal(await p.locator('[name="email"]').count(),0);
 await p.locator('[name="deliveryWindow"]').first().waitFor();assert.ok(await p.locator('[name="deliveryWindow"]').count()<=3);assert.equal(await p.locator('[name="requestedDeliveryEnd"]').count(),0);
 await p.locator('#v3-app[aria-busy="false"]').waitFor();await p.waitForFunction(()=>{const el=document.querySelector('.v3-checkout-block h2');return el&&getComputedStyle(el).fontFamily.includes('Georgia')});
 assert.equal(await p.locator('#v3-unified-checkout button[type="submit"]').isDisabled(),true);await p.locator('#v3-theme-toggle').click();assert.equal(await p.locator('html').getAttribute('data-v3-theme'),'dark');assert.equal(await p.locator('#v3c-eventDate').inputValue(),day(65));assert.ok(await p.locator('#v3c-eventDate').evaluate(el=>{const style=getComputedStyle(el);const luminance=color=>{const rgb=color.match(/\d+(?:\.\d+)?/g).slice(0,3).map(Number).map(n=>{const x=n/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;});return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];};const bg=luminance(style.backgroundColor),fg=luminance(style.color);return bg<.12&&(Math.max(bg,fg)+.05)/(Math.min(bg,fg)+.05)>=4.5;}),'Campo no modo escuro deve preservar contraste de leitura');await p.locator('#v3-theme-toggle').click();
 assert.equal(new URL(p.url()).pathname,'/loja');
}
async function smoke(galleryOnly=false){
 const manifest=JSON.parse(await readFile('public/images/store-gallery/manifest.json','utf8'));
 assert.equal(manifest.ids.length,21);
 for(const width of [390,1280]){
  const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'});
  context.setDefaultTimeout(8000);context.setDefaultNavigationTimeout(12000);
  await context.addInitScript(()=>localStorage.setItem('libriPrivacyV1','deny'));
  await context.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  try{
   await page.goto(origin+'/loja',{waitUntil:'domcontentloaded'});
   await page.locator('[data-shop-view="home"]').waitFor();
   assert.equal(await page.locator('.shop-family-card').count(),3);assert.equal(await page.locator('.shop-collection-hint').count(),1);
   assert.equal(await page.locator('.shop-family-card .shop-product-link').count(),3);
   assert.equal(await page.locator('.shop-faq-group').count(),5);
   assert.deepEqual(await page.locator('.shop-faq-question summary').allTextContents(),["Como faço meu pedido?","Os modelos são personalizados?","Posso contratar mais de um serviço?","Tenho desconto ao contratar mais de um serviço?","Meu filho pode aparecer no convite animado?","Qual a diferença entre convite em vídeo e interativo?","Preciso instalar algum aplicativo?","Posso escolher qualquer tema para meu convite?","Meu filho pode aparecer junto com os personagens favoritos dele?","Como funciona a confirmação de presença?","Posso incluir sugestões de presentes no convite?","Meu convite interativo tem prazo de validade?","A identidade visual inclui produtos impressos?","Posso contratar uma identidade sem mascotinho?","Como envio as fotos da retrospectiva?","Quanto tempo terá minha retrospectiva?","Qual é o prazo de entrega?","Minha festa está próxima. Posso contratar?","Quais são as formas de pagamento?","Posso solicitar alterações?","Como recebo minha criação?","Por quanto tempo posso baixar meus arquivos?"]);
   assert.equal(await page.locator('.shop-faq details[open]').count(),0);
   await page.locator('.shop-faq-category').first().click();
   assert.equal(await page.locator('.shop-faq-group[open]').count(),1);
   await page.locator('.shop-faq-question summary').first().click();
   assert.equal(await page.locator('.shop-faq-question[open]').count(),1);
   await page.locator('.shop-faq-question summary').first().click();
   await page.locator('.shop-faq-category').first().click();
   assert.equal(await page.locator('.shop-faq-contact[data-action="shop-contact"]').count(),1);
   assert.equal(await page.locator('[data-action="shop-resume"]').count(),0);
   assert.equal(await page.locator('.shop-family-card .shop-product-link').first().evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(135, 84, 94)');
   assert.equal(await page.locator('.shop-family-card').first().evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(255, 252, 249)');
   await page.screenshot({path:'artifacts/v3-browser/boutique-home-'+width+'.png'});
   await page.waitForFunction(()=>document.querySelectorAll('.shop-portfolio-card').length===16);
   assert.equal(await page.locator('.shop-portfolio-card a[href*="instagram.com"]').count(),0);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await page.locator('.shop-collection-cover img').nth(2).waitFor();
   assert.deepEqual(await page.locator('.shop-collection-cover img').evaluateAll(imgs=>imgs.map(i=>i.getAttribute('src'))),['/images/libri-colecao-convites.webp','/images/libri-colecao-identidade.webp','/images/libri-colecao-retrospectiva.webp']);
   await page.evaluate(async()=>{for(const img of document.querySelectorAll('.shop-collection-cover img'))await img.decode();});
   if(width===390||galleryOnly){
    const first=page.locator('.shop-portfolio-card').first();
    const video=first.locator('video');
    assert.equal(await video.getAttribute('data-muse-src'),'/images/store-gallery/'+manifest.ids[0]+'.mp4');
    assert.equal(await video.getAttribute('poster'),null);
    await video.scrollIntoViewIfNeeded();
    await page.locator('.shop-gallery-pause').click();
    await video.evaluate(v=>{v.closest('.shop-portfolio-rail').scrollLeft=0;v.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});});
    await page.waitForFunction(()=>{const v=document.querySelector('.shop-portfolio-card video');return v&&v.currentTime>0&&!v.paused;});
    assert.equal(await video.evaluate(v=>v.muted&&v.loop),true);
    await page.waitForFunction(()=>document.querySelector('.shop-portfolio-live.is-ready video')?.videoWidth>0);
    const geometry=await video.evaluate(v=>({w:v.videoWidth,h:v.videoHeight,box:v.getBoundingClientRect().width/v.getBoundingClientRect().height}));
    assert.ok(Math.abs(geometry.box-geometry.w/geometry.h)<.04,'Vídeo deve respeitar a orientação original');
    assert.equal(await first.locator('a[target="_blank"]').count(),0);
    await first.locator('.shop-muse-sound').click();
    await page.waitForFunction(()=>!document.querySelector('.shop-portfolio-card video').muted);
    await first.locator('.shop-muse-sound').click();
    await page.locator('.shop-gallery-next').click();
    await page.waitForFunction(()=>document.querySelector('.shop-muse-rail').scrollLeft>10);
    await page.locator('.shop-gallery-prev').click();
    await page.waitForFunction(()=>document.querySelector('.shop-muse-rail').scrollLeft<5);
    await page.locator('.shop-gallery-pause').click();
    await page.waitForFunction(()=>document.querySelector('.shop-portfolio-card video')?.paused);
    await page.screenshot({path:'artifacts/v3-browser/smoke-gallery-'+width+'.png'});
    if(galleryOnly)continue;
    await click(page,'shop-family','invitation');
    await page.locator('[data-shop-view="events"]').waitFor();
    assert.equal(await page.locator('.shop-event-card').count(),4);
    await click(page,'shop-event','birthday');
    await page.locator('[data-shop-view="catalog"]').waitFor();
    assert.equal(new URL(page.url()).pathname,'/loja');
    await page.reload();
    await page.locator('[data-shop-view="catalog"]').waitFor();
    await page.goBack();
    await page.locator('[data-shop-view="events"]').waitFor();
    assert.equal(await page.locator('.shop-nav-back').count(),1);
    await click(page,'shop-event','birthday');
    await page.locator('[data-shop-view="catalog"]').waitFor();
    assert.equal(await page.locator('.shop-product').count(),2);
    assert.equal(await page.locator('.shop-product .shop-card-differential').count(),2);
    assert.match(await page.locator('.shop-product [data-value="cinematic"]').innerText(),/Cinematográfico/);
    assert.equal(await page.locator('.shop-product [data-value="cinematic_video"], .shop-product [data-value="cinematic_interactive"]').count(),0);
    for(const [code,filename] of Object.entries({cinematic:'cinematografico',interactive_gif:'em-movimento'})){
      const cover=page.locator('.shop-product [data-value="'+code+'"] [data-approved-cover]');
      assert.equal(await cover.getAttribute('data-approved-cover'),'/images/libri-capas-20261211/'+filename+'.webp');
      await cover.locator('img').waitFor();
      assert.equal(await cover.locator('img').evaluate(img=>img.complete&&img.naturalWidth===1024&&img.naturalHeight===1024),true);
    }
    assert.match(await page.locator('.shop-product [data-value="interactive_gif"]').innerText(),/Lembrete Animado/i);
    assert.equal(await page.locator('.shop-product [data-value="interactive_animated"]').count(),0);
    assert.equal(await page.locator('.shop-product [data-value="interactive_essential"]').count(),0);
    assert.equal(await page.locator('.shop-product [data-value="premium"]').count(),0);
    assert.deepEqual((await page.locator('.shop-product [data-action="shop-detail"]').evaluateAll(els=>els.map(el=>el.dataset.value))).slice(0,1),['cinematic']);
    await click(page,'shop-detail','cinematic');
    await page.locator('.shop-cinema-formats').waitFor();
    assert.equal(await page.locator('[data-action="shop-cinematic-format"]').count(),2);
    assert.equal(await page.locator('.shop-cinema-demo').count(),2);
    assert.match(await page.locator('.shop-cinema-format .shop-price').first().innerText(),/A partir de\s+R\$/);
    assert.match(await page.locator('.shop-cinema-formats').innerText(),/filme personalizado com recursos interativos contratados/i);
    assert.match(await page.locator('.shop-cinema-formats').innerText(),/Cinematográfico Interativo \(com botões\)/);
    for(const [code,filename] of Object.entries({cinematic_video:'cinematografico-video',cinematic_interactive:'cinematografico-interativo'})){
      const cover=page.locator('.shop-cinema-format [data-shop-format="'+code+'"]');
      assert.equal(await cover.getAttribute('data-approved-cover'),'/images/libri-capas-20261211/'+filename+'.webp');
      await cover.locator('img').waitFor();
      assert.equal(await cover.locator('img').evaluate(img=>img.complete&&img.naturalWidth===1024&&img.naturalHeight===1024),true);
    }
    await click(page,'shop-cinematic-format','cinematic_video');
    await page.locator('.shop-inline-scenes').waitFor();
    assert.equal(await page.locator('.shop-format-switch button').count(),2);
    assert.equal(await page.locator('.shop-format-switch [data-value="cinematic_video"]').getAttribute('aria-pressed'),'true');
    await click(page,'shop-cinematic-format','cinematic_interactive');
    await page.locator('.shop-format-switch [data-value="cinematic_interactive"][aria-pressed="true"]').waitFor();
    await click(page,'shop-cinematic-format','cinematic_video');
    await page.locator('.shop-format-switch [data-value="cinematic_video"][aria-pressed="true"]').waitFor();
    await page.locator('.shop-includes summary').click();
    assert.equal(await page.locator('.shop-includes li').count(),5);
    assert.ok((await page.locator('.shop-includes').innerText()).includes('Vídeo digital pronto para compartilhar pelo WhatsApp.'));
    assert.equal(await page.locator('.shop-includes-check').count(),5);
    await page.locator('.shop-includes summary').click();
    assert.equal(await page.locator('input[name="shop-inline-scene"]:checked').count(),0);
    assert.equal(await page.locator('[data-action="shop-add"]').isDisabled(),true);
    assert.equal(await page.locator('.shop-inline-scenes label').count(),8);
    assert.equal(await page.locator('.shop-inline-scenes label b').count(),8);
    assert.equal(await page.locator('#shop-bag-count').innerText(),'0');
    const scene=page.locator('input[name="shop-inline-scene"]').first();const variant=await scene.getAttribute('value');await scene.check();
    await page.locator('[data-action="shop-add"]:enabled').waitFor();
    await page.screenshot({path:'artifacts/v3-browser/smoke-scenes-390.png'});
    await click(page,'shop-add');
    await page.locator('[data-shop-view="cart"]').waitFor();
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('libriV3Draft')).cartItems[0].variantCode),variant);
    assert.equal(await page.locator('#shop-bag-count').innerText(),'1');
    await page.locator('[data-action="remove-cart"]').click();
    await page.locator('[data-shop-view="home"]').waitFor();
    await click(page,'shop-family','invitation');await click(page,'shop-event','other');await page.locator('[data-shop-view="subtype"]').waitFor();await click(page,'shop-subtype','birthday_adult');await page.locator('[data-shop-view="catalog"]').waitFor();
    await click(page,'shop-detail','interactive_essential');
    await page.locator('[data-shop-purchase]:enabled').waitFor();
    await click(page,'shop-add');
    await page.locator('[data-shop-view="cart"]').waitFor();
    assert.equal(await page.locator('.shop-upsell').count(),0);
    assert.equal(await page.locator('.shop-cart-addons[open]').count(),0);assert.equal(await page.locator('.shop-cart .shop-heading h1').innerText(),'Sua sacola');assert.equal(await page.locator('.shop-cart .shop-heading .shop-kicker').count(),0);assert.equal(await page.locator('.v98-brand-copy small').count(),0);
    assert.equal(await page.locator('[data-cart-addon-index]:checked').count(),0);
    assert.equal(await page.locator('[data-cart-addon-index]').count(),0);
    assert.equal(await page.locator('#shop-bag-count').innerText(),'1');
    // Restore a legacy saved birthday cart with stale wedding browsing and entry model.
    const savedCart=await page.evaluate(()=>{const d=JSON.parse(localStorage.getItem('libriV3Draft'));delete d.cartCelebration;d.eventSubtype='Aniversário adulto';d.shopBrowseFilter='wedding';d.entryProductCode='premium';localStorage.setItem('libriV3Draft',JSON.stringify(d));return d.cartItems;});
    await page.goto(origin+'/loja',{waitUntil:'domcontentloaded'});await page.locator('[data-shop-view="home"]').waitFor();
    assert.equal(await page.locator('.shop-resume-bag, [data-action="shop-resume"]').count(),0);
    assert.equal(await page.locator('#shop-bag-count').innerText(),'1');
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('libriV3Draft')).cartItems),savedCart);
    await click(page,'shop-family','invitation');await click(page,'shop-event','other');await page.locator('[data-shop-view="subtype"]').waitFor();await click(page,'shop-subtype','birthday_adult');await page.locator('[data-shop-view="catalog"]').waitFor();
    assert.equal(await page.locator('#shop-change-title').count(),0);
    assert.equal(await page.locator('.shop-product [data-value="premium"]').count(),0);
    await click(page,'shop-detail','interactive_essential');await page.locator('[data-shop-view="detail"]').waitFor();
    assert.match(await page.locator('.shop-detail-title').innerText(),/Aniversário adulto/i);
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('libriV3Draft')).cartItems),savedCart);
    await page.reload();await page.locator('[data-shop-view="detail"]').waitFor();
    assert.match(await page.locator('.shop-detail-title').innerText(),/Aniversário adulto/i);
    await click(page,'shop-bag');await page.locator('[data-shop-view="cart"]').waitFor();assert.equal(await page.locator('#shop-bag-count').innerText(),'1');
    await click(page,'cart-unified-checkout');
    await page.locator('[data-shop-view="addons"]').waitFor();assert.equal(await page.locator('.shop-addon-product').count(),5);assert.equal(await page.locator('[data-cart-addon-index]:checked').count(),0);await page.locator('.shop-addon-art').first().scrollIntoViewIfNeeded();await page.waitForFunction(()=>[...document.querySelectorAll('.shop-addon-art')].every(img=>img.complete&&img.naturalWidth>0));await page.screenshot({path:'artifacts/v3-browser/smoke-addons-390.png',fullPage:true});
    assert.equal(await page.locator('.shop-addons-footer').evaluate(el=>getComputedStyle(el).position),'fixed');
    assert.ok(await page.locator('.shop-addon-product').first().evaluate(el=>{const img=el.querySelector('img');return el.getBoundingClientRect().height-img.getBoundingClientRect().height<=22;}),'Card de adicional sem área branca excessiva');
    await click(page,'shop-addons-continue');
    await page.locator('.shop-upsell').waitFor();
    assert.equal(await page.locator('.shop-commercial-offer').getAttribute('data-offer-kind'),'confirmation');assert.equal(await page.locator('.shop-commercial-offer button').count(),2);const buttons=await page.locator('.shop-offer-actions button').evaluateAll(els=>els.map(e=>({width:e.offsetWidth,height:e.offsetHeight})));assert.deepEqual(buttons[0],buttons[1]);assert.equal(await page.locator('.shop-offer-image').count(),1);await page.screenshot({path:'artifacts/v3-browser/smoke-upsell-390.png'});
    await click(page,'shop-suggestions-skip');
    await page.locator('#v3-unified-checkout').waitFor();
    assert.equal(await page.locator('.shop-checkout-column').count(),2);
    // Wait for the asynchronously rendered checkout before asserting its layout.
    await page.locator('#v3-app[aria-busy="false"]').waitFor();
    await page.waitForFunction(()=>{const el=document.querySelector('#v3-unified-checkout>fieldset');return !!el?.isConnected&&getComputedStyle(el).overflowY==='visible';});
    assert.equal(await page.locator('#v3-unified-checkout>fieldset').evaluate(el=>getComputedStyle(el).overflowY),'visible');
    assert.equal(await page.locator('#v3-coupon-details summary').innerText(),'Tenho um cupom de desconto');
    await page.locator('#v3c-eventDate').fill(day(65));
    await page.locator('[name="deliveryWindow"]').first().waitFor();
    await page.screenshot({path:'artifacts/v3-browser/smoke-checkout-390.png'});
    await page.goto(origin+unpaidFixture.customerAreaPath,{waitUntil:'domcontentloaded'});
    await page.locator('[data-v3-action="payment"]').waitFor();
    assert.equal(await page.locator('[data-v3-tab="shared"]').count(),0);
    await page.goto(origin+paidFixture.customerAreaPath,{waitUntil:'domcontentloaded'});
    await page.locator('[data-v3-tab="shared"]').waitFor();
   }else{
    await click(page,'shop-family','invitation');
    await page.locator('[data-shop-view="events"]').waitFor();
    await click(page,'shop-event','wedding');
    await page.locator('[data-shop-view="catalog"]').waitFor();
    assert.equal(await page.locator('.shop-product [data-value="premium"]').count(),1);
    assert.match(await page.locator('.shop-product').filter({has:page.locator('[data-value="premium"]')}).locator('.shop-price').innerText(),/190/);
    await page.waitForFunction(()=>document.querySelectorAll('.shop-product [data-approved-cover] img').length===4);
    await page.locator('.shop-product [data-approved-cover] img').evaluateAll(async imgs=>{for(const img of imgs){await img.decode();if(!img.naturalWidth)throw Error('Capa de casamento inválida');}});
    await page.screenshot({path:'artifacts/v3-browser/smoke-wedding-1280.png'});
   }
  }finally{await context.close();}
 }
 assert.deepEqual(errors,[]);assert.equal(blocked,0);
 assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM v2_orders').get().n,0);
 console.log('Chromium smoke: gallery, mobile/desktop, catalogue, upsell, checkout, paid/unpaid briefing; synthetic orders only.');
}
// Release gate: behavior and business rules, not editorial wording or CSS snapshots.
// The detailed visual smoke remains available as LIBRI_BROWSER_MODE=smoke-detail.
async function releaseSmoke(){
 for(const width of [390,1280]){
  const context=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'});
  context.setDefaultTimeout(12000);context.setDefaultNavigationTimeout(15000);
  await context.addInitScript(()=>localStorage.setItem('libriPrivacyV1','deny'));
  await context.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  try{
   await page.goto(origin+'/loja',{waitUntil:'domcontentloaded'});
   await page.locator('[data-shop-view="home"]').waitFor();
   await click(page,'shop-family','invitation');
   await page.locator('[data-shop-view="events"]').waitFor();
   await click(page,'shop-event','birthday');
   await page.locator('[data-shop-view="catalog"]').waitFor();
   for(const code of ['cinematic','interactive_gif'])await page.locator('.shop-product [data-value="'+code+'"]').waitFor();
   for(const code of ['interactive_essential','interactive_animated','premium','book'])assert.equal(await page.locator('.shop-product [data-value="'+code+'"]').count(),0);
   await page.reload();await page.locator('[data-shop-view="catalog"]').waitFor();
   await click(page,'shop-detail','cinematic');
   await page.locator('.shop-cinema-formats').waitFor();
   await click(page,'shop-cinematic-format','cinematic_video');
   await page.locator('.shop-inline-scenes').waitFor();
   assert.equal(await page.locator('[data-action="shop-add"]').isDisabled(),true);
   await click(page,'shop-cinematic-format','cinematic_interactive');
   await page.locator('.shop-format-switch [data-value="cinematic_interactive"][aria-pressed="true"]').waitFor();
   const scene=page.locator('input[name="shop-inline-scene"]').first();
   const variant=await scene.getAttribute('value');assert.ok(variant);
   await scene.check();await page.locator('[data-action="shop-add"]:enabled').waitFor();
   await click(page,'shop-add');await page.locator('[data-shop-view="cart"]').waitFor();
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('libriV3Draft')).cartItems[0].variantCode),variant);
   await page.reload();await page.locator('[data-shop-view="cart"]').waitFor();
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('libriV3Draft')).cartItems[0].variantCode),variant);
   await click(page,'cart-unified-checkout');
   await page.locator('#v3-unified-checkout, [data-action="shop-addons-continue"], [data-action="shop-suggestions-skip"]').first().waitFor();
   if(await page.locator('[data-action="shop-addons-continue"]').isVisible()){await click(page,'shop-addons-continue');await page.locator('#v3-unified-checkout, [data-action="shop-suggestions-skip"]').first().waitFor();}
   if(await page.locator('[data-action="shop-suggestions-skip"]').isVisible())await click(page,'shop-suggestions-skip');
   await page.locator('#v3-unified-checkout').waitFor();
   await page.locator('#v3c-eventDate').fill(day(65));
   await page.locator('[name="deliveryWindow"]').first().waitFor();
   assert.equal(await page.locator('#v3-unified-checkout button[type="submit"]').isDisabled(),true);
   await page.screenshot({path:'artifacts/v3-browser/release-checkout-'+width+'.png'});
   await page.goto(origin+unpaidFixture.customerAreaPath,{waitUntil:'domcontentloaded'});
   await page.locator('[data-v3-action="payment"]').waitFor();
   assert.equal(await page.locator('[data-v3-tab="shared"]').count(),0);
   await page.goto(origin+paidFixture.customerAreaPath,{waitUntil:'domcontentloaded'});
   await page.locator('[data-v3-tab="shared"]').waitFor();
  }finally{await context.close();}
 }
 assert.deepEqual(errors,[]);assert.equal(blocked,0);
 assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM v2_orders').get().n,0);
 console.log('Release smoke: mobile/desktop, public assortment, cinematic cart, checkout, paid/unpaid access; synthetic orders only.');
}
try{
 if(process.env.LIBRI_BROWSER_MODE==='smoke'){await releaseSmoke();}
 else if(['smoke-detail','gallery'].includes(process.env.LIBRI_BROWSER_MODE)){await smoke(process.env.LIBRI_BROWSER_MODE==='gallery');}
 else{
 const commercial=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await commercial.addInitScript(()=>localStorage.setItem('libriPrivacyV1','deny'));
 await commercial.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
 const cp=await commercial.newPage();cp.on('pageerror',e=>errors.push(e.message));
 await cp.goto(origin+'/loja?fluxo=guiado&modelo=cinematic_video');await cp.locator('[data-action="welcome-skip"]').click();
 await click(cp,'event','birthday');await cp.locator('[data-action="custom-scenes"]').waitFor();
 assert.equal(await cp.evaluate(()=>JSON.parse(localStorage.getItem('libriV3Draft')).productCode),'cinematic_video');
 assert.equal(await cp.evaluate(()=>JSON.parse(localStorage.getItem('libriV3Draft')).variantCode),'');
 assert.equal(await cp.locator('[data-action="creation"]').count(),0);
 assert.equal(new URL(cp.url()).searchParams.has('modelo'),false);await commercial.close();
 const samples=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await samples.addInitScript(()=>localStorage.setItem('libriPrivacyV1','deny'));
 await samples.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
 const ep=await samples.newPage();ep.on('pageerror',e=>errors.push(e.message));
 await ep.goto(origin+'/loja?fluxo=guiado&modelo=book&ver=exemplos');await ep.locator('[data-action="welcome-skip"]').click();
 assert.equal(await ep.locator('[data-action="event"]').count(),1);await click(ep,'event','wedding');
 await ep.locator('#v3-example-title').waitFor();await click(ep,'close-modal');
 await ep.locator('[data-format="book"]').waitFor();assert.equal(await ep.locator('[data-format="book"] [data-action="product"]').getAttribute('aria-pressed'),'true');await samples.close();
 const staleContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await staleContext.addInitScript(()=>{localStorage.setItem('libriPrivacyV1','deny');localStorage.setItem('libriV3Draft',JSON.stringify({step:'cart',eventType:'wedding',cartItems:[]}));sessionStorage.setItem('libriV3WelcomeSeen','1');});
 await staleContext.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
 const stalePage=await staleContext.newPage();await stalePage.goto(origin+'/loja?fluxo=guiado');
 await stalePage.locator('.libri-showcase').waitFor();await click(stalePage,'welcome-skip');await stalePage.locator('[data-action="event"]').first().waitFor();assert.equal(await stalePage.locator('.v3-stage-cart').count(),0);
 await stalePage.locator('#v3-store-help').click();await stalePage.locator('#store-help-title').waitFor();await click(stalePage,'close-modal');
 await click(stalePage,'event','wedding');assert.match(await stalePage.locator('[data-action="creation"][data-value="invitation"]').innerText(),/A partir de/);
 await staleContext.close();
 // The default public route is the commercial storefront. No test-only flags.
 for(const width of [390,360,320,1280]){
 const catalogue=await browser.newContext({viewport:{width,height:844},reducedMotion:'reduce'});
 await catalogue.addInitScript(()=>localStorage.setItem('libriPrivacyV1','deny'));
 await catalogue.route('**/*',route=>!route.request().url().startsWith(origin+'/')?route.abort():new URL(route.request().url()).pathname==='/images/store-gallery/manifest.json'?route.fulfill({json:{ids:[]}}):route.continue());
 const cp=await catalogue.newPage();cp.on('pageerror',e=>errors.push(e.message));
 await cp.goto(origin+'/loja');await cp.locator('[data-shop-view="home"]').waitFor();
 assert.equal(await cp.locator('.shop-family-card').count(),3);assert.equal(await cp.locator('.shop-portfolio-card').count(),0);assert.equal(await cp.locator('.shop-portfolio').filter({hasText:'Novos exemplos serão publicados em breve.'}).count(),1);assert.equal(await cp.locator('.shop-hero').count(),0);assert.equal(await cp.locator('.v3-brand .v98-brand-mark').count(),0);assert.equal(await cp.locator('.v98-brand-wordmark').count(),1);await cp.locator('.v98-brand-wordmark').evaluate(img=>img.decode());assert.ok(await cp.locator('.v98-brand-wordmark').evaluate(img=>img.naturalWidth>0));assert.equal(await cp.locator('.v98-brand-wordmark').getAttribute('src'),'/images/1c109090-7567-4c22-8cf3-bacf95b8521e.png');assert.equal(await cp.locator('.v98-brand-wordmark').evaluate(img=>img.naturalWidth),2048);assert.ok(await cp.locator('.v98-brand-wordmark').evaluate(img=>{const r=img.getBoundingClientRect();return r.width/r.height>3.9&&r.width/r.height<4.5;}));assert.equal(await cp.locator('.v3-main').evaluate(el=>getComputedStyle(el).boxShadow),'none');assert.equal(await cp.locator('.v3-main').evaluate(el=>getComputedStyle(el).borderTopWidth),'0px');assert.equal(await cp.locator('.shop-featured-grid .shop-product').count(),0);assert.equal(await cp.locator('.v3-progress').count(),0);assert.equal(await cp.locator('#v3-live-basket').isVisible(),false);
 assert.equal(await cp.locator('.shop-how-steps li').count(),3);assert.equal(await cp.locator('#shop-whatsapp').getAttribute('href'),'https://wa.me/5561000000000');assert.ok(await cp.locator('#shop-whatsapp').isVisible());assert.equal(await cp.locator('meta[property="og:title"]').getAttribute('content'),'Libri Convites | Seu ateliê de celebrações');assert.equal(await cp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 assert.equal(await cp.locator('[data-approved-cover]').count(),3);
 assert.equal(await cp.locator('.shop-hero-cta').count(),0);assert.ok(await cp.locator('.shop-portfolio').evaluate(el=>el.getBoundingClientRect().top>document.querySelector('.shop-collection-section').getBoundingClientRect().bottom-1));assert.equal(await cp.locator('.shop-family-card [data-shop-cover]').count(),0);await cp.locator('.shop-collection-cover img').nth(2).waitFor();assert.equal(await cp.locator('.shop-collection-cover img').count(),3);for(const img of await cp.locator('.shop-collection-cover img').all())assert.ok(await img.evaluate(el=>el.naturalWidth>0));assert.equal(await cp.locator('.shop-portfolio h2').innerText(),'Galeria');

 if(width<=700){const bounds=await cp.evaluate(()=>{const r=document.querySelector('.shop-shell').getBoundingClientRect(),section=document.querySelector('.shop-collection-section').getBoundingClientRect();return {left:r.left,right:innerWidth-r.right,sectionLeft:section.left,sectionRight:innerWidth-section.right,overflow:document.documentElement.scrollWidth>innerWidth+1};});assert.ok(bounds.left>=19&&bounds.right>=19&&bounds.sectionLeft>=19&&bounds.sectionRight>=19&&!bounds.overflow,JSON.stringify(bounds));}

 assert.equal(await cp.locator('.shop-family-card .shop-price').count(),3);
 assert.equal(await cp.locator('.shop-proof-number').innerText(),'+90');assert.match(await cp.locator('.shop-proof').innerText(),/desde junho de 2026/);assert.equal(await cp.locator('.shop-proof-example').count(),0);
 if(width===1280){assert.ok(await cp.locator('.v3-main').evaluate(el=>el.getBoundingClientRect().width>=1100));assert.equal(await cp.locator('.shop-family-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),3);}
 assert.equal(await cp.locator('meta[property="og:image"]').getAttribute('content'),'https://pedidos.libriconvites.com.br/images/libri-store-whatsapp-20261210.jpg');assert.equal(await cp.locator('meta[property="og:image:secure_url"]').getAttribute('content'),'https://pedidos.libriconvites.com.br/images/libri-store-whatsapp-20261210.jpg');assert.equal(await cp.locator('meta[property="og:image:type"]').getAttribute('content'),'image/jpeg');assert.equal(await cp.locator('meta[property="og:image:width"]').getAttribute('content'),'1200');assert.equal(await cp.locator('meta[property="og:image:height"]').getAttribute('content'),'630');
 if(width===390){const size=await cp.evaluate(async()=>{const img=new Image();img.src='/images/libri-store-whatsapp-20261210.jpg';await img.decode();return [img.naturalWidth,img.naturalHeight]});assert.deepEqual(size,[1200,630]);}
 assert.equal(await cp.locator('#shop-event-date').count(),1);assert.equal(await cp.locator('.shop-agenda-disclosure').count(),1);
 await cp.screenshot({path:'artifacts/v3-browser/vitrine-home-'+width+'.png',fullPage:true});
 await click(cp,'shop-family','invitation');await cp.locator('[data-shop-view="events"]').waitFor();assert.equal(await cp.locator('.shop-nav-back').count(),1);assert.equal(await cp.locator('.shop-event-card').count(),4);assert.ok(await cp.locator('.shop-event-grid').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));await click(cp,'shop-event','birthday');await cp.locator('[data-shop-view="catalog"]').waitFor();assert.equal(await cp.locator('.shop-product').count(),4);const order=await cp.locator('.shop-product [data-action="shop-detail"]').evaluateAll(els=>els.map(el=>el.dataset.value));assert.deepEqual(order.slice(0,1),['cinematic']);await click(cp,'shop-browse');await cp.locator('[data-shop-view="browse"]').waitFor();assert.equal(await cp.locator('.shop-product').count(),7);assert.equal(await cp.locator('.shop-product [data-value="premium"]').count(),1);
 await click(cp,'shop-filter','birthday');assert.equal(new URL(cp.url()).searchParams.get('ocasiao'),'birthday');await cp.goBack();await cp.locator('[data-action="shop-filter"][data-value=""][aria-pressed="true"]').waitFor();await click(cp,'shop-filter','birthday');assert.equal(await cp.locator('.shop-product').count(),4);assert.equal(await cp.locator('.shop-product [data-value="book"]').count(),0);assert.equal(await cp.locator('.shop-product [data-value="premium"]').count(),0);
 await click(cp,'shop-feature','cinematic');await cp.locator('[data-shop-view="detail"]').waitFor();await click(cp,'shop-back');await cp.locator('[data-shop-view="events"], [data-shop-view="browse"]').waitFor();if(await cp.locator('[data-shop-view="events"]').isVisible())await cp.goBack();await cp.locator('[data-shop-view="browse"]').waitFor();assert.equal(await cp.locator('[data-action="shop-filter"][data-value="birthday"]').getAttribute('aria-pressed'),'true');
 await click(cp,'shop-filter','birthday_adult');assert.equal(await cp.locator('.shop-product').count(),6);await click(cp,'shop-feature','cinematic');await cp.locator('[data-shop-view="detail"]').waitFor();await cp.locator('.shop-cinema-formats').waitFor();assert.equal(await cp.locator('.shop-demo-card').count(),0);await click(cp,'shop-back');await cp.locator('[data-shop-view="browse"]').waitFor();await click(cp,'shop-filter','wedding');assert.equal(await cp.locator('.shop-portfolio-card').count(),0);assert.equal(await cp.locator('.shop-portfolio-card a[href*="modelo-carros"]').count(),0);assert.equal(await cp.locator('.shop-product [data-value="book"]').count(),1);assert.equal(await cp.locator('.shop-product [data-value="premium"]').count(),1);assert.ok(await cp.locator('.shop-product [data-shop-format="book"] :is(svg,img)').count());await cp.locator('.shop-product [data-shop-format="infinite"] img').waitFor();
 await cp.locator('.v3-brand').click();await cp.locator('[data-shop-view="home"]').waitFor();assert.equal(await cp.locator('#shop-event-date').count(),1);
 await click(cp,'shop-family','invitation');await cp.locator('[data-shop-view="events"]').waitFor();await click(cp,'shop-event','birthday');await cp.locator('[data-shop-view="catalog"]').waitFor();await click(cp,'shop-browse');await cp.locator('[data-shop-view="browse"]').waitFor();await click(cp,'shop-feature','cinematic');await cp.locator('[data-shop-view="events"]').waitFor();await click(cp,'shop-event','birthday');await cp.locator('[data-shop-view="detail"]').waitFor();await click(cp,'shop-back');await cp.locator('[data-shop-view="events"], [data-shop-view="browse"]').waitFor();if(await cp.locator('[data-shop-view="events"]').isVisible())await cp.goBack();await cp.locator('[data-shop-view="browse"]').waitFor();await cp.locator('.v3-brand').click();await click(cp,'shop-family','invitation');await cp.locator('[data-shop-view="events"]').waitFor();await click(cp,'shop-event','birthday');await cp.locator('[data-shop-view="catalog"]').waitFor();await click(cp,'shop-browse');await cp.locator('[data-shop-view="browse"]').waitFor();await click(cp,'shop-feature','interactive_essential');await cp.locator('[data-shop-view="events"]').waitFor();assert.ok(await cp.locator('.shop-event-card').count()>0);assert.equal(await cp.locator('[data-action="shop-event"][data-value="other"]').count(),1);await click(cp,'shop-event','other');await cp.locator('[data-shop-view="subtype"]').waitFor();assert.equal(await cp.locator('[data-action="shop-subtype"][data-value="birthday_adult"]').count(),1);assert.equal(await cp.locator('[data-action="shop-subtype"][data-value="celebration:Chá de casa nova"]').count(),1);await click(cp,'shop-back');await cp.locator('[data-shop-view="events"]').waitFor();await cp.screenshot({path:'artifacts/v3-browser/vitrine-eventos-'+width+'.png',fullPage:true});
 await click(cp,'shop-event','birthday');await cp.locator('[data-shop-view="detail"]').waitFor();await click(cp,'shop-back');await cp.locator('[data-shop-view="events"], [data-shop-view="browse"]').waitFor();if(await cp.locator('[data-shop-view="events"]').isVisible())await cp.goBack();await cp.locator('[data-shop-view="browse"]').waitFor();await click(cp,'shop-filter','birthday');assert.equal(await cp.locator('.shop-product').count(),4);if(width<=700)assert.equal(await cp.locator('.shop-product-grid').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length),2);assert.equal(await cp.locator('.shop-product-copy .shop-benefit').count(),4);assert.equal(await cp.locator('.shop-comparison').count(),1);assert.equal(await cp.locator('.shop-product-grid [data-value="book"]').count(),0);if(width===390){await click(cp,'shop-feature','interactive_essential');await cp.locator('.shop-full-demo:not([hidden])[href="https://libriconvites.com.br/modelo-frozen-essencial/"], .shop-demo-card a[href="https://libriconvites.com.br/modelo-frozen-essencial/"]').waitFor();assert.equal(await cp.locator('.shop-demo-card a[href*="modelo-frozen-gif"]').count(),0);await click(cp,'shop-back');await cp.locator('[data-shop-view="events"], [data-shop-view="browse"]').waitFor();if(await cp.locator('[data-shop-view="events"]').isVisible())await cp.goBack();await cp.locator('[data-shop-view="browse"]').waitFor();}
 assert.equal(await cp.locator('.shop-product h2').first().evaluate(el=>getComputedStyle(el).textTransform),'none');
 assert.equal(await cp.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 await cp.screenshot({path:'artifacts/v3-browser/vitrine-modelos-'+width+'.png',fullPage:true});
 await click(cp,'shop-feature','cinematic');await cp.locator('.shop-cinema-formats').waitFor();await click(cp,'shop-cinematic-format','cinematic_video');await cp.locator('.shop-inline-scenes').waitFor();await cp.locator('.shop-demo-card video[src*="modelo-safari/abertura.mp4"], .shop-demo-card a.shop-video-fallback:not([hidden])[href*="modelo-safari/abertura.mp4"]').first().waitFor();assert.ok(await cp.locator('.shop-detail-media :is(svg,img,video)').count()>0);assert.equal(await cp.locator('.shop-nav-back').count(),1);assert.equal(await cp.locator('.shop-nav-back').innerText(),'← Voltar');assert.equal(await cp.locator('#shop-personalize').count(),1);assert.equal(await cp.locator('.shop-add-on').count(),0);
 assert.equal(await cp.locator('[data-action="shop-add"]').isDisabled(),true);
 assert.equal(await cp.locator('.shop-inline-scenes label b').count(),8);
 assert.equal(await cp.locator('#shop-bag-count').innerText(),'0');
 const firstScene=cp.locator('input[name="shop-inline-scene"]').first();await firstScene.scrollIntoViewIfNeeded();const scrollBeforeScenes=await cp.evaluate(()=>scrollY);await firstScene.check();await cp.locator('[data-action="shop-add"]:enabled').waitFor();assert.ok(Math.abs(await cp.evaluate(()=>scrollY)-scrollBeforeScenes)<=2,'Escolher cenas não deve reiniciar a página');
 assert.equal(await cp.locator('#shop-event-date').count(),0);
 await cp.screenshot({path:'artifacts/v3-browser/vitrine-produto-'+width+'.png',fullPage:true});
 if(width===390){await click(cp,'shop-add');await cp.locator('[data-shop-view="cart"]').waitFor();assert.equal(await cp.locator('.shop-upsell').count(),0);await cp.locator('[data-action="cart-unified-checkout"]').waitFor();assert.equal(await cp.locator('#shop-event-date').count(),0);assert.equal(await cp.locator('[data-action="dismiss-offer"]').count(),0);assert.equal(await cp.locator('[data-shop-view="cart"] .shop-cart-item').count(),1);assert.equal(await cp.locator('.shop-cart-addons').count(),0);assert.equal(await cp.locator('.shop-cart-summary .v3-total').count(),1);assert.equal(await cp.locator('#shop-bag-count').innerText(),'1');await cp.screenshot({path:'artifacts/v3-browser/vitrine-sacola-390.png',fullPage:true});await click(cp,'cart-more');await cp.locator('[data-shop-view="home"]').waitFor();assert.equal(await cp.locator('#shop-bag-count').innerText(),'1');await click(cp,'shop-family','invitation');await cp.locator('[data-shop-view="events"]').waitFor();await click(cp,'shop-event','wedding');await cp.locator('#shop-change-title').waitFor();await click(cp,'shop-keep-cart');await cp.locator('[data-shop-view="cart"]').waitFor();assert.equal(await cp.locator('#shop-bag-count').innerText(),'1');await click(cp,'cart-more');await cp.locator('[data-shop-view="home"]').waitFor();await click(cp,'shop-family','identity');await cp.locator('[data-shop-view="catalog"]').waitFor();await click(cp,'shop-detail','essencia');await cp.locator('[data-action="shop-add"]').waitFor();await click(cp,'shop-add');await cp.locator('[data-action="cart-unified-checkout"]').waitFor();assert.equal(await cp.evaluate(()=>JSON.parse(localStorage.getItem('libriV3Draft')).cartItems.length),2);assert.equal(await cp.locator('.shop-package-extras').count(),0);assert.equal(await cp.locator('[data-action="shop-extra-qty"]').count(),0);assert.equal(await cp.evaluate(()=>JSON.parse(localStorage.getItem('libriV3Draft')).cartItems.length),2);assert.equal(await cp.locator('#shop-event-date').count(),0);await checkout(cp);}
 await catalogue.close();
 }
 // Validate the new storefront path independently, including the optional confirmation offer and real quote.
 const offerContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await offerContext.addInitScript(()=>localStorage.setItem('libriPrivacyV1','deny'));
 await offerContext.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 const op=await offerContext.newPage();op.on('pageerror',e=>errors.push(e.message));await op.goto(origin+'/loja');await op.locator('[data-shop-view="home"]').waitFor();await click(op,'shop-family','invitation');await click(op,'shop-event','birthday');await click(op,'shop-detail','interactive_essential');await op.locator('[data-shop-purchase]:enabled').waitFor();assert.equal(await op.locator('.shop-add-on').count(),0);await click(op,'shop-add');await op.locator('[data-shop-view="cart"]').waitFor();assert.equal(await op.locator('.shop-upsell').count(),0);await click(op,'cart-unified-checkout');await op.locator('[data-shop-view="addons"]').waitFor();assert.equal(await op.evaluate(()=>JSON.parse(localStorage.getItem('libriV3Draft')).cartItems[0].addonCodes.length),0);await op.locator('[data-cart-addon-group="confirmation"]').first().check();await op.waitForFunction(()=>JSON.parse(localStorage.getItem('libriV3Draft')).cartItems[0].addonCodes.length>0);await op.reload();await op.locator('[data-shop-view="addons"]').waitFor();assert.equal(await op.locator('[data-cart-addon-group="confirmation"]:checked').count(),1);await op.locator('.shop-addons-footer .v3-total').waitFor();const totalBeforeRemove=await op.locator('.shop-addons-footer .v3-total').innerText();assert.equal(await op.locator('.v105-cart-addons').count(),0);const selectedConfirmation=await op.locator('[data-cart-addon-group="confirmation"]:checked').getAttribute('value');const confirmation=op.locator('[data-cart-addon-group="confirmation"][value="'+selectedConfirmation+'"]');await confirmation.uncheck();await op.waitForFunction(()=>JSON.parse(localStorage.getItem('libriV3Draft')).cartItems[0].addonCodes.length===0);await op.locator('#v3-app[aria-busy="false"]').waitFor();assert.equal(await confirmation.isChecked(),false);assert.notEqual(await op.locator('.shop-addons-footer .v3-total').innerText(),totalBeforeRemove);await op.goto(origin+'/loja?catalogo=convites&ocasiao=wedding&fluxo=guiado');await op.locator('[data-shop-view="browse"]').waitFor();assert.equal(await op.locator('[data-action="shop-filter"][data-value="wedding"]').getAttribute('aria-pressed'),'true');assert.equal(await op.locator('.v3-progress').count(),0);await op.reload();await op.locator('[data-shop-view="browse"]').waitFor();assert.equal(await op.locator('[data-action="shop-filter"][data-value="wedding"]').getAttribute('aria-pressed'),'true');assert.equal(await op.locator('#shop-bag-count').innerText(),'1');await op.locator('.v3-brand').click();await op.locator('[data-shop-view="home"]').waitFor();assert.equal(await op.locator('.shop-resume-bag, [data-action="shop-resume"]').count(),0);assert.equal(await op.locator('#shop-bag-count').innerText(),'1');await click(op,'shop-bag');await op.locator('[data-shop-view="cart"]').waitFor();assert.equal(await op.locator('#shop-bag-count').innerText(),'1');await offerContext.close();
 // The original public demonstration of the infinite invitation has a local poster and local video.
 const mediaContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'no-preference'});
 await mediaContext.addInitScript(()=>localStorage.setItem('libriPrivacyV1','deny'));
 await mediaContext.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 const mp=await mediaContext.newPage();await mp.goto(origin+'/loja?modelo=infinite');await mp.locator('[data-shop-view="events"]').waitFor();await click(mp,'shop-event','wedding');await mp.locator('[data-shop-view="detail"]').waitFor();await mp.locator('.shop-detail-preview a[href*="casamento-de-ana-paula-carlos-roberto"]').waitFor();assert.equal(await mp.locator('.shop-detail-preview').count(),1);assert.equal(await mp.locator('.shop-example-more').count(),0);assert.ok(await mp.locator('.shop-purchase').evaluate(el=>!!(el.compareDocumentPosition(document.querySelector('.shop-examples'))&Node.DOCUMENT_POSITION_FOLLOWING)));await mediaContext.close();
 // Real reviewed clips must have valid local video without separate posters.
 const galleryManifest=await readFile('public/images/store-gallery/manifest.json','utf8').then(JSON.parse).catch(e=>{if(e.code==='ENOENT')return {ids:[]};throw e;});
 if(galleryManifest.ids.length){
  const gc=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
  await gc.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  const g=await gc.newPage();await g.goto(origin+'/loja');const visibleIds=galleryManifest.ids.filter(id=>!['06-manuella-boiadeira-abertura','09-clara-e-henrique-casamento-demo','16-casa-nova-barbara-e-luiz-abertura','19-cha-casa-nova-infinito','20-infinito-minnie-modelo'].includes(id));await g.waitForFunction(count=>document.querySelectorAll('.shop-portfolio-card').length===count,visibleIds.length);assert.equal(await g.locator('.shop-portfolio-card a[href*="instagram.com"]').count(),0);
  for(const id of visibleIds){
   const base='/images/store-gallery/'+id;
   const card=g.locator('.shop-portfolio-card').filter({has:g.locator('video[data-muse-src="'+base+'.mp4"]')});
   await card.waitFor();
   assert.equal(await card.locator('video').getAttribute('data-muse-src'),base+'.mp4');
   assert.equal(await card.locator('video').getAttribute('poster'),null);
   const media=await g.request.get(origin+base+'.mp4');assert.equal(media.status(),200);assert.match(media.headers()['content-type'],/video\/mp4/);assert.ok((await media.body()).length>0);
  }
  await g.screenshot({path:'artifacts/v3-browser/galeria-muse.png',fullPage:true});await gc.close();
 }
 // The curated Muse gallery excludes legacy dynamic entries; authorized detail examples remain supported.
 const galleryContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await galleryContext.addInitScript(()=>localStorage.setItem('libriPrivacyV1','deny'));
 await galleryContext.route('**/*',async route=>{
 const u=new URL(route.request().url());if(!route.request().url().startsWith(origin+'/'))return route.abort();
 if(u.pathname==='/api/v2/gallery'&&u.searchParams.get('showcase')==='1'){
 const response=await route.fetch(),json=await response.json();if(!u.searchParams.get('eventType')||u.searchParams.get('eventType')==='wedding')json.items=[...(json.items||[]),{id:987654,productCode:'interactive_essential',eventType:'wedding',themeLabel:'Exemplo autorizado sintético',externalUrl:'https://example.com/teste-autorizado',mediaType:'external'}];return route.fulfill({response,json});
 }return route.continue();});
 const gp=await galleryContext.newPage();await gp.goto(origin+'/loja');await gp.locator('.shop-portfolio').waitFor();assert.equal(await gp.locator('.shop-portfolio-card').filter({hasText:'Exemplo autorizado sintético'}).count(),0);await click(gp,'shop-family','invitation');await click(gp,'shop-event','wedding');await gp.locator('.shop-portfolio').waitFor();assert.equal(await gp.locator('.shop-portfolio-card').filter({hasText:'Exemplo autorizado sintético'}).count(),0);await click(gp,'shop-detail','interactive_essential');await gp.locator('.shop-real-card').filter({hasText:'Exemplo autorizado sintético'}).waitFor();await galleryContext.close();

 const contactContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await contactContext.addInitScript(()=>localStorage.setItem('libriPrivacyV1','deny'));
 await contactContext.route('**/*',async route=>{if(!route.request().url().startsWith(origin+'/'))return route.abort();if(new URL(route.request().url()).pathname==='/api/v2/catalog'){const response=await route.fetch();const data=await response.json();return route.fulfill({response,json:{...data,storeWhatsapp:null}});}return route.continue();});
 const contactPage=await contactContext.newPage();await contactPage.goto(origin+'/loja');await contactPage.locator('[data-shop-view="home"]').waitFor();assert.ok(await contactPage.locator('#shop-whatsapp').isVisible());assert.equal(await contactPage.locator('#shop-whatsapp').getAttribute('href'),'https://wa.me/5561995705621');await contactContext.close();
 const localPhoneContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await localPhoneContext.addInitScript(()=>localStorage.setItem('libriPrivacyV1','deny'));
 await localPhoneContext.route('**/*',async route=>{if(!route.request().url().startsWith(origin+'/'))return route.abort();if(new URL(route.request().url()).pathname==='/api/v2/catalog'){const response=await route.fetch();const data=await response.json();return route.fulfill({response,json:{...data,storeWhatsapp:'61995705621'}});}return route.continue();});
 const localPhonePage=await localPhoneContext.newPage();await localPhonePage.goto(origin+'/loja');await localPhonePage.locator('[data-shop-view="home"]').waitFor();assert.equal(await localPhonePage.locator('#shop-whatsapp').getAttribute('href'),'https://wa.me/5561995705621');await localPhoneContext.close();
 const cookieContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await cookieContext.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
 const cookiePage=await cookieContext.newPage();await cookiePage.goto(origin+'/loja');await cookiePage.locator('[data-shop-view="home"]').waitFor();const cookieNotice=cookiePage.locator('.libri-privacy-banner');await cookieNotice.waitFor();assert.equal(await cookieNotice.evaluate(el=>getComputedStyle(el).position),'fixed');assert.equal(await cookieNotice.evaluate(el=>getComputedStyle(el).bottom),'0px');await cookieNotice.locator('[data-privacy="deny"]').click();await cookieNotice.waitFor({state:'hidden'});await cookieContext.close();
 const directContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await directContext.addInitScript(()=>localStorage.setItem('libriPrivacyV1','deny'));
 await directContext.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
 const directPage=await directContext.newPage();directPage.on('pageerror',e=>errors.push(e.message));await directPage.goto(origin+'/loja?modelo=book&ver=exemplos');await directPage.locator('[data-shop-view="events"]').waitFor();assert.deepEqual(await directPage.locator('[data-action="shop-event"]').evaluateAll(els=>els.map(el=>el.dataset.value)),['wedding','other'],'Link direto do Livro oferece as categorias agrupadas compatíveis');await click(directPage,'shop-event','wedding');await directPage.locator('[data-shop-view="detail"]').waitFor();assert.match(await directPage.locator('.shop-heading h1').innerText(),/Livro/);assert.equal(new URL(directPage.url()).searchParams.has('modelo'),false);await directContext.close();
 // Shared cinematic links must retain the quantity after choosing the event and be reusable in a clean browser.
 const sharedContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await sharedContext.addInitScript(()=>localStorage.setItem('libriPrivacyV1','deny'));
 await sharedContext.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
 const sharedPage=await sharedContext.newPage();sharedPage.on('pageerror',e=>errors.push(e.message));
 await sharedPage.goto(origin+'/loja?modelo=cinematic_interactive&cenas=3');
 await sharedPage.locator('[data-shop-view="events"]').waitFor();await click(sharedPage,'shop-event','birthday');
 await sharedPage.locator('[data-shop-view="detail"]').waitFor();await sharedPage.locator('[data-shop-purchase]:enabled').waitFor();
 assert.equal(await sharedPage.locator('input[name="shop-inline-scene"]:checked').getAttribute('value'),'cinematic_interactive_3');
 const sharedUrl=new URL(sharedPage.url());assert.equal(sharedUrl.searchParams.get('modelo'),'cinematic_interactive');assert.equal(sharedUrl.searchParams.get('ocasiao'),'birthday');assert.equal(sharedUrl.searchParams.get('cenas'),'3');
 await sharedContext.close();
 const recipientContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await recipientContext.addInitScript(()=>localStorage.setItem('libriPrivacyV1','deny'));
 await recipientContext.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
 const recipient=await recipientContext.newPage();recipient.on('pageerror',e=>errors.push(e.message));await recipient.goto(sharedUrl.href);
 await recipient.locator('[data-shop-view="detail"]').waitFor();await recipient.locator('[data-shop-purchase]:enabled').waitFor();
 assert.equal(await recipient.locator('input[name="shop-inline-scene"]:checked').getAttribute('value'),'cinematic_interactive_3');
 await recipient.reload();await recipient.locator('[data-shop-view="detail"]').waitFor();await recipient.locator('[data-shop-purchase]:enabled').waitFor();
 assert.equal(await recipient.locator('input[name="shop-inline-scene"]:checked').getAttribute('value'),'cinematic_interactive_3');
 await recipient.locator('input[name="shop-inline-scene"][value="cinematic_interactive_4"]').check();await recipient.locator('[data-shop-purchase]:enabled').waitFor();
 assert.equal(new URL(recipient.url()).searchParams.get('cenas'),'4');await recipientContext.close();
 const purchaseContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await purchaseContext.addInitScript(()=>localStorage.setItem('libriPrivacyV1','deny'));
 await purchaseContext.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
 const purchasePage=await purchaseContext.newPage();purchasePage.on('pageerror',e=>errors.push(e.message));
 await purchasePage.goto(origin+'/loja?modelo=cinematic_interactive&ocasiao=birthday&cenas=3&direto=sacola');
 await purchasePage.locator('[data-shop-view="cart"]').waitFor();await purchasePage.locator('[data-action="cart-unified-checkout"]').waitFor();
 const readPurchase=()=>purchasePage.evaluate(()=>JSON.parse(localStorage.getItem('libriV3Draft')));
 const directDraft=await readPurchase();assert.equal(directDraft.eventType,'birthday');assert.equal(directDraft.eventSubtype,'Aniversário infantil');assert.equal(directDraft.cartItems.length,1);assert.equal(directDraft.cartItems[0].variantCode,'cinematic_interactive_3');
 assert.equal(new URL(purchasePage.url()).searchParams.has('direto'),false);
 await purchasePage.reload();await purchasePage.locator('[data-action="cart-unified-checkout"]').waitFor();assert.equal((await readPurchase()).cartItems.length,1);
 await click(purchasePage,'cart-unified-checkout');await purchasePage.locator('[data-shop-view="addons"]').waitFor();await click(purchasePage,'shop-addons-continue');
 await purchasePage.locator('.shop-upsell').waitFor();await click(purchasePage,'shop-suggestions-skip');await purchasePage.locator('#v3-unified-checkout').waitFor();await purchaseContext.close();
 const loadContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await loadContext.addInitScript(()=>localStorage.setItem('libriPrivacyV1','deny'));
 const loadPage=await loadContext.newPage();
 let releaseCatalog;const catalogGate=new Promise(resolve=>{releaseCatalog=resolve;});
 await loadContext.route('**/*',async route=>{if(!route.request().url().startsWith(origin+'/'))return route.abort();if(new URL(route.request().url()).pathname==='/api/v2/catalog')await catalogGate;return route.continue();});
 await loadPage.goto(origin+'/loja?fluxo=guiado');
 await loadPage.locator('.v3-simple-spinner').waitFor();assert.equal(await loadPage.locator('.v3-panel--status').evaluate(el=>getComputedStyle(el).backgroundImage),'none');
 assert.equal(await loadPage.locator('.v3-simple-spinner').count(),1);assert.equal(await loadPage.locator('.v3-status-emblem,.v3-status-title,.v3-status-line').count(),0);
 assert.equal(await loadPage.locator('.v3-simple-loading').getAttribute('role'),'status');assert.ok(await loadPage.locator('.v3-simple-loading').getAttribute('aria-label'));
 assert.equal(await loadPage.evaluate(()=>document.scrollingElement.scrollHeight<=innerHeight+1),true);
 await loadPage.screenshot({path:'artifacts/v3-browser/loading-mobile.png',fullPage:true});
 releaseCatalog();await loadPage.locator('.libri-showcase').waitFor();await loadPage.screenshot({path:'artifacts/v3-browser/welcome-mobile.png',fullPage:true});await loadPage.locator('[data-action="welcome-skip"]').click();await loadPage.locator('[data-action="event"]').first().waitFor();await loadContext.close();
 const named=await pageFor(390,844,'Tereza consentiu','allow_named');await named.page.waitForFunction(()=>!!sessionStorage.getItem('libriStoreJourneyV1'));await named.page.locator('[data-action="event"][data-value="birthday"]').click();for(let i=0;i<30;i++){if((await getStoreFunnel(fixtureDb)).named.some(x=>x.name==='Tereza consentiu'&&x.stage==='servico'))break;await new Promise(r=>setTimeout(r,100));}assert.ok((await getStoreFunnel(fixtureDb)).named.some(x=>x.name==='Tereza consentiu'&&x.stage==='servico'));await named.page.locator('#libri-privacy [data-privacy="preferences"]').click();await named.page.locator('.libri-privacy-dialog [data-privacy="deny"]').click();for(let i=0;i<30;i++){if(!(await getStoreFunnel(fixtureDb)).named.some(x=>x.name==='Tereza consentiu'))break;await new Promise(r=>setTimeout(r,100));}assert.equal((await getStoreFunnel(fixtureDb)).named.some(x=>x.name==='Tereza consentiu'),false);await named.context.close();
 const blackDemo=await pageFor(390,640);await blackDemo.page.evaluate(async()=>{const {openBlackLibriDemo}=await import('/js/black-libri-demo.js?v=93');await openBlackLibriDemo();});await blackDemo.page.locator('.black-libri-panel').waitFor();assert.equal(await blackDemo.page.locator('[data-demo-slot]').count(),12);assert.match(await blackDemo.page.locator('.black-libri-panel').evaluate(el=>getComputedStyle(el).backgroundImage),/linear-gradient/);await blackDemo.page.screenshot({path:'artifacts/v3-browser/black-studio-mobile.png',fullPage:true});await blackDemo.page.locator('[data-demo-sound]').click();await blackDemo.page.locator('[data-demo-slot]').last().click();await blackDemo.page.locator('.black-libri-result').waitFor();await blackDemo.page.screenshot({path:'artifacts/v3-browser/black-studio-reveal-mobile.png',fullPage:true});await blackDemo.page.locator('[data-demo-continue]').click();await blackDemo.page.locator('.black-libri-overlay').waitFor({state:'detached'});await blackDemo.context.close();
 // Use the actual checkout, not the standalone illustrative demo. No checkout write is allowed.
 const liveBlack=await pageFor(390,844);const bp=liveBlack.page;
 await bp.setExtraHTTPHeaders({'x-libri-test-black':'1'});
 await click(bp,'event','birthday');await click(bp,'creation','invitation');await click(bp,'intent','simple');await click(bp,'product','interactive_essential');await click(bp,'guided-finish');
 await bp.locator('#v3-offer-title').waitFor();assert.match(await bp.locator('#v3-offer-title').innerText(),/confirmações em um painel/);const originalDraft=await bp.evaluate(()=>JSON.parse(localStorage.getItem('libriV3Draft')).addonCodes);await click(bp,'dismiss-offer');await click(bp,'added-view');assert.deepEqual(await bp.evaluate(()=>JSON.parse(localStorage.getItem('libriV3Draft')).cartItems[0].addonCodes),originalDraft);
 await click(bp,'cart-unified-checkout');await bp.locator('#v3-app[aria-busy="false"]').waitFor();await bp.locator('#v3c-eventDate').fill(day(65));await bp.locator('[name="deliveryWindow"]').first().waitFor();await bp.locator('#v3-app[aria-busy="false"]').waitFor();
 await bp.locator('#v3c-name').fill('Cliente teste');await bp.locator('#v3c-whatsapp').fill('5561987654321');await bp.locator('#v3c-honoreeName').fill('Festa teste');
 await bp.locator('[data-v3-term]').first().check();await bp.locator('#v3-unified-checkout button[type="submit"]').click();
 await bp.locator('.black-libri-panel').waitFor();assert.equal(await bp.locator('[data-black-slot]').count(),12);await bp.screenshot({path:'artifacts/v3-browser/black-live-checkout.png',fullPage:true});
 await bp.locator('[data-black-sound]').click();await bp.locator('[data-black-slot]').first().click();await bp.locator('[data-black-continue]:enabled').waitFor();
 assert.equal(blackDb.sqlite.prepare('SELECT COUNT(*) AS n FROM v2_black_libri_claims').get().n,1);
 await bp.locator('[data-black-continue]').click();await bp.locator('.black-libri-overlay').waitFor({state:'detached'});await bp.locator('#v3-app[aria-busy="false"]').waitFor();await bp.getByText('Presente incluído, sem custo.',{exact:false}).waitFor();
 assert.equal(blackDb.sqlite.prepare('SELECT COUNT(*) AS n FROM v2_orders').get().n,0);await liveBlack.context.close();
 const sim=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await sim.addInitScript(()=>localStorage.setItem('libriV3Draft','{"sentinel":"pedido real preservado"}'));
 await sim.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
 const sp=await sim.newPage();sp.on('pageerror',e=>errors.push(e.message));
 const prohibited=[];sp.on('request',req=>{if(/\/api\/v3\/(cart\/(checkout|recover|black\/)|store\/stage)/.test(req.url()))prohibited.push(req.url());});
 await sp.goto(origin+'/loja?fluxo=guiado&simular=1');await sp.locator('.v3-simulation-banner').waitFor();await click(sp,'welcome-skip');await click(sp,'event','birthday');await click(sp,'creation','invitation');await click(sp,'intent','simple');await click(sp,'product','interactive_essential');await click(sp,'guided-finish');await sp.locator('#v3-modal [data-action="dismiss-offer"],#v3-modal [data-action="added-view"]').first().waitFor();if(await sp.locator('[data-action="dismiss-offer"]').count())await click(sp,'dismiss-offer');await click(sp,'added-view');
 await click(sp,'cart-unified-checkout');await sp.locator('#v3-app[aria-busy="false"]').waitFor();await sp.locator('#v3c-eventDate').fill(day(65));await sp.locator('[name="deliveryWindow"]').first().waitFor();await sp.locator('#v3-app[aria-busy="false"]').waitFor();await sp.locator('#v3c-name').fill('Cliente teste');await sp.locator('#v3c-whatsapp').fill('5561987654321');await sp.locator('#v3c-honoreeName').fill('Festa teste');await sp.locator('[data-v3-term]').first().check();await sp.locator('#v3-unified-checkout button[type="submit"]').click();await sp.locator('.private-simulation-banner').waitFor();await sp.locator('[data-v3-start]').waitFor();assert.equal(await sp.locator('.black-libri-panel').count(),0);await sp.locator('[data-v3-start]').click();await sp.locator('#v3-module-form').waitFor();assert.equal(await sp.locator('.private-form-step:visible').count(),1);await sp.locator('[data-v3-action="all-sections"]').first().click();await sp.locator('#v3-f-theme_or_style').fill('Tema de teste');await sp.locator('[data-v3-draft-status]').filter({hasText:'Respostas salvas'}).waitFor();await sp.reload();await sp.locator('[data-v3-tab="shared"]').click();await sp.locator('[data-v3-action="all-sections"]').first().click();assert.equal(await sp.locator('#v3-f-theme_or_style').inputValue(),'Tema de teste');assert.deepEqual(prohibited,[]);assert.equal(await sp.evaluate(()=>JSON.parse(localStorage.getItem('libriV3Draft')).sentinel),'pedido real preservado');await sim.close();
 // Five initial events, vertically stacked and visible without any scrolling.
 for(const [width,height] of [[390,844],[360,640],[320,568]]){
  const ev=await pageFor(width,height);await ev.page.locator('.v3-stage-event .v3-grid').waitFor();
  await ev.page.evaluate(()=>document.fonts.ready);
  const measured=await ev.page.evaluate(()=>{const body=document.querySelector('.v3-stage-event .v3-stage-body'),cards=[...body.querySelectorAll('[data-action="event"]')],r=body.getBoundingClientRect();return {count:cards.length,stacked:cards.every((c,i)=>!i||c.getBoundingClientRect().top>=cards[i-1].getBoundingClientRect().bottom-1),fits:cards.every(c=>c.getBoundingClientRect().top>=r.top-1&&c.getBoundingClientRect().bottom<=r.bottom+1&&c.scrollHeight<=c.clientHeight+1),noScroll:body.scrollHeight<=body.clientHeight+1&&document.scrollingElement.scrollHeight<=innerHeight+1};});
  assert.deepEqual(measured,{count:5,stacked:true,fits:true,noScroll:true},'Todos os eventos devem caber na primeira tela '+width+'x'+height);
  await ev.page.screenshot({path:'artifacts/v3-browser/event-v106-'+width+'x'+height+'.png',fullPage:true});await ev.context.close();
 }
 // Replicate the mobile simulation banner from the customer's video.
 const videoFit=await browser.newContext({viewport:{width:390,height:740},reducedMotion:'reduce'});
 await videoFit.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
 const vf=await videoFit.newPage();await vf.goto(origin+'/loja?fluxo=guiado&simular=1');await vf.locator('.v3-simulation-banner').waitFor();await click(vf,'welcome-skip');await click(vf,'event','birthday');await click(vf,'creation','invitation');await click(vf,'intent','story');
 await vf.locator('.v3-format-card').last().waitFor();await vf.evaluate(()=>document.fonts.ready);
 assert.equal(await vf.locator('.v3-stage-body').evaluate(el=>el.scrollHeight<=el.clientHeight+1),true,'Simulação: dois cinematográficos sem rolagem interna');await vf.screenshot({path:'artifacts/v3-browser/v107-video-formats.png',fullPage:true});await click(vf,'product','cinematic_video');await vf.locator('[data-scenes="3"]').waitFor();
 assert.equal(await vf.locator('.v3-stage-body').evaluate(el=>el.scrollHeight<=el.clientHeight+1),true,'Simulação: três durações sem rolagem');await vf.screenshot({path:'artifacts/v3-browser/v107-video-duration.png',fullPage:true});await click(vf,'variant',await vf.locator('[data-scenes="3"]').getAttribute('data-value'));await vf.locator('[data-action="guided-finish"]').waitFor();assert.equal(await vf.locator('.v3-stage-body').evaluate(el=>el.scrollHeight<=el.clientHeight+1),true,'Simulação: quatro adicionais sem rolagem');await vf.screenshot({path:'artifacts/v3-browser/v107-video-extras.png',fullPage:true});await videoFit.close();
 const extraFit=await browser.newContext({viewport:{width:390,height:740},reducedMotion:'reduce'});
 await extraFit.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
 const ef=await extraFit.newPage();await ef.goto(origin+'/loja?fluxo=guiado&simular=1');await ef.locator('.v3-simulation-banner').waitFor();await click(ef,'welcome-skip');await click(ef,'event','birthday');await click(ef,'creation','invitation');await click(ef,'intent','simple');await click(ef,'product','interactive_essential');await ef.locator('[data-action="guided-finish"]').waitFor();await ef.evaluate(()=>document.fonts.ready);
 assert.equal(await ef.locator('.v3-optional-card').count(),5);await ef.screenshot({path:'artifacts/v3-browser/v107-interactive-extras-before-assert.png',fullPage:true});const extraMetrics=await ef.locator('.v3-stage-body').evaluate(el=>({height:el.clientHeight,scrollHeight:el.scrollHeight,cards:[...el.querySelectorAll('.v3-optional-card')].map(c=>({height:c.clientHeight,scrollHeight:c.scrollHeight,font:getComputedStyle(c.querySelector('strong')).fontFamily,weight:getComputedStyle(c.querySelector('strong')).fontWeight}))}));console.log('V107 interactive extras',JSON.stringify(extraMetrics));assert.ok(extraMetrics.scrollHeight<=extraMetrics.height+1,'Simulação: cinco adicionais do interativo sem rolagem '+JSON.stringify(extraMetrics));assert.ok(extraMetrics.cards.every(c=>c.scrollHeight<=c.height+1&&c.font.includes('Georgia')&&c.weight==='400'),'Todos os adicionais devem permanecer legíveis e com tipografia do Curtinho');assert.deepEqual((await ef.locator('.v3-optional-card').evaluateAll(els=>els.map(e=>e.dataset.value))).filter(x=>['confirmation','filter','moments'].includes(x)),['confirmation','filter','moments']);assert.equal(await ef.locator('.v107-extras-footer .v3-total').count(),1);await ef.screenshot({path:'artifacts/v3-browser/v107-interactive-extras.png',fullPage:true});await extraFit.close();
 const durations=await pageFor(390,844,'Tereza');const dp=durations.page;
 await click(dp,'event','birthday');assert.equal(await dp.locator('.v3-title').innerText(),'O que gostaria de criar?');assert.equal(await dp.locator('.v97-card-overline').count(),3);assert.equal(await dp.locator('[data-action="creation"]').evaluateAll(els=>new Set(els.map(el=>getComputedStyle(el).backgroundImage)).size),1);assert.equal(await dp.locator(".v3-panel--guided").evaluate(el=>getComputedStyle(el).borderTopWidth),"0px");await dp.screenshot({path:'artifacts/v3-browser/creation-v102-mobile.png',fullPage:true});await click(dp,'creation','invitation');assert.match(await dp.locator('.v3-title').innerText(),/Tereza, como imagina seu convite/);assert.deepEqual(await dp.locator('[data-action="intent"][data-value="story"] .v106-title-line').allTextContents(),['Convite','cinematográfico']);assert.ok(await dp.locator('[data-action="intent"][data-value="story"] strong').evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=27));await dp.screenshot({path:'artifacts/v3-browser/intent-v106-mobile.png',fullPage:true});await click(dp,'intent','story');await dp.locator('[data-action="product"][data-value="cinematic_video"]').waitFor();assert.equal(await dp.locator('.v3-format-thumb').count(),2);assert.equal(await dp.locator('.v3-choice-icon,.v3-arrow').count(),0);assert.equal(await dp.evaluate(()=>document.scrollingElement.scrollHeight<=innerHeight+1),true);await dp.evaluate(()=>document.fonts.ready);assert.equal(await dp.evaluate(()=>[...document.fonts].some(f=>f.family==='Manrope'&&f.status==='loaded')),true,'Manrope precisa carregar o arquivo local');const glass=await dp.evaluate(()=>{const panel=getComputedStyle(document.querySelector('.v3-panel--guided'));const card=getComputedStyle(document.querySelector('.v3-format-card'));return {panelImage:panel.backgroundImage,cardImage:card.backgroundImage,cardBlur:card.backdropFilter}});assert.equal(glass.panelImage,'none','O contêiner deve manter o fundo claro original');assert.match(glass.cardImage,/linear-gradient/);assert.match(glass.cardBlur,/blur\(18px\)/);assert.equal(await dp.locator('.v3-format-card .v3-price').first().evaluate(el=>getComputedStyle(el).color),'rgb(117, 73, 66)','Preço precisa usar o rosé escuro legível');assert.equal(await dp.locator('.v3-format-card .v3-example-link').first().evaluate(el=>getComputedStyle(el).color),'rgb(117, 73, 66)','Link precisa manter contraste');assert.match(await dp.locator('.v3-format-card .v3-choice-copy strong').first().evaluate(el=>getComputedStyle(el).fontFamily),/Georgia/);assert.equal(await dp.locator('.v3-format-card .v3-choice-copy strong').first().evaluate(el=>getComputedStyle(el).fontWeight),'400');const formatFont=await dp.locator('.v3-format-card .v3-choice-copy strong').first().evaluate(el=>{const s=getComputedStyle(el);return [s.fontFamily,s.fontWeight,s.letterSpacing]});assert.equal(await dp.locator('.v3-stage-body').evaluate(el=>el.scrollHeight<=el.clientHeight+1),true,'Os dois formatos cinematográficos devem caber sem rolagem interna');assert.deepEqual(await dp.locator('[data-format="cinematic_video"] .v106-title-line').allTextContents(),['Cinematográfico','em vídeo']);assert.deepEqual(await dp.locator('[data-format="cinematic_interactive"] .v106-title-line').allTextContents(),['Cinematográfico','interativo']);assert.equal(await dp.locator('.v106-title-line').first().evaluate(el=>getComputedStyle(el).display),'block');await dp.screenshot({path:'artifacts/v3-browser/formats-mobile.png',fullPage:true});await click(dp,'product','cinematic_video');
 await dp.locator('[data-scenes="3"]').waitFor();const stageBefore=await dp.locator('.v3-title').innerText();const night=dp.locator('#v3-theme-toggle');await night.click();assert.equal(await dp.locator('html').getAttribute('data-v3-theme'),'dark');assert.equal(await night.getAttribute('aria-pressed'),'true');assert.equal(await dp.locator('.v3-title').innerText(),stageBefore);assert.equal(await dp.evaluate(()=>localStorage.getItem('libriV3Theme')),'dark');assert.equal(await dp.evaluate(()=>getComputedStyle(document.querySelector('.v3-panel--guided')).backgroundColor),'rgba(0, 0, 0, 0)');await dp.screenshot({path:'artifacts/v3-browser/night-mode-mobile.png',fullPage:true});await night.click();assert.equal(await dp.locator('html').getAttribute('data-v3-theme'),'light');assert.equal(await dp.locator('[data-action="variant"]').count(),2);const durationFont=await dp.locator('[data-scenes="3"] strong').evaluate(el=>{const s=getComputedStyle(el);return [s.fontFamily,s.fontWeight,s.letterSpacing]});assert.deepEqual(durationFont.slice(0,2),formatFont.slice(0,2),'Curtinho e cinematográfico usam exatamente a mesma família e peso');assert.equal(await dp.locator('.v3-stage-body').evaluate(el=>el.scrollHeight<=el.clientHeight+1),true,'As três durações cabem juntas');assert.equal(await dp.locator('#v3-scene-select').count(),0);await dp.screenshot({path:'artifacts/v3-browser/duration-mobile.png',fullPage:true});assert.equal(await dp.evaluate(()=>{const m=document.querySelector('.v3-main'),p=document.querySelector('.v3-panel--guided'),b=document.querySelector('#v3-live-basket');const a=m.getBoundingClientRect(),q=b.getBoundingClientRect();return getComputedStyle(m).flexDirection==='column'&&getComputedStyle(p).backgroundImage==='none'&&b.hidden&&document.scrollingElement.scrollHeight<=innerHeight+1}),true,'Uma única coluna sem resumo vazio e viewport travado');
 const short=await dp.locator('[data-scenes="3"]').getAttribute('data-value');await dp.locator('[data-scenes="3"]').click();await dp.locator('[data-action="guided-finish"]').waitFor();assert.equal(await dp.evaluate(()=>JSON.parse(localStorage.getItem('libriV3Draft')).variantCode),short);assert.equal(await dp.evaluate(()=>{const p=document.querySelector('.v3-panel--guided'),c=document.querySelector('.v3-optional-card'),h=document.querySelector('.v3-stage-heading');return getComputedStyle(p).backgroundImage==='none'&&getComputedStyle(c).backdropFilter.includes('blur(22px)')&&getComputedStyle(h).textAlign==='left'&&document.scrollingElement.scrollHeight<=innerHeight+1}),true,'Adicionais com mesma linguagem e cabeçalho editorial alinhado à esquerda');assert.equal(await dp.locator('.v3-optional-card').first().evaluate(el=>getComputedStyle(el).display),'grid');assert.ok(await dp.locator('.v97-extra-cta').count()>0);assert.equal(await dp.locator('.v107-extras-footer .v3-total').count(),1);assert.equal(await dp.locator('.v3-stage-body').evaluate(el=>el.scrollHeight<=el.clientHeight+1),true,'Adicionais do vídeo cabem juntos');await dp.screenshot({path:'artifacts/v3-browser/extras-mobile.png',fullPage:true});
 await click(dp,'guided-back');const long=await dp.locator('[data-scenes="6"]').getAttribute('data-value');await dp.locator('[data-scenes="6"]').click();await dp.locator('[data-action="guided-finish"]').waitFor();assert.equal(await dp.evaluate(()=>JSON.parse(localStorage.getItem('libriV3Draft')).variantCode),long);
 await click(dp,'guided-back');await click(dp,'custom-scenes');const choices=dp.locator('#v3-scene-select option');assert.ok(await choices.count()>3);const custom=await choices.nth(1).getAttribute('value');await dp.locator('#v3-scene-select').selectOption(custom);await click(dp,'custom-scenes-confirm');await dp.locator('[data-action="guided-finish"]').waitFor();assert.equal(await dp.evaluate(()=>JSON.parse(localStorage.getItem('libriV3Draft')).variantCode),custom);await durations.context.close();
 const {context,page}=await pageFor(390,844,'Tereza');
 await invite(page);
 assert.equal(await page.locator('.v97-cart-summary').count(),1);assert.equal(await page.locator('.v97-cart-summary .v3-total').count(),1);assert.equal(await page.locator('[data-action="cart-unified-checkout"]').innerText(),'Continuar para os dados');assert.ok(await page.locator('.v105-cart-addons').count()>0);assert.equal(await page.evaluate(()=>{const t=document.querySelector('.v97-cart-summary'),b=document.querySelector('[data-action="cart-unified-checkout"]');return t.getBoundingClientRect().bottom<=b.getBoundingClientRect().top+1&&b.getBoundingClientRect().bottom<=innerHeight&&document.scrollingElement.scrollHeight<=innerHeight+1}),true,'Total e ação principal permanecem visíveis fora da lista rolável');await page.screenshot({path:'artifacts/v3-browser/cart-mobile.png',fullPage:true});
 await click(page,'cart-edit','0');await page.locator('[data-action="add-invitation"]').waitFor();await click(page,'add-invitation');await click(page,'added-view');await page.locator('[data-action="cart-unified-checkout"]').waitFor();
 await checkout(page);
 assert.equal(await page.locator('#v3c-name').inputValue(),'Tereza');await page.locator('.v3-instagram-optional summary').click();await page.locator('#v3c-instagram').fill('@tereza.teste');assert.equal(await page.locator('#v3c-instagram').inputValue(),'@tereza.teste');await page.locator('[data-v3-checkout="back"]').click();await page.locator('[data-action="cart-unified-checkout"]').waitFor();await click(page,'cart-unified-checkout');await page.locator('#v3-app[aria-busy="false"]').waitFor();assert.equal(await page.locator('#v3c-instagram').inputValue(),'@tereza.teste');await page.locator('#v3c-name').fill('Tereza da Silva');assert.equal(await page.locator('#v3c-name').inputValue(),'Tereza da Silva');
 assert.equal(await page.locator('.v97-step-no').count(),4);await page.screenshot({path:'artifacts/v3-browser/checkout-mobile.png',fullPage:true});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 await context.close();
 const desktop=await pageFor(1280,900);const p=desktop.page;
 await click(p,'event','birthday');await p.locator('[data-action="creation"]').first().waitFor();assert.equal(await p.locator('.v3-panel--guided').evaluate(el=>getComputedStyle(el).display),'grid');assert.equal(await p.locator('.studio-art').isVisible(),true);await p.screenshot({path:'artifacts/v3-browser/creation-v102-desktop.png',fullPage:true});await click(p,'creation','identity');
 await click(p,'atelie-package','essencia');await click(p,'atelie-buy');await click(p,'added-view');
 await p.locator('[data-action="cart-unified-checkout"]').waitFor();
 await click(p,'cart-extra-start');await p.locator('#v3-modal [data-action="guided-cart-expand"]').waitFor();await click(p,'guided-cart-expand');await click(p,'guided-cart-plus','atelie_pose');await click(p,'guided-cart-next');
 await click(p,'guided-cart-skip');await click(p,'guided-cart-skip');p.once('dialog',d=>d.accept());await click(p,'guided-cart-skip');await p.locator('[data-action="cart-unified-checkout"]').waitFor();await p.getByText('1 × Pose extra',{exact:true}).waitFor();
 await p.screenshot({path:'artifacts/v3-browser/atelie-cart-desktop.png',fullPage:true});
 // Add a retrospective and invitation to the existing Ateliê cart.
 await click(p,'cart-more');await click(p,'creation','retrospective');
 await p.locator('[data-action="retro-buy"]').first().waitFor();await p.locator('[data-action="retro-buy"]').first().click();await click(p,'added-view');
 await p.locator('[data-action="cart-unified-checkout"]').waitFor();assert.equal(await p.locator('.v3-cart-item').count(),2);
 await click(p,'cart-more');await invite(p,true);assert.equal(await p.locator('.v3-cart-item').count(),3);
 await p.getByText('Desconto combinado (10%)',{exact:true}).waitFor();
 await p.screenshot({path:'artifacts/v3-browser/three-services-cart-desktop.png',fullPage:true});
 await checkout(p);assert.equal(await p.locator('[data-v3-term]').count(),3);
 await p.screenshot({path:'artifacts/v3-browser/three-services-checkout-desktop.png',fullPage:true});
 await desktop.context.close();
 const standalone=await pageFor(390,844);const rp=standalone.page;
 await click(rp,'event','birthday');await click(rp,'creation','retrospective');await rp.locator('.v101-retro-row').first().waitFor();await rp.locator('.v101-retro-row').last().scrollIntoViewIfNeeded();assert.equal(await rp.locator('.v101-retro-row').last().isVisible(),true);await rp.locator('.v101-retro-row').first().scrollIntoViewIfNeeded();assert.equal(await rp.locator('.v101-retro-row').count(),6);assert.equal(await rp.evaluate(()=>document.scrollingElement.scrollHeight<=innerHeight+1),true);assert.equal(await rp.locator('.v3-stage-unready .v3-stage-body').evaluate(el=>el.scrollTop),0);await rp.screenshot({path:'artifacts/v3-browser/retrospective-v102-mobile.png',fullPage:true});await rp.locator('[data-action="retro-details"]').first().click();await rp.locator('.v101-retro-detail').waitFor();await rp.locator('.v101-retro-detail [data-action="close-modal"]').click();
 await rp.locator('[data-action="retro-buy"]').first().click();await click(rp,'added-view');await rp.locator('[data-action="cart-unified-checkout"]').waitFor();
 assert.equal(await rp.locator('.v3-cart-item').count(),1);await checkout(rp);
 await rp.screenshot({path:'artifacts/v3-browser/retro-checkout-mobile.png',fullPage:true});await standalone.context.close();
 // A real eligible combo must outrank a decorative upgrade; never advertise a zero discount.
 const oldCombos=db.sqlite.prepare('SELECT code,discount_type,discount_value FROM v2_combos').all();
 try{
  db.sqlite.exec("UPDATE v2_combos SET discount_type='percent',discount_value=CASE WHEN code='organizacao' THEN 10 ELSE 0 END");
  const comboCase=await pageFor(390,844);const cp=comboCase.page;
  await click(cp,'event','birthday');await click(cp,'creation','invitation');await click(cp,'intent','simple');await click(cp,'product','interactive_essential');
  await click(cp,'guided-options','reminder');await cp.locator('#v3-modal [data-action="guided-addon"][data-value="reminder_static"]').click();
  await cp.locator('[data-action="guided-options"][data-value="reminder"][aria-pressed="true"]').waitFor();
  await click(cp,'guided-finish');await cp.locator('#v3-offer-title').waitFor();
  assert.match(await cp.locator('#v3-offer-title').innerText(),/Complete o combo Organização/);
  await click(cp,'accept-offer');await click(cp,'added-view');await cp.locator('[data-action="cart-unified-checkout"]').waitFor();
  const comboDraft=await cp.evaluate(()=>JSON.parse(localStorage.getItem('libriV3Draft')).cartItems[0]);assert.equal(comboDraft.comboCode,'organizacao');assert.equal(comboDraft.addonCodes.length,2);assert.ok(comboDraft.addonCodes.includes('reminder_static'));
  await comboCase.context.close();
 }finally{for(const c of oldCombos)db.sqlite.prepare('UPDATE v2_combos SET discount_type=?,discount_value=? WHERE code=?').run(c.discount_type,c.discount_value,c.code);}
 // Actual private shell, actual persisted three-family briefing.
 const privateContext=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce'});
 await privateContext.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 const customer=await privateContext.newPage();customer.on('pageerror',e=>errors.push(e.message));
 const openAll=async()=>{const toggle=customer.locator('[data-v3-action="all-sections"]').first();await toggle.waitFor();if((await toggle.textContent()).includes('Ver todas'))await toggle.click();};
 const openModule=async module=>{const other=customer.locator('.private-other-sections');if(await other.count()&&!(await other.getAttribute('open')!==null))await other.locator('summary').click();await customer.locator('[data-v3-tab="'+module+'"]').first().click();await openAll();};
 await customer.setExtraHTTPHeaders({'x-libri-test-slow-draft':'1'});
 await customer.goto(origin+unpaidFixture.customerAreaPath);
 await customer.locator('[data-v3-action="payment"]').waitFor();assert.equal(await customer.locator('[data-v3-tab="shared"]').count(),0);
 await customer.goto(origin+paidFixture.customerAreaPath);
 await customer.locator('[data-v3-tab="shared"]').waitFor();
 await customer.getByRole('button',{name:'Preencher meus dados',exact:true}).waitFor();
 assert.equal(await customer.locator('.v3-financial-details').getAttribute('open'),null);
 assert.equal(await customer.locator('.v3-client-next progress').count(),1);
 assert.equal(await customer.locator('[data-v3-start]').evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight),true);
 await customer.locator('[data-v3-start]').click();
 await customer.locator('#v3-module-form').waitFor();
 assert.equal(await customer.locator('[data-v3-tab="shared"]').getAttribute('aria-current'),'page');
 assert.equal(await customer.locator('.private-form-step:visible').count(),1);
 assert.equal(await customer.locator('.private-step-progress').count(),1);
 await openAll();
 await customer.locator('[data-v3-action="next-briefing"]').click();
 await customer.locator('.v3-invalid-field [data-v3-field="theme_or_style"]').waitFor();
 assert.equal(await customer.locator('.v3-invalid-field .v3-field-error').first().isVisible(),true);
 await customer.locator('#v3-f-theme_or_style').fill('Jardim de teste');
 await customer.locator('[data-v3-draft-status]').filter({hasText:'Respostas salvas'}).waitFor();
 await customer.reload();await openModule('shared');
 assert.equal(await customer.locator('#v3-f-theme_or_style').inputValue(),'Jardim de teste');
 await openModule('convite');
 await customer.locator('[data-v3-field="music_choice"][value="yes"]').check();
 assert.equal(await customer.locator('[data-v3-field="music_request"]').count(),1);
 assert.equal(await customer.locator('[data-v3-draft-status]').filter({hasText:'Salvando'}).count(),1);
 assert.equal(await customer.locator('[data-v3-field="appearance_choice"][value="no"]').isEnabled(),true);
 await customer.locator('[data-v3-field="appearance_choice"][value="no"]').check();
 assert.equal(await customer.locator('[data-v3-upload="person_photos"]').count(),0);
 assert.equal(await customer.locator('[data-v3-field="private_photo_authorization"]').count(),0);
 await openModule('retrospectiva');
 assert.equal(await customer.locator('[data-v3-tab="retrospectiva"]').getAttribute('aria-current'),'page');
 await openModule('convite');
 assert.equal(await customer.locator('[data-v3-field="appearance_choice"][value="no"]').isChecked(),true);
 await customer.locator('[data-v3-field="music_request"]').waitFor();
 await customer.locator('[data-v3-field="music_request"]').fill('Música de teste');
 await customer.locator('[data-v3-field="interactive_resources"][value="gifts"]').check();
 assert.equal(await customer.locator('[data-v3-field="gift_mode"][value="suggestions"]').count(),1);
 await customer.locator('[data-v3-field="gift_mode"][value="suggestions"]').check();
 assert.equal(await customer.locator('[data-v3-field="gift_categories"][value="clothes"]').count(),1);
 await customer.locator('[data-v3-field="gift_categories"][value="clothes"]').check();
 assert.equal(await customer.locator('[data-v3-field="gift_clothing_size"]').count(),1);
 assert.equal(await customer.locator('[data-v3-field="music_request"]').inputValue(),'Música de teste');
 await openModule('retrospectiva');await customer.getByText('Fotos e vídeos pelo WhatsApp',{exact:true}).waitFor();
 await customer.locator('[data-v3-draft-status]').filter({hasText:'Respostas salvas'}).waitFor();
 await customer.reload();await openModule('convite');
 assert.equal(await customer.locator('[data-v3-field="music_request"]').inputValue(),'Música de teste');
 assert.equal(await customer.locator('[data-v3-field="appearance_choice"][value="no"]').isChecked(),true);
 assert.equal(await customer.locator('[data-v3-field="gift_categories"][value="clothes"]').isChecked(),true);
 const picker=customer.locator('[data-v3-upload="reference_files"]');assert.equal(await picker.getAttribute('multiple'),'');
 const photo=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jF2sAAAAASUVORK5CYII=','base64');
 await picker.setInputFiles([{name:'lote-1.png',mimeType:'image/png',buffer:photo},{name:'lote-2.png',mimeType:'image/png',buffer:photo}]);
 await customer.locator('[data-v3-upload-progress] progress').waitFor();
 await customer.locator('[data-v3-upload-status]').filter({hasText:'2 de 2 imagens enviadas'}).waitFor();
 assert.equal(await customer.locator('[data-v3-upload-progress] progress').getAttribute('value'),'100');assert.equal(storedUploads.size,2);
 await customer.reload();await openModule('convite');await customer.getByText('lote-1.png',{exact:true}).waitFor();await customer.getByText('lote-2.png',{exact:true}).waitFor();
 customer.on('dialog',d=>d.accept());await customer.locator('[data-v3-delete]').first().click();await customer.getByText('Imagem removida.',{exact:true}).waitFor();await customer.locator('[data-v3-delete]').first().click();await customer.getByText('Imagem removida.',{exact:true}).waitFor();assert.equal(storedUploads.size,0);
 await openModule('retrospectiva');
 await customer.screenshot({path:'artifacts/v3-browser/customer-retro-mobile.png',fullPage:true});
 assert.equal(await customer.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
 await privateContext.close();
 const adminContext=await browser.newContext({viewport:{width:1280,height:900},reducedMotion:'reduce'});
 await adminContext.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 const admin=await adminContext.newPage();admin.on('pageerror',e=>errors.push(e.message));
 await admin.goto(origin+'/admin-v2?order=LIBRI-987654');
 await admin.locator('#orderSummary').waitFor();
 const oldDrawer=admin.locator('#modalRoot.order-drawer-root .libri-order-drawer');await oldDrawer.waitFor();
 const oldBounds=await oldDrawer.boundingBox();
 // UI-only synthetic image fixture: actual gallery/drawer, no production files.
 const galleryBase='/api/admin/v2/orders/'+paidFixture.orderCode+'/v3/briefing';
 const photoPaths=[galleryBase+'/convite/uploads/91001/content',galleryBase+'/convite/uploads/91002/content'];
 await admin.route(origin+galleryBase,async route=>{
   const response=await route.fetch();const json=await response.json();
   const module=json.briefing.modules.find(m=>m.module==='convite');
   module.uploads=photoPaths.map((contentPath,i)=>({id:91001+i,fieldKey:'childPhotos',originalFilename:'teste-'+(i+1)+'.png',mimeType:'image/png',contentPath}));
   await route.fulfill({response,json});
 });
 for(const photoPath of photoPaths)await admin.route(origin+photoPath+'*',route=>route.fulfill({status:200,contentType:'image/png',headers:{'cache-control':'private, no-store'},body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jF2sAAAAASUVORK5CYII=','base64')}));
 await admin.goto(origin+'/admin-v2?order='+paidFixture.orderCode);
 const newDrawer=admin.locator('#modalRoot.order-drawer-root .libri-order-drawer');
 // Wait for the final drawer, not the temporary loading shell that is replaced when the request resolves.
 await admin.locator('#v3AdminOrder .v3-admin-mini-service').first().waitFor();await newDrawer.waitFor({state:'visible'});
 const newBounds=await newDrawer.boundingBox();assert.ok(oldBounds&&newBounds,'Both final order drawers must be visible');assert.ok(Math.abs(oldBounds.width-newBounds.width)<2);assert.ok(Math.abs(oldBounds.x-newBounds.x)<2);
 assert.equal(await admin.locator('#v3AdminOrder .v3-admin-mini-service').count(),3);assert.equal(await admin.locator('[data-v3-admin-page="summary"] [data-v3-download-folder]').getAttribute('href'),'/api/admin/v2/orders/'+paidFixture.orderCode+'/download-folder');
 const downloaded=admin.waitForEvent('download');
 await admin.locator('[data-v3-admin-page="summary"] [data-v3-download-folder]').click();
 const zip=await downloaded;assert.equal(await zip.failure(),null);assert.match(zip.suggestedFilename(),/\.zip$/i);
 const zipBytes=await readFile(await zip.path());assert.equal(zipBytes.readUInt32LE(0),0x04034b50);assert.match(zipBytes.toString('utf8'),/Jardim de teste/);assert.match(zipBytes.toString('utf8'),/Música de teste/);assert.equal(await admin.locator('[data-v3-admin-page="production"]').isVisible(),false);await admin.locator('.v3-admin-tabs [data-v3-admin-tab="briefing"]').click();await admin.locator('[data-v3-admin-page="briefing"]').waitFor();assert.equal(await admin.locator('[data-v3-admin="copy-data"]').isVisible(),true);assert.equal(await admin.locator('[data-v3-admin="copy-full"]').isVisible(),true);assert.equal(await admin.locator('[data-v3-admin-page="finance"]').isVisible(),false);await admin.locator('.v3-admin-tabs [data-v3-admin-tab="finance"]').click();await admin.locator('[data-v3-admin-page="finance"]').waitFor();await admin.locator('.v3-admin-tabs [data-v3-admin-tab="production"]').click();await admin.locator('#v3AdminOrder .v3-admin-service').first().waitFor();
 assert.equal(await admin.locator('#v3AdminOrder .v3-admin-service').count(),3);
 await admin.locator('[data-v3-admin-tab="briefing"]').first().click();
 assert.equal(await admin.locator('#adminOrderPhotos [data-order-photo]').count(),2);
 await admin.locator('#adminOrderPhotos [data-order-photo]').first().click();
 await admin.locator('#orderPhotoViewer[open]').waitFor();
 assert.equal(await admin.locator('#orderPhotoViewerTitle').innerText(),'teste-1.png');
 await admin.locator('#orderPhotoZoom').click();
 assert.equal(await admin.locator('#orderPhotoViewerScroll').evaluate(el=>el.classList.contains('is-zoomed')),true);
 await admin.locator('#orderPhotoNext').click();
 assert.equal(await admin.locator('#orderPhotoViewerTitle').innerText(),'teste-2.png');
 assert.equal(await admin.locator('#orderPhotoViewerDownload').getAttribute('href'),photoPaths[1]+'?download=1');
 await admin.locator('#orderPhotoViewerClose').click();
 await admin.locator('[data-v3-admin-tab="summary"]').first().click();
 assert.equal(await admin.locator('[data-v3-admin-page="summary"] a').filter({hasText:'Área da cliente'}).getAttribute('href'),galleryBase.replace('/briefing','/customer-area'));
 await admin.locator('[data-v3-admin-tab="contracts"]').first().click();
 assert.equal(await admin.locator('[data-v3-admin="contract-generate"]').isVisible(),true);
 await admin.locator('[data-v3-admin-tab="briefing"]').first().click();
 await admin.locator('[data-v3-panel="briefing-shared"] summary').click();
 await admin.locator('[data-v3-admin="brief-edit"][data-family="shared"]').click();
 assert.equal(await admin.locator('[data-admin-brief-editor] [data-v3-field="theme_or_style"]').count(),1);
 await admin.locator('[data-v3-admin="brief-edit-cancel"]').click();
 assert.equal(await admin.locator('#orderPhotoViewer').isVisible(),false);
 await admin.locator('[data-v3-admin-tab="production"]').first().click();
 await admin.screenshot({path:'artifacts/v3-browser/admin-three-services-desktop.png',fullPage:true});
 await admin.goto(origin+'/admin-v2');
 await admin.locator('.central-section-tabs [data-central-section="today"]').waitFor();await admin.locator('.central-greeting').waitFor();assert.equal(await admin.locator('.admin-hero,.hero-emblem').count(),0);assert.match(await admin.locator('.sidebar .brand-mark').getAttribute('src'),/1c109090/);
 await admin.locator('#adminRailToggle').click();assert.equal(await admin.locator('html').evaluate(el=>el.classList.contains('admin-rail-compact')),true);await admin.locator('#adminRailToggle').click();
 await admin.locator('#findAdminFeature').click();await admin.locator('#featureFinderQuery').fill(paidFixture.orderCode);await admin.locator('[data-universal-order="'+paidFixture.orderCode+'"]').waitFor();await admin.locator('[data-universal-order="'+paidFixture.orderCode+'"]').click();await admin.locator('#v3AdminOrder').waitFor();assert.equal(await admin.locator('#modalRoot').evaluate(el=>el.classList.contains('order-drawer-root')),true);await admin.locator('#modalRoot .close-btn').click();
 await admin.locator('#findAdminFeature').click();await admin.locator('#featureFinderQuery').fill('cupom');await admin.locator('[data-pin-index]').first().click();assert.equal(await admin.locator('#adminPinned [data-pin-open]').count(),1);await admin.locator('#featureFinderClose').click();
 assert.equal(await admin.locator('[data-central-page="today"]').isVisible(),true);
 assert.equal(await admin.locator('#central-parties-today').isVisible(),true);
 assert.equal(await admin.locator('#central-new,#central-capacity,[data-central-section="orders"],[data-central-section="agenda"]').count(),0);
 const priorities=await admin.locator('[data-central-priority]').evaluateAll(els=>els.map(el=>el.dataset.centralPriority));assert.equal(new Set(priorities).size,priorities.length);
 await admin.locator('[data-central-filter="ready"]').click();assert.equal(await admin.locator('[data-central-filter="ready"]').getAttribute('aria-pressed'),'true');await admin.locator('[data-central-filter="all"]').click();
 await admin.locator('.central-section-tabs [data-central-section="numbers"]').click();
 assert.equal(await admin.locator('.monthly-goal-card').isVisible(),true);
 assert.equal(await admin.locator('#advancedOrderSearch').isVisible(),true);
 await admin.screenshot({path:'artifacts/v3-browser/admin-central-desktop.png',fullPage:true});
 await admin.locator('#adminThemeToggle').click();assert.equal(await admin.locator('html').getAttribute('data-admin-theme'),'dark');
 assert.equal(await admin.locator('body').evaluate(el=>getComputedStyle(el).backgroundColor),'rgb(32, 24, 27)');
 await admin.locator('[data-view="orders"]').click();await admin.locator('#viewTitle').filter({hasText:'Pedidos'}).waitFor();await admin.locator('#advancedOrderSearch').waitFor();assert.equal(await admin.locator('#central-new,#central-payments,#central-ongoing,#central-recovery').count(),0);await admin.locator('[data-searched-order]').first().waitFor();assert.equal(await admin.locator('.orders-list-card').count(),await admin.locator('[data-searched-order]').count());assert.equal(await admin.locator('#advOrderArchived').inputValue(),'no');assert.equal(await admin.locator('#central-parties-today').count(),0);
 await admin.screenshot({path:'artifacts/v3-browser/admin-orders-night-desktop.png',fullPage:true});
 await admin.reload();await admin.locator('.orders-only-search').waitFor();assert.equal(await admin.locator('html').getAttribute('data-admin-theme'),'dark');
 await admin.setViewportSize({width:390,height:844});assert.equal(await admin.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);assert.equal(await admin.locator('.nav-primary').evaluate(el=>getComputedStyle(el).position),'fixed');
 await admin.screenshot({path:'artifacts/v3-browser/admin-orders-night-mobile.png',fullPage:true});await admin.locator('#adminThemeToggle').click();assert.equal(await admin.locator('html').getAttribute('data-admin-theme'),'light');
 await admin.locator('[data-view="production"]').click();await admin.locator('[data-production-service="retrospectivas"]').click();await admin.locator('#productionList').getByText(/LIBRI-|Nenhum pedido nessa fila/).first().waitFor();assert.equal(await admin.locator('[data-production-service="retrospectivas"]').getAttribute('aria-pressed'),'true');await admin.screenshot({path:'artifacts/v3-browser/admin-production-mobile.png',fullPage:true});await admin.locator('[data-production-layout="board"]').click();await admin.locator('.production-board').waitFor();assert.equal(await admin.locator('.board-lane').count()>=9,true);await admin.screenshot({path:'artifacts/v3-browser/admin-kanban-mobile.png',fullPage:true});await admin.locator('[data-production-layout="list"]').click();
 await admin.goto(origin+'/admin-v2?view=store&storeTab=storefront');await admin.locator('#saveStorefront').waitFor();
 await admin.locator('[data-editor-field="headline"]').fill('Vitrine de teste privada');await admin.locator('#previewStorefront').click();
 await admin.frameLocator('.storefront-preview').locator('.shop-hero h1').waitFor();assert.equal(await admin.frameLocator('.storefront-preview').locator('.shop-hero h1').innerText(),'Vitrine de teste privada');
 const liveTest=await adminContext.newPage();await liveTest.goto(origin+'/loja?simular=1');assert.equal(await liveTest.locator('.shop-hero h1').count(),0);
 await admin.screenshot({path:'artifacts/v3-browser/admin-minha-loja-mobile.png',fullPage:true});
 admin.once('dialog',d=>d.accept());await admin.locator('#publishStorefront').click();await admin.locator('#storefrontStatus').filter({hasText:'Vitrine publicada.'}).waitFor();await liveTest.reload();await liveTest.locator('.shop-hero h1').waitFor();assert.equal(await liveTest.locator('.shop-hero h1').innerText(),'Vitrine de teste privada');await liveTest.close();
 await admin.goto(origin+'/admin-v2?view=store&storeTab=retrospectives');await admin.locator('.retro-catalog-card').first().waitFor();assert.equal(await admin.locator('.retro-catalog-card').count(),6);await admin.screenshot({path:'artifacts/v3-browser/admin-retrospectives-mobile.png',fullPage:true});
 await admin.locator('[data-view="finance"]').click();await admin.locator('[data-finance-page="summary"]').waitFor();await admin.locator('.finance-hero').waitFor();assert.equal(await admin.locator('.finance-compare .financial-bar-row').count(),3);assert.equal(await admin.locator('[data-finance-page="movements"]').isVisible(),false);await admin.locator('[data-finance-tab="movements"]').click();await admin.locator('[data-finance-page="movements"]').waitFor();await admin.locator('[data-finance-tab="supplements"]').click();await admin.locator('[data-finance-page="supplements"]').waitFor();assert.equal(await admin.locator('[data-finance-page="movements"]').isVisible(),false);await admin.screenshot({path:'artifacts/v3-browser/admin-finance-mobile.png',fullPage:true});
 await admin.locator('[data-view="agenda"]').click();await admin.locator('.agenda-calendar').waitFor();assert.equal(await admin.locator('.agenda-advanced').count(),1);await admin.locator('[data-agenda-mode="capacity"]').click();await admin.locator('.capacity-tile').first().waitFor();assert.equal(await admin.locator('.agenda-calendar').isVisible(),false);await admin.screenshot({path:'artifacts/v3-browser/admin-capacity-mobile.png',fullPage:true});await admin.locator('[data-agenda-mode="list"]').click();await admin.locator('[data-agenda-page="list"]').waitFor();await admin.locator('[data-agenda-mode="week"]').click();await admin.locator('#agendaWeekRows').waitFor();await admin.locator('[data-agenda-mode="calendar"]').click();await admin.screenshot({path:'artifacts/v3-browser/admin-agenda-mobile.png',fullPage:true});
 await admin.locator('[data-view="manual"]').click();await admin.locator('.admin-manual-integrated').waitFor();assert.equal(await admin.locator('[data-family]').count(),3);await admin.locator('[data-contact="name"]').fill('Cliente teste');await admin.locator('[data-contact="whatsapp"]').fill('+351 912345678');await admin.locator('[data-event="date"]').fill('25122026');assert.equal(await admin.locator('[data-event="date"]').inputValue(),'25/12/2026');await admin.locator('[data-delivery="start"]').fill('01122026');await admin.locator('[data-delivery="end"]').fill('03122026');assert.equal(await admin.locator('[data-delivery="start"]').inputValue(),'01/12/2026');assert.equal(await admin.locator('[data-native-date="data-delivery-start"]').inputValue(),'2026-12-01');await admin.locator('[data-native-date="data-delivery-end"]').fill('2026-12-04');assert.equal(await admin.locator('[data-delivery="end"]').inputValue(),'04/12/2026');await admin.locator('#adminThemeToggle').click();assert.equal(await admin.locator('[data-contact="name"]').inputValue(),'Cliente teste');await admin.screenshot({path:'artifacts/v3-browser/admin-manual-night-mobile.png',fullPage:true});
 await adminContext.close();
 const manualContext=await browser.newContext({viewport:{width:390,height:740},reducedMotion:'reduce'});
 await manualContext.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.request().url().startsWith('https://www.mercadopago.com.br/checkout/v1/redirect')?route.fulfill({status:200,contentType:'text/html',body:'<h1>Pagamento simulado</h1>'}):route.abort());
 const manualPage=await manualContext.newPage();manualPage.on('pageerror',e=>errors.push(e.message));
 await manualPage.goto(origin+manualFixture.customerAreaPath);await manualPage.locator('.manual-cart-item').first().waitFor();
 assert.equal(await manualPage.getByRole('heading',{name:'Olá, Cliente!'}).count(),1);
 assert.equal(await manualPage.getByText('Aceitar proposta',{exact:true}).count(),0);
 assert.equal(await manualPage.locator('[data-manual-action="cart"]').count(),0);
 assert.equal(await manualPage.locator('.manual-total').count(),1);
 assert.equal(await manualPage.locator('[data-manual-action="pay"]').isVisible(),true);
 assert.equal(await manualPage.locator('#manualOptionalAddons').isVisible(),true);assert.ok(await manualPage.locator('.private-coupon').count());
 for(const size of [{width:390,height:740},{width:360,height:640},{width:320,height:568}]){
  await manualPage.setViewportSize(size);
  const fit=await manualPage.evaluate(()=>{const button=document.querySelector('[data-manual-action="pay"]').getBoundingClientRect();const total=document.querySelector('.manual-total').getBoundingClientRect();return {bottom:button.bottom,top:total.top,viewport:innerHeight,wide:document.documentElement.scrollWidth>innerWidth};});
  assert.ok(fit.bottom<=fit.viewport+1&&fit.top>=0,JSON.stringify(fit));assert.equal(fit.wide,false);
 }
 await manualPage.setViewportSize({width:390,height:740});
 await manualPage.screenshot({path:'artifacts/v3-browser/manual-v112-cart.png',fullPage:true});
 await manualPage.locator('[data-manual-action="format"]').click();await manualPage.locator('dialog [data-format]').waitFor();await manualPage.locator('dialog[open] .studio-manual-close').click();
 assert.equal(await manualPage.locator('.manual-cart-item').count(),1);
 assert.equal(await manualPage.getByText('Formulário de confirmação',{exact:true}).count(),1);
 assert.equal(await manualPage.locator('[data-manual-choice="filter"]').count(),0);
 assert.equal(await manualPage.locator('[data-manual-open="filter"]').count(),1);
 assert.equal(await manualPage.locator('.manual-terms-fixed [data-manual-terms]').count(),1);

 assert.equal(await manualPage.getByText('Confirmação simples pelo WhatsApp já inclusa no convite.',{exact:true}).count(),1);
 const indicators=await manualPage.locator('#manualOptionalAddons .manual-v110-row').evaluateAll(rows=>rows.map(row=>Boolean(row.querySelector('input[type="checkbox"],.studio-manual-checkbox'))));
 assert.ok(indicators.length>=5 && indicators.every(Boolean),JSON.stringify(indicators));
 const optionsButton=manualPage.locator('[data-manual-open="save_the_date"]');
 assert.equal(await optionsButton.getAttribute('aria-pressed'),'false');
 assert.equal(await optionsButton.locator('.studio-manual-checkbox').getAttribute('data-checked'),'false');
 assert.equal(await optionsButton.locator('.studio-manual-chevron').count(),1);
 const totalBeforeOptions=await manualPage.locator('.manual-total b').innerText();
 assert.match(await manualPage.locator('.manual-total').innerText(),/Desconto/);
 const scrollHeightBefore=await manualPage.locator('.manual-scroll').evaluate(el=>el.scrollHeight);
 await optionsButton.locator('.studio-manual-checkbox').click();await manualPage.locator('dialog.studio-manual-dialog[open]:not(#manualOptionalAddons)').waitFor();
 assert.equal(await manualPage.locator('.manual-scroll').evaluate(el=>el.scrollHeight),scrollHeightBefore);
 await manualPage.locator('dialog [data-dismiss]').click();await manualPage.locator('dialog[open]:not(#manualOptionalAddons)').waitFor({state:'hidden'});
 assert.equal(await optionsButton.getAttribute('aria-pressed'),'false');
 assert.equal(await manualPage.locator('.manual-total b').innerText(),totalBeforeOptions);
 await optionsButton.click();await manualPage.locator('dialog [data-option]').first().click();await manualPage.locator('#app[aria-busy="false"]').waitFor();
 assert.equal(await optionsButton.getAttribute('aria-pressed'),'true');
 assert.equal(await optionsButton.locator('.studio-manual-checkbox').getAttribute('data-checked'),'true');
 assert.notEqual(await manualPage.locator('.manual-total b').innerText(),totalBeforeOptions);
 await optionsButton.click();await manualPage.locator('dialog [data-option=""]').click();await manualPage.locator('#app[aria-busy="false"]').waitFor();
 assert.equal(await optionsButton.getAttribute('aria-pressed'),'false');
 assert.equal(await manualPage.locator('.manual-total b').innerText(),totalBeforeOptions);
 await manualPage.screenshot({path:'artifacts/v3-browser/manual-v133-extras.png',fullPage:true});
 const add=manualPage.locator('[data-manual-choice="confirmation"]');
 await add.check();await manualPage.locator('#app[aria-busy="false"]').waitFor();assert.equal(await add.isChecked(),true);
 await manualPage.locator('[data-manual-action="extras"]').click();
 assert.equal(await manualPage.locator('#manualOptionalAddons').isVisible(),false);
 await manualPage.locator('[data-manual-terms]').waitFor();assert.equal(await manualPage.locator('.manual-cart-item').count(),1);
 await manualPage.locator('[data-manual-action="pay"]').click();await manualPage.locator('.manual-error').waitFor();assert.equal(manualMP.posts,0);
 await manualPage.locator('[data-manual-terms]').check();await manualPage.locator('[data-manual-action="pay"]').click();
 await manualPage.locator('#manualV3SuggestionAccept').waitFor();assert.equal(await manualPage.locator('.private-upsell-dialog .private-addon-art').count(),1);assert.equal(manualMP.posts,0);await manualPage.screenshot({path:'artifacts/v3-browser/manual-v110-suggestion.png',fullPage:true});
 await manualPage.locator('#manualV3SuggestionAccept').click();assert.equal(manualMP.posts,0);await manualPage.locator('[data-manual-action="pay"]').click();
 await manualPage.locator('.black-libri-overlay [data-black-slot]').first().waitFor();
 await manualPage.screenshot({path:'artifacts/v3-browser/manual-v109-black.png',fullPage:true});
 await manualPage.locator('[data-black-sound]').click();await manualPage.locator('[data-black-slot]').first().click();await manualPage.locator('[data-black-continue]:enabled').waitFor();
 await manualPage.locator('[data-black-continue]').click();await manualPage.waitForURL('https://www.mercadopago.com.br/checkout/v1/redirect?order=1');
 assert.equal(manualMP.posts,1);assert.equal(manualDb.sqlite.prepare('SELECT COUNT(*) AS n FROM v2_orders').get().n,1);
 const manualOrder=manualDb.sqlite.prepare('SELECT * FROM v2_orders WHERE public_token=?').get(manualFixture.publicToken);const manualPay=manualDb.sqlite.prepare('SELECT * FROM v2_payments WHERE order_id=?').get(manualOrder.id);
 assert.equal(manualDb.sqlite.prepare("SELECT COUNT(*) AS n FROM v2_black_libri_claims WHERE order_id=? AND status='attached'").get(manualOrder.id).n,1);
 manualMP.approve(manualPay.provider_order_id);globalThis.fetch=manualFetch;try{await syncMercadoPagoOrder(manualEnv,manualPay.provider_order_id);}finally{globalThis.fetch=originalFetch;}
 await manualPage.goto(origin+manualFixture.customerAreaPath);await manualPage.locator('[data-v3-tab="shared"]').waitFor();await manualPage.locator('[data-v3-start]').waitFor();await manualPage.screenshot({path:'artifacts/v3-browser/manual-v116-paid.png',fullPage:true});
 // Verify the paid manual single-order path too, using the same auth-dispatch
 // guard and ZIP endpoint, not a direct call to the ZIP builder.
 const manualZipUrl=new URL(origin+'/api/admin/v2/orders/'+manualOrder.order_code+'/download-folder');
 const manualZipRequest=new Request(manualZipUrl);
 const manualZipEnv={...manualEnv,FILES:{get:async()=>null}};
 const manualZipResponse=await guardV3LegacyAdmin(manualZipRequest,manualDb,manualZipUrl)||await handleAdminOrderZipV2Api(manualZipRequest,manualZipEnv,manualZipUrl);
 assert.equal(manualZipResponse.status,200);const manualZipBytes=Buffer.from(await manualZipResponse.arrayBuffer());assert.equal(manualZipBytes.readUInt32LE(0),0x04034b50);assert.match(manualZipBytes.toString('utf8'),/dados_do_convite\.txt/);
 await manualContext.close();
 assert.deepEqual(errors,[]);assert.equal(blocked,0);
 assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM v2_orders').get().n,0);
 assert.equal(db.sqlite.prepare('SELECT COUNT(*) AS n FROM v3_store_journeys').get().n,0);
 console.log('Chromium: invite, Atelie, retro, three services, checkout terms, locked/unlocked customer shell, persisted draft, admin detail; test-only mock provider.');
 }
}finally{await browser.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));db.sqlite.close();fixtureDb.sqlite.close();manualDb.sqlite.close();legacyDb.sqlite.close();}
