import {publicProductAllowed,isChildEvent} from './libri-public-assortment.js?v=1';
import {loadMuseClips,museGalleryClips} from './client-v3-shop-muse.js?v=6';
import {shopDemos,shopPublicDemos,shopVideoOnly} from './client-v3-shop-demos.js?v=13';
import {shopDeliveryHtml,bindShopDelivery} from './client-v3-shop-delivery.js?v=7';
import {trackStoreStage,setJourneyName,trackStoreModel} from './store-funnel.js';
import {mountStorePrivacy} from './store-privacy.js';
import {pendingV3CheckoutKey,mountV3PaymentRecovery} from './client-v3-payment-recovery.js?v=79';
import { mountV3Checkout } from './client-v3-checkout.js?v=116';
import {commercialEntryCode, commercialEventAllowed, storeEventAllowed} from './client-v3-commercial-entry.js?v=4';
import {shopHome,shopEvents,shopCatalogue,shopDetail,shopHeading,shopCartCover,shopBrowse,mountShopTestimonials,shopPortfolio,mountShopPortfolio,approvedCover,shopCinematicChoice} from './client-v3-shop.js?v=51';
import {SHOP_UPSELL_COPY,rankShopUpsells,firstShopUpsell,shopUpsellPrice} from './client-v3-shop-upsell.js?v=1';
import {INVITATION_INCLUDES} from './client-v3-shop-includes.js?v=2';
import {sceneRecommendation,storefrontStage} from './client-v3-shop-compare.js?v=2';
// Loja integrada: catálogo, cotações e checkout validados no servidor.
const root = document.getElementById('v3-app');
const modalRoot = document.getElementById('v3-modal');
const basket=document.getElementById('v3-live-basket');
const basketBody=document.getElementById('v3-basket-body');
const basketTotal=document.getElementById('v3-basket-total');
if(basket)basket.open=false;
const simulationMode=new URLSearchParams(location.search).get('simular')==='1';
const storefrontPreview=simulationMode&&new URLSearchParams(location.search).get('vitrine')==='rascunho';
const STORE_KEY = 'libriV3Draft';
const entryParams=new URLSearchParams(location.search);
const legacyCommercial=entryParams.get('fluxo')==='guiado'&&!entryParams.has('catalogo')&&!entryParams.has('lojaEtapa')&&!entryParams.has('sacola');
let shopAudioIntent=false;
let shopView='',shopFamily='',shopCode='',shopEntry='',shopError='',shopGalleryCache=new Map(),shopRenderRevision=0,shopBrowseFilter='',storefrontSettings={},shopReturnView='catalog';
if(simulationMode){document.body.dataset.simulation='true';document.querySelector('.v3-header-shell')?.insertAdjacentHTML('afterend','<aside class="v3-simulation-banner" role="status"><strong>MODO DE TESTE</strong> · Nenhum pedido, prêmio ou pagamento real. <a href="/loja">Sair do teste</a></aside>');}
// Personalização de conversa apenas em memória. Nunca incluir nome no rascunho,
// nos eventos de análise ou nas solicitações de catálogo/agenda.
let conversationName='',welcomeAnswered=false;
try{welcomeAnswered=!simulationMode&&sessionStorage.getItem('libriV3WelcomeSeen')==='1';}catch{}
function personalTitle(text){const name=conversationName&&conversationName===conversationName.toLocaleUpperCase('pt-BR')?conversationName.toLocaleLowerCase('pt-BR').replace(/(^|\s)\p{L}/gu,x=>x.toLocaleUpperCase('pt-BR')):conversationName;return name?clean(name)+', '+text:text.charAt(0).toUpperCase()+text.slice(1);}
function finishWelcome(name=''){conversationName=String(name).replace(/[\u0000-\u001f\u007f]/g,' ').trim().replace(/\s+/g,' ').slice(0,60);welcomeAnswered=true;if(!simulationMode)setJourneyName(conversationName);try{if(!simulationMode)sessionStorage.setItem('libriV3WelcomeSeen','1');}catch{}render();}
function shouldAskName(){return !welcomeAnswered&&state.step==='event'&&!state.eventType&&!state.cartItems.length;}
let showcaseFamily='';
let showcaseCatalogFamily='';
let showcasePackage='';
let directCatalogSelection=false;
const EVENTS = [
 ['birthday','Aniversário','Infantil ou adulto'],['15_years','15 anos','Uma celebração especial'],['wedding','Casamento','A história do casal'],['celebration','Chá ou celebração','Bebê, revelação, chá de panela e outros'],['other','Outra celebração','Formatura, bodas e mais']
];
const SHOP_EVENTS=[['birthday','Aniversário infantil','birthday','Aniversário infantil'],['birthday_adult','Aniversário adulto','birthday','Aniversário adulto'],['15_years','15 anos','15_years',''],['wedding','Casamento','wedding',''],['celebration','Chá ou celebração','celebration',''],['baptism','Batizado','other','Batizado'],['graduation','Formatura','other','Formatura'],['corporate','Corporativo','other','Corporativo'],['other','Outra celebração','other','']];
const shopEventDef=key=>SHOP_EVENTS.find(x=>x[0]===key);
const shopEventBase=key=>shopEventDef(key)?.[2]||key;
const shopEventAllowed=(code,key)=>code==='cinematic'?['cinematic_video','cinematic_interactive'].some(c=>getProduct(c)?.variants.length&&storeEventAllowed(c,key)):storeEventAllowed(code,key);
const normalizedEventSubtype=(type,subtype)=>type==='birthday'&&!String(subtype||'').trim()?'Aniversário infantil':String(subtype||'').trim();
const sameCelebration=(type,subtype,otherType,otherSubtype)=>type===otherType&&normalizedEventSubtype(type,subtype)===normalizedEventSubtype(otherType,otherSubtype);
const activeShopEvent=()=>SHOP_EVENTS.find(x=>x[2]===state.eventType&&x[3]&&x[3]===normalizedEventSubtype(state.eventType,state.eventSubtype))?.[0]||state.eventType;
const EVENT_SUBTYPES={birthday:[['Aniversário infantil','Aniversário infantil'],['Aniversário adulto','Aniversário adulto']],celebration:[['Chá de bebê','Chá de bebê'],['Chá revelação','Chá revelação'],['Chá de panela','Chá de panela'],['Chá de casa nova','Chá de casa nova'],['Outro chá','Outro chá']],other:[['Formatura','Formatura'],['Batizado','Batizado'],['Corporativo','Corporativo'],['Bodas','Bodas'],['Outra celebração','Outra celebração']]};
const PRODUCTS = {
  cinematic_video: {
    title: 'Cinematográfico em Vídeo',
    description: 'A criança ou homenageado pode virar personagem de uma história feita para a festa, com cenários e animações personalizados. Você envia o vídeo pelo WhatsApp.'
  },
  cinematic_interactive: {
    title: 'Cinematográfico Interativo (com botões)',
    description: 'É a história animada personalizada e, no final, uma tela com botões para os convidados verem o caminho, confirmarem presença ou consultarem presentes.'
  },
  interactive_essential: {
    title: 'Essencial',
    description: 'Você envia pelo WhatsApp. O convidado toca na mensagem, abre o convite no celular e encontra até 3 botões já incluídos para acessar informações da festa.'
  },
  interactive_gif: {
    title: 'Lembrete Animado',
    description: 'Uma experiência complementar para relembrar a festa, com abertura temática, cenário animado em loop e recursos interativos conforme a contratação.'
  },
  interactive_animated: {
    title: 'Envelope Animado',
    description: 'Uma pequena animação revela seu convite. Depois, os convidados encontram as informações e até 3 botões já incluídos.'
  },
  premium: {
    title: 'Premium',
    description: 'Abertura em envelope com monograma, composição personalizada e navegação contínua com acessos interativos para o casamento.'
  },
  book: {
    title: 'Convite em Livro',
    description: 'Um convite que abre como um livro. Os convidados passam pelas páginas para conhecer os detalhes.'
  },
  infinite: {
    title: 'Convite Infinito',
    description: 'As informações aparecem uma após a outra conforme o convidado desliza a tela para baixo.'
  }
};
const ADDON_GROUPS = [
  ['save_the_date', 'Save the Date', 'Uma arte extra para avisar a data da festa com antecedência.'],
  ['reminder', 'Lembrete da festa', 'Uma arte para enviar quando a comemoração estiver chegando.'],
  ['confirmation', 'Formulário de confirmação de presença personalizado', 'Os convidados respondem pelo convite e você acompanha tudo em um painel, sem lotar seu WhatsApp.'],
  ['filter', 'Filtro de fotos personalizado', 'Um efeito com o tema da festa para tirar fotos na câmera Libri.'],
  ['moments', 'Álbum de fotos', 'Seus convidados registram e compartilham os momentos da festa em um álbum digital. Inclui filtro personalizado na câmera Libri.']
];
const INTERACTIVE = new Set([
  'cinematic_interactive', 'interactive_essential', 'interactive_gif',
  'interactive_animated', 'book', 'infinite', 'premium'
]);
const SCENE_PRODUCTS = new Set(['cinematic_video', 'cinematic_interactive']);
const money = cents => new Intl.NumberFormat('pt-BR', {style:'currency',currency:'BRL'}).format(Number(cents || 0)/100);
const clean = value => String(value == null ? '' : value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
let catalog = null, quote = null, offer = null, cartQuote = null, cartError = '', ateliePackages = [], retrosPackages = [];
let pendingShopEvent=null;
let homeDeliverySelection={eventType:'',modelKey:''};
let cartEventDate='',cartRevision=0,cartOpenDetails=new Set(),checkoutContactDraft={};
const earlyContactKey='libriV3EarlyContact:'+(simulationMode?'test':'live');
function loadEarlyContact(){
 try{
  const saved=JSON.parse(sessionStorage.getItem(earlyContactKey)||'null');
  if(saved?.eventType===state.eventType&&saved?.eventSubtype===normalizedEventSubtype(state.eventType,state.eventSubtype)&&Date.now()-saved.time<1800000){
   checkoutContactDraft={...saved.fields};
   if(/^\d{4}-\d{2}-\d{2}$/.test(saved.fields?.eventDate||''))cartEventDate=saved.fields.eventDate;
  }
 }catch{}
}
function saveEarlyContact(){
 try{sessionStorage.setItem(earlyContactKey,JSON.stringify({time:Date.now(),eventType:state.eventType,eventSubtype:normalizedEventSubtype(state.eventType,state.eventSubtype),fields:{...checkoutContactDraft,eventDate:cartEventDate}}));}catch{}
}
function resetEarlyContact(){checkoutContactDraft={};try{sessionStorage.removeItem(earlyContactKey);}catch{}}
function shopEarlyContactHtml(){
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const v=k=>clean(checkoutContactDraft[k]||'');
 return '<section class="shop-early-contact"><h2>Dados da sua comemoração</h2><p>Precisamos dessas informações uma única vez. A previsão de entrega será escolhida depois dos adicionais.</p><form id="shop-early-contact-form"><div class="shop-early-contact-fields"><label>Seu nome<input name="name" autocomplete="name" maxlength="160" required value="'+v('name')+'"></label><label>WhatsApp<input name="whatsapp" type="tel" autocomplete="tel" inputmode="tel" maxlength="30" required value="'+v('whatsapp')+'"></label><label>Instagram (opcional)<input name="instagram" maxlength="30" value="'+v('instagram')+'"></label><label>Nome da criança ou homenageado<input name="honoreeName" maxlength="160" required value="'+v('honoreeName')+'"></label><label>Data da festa<input name="eventDate" type="date" min="'+today+'" required value="'+clean(cartEventDate)+'"></label></div><p id="shop-early-contact-error" role="alert" hidden></p><div class="shop-early-contact-actions"><button type="button" class="v3-btn v3-btn-secondary" data-action="shop-early-back">Voltar à sacola</button><button type="submit" class="shop-primary">Continuar para os adicionais</button></div></form></section>';
}
function saveEarlyContactFromForm(form){
 if(!form)return false;
 const values=Object.fromEntries(new FormData(form).entries());
 checkoutContactDraft={...checkoutContactDraft,...values};
 cartEventDate=values.eventDate||'';
 saveEarlyContact();save();
 const phone=String(values.whatsapp||'').replace(/\D/g,'');
 const instagram=String(values.instagram||'').trim();
 const valid=(!instagram||/^@?[A-Za-z0-9._]{1,30}$/.test(instagram))&&values.name?.trim()&&phone.match(/^(?:[1-9]\d{9,10}|55[1-9]\d{9,10})$/)&&values.honoreeName?.trim()&&/^\d{4}-\d{2}-\d{2}$/.test(values.eventDate||'')&&Date.parse(values.eventDate+'T12:00:00-03:00')>=Date.now()-86400000;
 return Boolean(valid);
}
let state;
try {
  state = simulationMode?null:JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
} catch {
  state = null;
}
if (!state || typeof state !== 'object') state = {};
state = {
  eventType: '', creation: '', intent: '', productCode: '', variantCode: '',
  addonCodes: [], ateliePackage: '', step: 'event', offerFinished: false, dismissed: [], cartItems: [], entryProductCode: '', entryViewExamples: false, entrySceneCount: 0,
  ...state
};
if(typeof state.cartEventDate==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(state.cartEventDate))cartEventDate=state.cartEventDate;
if (!Array.isArray(state.addonCodes)) state.addonCodes = [];
if (!Array.isArray(state.dismissed)) state.dismissed = [];
shopBrowseFilter=SHOP_EVENTS.some(x=>x[0]===state.shopBrowseFilter)?state.shopBrowseFilter:'';
// Store selection identifiers only: no personal data, prices or payment authority.
state.cartItems = Array.isArray(state.cartItems) ? state.cartItems.filter(x=>x&&typeof x.productCode==='string'&&typeof x.variantCode==='string'&&Array.isArray(x.addonCodes)).slice(0,3) : [];
// A sacola é a autoridade sobre a celebração; filtros e histórico são navegação, não contratação.
function restoreCartCelebration(){if(!state.cartItems.length)return;const c=state.cartCelebration;if(c&&EVENTS.some(x=>x[0]===c.eventType)){state.eventType=c.eventType;state.eventSubtype=normalizedEventSubtype(c.eventType,c.eventSubtype);}else if(EVENTS.some(x=>x[0]===state.eventType)){state.eventSubtype=normalizedEventSubtype(state.eventType,state.eventSubtype);state.cartCelebration={eventType:state.eventType,eventSubtype:state.eventSubtype};}}
restoreCartCelebration();
loadEarlyContact();
const cartFamily = code => code.startsWith('atelie_')?'identity':/^retrospectiva(?:_|$)/.test(code)?'retrospective':'invitation';
function putCart(item,{replacementConfirmed=false}={}) {
  if(!state.cartItems.length){state.shopUpsellReviewed=false;state.sceneUpsellReviewed=false;state.cartCelebration={eventType:state.eventType,eventSubtype:normalizedEventSubtype(state.eventType,state.eventSubtype)};}
  else restoreCartCelebration();
  const old=state.cartItems.find(x=>cartFamily(x.productCode)===cartFamily(item.productCode));
  if(old){
    if(old.productCode!==item.productCode||old.variantCode!==item.variantCode){if(!replacementConfirmed&&!window.confirm('Substituir o serviço anterior por este? Confira novamente os itens e adicionais do novo pacote.'))return false;}
    else if(old.extras?.length&&!item.extras)item={...item,extras:old.extras};
  }
  cartQuote=null;
  state.cartItems = state.cartItems.filter(x=>cartFamily(x.productCode)!==cartFamily(item.productCode)).concat(item);
  if(!simulationMode)trackStoreModel(item.productCode,'select');
  save();return true;
}
const getProduct = code => (catalog?.products || []).find(item => item.code === code);
const getAddon = code => (catalog?.addons || []).find(item => item.code === code);
const currentProduct = () => getProduct(state.productCode);
const currentVariant = () => currentProduct()?.variants.find(item => item.code === state.variantCode);
const groupCode = code => getAddon(code)?.group;
const hasGroup = group => state.addonCodes.some(code => groupCode(code) === group);
const labelForEvent = () => state.eventSubtype || EVENTS.find(x => x[0] === state.eventType)?.[1] || 'Seu evento';
const selectedAddons = () => state.addonCodes.map(getAddon).filter(Boolean);
function save() {
  if(simulationMode)return;
  try { if(!state.cartItems.length)delete state.cartCelebration;else restoreCartCelebration();state.cartEventDate=cartEventDate;localStorage.setItem(STORE_KEY, JSON.stringify(state)); }
  catch { /* O navegador pode bloquear o armazenamento. A sessão continua ativa. */ }
}
function loading(title,detail='Só um instante, por favor.'){
  root.setAttribute('aria-busy','true');
  root.innerHTML='<section class="v3-panel v3-panel--status v3-simple-loading" role="status" aria-label="'+clean(title||'Carregando')+'"><span class="v3-simple-spinner" aria-hidden="true"></span></section>';
}
function message(text) {
  hideBasket();root.innerHTML = '<section class="v3-panel v3-panel--status v3-panel--error" role="alert"><div class="v3-status-content"><img class="v3-status-emblem" src="/images/libri-emblem.png" alt="" width="56" height="56"><span class="v3-status-brand">LIBRI CONVITES</span><h1 class="v3-status-title">Não conseguimos continuar</h1><p class="v3-status-note">' + clean(text) + '</p><button type="button" class="v3-btn v3-btn-primary" data-action="retry">Tentar novamente</button></div></section>';
  root.setAttribute('aria-busy', 'false');
}
async function request(path, body) {
  if(simulationMode){const endpoint=new URL(path,location.origin).pathname;const allowed=body?['/api/v2/quote','/api/v3/cart/quote','/api/v3/cart/terms','/api/v3/cart/delivery-options']:['/api/v2/catalog','/api/v2/atelie/catalog','/api/v3/retrospectivas/catalog','/api/v3/extras/catalog','/api/v2/gallery',...(storefrontPreview?['/api/admin/v2/store-config/storefront']:[])];if(!allowed.includes(endpoint))throw Error('Operação real bloqueada no modo de teste.');}
  const response = await fetch(path, body ? {
    method: 'POST', credentials: 'same-origin',
    headers: {'content-type':'application/json'}, body: JSON.stringify(body)
  } : {credentials:'same-origin'});
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || data.message || 'Não foi possível carregar os dados agora.');
  return data;
}
function selection(overrides = {}) {
  return {
    productCode: state.productCode,
    variantCode: state.variantCode,
    addonCodes: [...state.addonCodes],
    comboCode: '',
    couponCode: '',
    paymentMethod: 'pix',
    ...overrides
  };
}
function comboEligible(combo, addonCodes, productCode) {
  const groups = new Set(addonCodes.map(groupCode).filter(Boolean));
  return (combo.items || []).filter(item => item.required !== false).every(item =>
    (item.itemType === 'addon_group' && groups.has(item.itemCode)) ||
    (item.itemType === 'addon' && addonCodes.includes(item.itemCode)) ||
    (item.itemType === 'main_product' && productCode === item.itemCode));
}
function comboDiscount(combo, cents) {
  if (!combo || Number(combo.discountValue || 0) <= 0) return 0;
  const raw = combo.discountType === 'percent'
    ? Math.round(cents * Number(combo.discountValue) / 100)
    : Number(combo.discountValue);
  return Math.min(cents, Math.max(0, raw));
}
function bestCombo(productCode, addonCodes, baseCents) {
  return (catalog?.combos || [])
    .filter(c => comboEligible(c, addonCodes, productCode))
    .map(c => ({code:c.code, discount:comboDiscount(c, baseCents)}))
    .sort((a,b) => b.discount - a.discount)[0] || null;
}
async function priceFor(productCode, variantCode, addonCodes) {
  const product = getProduct(productCode), variant = product?.variants.find(x => x.code === variantCode);
  if (!variant) throw new Error('A configuração escolhida não está disponível.');
  const baseCents = Number(variant.priceCents) + addonCodes.reduce((sum, code) => sum + Number(getAddon(code)?.priceCents || 0), 0);
  const combo = bestCombo(productCode, addonCodes, baseCents);
  const data = await request('/api/v2/quote', {
    eventType: state.eventType,eventSubtype:state.eventSubtype,
    selection: {
      productCode, variantCode, addonCodes,
      comboCode: combo?.discount > 0 ? combo.code : '',
      couponCode:'', paymentMethod:'pix'
    }
  });
  return data.quote;
}
let liveQuoteKey='';
const quoteKey=()=>JSON.stringify([state.eventType,state.eventSubtype,state.productCode,state.variantCode,[...state.addonCodes].sort()]);
async function refreshQuote() {
  if (!state.productCode || !state.variantCode) {quote = null;return;}
  const key=quoteKey();
  const result=await priceFor(state.productCode, state.variantCode, state.addonCodes);
  if(key===quoteKey()){quote=result;liveQuoteKey=key;}

}
const stepNames=['Evento','Serviço','Escolhas','Personalização','Carrinho'];
function stepBar(index) {
  return '<div class="v3-progress" aria-label="Etapa '+(index+1)+' de 5"><div class="v3-progress-label"><span>'+stepNames[index]+'</span></div><div class="v3-steps" aria-hidden="true">'+Array.from({length:5},(_,i)=>'<span class="'+(i<=index?'is-active':'')+'"></span>').join('')+'</div></div>';
}
let basketRequestKey='',basketRequestQuote=null,basketRequestSeq=0;
function hideBasket(){if(basket)basket.hidden=true;basketRequestKey='';basketRequestQuote=null;basketRequestSeq++;}
function renderBasket(){
 if(!basket||!basketBody||!basketTotal)return;
 if(state.step==='cart'||state.step==='atelie-checkout'||(['extras','review'].includes(state.step)&&!state.cartItems.some(x=>cartFamily(x.productCode)!=='invitation'))){hideBasket();return;}
 const staged=state.creation==='invitation'&&state.productCode&&['intent','format','scenes','extras','review'].includes(state.step);
 const live=staged&&state.variantCode&&quote&&liveQuoteKey===quoteKey()?quote:null;
 const item=state.creation==='identity'&&['atelie','atelie-detail'].includes(state.step)?ateliePackages.find(p=>p.code===state.ateliePackage):null;
 if(!state.cartItems.length&&!live&&!item?.purchaseAvailable){hideBasket();return;}
 basket.hidden=false;
 const rows=state.cartItems.map(x=>'<li><span>'+clean(getProduct(x.productCode)?.name||ateliePackages.find(p=>'atelie_'+p.code===x.productCode)?.name||retrosPackages.find(p=>p.productCode===x.productCode)?.name||'Serviço selecionado')+'</span></li>').join('');
 basketBody.innerHTML='<p class="v3-basket-event">'+clean(labelForEvent())+'</p>'+
 (rows?'<ul class="v3-basket-list">'+rows+'</ul>':'')+
 (staged?'<div class="v3-basket-draft"><small>Convite em configuração</small><strong>'+clean(PRODUCTS[state.productCode]?.title||currentProduct()?.name||'Convite')+'</strong>'+(currentVariant()?.sceneCount?'<span>'+Number(currentVariant().sceneCount)+' cenas</span>':'')+selectedAddons().map(x=>'<span>'+clean(x.name)+'</span>').join('')+(live?'<b>'+money(live.totalCents)+'</b><small>Total do convite no Pix</small>':'<small>Escolha a configuração para consultar o total.</small>')+'</div>':'')+
 (item?'<div class="v3-basket-draft"><small>Pacote em seleção</small><strong>'+clean(item.name)+'</strong>'+(item.purchaseAvailable?'<b>'+money(item.priceCents)+'</b>':'')+'</div>':'')+
 (!rows&&!staged&&!item?'<p class="v3-mini">Suas escolhas aparecem aqui, conforme você monta a comemoração.</p>':'')+
 (rows?'<button type="button" class="v3-btn v3-btn-secondary" id="v3-basket-open">Ver carrinho ('+state.cartItems.length+')</button>':'');
 basketTotal.textContent='A escolher';
 const pending=live?{productCode:state.productCode,variantCode:state.variantCode,addonCodes:[...state.addonCodes],comboCode:live.combo?.code||''}:item?.purchaseAvailable?{productCode:'atelie_'+item.code,variantCode:item.variantCode,addonCodes:[]}:null;
 const old=pending?state.cartItems.find(x=>cartFamily(x.productCode)===cartFamily(pending.productCode)):null;
 if(old&&old.productCode===pending.productCode&&old.variantCode===pending.variantCode&&old.extras?.length)pending.extras=old.extras;
 const combined=pending?state.cartItems.filter(x=>cartFamily(x.productCode)!==cartFamily(pending.productCode)).concat(pending):[...state.cartItems];
 const key=JSON.stringify([state.eventType,combined]);
 const applyTotal=q=>{if(basket.hidden||key!==basketRequestKey)return;basketTotal.textContent=money(q.totalCents);const el=basketBody.querySelector('#v3-basket-verified');if(el)el.textContent=(pending?'Total estimado com a seleção atual':'Total do carrinho')+' no Pix'+(q.combinedDiscountPercent?' · desconto combinado de '+q.combinedDiscountPercent+'%':'');};
 if(combined.length){basketBody.insertAdjacentHTML('beforeend','<p class="v3-basket-verified" id="v3-basket-verified">Conferindo total no catálogo…</p>');basketTotal.textContent='Conferindo…';if(key===basketRequestKey&&basketRequestQuote)applyTotal(basketRequestQuote);else{basketRequestKey=key;basketRequestQuote=null;const seq=++basketRequestSeq;request('/api/v3/cart/quote',{eventType:state.eventType,eventSubtype:state.eventSubtype,paymentMethod:'pix',items:combined}).then(data=>{if(seq!==basketRequestSeq||key!==basketRequestKey)return;basketRequestQuote=data.quote;applyTotal(data.quote);}).catch(()=>{if(seq!==basketRequestSeq||key!==basketRequestKey)return;basketTotal.textContent='A conferir';const el=basketBody.querySelector('#v3-basket-verified');if(el)el.textContent='Confira a combinação no carrinho.';});}}
 else{basketRequestKey='';basketRequestQuote=null;basketRequestSeq++;}
 basketBody.querySelector('#v3-basket-open')?.addEventListener('click',()=>{if(!guidedBusy&&!storeActionBusy)openCart().catch(e=>message(e.message));});
}
function studioArtwork(){const kind=state.creation==='identity'?'identity':state.creation==='retrospective'?'retrospective':'invitation';return '<div class="studio-art studio-art--'+kind+'" aria-hidden="true"><div class="studio-orbit"></div><div class="studio-paper studio-paper-back"></div><div class="studio-paper studio-paper-front"><img src="/images/libri-emblem.png" alt="" width="48" height="48"><span class="studio-paper-line"></span><span class="studio-paper-line studio-paper-line-short"></span></div><div class="studio-paper studio-paper-glass"></div></div>';}
function panel(title, subtitle, content, buttons, index=0) {
  const fixed=['event','event-subtype','creation','intent','format','scenes','atelie','unready','atelie-detail','extras','review'].includes(state.step);
  const stageLabel={event:'Sua celebração','event-subtype':'Sua celebração',creation:'Escolha seu serviço',intent:'Seu convite',format:'Formato do convite',scenes:'Duração da história',atelie:'Identidade Visual','atelie-detail':'Detalhes do pacote',unready:'Retrospectivas',extras:'Personalize seu pedido',review:'Confira suas escolhas',cart:'Carrinho'}[state.step]||'';
  root.innerHTML = '<section class="v3-panel v3-stage-'+clean(state.step)+(fixed?' v3-panel--guided':'')+'">' +
    (fixed||state.step==='cart'?'':'<div class="v3-stage-progress">'+stepBar(index)+'</div>') +
    (fixed?'<div class="v3-stage-heading">':'')+
    (stageLabel?'<span class="v97-stage-label">'+clean(stageLabel)+'</span>':'')+'<h1 class="v3-title">' + title + '</h1>'+(subtitle?'<p class="v3-text">'+subtitle+'</p>':'') +
    (fixed?studioArtwork()+'</div><div class="v3-stage-body">':'')+
    content + (fixed?'</div>':'') + (buttons || '') +
    (fixed||state.step==='cart'?'<div class="v3-stage-progress">'+stepBar(index)+'</div>':'') + '</section>';
  root.setAttribute('aria-busy','false');renderBasket();
  if(root.dataset.studioStep!==state.step){root.dataset.studioStep=state.step;const stage=root.querySelector('.v3-panel');if(stage&&!matchMedia('(prefers-reduced-motion: reduce)').matches){stage.animate([{opacity:.78,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:230,easing:'cubic-bezier(.2,.8,.2,1)'});}}
}
function actions(back, nextText, nextAction = 'next') {
  return '<div class="v3-action-row">' +
    (back ? '<button class="v3-btn v3-btn-text" type="button" data-action="back">Voltar</button>' : '<span></span>') +
    (nextAction?'<button class="v3-btn v3-btn-primary" type="button" data-action="' + nextAction + '">' + clean(nextText) + '</button>':'')+'</div>';
}
// Deliberate editorial line breaks; keep the accessible full title as text.
function cardTitleHtml(value,title,action){
  const lines=action==='intent'?{story:['Convite','cinematográfico'],simple:['Convite','interativo simples']}[value]:
    action==='creation'?{invitation:['Convite','digital'],identity:['Identidade','visual']}[value]:
    action==='product'?{cinematic_video:['Cinematográfico','em vídeo'],cinematic_interactive:['Cinematográfico','interativo (com botões)'],interactive_essential:['Essencial','com botões'],interactive_gif:['Lembrete Animado','complemento da festa'],interactive_animated:['Envelope Animado','com botões']}[value]:null;
  if(!lines||lines.join(' ').toLocaleLowerCase('pt-BR')!==String(title).toLocaleLowerCase('pt-BR'))return clean(title);
  return lines.map(line=>'<span class="v106-title-line">'+clean(line)+'</span>').join(' ');
}
function choice(value, title, subtitle, current, action, price) {
  return '<button type="button" class="v3-choice ' + (current === value ? 'is-selected' : '') +
    '" data-action="' + action + '" data-value="' + clean(value) + '" aria-pressed="' + (current===value) + '">' +
    (action==='creation'?'<span class="v97-card-overline">'+({invitation:'PARA CONVIDAR',identity:'PARA PERSONALIZAR',retrospective:'PARA EMOCIONAR'}[value]||'')+'</span>':'')+'<span class="v3-choice-copy"><strong>'+cardTitleHtml(value,title,action)+'</strong>'+(subtitle?'<small>'+clean(subtitle)+'</small>':'')+(price!=null?'<span class="v3-price"><small>'+(action==='guided-addon'?'+ ':action==='product'&&SCENE_PRODUCTS.has(value)?'A partir de ':'Total ')+'</small>'+money(price)+'</span>':'')+'</span></button>';
}
function intro() {
  hideBasket();root.innerHTML = '<section class="v3-intro-screen">' +
    '<div class="v3-intro-inner"><span>UM ATELIÊ DE CELEBRAÇÕES</span><img src="/images/libri-wordmark.png" alt="Libri Convites" width="440" height="128"><i aria-hidden="true"></i><h1>Cada celebração tem sua própria história.</h1><span>FEITO COM ENCANTO. FEITO PARA VOCÊ.</span></div>' +
    '<button class="v3-btn v3-btn-text" type="button" data-action="skip-intro">Pular abertura</button></section>';
}
function showcaseCover(code,family,title){
 const kind=family==='invitation'?(SCENE_PRODUCTS.has(code)?'film':code==='book'?'book':code==='infinite'?'infinite':'invitation'):family==='identity'?'identity':'retrospective';
 const label={film:'CINEMA',book:'PÁGINAS',infinite:'HISTÓRIA',invitation:'CONVITE',identity:'ATELIÊ',retrospective:'MEMÓRIAS'}[kind];
 return '<div class="libri-editorial-cover libri-cover-'+kind+'" aria-hidden="true"><i class="libri-cover-orbit"></i><i class="libri-cover-paper"></i><div class="libri-cover-art"><small>LIBRI · '+label+'</small><span>'+clean(title)+'</span><i></i></div><i class="libri-cover-detail"></i></div>';
}
function showcaseProductCards(){
 const family=showcaseCatalogFamily;
 if(family==='invitation')return shopFormatOrder.filter(code=>getProduct(code)?.variants.length).map(code=>{
 const product=getProduct(code),prices=product.variants.map(v=>v.priceCents);
 return '<article class="libri-product-card"><div class="libri-product-cover" data-public-model="'+clean(code)+'">'+showcaseCover(code,'invitation',PRODUCTS[code].title)+'<span class="libri-demo-label">Ilustração do formato</span></div><div class="libri-product-info"><h3>'+clean(PRODUCTS[code].title)+'</h3><p>'+clean(PRODUCTS[code].description)+'</p><strong>'+clean(startingPrice(prices))+'</strong><small>Entrega conforme agenda</small><button type="button" class="v3-btn v3-btn-primary" data-action="showcase-model" data-value="'+clean(code)+'">Personalizar este convite</button></div></article>';
 }).join('');
 if(family==='identity')return ateliePackages.map(p=>'<article class="libri-product-card"><div class="libri-product-cover libri-package-cover" data-public-model="atelie_'+clean(p.code)+'">'+showcaseCover(p.code,'identity',p.name)+'<span class="libri-demo-label">Ilustração do pacote</span></div><div class="libri-product-info"><h3>'+clean(p.name)+'</h3><p>'+clean(p.shortDescription)+'</p><strong>'+(p.purchaseAvailable?money(p.priceCents):'Consultar disponibilidade')+'</strong><small>Prazo mínimo de 15 dias</small><button type="button" class="v3-btn v3-btn-primary" data-action="showcase-package" data-family="identity" data-value="'+clean(p.code)+'">Conhecer este pacote</button></div></article>').join('');
 return retrosPackages.map(p=>'<article class="libri-product-card"><div class="libri-product-cover libri-package-cover" data-public-model="'+clean(p.productCode)+'">'+showcaseCover(p.code,'retrospective',p.name)+'<span class="libri-demo-label">Ilustração do pacote</span></div><div class="libri-product-info"><h3>'+clean(p.name)+'</h3><p>Até '+Number(p.maxPhotos)+' fotos e '+Number(p.maxVideos)+' vídeos.</p><strong>'+(p.previewAvailable?money(p.previewPriceCents):'Consultar disponibilidade')+'</strong><small>Prazo mínimo de 15 dias</small><button type="button" class="v3-btn v3-btn-primary" data-action="showcase-package" data-family="retrospective" data-value="'+clean(p.code)+'">Conhecer este pacote</button></div></article>').join('');
}
function renderWelcome(){
  hideBasket();
  if(state.entryProductCode){root.innerHTML='<section class="libri-showcase"><h1 class="v3-title">'+clean(PRODUCTS[state.entryProductCode]?.title||'Seu convite')+'</h1><p>Escolha o tipo de evento para conhecer o modelo e os valores.</p><button class="v3-btn v3-btn-primary" data-action="welcome-skip">Continuar para o evento</button></section>';root.setAttribute('aria-busy','false');return;}
  const categories=[
   ['invitation','Convites Digitais','Convide de um jeito inesquecível.','Explorar modelos','Convites'],
   ['identity','Identidade Visual','Uma identidade única para cada detalhe.','Conhecer pacotes','Identidade'],
   ['retrospective','Retrospectivas','Transforme lembranças em um filme especial.','Ver pacotes','Retrospectivas']
  ];
  const cards=categories.map(([family,title,description,cta,label])=>'<article class="libri-showcase-card"><div class="libri-showcase-media libri-showcase-media--'+family+'" data-showcase-media="'+family+'"><span class="libri-showcase-illustration" aria-hidden="true">'+(family==='invitation'?'✉':family==='identity'?'✳':'▷')+'</span><span class="libri-showcase-media-caption">Conheça nossos formatos</span></div><div class="libri-showcase-copy"><h2>'+title+'</h2><p>'+description+'</p><strong>'+clean(servicePrice(family)||'Consulte as opções')+'</strong><button class="v3-btn v3-btn-primary" type="button" data-action="showcase-browse" data-value="'+family+'">'+cta+' <span aria-hidden="true">›</span></button></div></article>').join('');
  if(showcaseCatalogFamily){root.innerHTML='<section class="libri-showcase libri-showcase-catalog"><button class="v3-btn v3-btn-text" data-action="showcase-catalog-back">‹ Todos os serviços</button><header class="libri-showcase-hero"><span>COLEÇÃO LIBRI</span><h1 class="v3-title">'+({invitation:'Convites Digitais',identity:'Identidade Visual',retrospective:'Retrospectivas'}[showcaseCatalogFamily])+'</h1><p>Explore os modelos e valores antes de escolher os detalhes da sua celebração.</p></header><div class="libri-product-grid">'+showcaseProductCards()+'</div><button class="v3-btn v3-btn-secondary" data-action="showcase-help">Dúvidas? Como funciona</button></section>';root.setAttribute('aria-busy','false');loadShowcaseMedia();return;}
  root.innerHTML='<section class="libri-showcase"><header class="libri-showcase-hero"><span>LIBRI CONVITES · ESTÚDIO CRIATIVO</span><h1 class="v3-title">Sua celebração, do seu jeito.</h1><p>Convites, artes e memórias personalizados para tornar seu dia ainda mais especial.</p></header><div class="libri-showcase-grid">'+cards+'</div><section class="libri-showcase-how"><h2>Do sonho à entrega</h2><p>Escolha sua criação, confira o prazo e o valor, finalize o pagamento e envie os detalhes na área do seu pedido.</p><button class="v3-btn v3-btn-secondary" type="button" data-action="showcase-help">Como funciona</button></section><button type="button" class="v3-btn v3-btn-text" data-action="welcome-skip">Prefiro começar pelo tipo de evento</button><details class="libri-showcase-personal"><summary>Personalizar atendimento (opcional)</summary><form id="v3-welcome-form" class="v3-welcome-form"><label for="v3-welcome-name">Seu primeiro nome</label><input id="v3-welcome-name" class="v3-at-input" maxlength="60" type="text" autocomplete="given-name"><button type="submit" class="v3-btn v3-btn-secondary">Continuar</button></form></details></section>';
  root.setAttribute('aria-busy','false');
  root.querySelector('#v3-welcome-form').addEventListener('submit',event=>{event.preventDefault();finishWelcome(root.querySelector('#v3-welcome-name').value);});
  loadShowcaseMedia();
}
async function loadShowcaseMedia(){
 try{
  const result=await request('/api/v2/gallery');if(!root.querySelector('.libri-showcase'))return;
  const items=(result.items||[]).filter(x=>EVENTS.some(e=>e[0]===x.eventType));
  for(const node of root.querySelectorAll('[data-public-model]')){
   const item=items.find(x=>x.productCode===node.dataset.publicModel&&(galleryThumbnail(x)||x.mediaType==='video'&&/^\/api\/v2\/gallery\/\d+\/media$/.test(x.mediaPath||'')));if(!item)continue;
   const caption=document.createElement('span');caption.className='libri-demo-label';caption.textContent='Exemplo publicado · '+(item.themeLabel||EVENTS.find(e=>e[0]===item.eventType)?.[1]||'Libri');
   if(item.mediaType==='video'&&/^\/api\/v2\/gallery\/\d+\/media$/.test(item.mediaPath||'')){const video=document.createElement('video');video.controls=true;video.playsInline=true;video.preload='none';video.src=item.mediaPath;if(galleryThumbnail(item))video.poster=galleryThumbnail(item);node.replaceChildren(video,caption);}
   else{const img=document.createElement('img');img.alt='Exemplo publicado de '+(item.themeLabel||'criação Libri');img.decoding='async';img.onload=()=>{if(node.isConnected)node.replaceChildren(img,caption);};img.src=galleryThumbnail(item);}
  }
  for(const node of root.querySelectorAll('[data-showcase-media]')){
   const item=items.find(x=>cartFamily(x.productCode)===node.dataset.showcaseMedia&&galleryThumbnail(x));if(!item)continue;
   const img=document.createElement('img');img.alt='Exemplo publicado: '+(item.themeLabel||'criação Libri');img.loading='lazy';img.src=galleryThumbnail(item);
   img.onload=()=>{if(node.isConnected){const label=document.createElement('span');label.className='libri-showcase-media-caption';label.textContent=item.themeLabel||EVENTS.find(e=>e[0]===item.eventType)?.[1]||'Exemplo publicado';node.replaceChildren(img,label);}};
  }
 }catch{}
}
async function continueShowcaseFamily(){
 const family=showcaseFamily,pack=showcasePackage;showcaseFamily='';showcasePackage='';state.creation=family;
 if(family==='invitation'){state.intent='all';await go('format');}
 else if(family==='identity'&&ateliePackages.some(p=>p.code===pack)){state.ateliePackage=pack;await go('atelie-detail');}
 else if(family==='retrospective'&&retrosPackages.some(p=>p.code===pack)){await go('unready');showRetroDetails(pack);}
 else await go(family==='identity'?'atelie':'unready');
}
function renderEvent() {
  const entry=state.entryProductCode;
  const entries=entry?EVENTS.filter(item=>commercialEventAllowed(entry,item[0],item[0]==='birthday'?'Aniversário adulto':'')):EVENTS;
  panel(personalTitle('qual é o seu evento?'), entry?'Você escolheu '+PRODUCTS[entry].title+'. Informe a celebração para continuar.':'',
    '<div class="v3-grid">' + entries.map(item => choice(item[0],item[1],item[2],state.eventType,'event')).join('') + '</div>',
    entry?'<button type="button" class="v3-btn v3-btn-text" data-action="cancel-commercial-entry">Escolher outro formato</button>':'<button type="button" class="v3-btn v3-btn-text" data-action="showcase-home">Voltar à vitrine</button>',0);
}
async function continueCommercialEntry(){
  const code=state.entryProductCode,product=getProduct(code),viewExamples=state.entryViewExamples;
  state.entryViewExamples=false;
  if(!code||!product||!commercialEventAllowed(code,state.eventType,state.eventSubtype)){state.entryProductCode='';await go('creation');return;}
  state.entryProductCode='';
  state.creation='invitation';state.intent=SCENE_PRODUCTS.has(code)?'story':'simple';state.productCode=code;
  state.variantCode=product.pricingMode==='scene_count'?'':product.variants[0]?.code||'';
  state.addonCodes=[];state.addonQuestion=0;state.offerFinished=false;state.dismissed=[];
  quote=null;liveQuoteKey='';customScenes=false;
  if(viewExamples){await go('format');await showExamples(code);return;}
  await go(SCENE_PRODUCTS.has(code)?'scenes':'extras');
}
function renderEventSubtype(){
 const options=EVENT_SUBTYPES[state.eventType]||[];
 panel('Qual é a celebração?','','<div class="v3-choices-stack">'+options.map(x=>choice(x[0],x[1],'',state.eventSubtype,'event-subtype')).join('')+'</div>',actions(true,'',null),0);
}
function startingPrice(values){const prices=values.filter(v=>Number.isFinite(v)&&v>0);return prices.length?'A partir de '+money(Math.min(...prices)):'';}
function servicePrice(family){
 if(family==='invitation')return startingPrice((catalog?.products||[]).filter(p=>PRODUCTS[p.code]&&(!state.eventType||commercialEventAllowed(p.code,state.eventType,state.eventSubtype))).flatMap(p=>p.variants.map(v=>v.priceCents)));
 if(family==='identity')return startingPrice(ateliePackages.filter(p=>p.purchaseAvailable).map(p=>p.priceCents));
 return startingPrice(retrosPackages.filter(p=>p.previewAvailable).map(p=>p.previewPriceCents));
}
function renderCreation() {
  panel('O que gostaria de criar?',
    'Escolha um serviço. Você pode combinar mais de um.',
    '<div class="v3-choices-stack">' +
    choice('invitation','Convite digital','Vídeo ou interativo · '+(servicePrice('invitation')||'Consulte os formatos')+'. Prazo conforme agenda.',state.creation,'creation') +
    choice('identity','Identidade visual',
      'Artes personalizadas · '+(servicePrice('identity')||'Consulte os pacotes')+'. Mínimo de 15 dias.',state.creation,'creation') +
    choice('retrospective','Retrospectiva',
      'Vídeo com suas memórias · '+(servicePrice('retrospective')||'Consulte os pacotes')+'. Mínimo de 15 dias.',state.creation,'creation') +
    '</div>',
    actions(true,'',null),1);
}
function renderUnready() {
  const cards=retrosPackages.map(item=>{
    const price=item.previewAvailable?money(item.previewPriceCents):'Indisponível';
    const label=Number(item.maxPhotos)+' fotos';
    const facts='Até '+Number(item.maxVideos)+' vídeos'+(item.captionsIncluded?' · Legendas':'');
    return '<article class="v101-retro-row"><button type="button" class="v101-retro-select" data-action="retro-details" data-value="'+clean(item.code)+'" aria-label="'+clean(item.name+' · '+facts+' · '+price)+'"><span class="v101-retro-copy"><strong>'+clean(label)+'</strong><small>'+clean(facts)+'</small></span><span class="v101-retro-price">'+clean(price)+'</span></button>'+
      (item.previewAvailable?'<button type="button" class="v101-retro-add" data-action="retro-buy" data-value="'+clean(item.code)+'" aria-label="'+clean('Adicionar '+label+' ao carrinho')+'">Adicionar</button>':'')+'</article>';
  }).join('');
  panel('Escolha sua retrospectiva','Selecione a quantidade de fotos. Toque no pacote para ver todos os detalhes.',
    '<div class="v101-retro-list">'+(cards||'<p>Os pacotes ainda estão em configuração.</p>')+'</div><p class="v101-retro-note">Envio dos materiais pelo WhatsApp. Prazo mínimo de 15 dias após pagamento, briefing e materiais completos.</p>',
    actions(true,'',null),1);
}
function showRetroDetails(code){
  const item=retrosPackages.find(p=>p.code===code);if(!item)return;
  modalClose();
  modalRoot.innerHTML='<div class="v3-modal-card v101-retro-detail" role="dialog" aria-modal="true" tabindex="-1" aria-labelledby="v101-retro-title"><span class="v3-eyebrow">Retrospectiva</span><h2 id="v101-retro-title">'+clean(item.name)+'</h2><p>Até '+Number(item.maxPhotos)+' fotos e '+Number(item.maxVideos)+' vídeos. Limites dos vídeos enviados: até '+Number(item.maxVideoSeconds)+' segundos por arquivo e '+Number(item.maxTotalVideoSeconds)/60+' minutos de material bruto no total. A duração da retrospectiva final depende da edição.</p><ul class="v3-included">'+item.included.map(x=>'<li>'+clean(x)+'</li>').join('')+'</ul>'+
   (item.previewAvailable?'<div class="v101-retro-detail-price"><span>Valor do pacote</span><strong>'+money(item.previewPriceCents)+'</strong></div>':'<p>Pacote indisponível.</p>')+
   '<div class="v3-action-row"><button type="button" class="v3-btn v3-btn-text" data-action="close-modal">← Voltar</button>'+(item.previewAvailable?'<button type="button" class="v3-btn v3-btn-primary" data-action="retro-buy" data-value="'+clean(item.code)+'">Adicionar ao carrinho</button>':'')+'</div></div>';
  modalRoot.hidden=false;modalRoot.querySelector('[role="dialog"]')?.focus({preventScroll:true});
}
function eventAtelieCopy(value){
 const text=String(value||'');if(state.eventType==='birthday')return text;
 return text.replace(/criança ilustrada \((\d+) poses\) OU ilustração temática equivalente \(\d+ variações\)/gi,'ilustração temática ($1 variações)').replace(/\d+ poses da criança ilustrada/gi,m=>m.replace(/poses da criança ilustrada/i,'variações da ilustração temática')).replace(/identidade da criança/gi,'identidade da celebração');
}
function renderAtelie() {
  const cards = ateliePackages.map(item =>
    '<button type="button" class="v3-choice '+(item.code===state.ateliePackage?'is-selected':'')+
      '" data-action="atelie-package" data-value="'+clean(item.code)+'" aria-pressed="'+(item.code===state.ateliePackage)+'">'+
      '<span class="v3-choice-copy"><strong>'+clean(item.name)+'</strong><small>'+clean(eventAtelieCopy(item.shortDescription))+'</small>'+
      '<span class="v3-price">'+(item.purchaseAvailable?money(item.priceCents):'Consultar detalhes')+'</span></span></button>'
  ).join('');
  panel('Sua festa, com tudo combinando',
    'Artes digitais personalizadas para todos os detalhes da festa.',
    '<div class="v3-choices-stack">'+(cards||'<p>Pacotes em preparação. Nenhuma contratação está disponível.</p>')+'</div>'+
      '<p class="v3-mini">Artes digitais, sem impressão, montagem ou convite. Prazo mínimo de 15 dias após pagamento e briefing completo.</p>',
    actions(true,'',null),2);
}
function renderAtelieDetail() {
  const item = ateliePackages.find(p=>p.code===state.ateliePackage);
  if (!item) {state.step='atelie';renderAtelie();return;}
  const includes=item.scopeApproved&&item.includedItems.length
    ? '<ul class="v3-included">'+item.includedItems.map(x=>'<li>'+clean(eventAtelieCopy(x))+'</li>').join('')+'</ul>'
    : '<p class="v3-text">Os itens e quantidades exatos ainda aguardam aprovação do catálogo oficial. Não vamos prometer entregas antes disso.</p>';
  const exclusions=[...(item.excludedCommon||[]),...(item.excludedItems||[])];
  const excluded='<ul class="v3-mini">'+exclusions.map(x=>'<li>'+clean(x)+'</li>').join('')+'</ul>';
  panel('Pacote '+clean(item.name),clean(eventAtelieCopy(item.shortDescription)),
    '<h2 class="v3-title" style="font-size:20px">O que você recebe</h2>'+includes+
    '<details class="v3-terms-disclosure"><summary>O que não está incluído</summary>'+excluded+'</details>'+
    '<div class="v3-total">'+(item.purchaseAvailable?'<strong>Valor do pacote</strong><b>'+money(item.priceCents)+'</b>':'<strong>Compra ainda não liberada.</strong>')+'</div>'+ 
    '',
    '<div class="v3-action-row"><button class="v3-btn v3-btn-text" type="button" data-action="back">Comparar pacotes</button>'+
    '<button class="v3-btn '+(item.purchaseAvailable?'v3-btn-primary':'v3-btn-secondary')+'" type="button" '+(item.purchaseAvailable?'data-action="atelie-buy"':'disabled')+'>'+(item.purchaseAvailable?'Adicionar ao carrinho':'Contratação em preparação')+'</button></div>',3);
}
function renderIntent() {
  panel(personalTitle('como imagina seu convite?'),
    '',
    '<div class="v3-choices-stack">' +
      choice('story','Convite cinematográfico','Uma história animada criada para sua festa, com personagens e cenários personalizados.',state.intent,'intent') +
      (isChildEvent(state.eventType,state.eventSubtype)?'':choice('simple','Outros formatos','Uma arte personalizada com informações da festa.',state.intent,'intent')) +
    '</div>',actions(true,'',null),2);
}
function formatCodes() {
  if (state.intent === 'story') return ['cinematic_interactive','cinematic_video'];
  const codes = ['interactive_essential','interactive_gif','interactive_animated'].filter(code=>publicProductAllowed(code,state.eventType,state.eventSubtype));
  if (state.eventType === 'wedding') codes.push('premium','book','infinite');
  if (state.eventType === '15_years' || state.eventType === 'other') codes.push('infinite');
  return state.intent==='all'?['cinematic_video','cinematic_interactive',...codes]:codes;
}
// Illustrative demonstrations of how each format behaves, not portfolio artwork.
const formatShort={premium:'Envelope com monograma, composição contínua e acessos interativos personalizados.',cinematic_video:'História animada personalizada, enviada pelo WhatsApp.',cinematic_interactive:'História animada com acesso à localização, confirmação de presença e presentes.',interactive_essential:'Arte da festa com acesso à localização, confirmação de presença e presentes.',interactive_gif:'Uma experiência complementar que relembra a festa com abertura temática e cenário animado.',interactive_animated:'Uma abertura animada revela o convite com os atalhos da festa.',book:'Um convite em páginas que o convidado folheia pelo celular.',infinite:'Um convite em que o convidado desliza a tela para descobrir os detalhes da festa.'};
function formatVisual(code){
 const isFilm=SCENE_PRODUCTS.has(code),interactive=code!=='cinematic_video';
 return '<span aria-hidden="true" class="v3-format-demo v3-demo-'+clean(code)+'"><span class="v3-demo-phone"><span class="v3-demo-screen">'+(code==='book'?'<i class="v3-demo-page"></i>':isFilm?'<i class="v3-demo-film"></i><i class="v3-demo-play"></i><i class="v3-demo-progress"></i>':'<i class="v3-demo-art"></i><i class="v3-demo-title"></i><i class="v3-demo-lines"></i>')+(interactive?'<span class="v3-demo-buttons"><i></i><i></i><i></i></span>':'')+(code==='interactive_animated'?'<i class="v3-demo-cover"></i>':'')+'</span></span></span>';
}
const formatGalleryCache=new Map();
function galleryThumbnail(item){
 const path=item?.previewPath||((item?.mediaType==='image')?item.mediaPath:'');
 return /^\/api\/v2\/gallery\/\d+\/(preview|media)$/.test(path||'')?path:'';
}
async function loadFormatThumbnails(eventType){
 if(!eventType)return;
 let pending=formatGalleryCache.get(eventType);
 if(!pending){pending=request('/api/v2/gallery?strictEvent=1&eventType='+encodeURIComponent(eventType)).then(x=>(x.items||[]).filter(y=>y.eventType===eventType)).catch(()=>[]);formatGalleryCache.set(eventType,pending);}
 const items=await pending;if(state.step!=='format'||state.eventType!==eventType)return;
 for(const node of root.querySelectorAll('[data-format-thumb]')){
  const item=items.find(x=>x.productCode===node.dataset.formatThumb&&galleryThumbnail(x));if(!item)continue;
  const img=document.createElement('img');img.src=galleryThumbnail(item);img.alt='Exemplo publicado de '+labelForEvent();
  img.onload=()=>{if(node.isConnected){node.replaceChildren(img);node.classList.add('has-real-example');}};
 }
}
function renderFormats(){
 const codes=formatCodes().filter(code=>getProduct(code)&&publicProductAllowed(code,state.eventType,state.eventSubtype));
 const cards=codes.map(code=>{
  const product=getProduct(code),detail=PRODUCTS[code],price=product.variants[0]?.priceCents;
  const label=code==='cinematic_video'?'VÍDEO PARA ENVIAR':code==='cinematic_interactive'?'EXPERIÊNCIA INTERATIVA':code==='interactive_essential'?'ARTE PERSONALIZADA':code==='interactive_gif'?'ARTE EM MOVIMENTO':code==='interactive_animated'?'ABERTURA ANIMADA':'CONVITE INTERATIVO';
  return '<article class="v3-format-card" data-format="'+clean(code)+'"><span class="v97-card-overline">'+label+'</span><button type="button" class="v3-format-select" data-action="product" data-value="'+clean(code)+'" aria-pressed="'+(state.productCode===code)+'"><span class="v3-format-thumb" data-format-thumb="'+clean(code)+'">'+formatVisual(code)+'</span><span class="v3-choice-copy"><strong>'+cardTitleHtml(code,detail?.title||product.name,'product')+'</strong><small>'+clean(formatShort[code]||detail?.description||product.shortDescription)+'</small></span></button><div class="v107-format-footer">'+(price!=null?'<span class="v3-price"><small>'+(SCENE_PRODUCTS.has(code)?'A partir de':'Total')+'</small> '+money(price)+'</span>':'')+'<button type="button" class="v3-example-link" data-action="show-examples" data-value="'+clean(code)+'">Ver exemplo real</button></div></article>';
 }).join('');
 panel('Como seu convidado vai receber?', 'Toque no formato que prefere.', '<div class="v3-format-list" data-count="'+codes.length+'">'+cards+'</div>',actions(true,'',null),2);
 loadFormatThumbnails(state.eventType);
}
let customScenes=false;
function renderScenes() {
 const product=currentProduct();
 if(!product||product.pricingMode!=='scene_count'){state.step='extras';render();return;}
 const options=product.variants.filter(v=>Number.isInteger(Number(v.sceneCount))&&Number(v.sceneCount)>0).sort((a,b)=>a.sceneCount-b.sceneCount);
 const preset=(n,title,description)=>{const v=options.find(x=>Number(x.sceneCount)===n);return v?'<button type="button" class="v3-choice v3-duration-card" data-action="variant" data-value="'+clean(v.code)+'" data-scenes="'+n+'"><span class="v3-choice-copy"><strong>'+title+'</strong><small>'+n+' cenas · '+description+'</small><span class="v3-price">Total '+money(v.priceCents)+'</span></span></button>':'';};
 const extra=customScenes?'<div class="v3-custom-scenes"><label for="v3-scene-select">Quantidade de cenas</label><select class="v3-at-input" id="v3-scene-select"><option value="">Escolha a quantidade</option>'+options.map(v=>'<option value="'+clean(v.code)+'" '+(state.variantCode===v.code?'selected':'')+'>'+Number(v.sceneCount)+(Number(v.sceneCount)===1?' cena':' cenas')+' · Total '+money(v.priceCents)+'</option>').join('')+'</select><button type="button" class="v3-btn v3-btn-primary" data-action="custom-scenes-confirm">Escolher esta duração</button></div>':'';
 panel('Qual a duração do convite?','A abertura está incluída. Os valores são totais.',
 '<div class="v3-choices-stack">'+preset(3,'Curtinho','Uma história curta e direta')+preset(6,'Completo','Mais momentos, cenas e detalhes')+'<button type="button" class="v3-choice v3-duration-card" data-action="custom-scenes" aria-expanded="'+customScenes+'"><span class="v3-choice-copy"><strong>Personalizado</strong><small>Escolha quantas cenas seu convite terá.</small></span></button>'+extra+'</div>',actions(true,'',null),3);
}
function availableGroups() {
  return ADDON_GROUPS.filter(item => {
    if (item[0] === 'confirmation' && !INTERACTIVE.has(state.productCode)) return false;
    if (item[0] === 'filter' && hasGroup('moments')) return false;
    if (item[0] === 'filter' && !(catalog.addons || []).some(a => a.group === 'filter')) return false;
    return catalog.addons.some(a => a.group === item[0]);
  });
}
function priceBar() {
  return quote ? '<div class="v3-total"><div><strong>Total até agora</strong><div><small>Total no Pix</small></div></div><b>' + money(quote.totalCents) + '</b></div>' : '';
}
function renderExtras(){
 const groups=availableGroups();
 const short={save_the_date:'Avise a data com antecedência.',reminder:'Lembre seus convidados perto da festa.',confirmation:'Receba as confirmações dos convidados em um painel.',moments:'Fotos dos convidados reunidas em um álbum digital. Inclui filtro. Você poderá ampliar na área da cliente.',filter:'Um filtro de fotos com o tema da festa.'};
 const cardNames={confirmation:'Formulário de confirmação',filter:'Filtro personalizado',moments:'Álbum da Festa'};
 const cards=groups.map(g=>{
  const selected=selectedAddons().filter(a=>a.group===g[0]);
  const price=selected.reduce((n,a)=>n+Number(a.priceCents),0);
  const variants=catalog.addons.filter(a=>a.group===g[0]);const direct=variants.length===1;const text=direct?'+ '+money(variants[0].priceCents):selected.length?'+ '+money(price):'A partir de '+money(Math.min(...variants.map(a=>Number(a.priceCents))));const actionText=selected.length?(direct?'Retirar':'Alterar'):direct?'Adicionar':'Ver opções';
  return '<button type="button" class="v3-choice v3-optional-card '+(selected.length?'is-selected':'')+'" data-action="guided-options" data-value="'+clean(g[0])+'" aria-pressed="'+Boolean(selected.length)+'"><span class="v3-choice-copy"><strong>'+clean(cardNames[g[0]]||g[1])+'</strong><small>'+clean(short[g[0]]||g[2])+'</small>'+(selected.length&&!direct?'<small>'+clean(selected.map(a=>a.name).join(', '))+'</small>':'')+'</span><span class="v3-optional-action"><b>'+clean(text)+'</b><span class="v97-extra-cta">'+actionText+'</span></span></button>';
 }).join('');
 const free=INTERACTIVE.has(state.productCode)?'<p class="v3-free-confirmation"><strong>Confirmação pelo WhatsApp: grátis (R$ 0,00).</strong> O formulário com painel é opcional.</p>':'';
 panel('Personalize seu convite','Adicionais opcionais para a sua festa.',free+'<div class="v3-optional-list" data-count="'+groups.length+'">'+cards+'</div>',
 '<div class="v107-extras-footer">'+priceBar()+'<div class="v3-action-row"><button type="button" class="v3-btn v3-btn-text" data-action="guided-back">Voltar</button><button type="button" class="v3-btn v3-btn-primary" data-action="guided-finish">Adicionar ao carrinho</button></div></div>',3);
}
let guidedBusy=false,pendingAdd=false;
function addConfiguredInvite(){
 if(!currentVariant()||!quote||liveQuoteKey!==quoteKey()){pendingAdd=false;return message('Confira a configuração do convite.');}
 pendingAdd=false;
 if(putCart({productCode:state.productCode,variantCode:state.variantCode,addonCodes:[...state.addonCodes],comboCode:quote.combo?.code||''}))showCartAdded();
}
async function advanceGuided(group,code){
 if(guidedBusy)return;
 guidedBusy=true;
 try{
 const groups=availableGroups(),index=groups.findIndex(g=>g[0]===group);
 if(index<0)return;
 if(code){const a=getAddon(code);if(!a||a.group!==group)return;}
 const scrollPosition=root.querySelector('.v3-stage-body')?.scrollTop||0;const shopScroll=shopView?window.scrollY:0;
 const before=[...state.addonCodes],dismissed=[...state.dismissed];
 state.addonCodes=state.addonCodes.filter(c=>groupCode(c)!==group);
 if(code){if(group==='moments')state.addonCodes=state.addonCodes.filter(c=>groupCode(c)!=='filter');state.addonCodes.push(code);state.dismissed=state.dismissed.filter(x=>x!=='addon:'+group);}
 else if(!state.dismissed.includes('addon:'+group))state.dismissed.push('addon:'+group);
 try{await refreshQuote();}catch(e){state.addonCodes=before;state.dismissed=dismissed;throw e;}
 state.offerFinished=false;
 state.addonQuestion=0;render();const body=root.querySelector('.v3-stage-body');if(body)body.scrollTop=scrollPosition;if(shopView){window.scrollTo({top:shopScroll,behavior:'auto'});root.querySelector('[data-action="shop-addon"][data-value="'+group+'"]')?.focus({preventScroll:true});}root.querySelector('[data-action="guided-options"][data-value="'+group+'"]')?.focus({preventScroll:true});
 }finally{guidedBusy=false;}
}
function linesHtml() {
  let all = [
    ['Convite', (PRODUCTS[state.productCode]?.title || currentProduct()?.name || '') +
      (currentVariant()?.sceneCount ? ' · ' + currentVariant().sceneCount + ' cenas' : ''),quote?.productCents]
  ];
  all = all.concat(selectedAddons().map(a=>['Adicional',a.name,a.priceCents]));
  let html = '<div class="v3-lines">' + all.map(x=>'<div class="v3-line"><span>'+clean(x[1])+'</span><b>'+money(x[2])+'</b></div>').join('') + '</div>';
  if (Number(quote?.comboDiscountCents || 0)>0) html += '<div class="v3-line"><span>Desconto de combo aplicado</span><b>− '+money(quote.comboDiscountCents)+'</b></div>';
  return html;
}
function offerHtml() {
  if (!offer || state.offerFinished) return '';
  return '<div class="v3-modal-card v3-offer-card" role="dialog" aria-modal="true" aria-labelledby="v3-offer-title" tabindex="-1"><span class="v3-eyebrow">Uma sugestão para o seu convite</span>' +
    '<h2 id="v3-offer-title">' + clean(offer.title) + '</h2><p>' + clean(offer.description) + '</p>' +
    '<div class="v3-offer-price">' + (offer.delta === 0 ? 'Sem acréscimo' : offer.delta > 0 ? 'Por mais ' + money(offer.delta) : 'Economize ' + money(-offer.delta)) + '</div><p class="v3-mini">No total do pedido. A escolha é opcional.</p>' +
    '<div class="v3-action-row"><button class="v3-btn v3-btn-text" type="button" data-action="dismiss-offer">Agora não</button>' +
    '<button class="v3-btn v3-btn-primary" type="button" data-action="accept-offer">Quero adicionar</button></div></div>';
}
function renderReview() {
  panel('Seu convite', conversationName?clean(conversationName)+', confira se está tudo do jeitinho que você imaginou.':'Confira antes de adicionar ao carrinho.',
    linesHtml() + priceBar(),
    '<div class="v3-action-row"><button class="v3-btn v3-btn-text" type="button" data-action="back">Editar escolhas</button>' +
    '<button class="v3-btn v3-btn-primary" type="button" data-action="add-invitation">Adicionar ao carrinho</button></div>',4);
}
function openOfferModal(){
  const html=offerHtml();if(!html||!modalRoot.hidden)return;
  modalRoot.innerHTML=html;modalRoot.hidden=false;
  modalRoot.querySelector('[role="dialog"]')?.focus({preventScroll:true});
}
let cartExtrasCatalog=Object.create(null);
const EXTRA_INTENTS={
 Personagens:['Quer personalizar mais alguém ou ter outras poses?','Inclua apenas uma nova criação individual ou uma pose além do pacote. Personagens temáticos já previstos não contam como extras.'],
 Identidade:['Precisa de mais peças de identidade visual?','O pacote já contém os itens contratados; estas opções ampliam a quantidade.'],
 Aplicações:['Quer aplicar a identidade em mais peças de papelaria?','Você recebe a arte digital; a impressão não está incluída.'],
 Materiais:['Tem mais fotos, vídeos ou materiais para organizar?','Os materiais devem respeitar os limites contratados e ser enviados pelo WhatsApp.'],
 Edição:['Quer dar um toque especial à retrospectiva?','Mostramos apenas recursos ainda não incluídos no seu pacote.'],
 Ajustes:['Precisa contratar mais uma rodada de ajustes?','As revisões previstas no pacote permanecem incluídas.']
};
let extraFlow=null;
function cartExtrasHtml(item,i){
 const extras=(cartExtrasCatalog[item.productCode]||[]).filter(x=>x.code!=='invite_extra_honoree'||state.eventType==='birthday');if(!extras.length)return '';
 if(!legacyCommercial){const key='extras-'+item.productCode;return '<details class="shop-cart-addons shop-package-extras" data-cart-group="'+clean(key)+'" '+(!cartClosedDetails.has(key)?'open':'')+'><summary>Adicionais opcionais</summary>'+extras.map(x=>{const n=(item.extras||[]).find(a=>a.code===x.code)?.quantity||0;return '<div class="v3-extra-quantity"><div><strong>'+clean(x.name)+'</strong><small>'+money(x.priceCents)+' / un.</small></div><div class="v3-quantity-actions"><button type="button" class="v3-btn v3-btn-secondary" aria-label="Diminuir '+clean(x.name)+'" data-action="shop-extra-qty" data-value="'+i+'|'+clean(x.code)+'|-1" '+(!n?'disabled':'')+'>−</button><b>'+n+'</b><button type="button" class="v3-btn v3-btn-secondary" aria-label="Aumentar '+clean(x.name)+'" data-action="shop-extra-qty" data-value="'+i+'|'+clean(x.code)+'|1" '+(n>=x.maxQuantity?'disabled':'')+'>+</button></div></div>';}).join('')+'</details>';}

 const selected=(item.extras||[]).map(x=>{const extra=extras.find(e=>e.code===x.code);return extra?'<li>'+Number(x.quantity)+' × '+clean(extra.name)+'</li>':'';}).join('');
 return '<div class="v3-package-personalize v105-cart-personalize">'+
 (selected?'<ul class="v3-included">'+selected+'</ul>':'')+
 '<button type="button" class="v3-btn v3-btn-text" data-action="cart-extra-start" data-value="'+i+'">'+(selected?'Alterar personalização':'+ Personalizar pacote')+'</button></div>';
}
function renderExtraQuestion(){
 trackStoreStage('adicionais');
 const f=extraFlow;if(!f)return;
 const item=state.cartItems[f.index];if(!item||item.productCode!==f.productCode){modalClose();return;}
 const all=cartExtrasCatalog[item.productCode]||[],group=f.groups[f.step],choices=f.flat?all:all.filter(x=>x.category===group);
 const [question,description]=EXTRA_INTENTS[group]||['Quer acrescentar '+group+'?','Confira as opções e os valores.'];
 const current=f.selection;
 const control=x=>{
 const quantity=current.get(x.code)||0;
 return '<div class="v3-extra-quantity"><div><strong>'+clean(x.name)+'</strong><small>'+money(x.priceCents)+' por unidade</small></div><div class="v3-quantity-actions"><button type="button" class="v3-btn v3-btn-secondary" aria-label="Diminuir '+clean(x.name)+'" data-action="guided-cart-minus" data-value="'+clean(x.code)+'" '+(!quantity?'disabled':'')+'>−</button><b>'+quantity+'</b><button type="button" class="v3-btn v3-btn-secondary" aria-label="Aumentar '+clean(x.name)+'" data-action="guided-cart-plus" data-value="'+clean(x.code)+'" '+(quantity>=x.maxQuantity?'disabled':'')+'>+</button></div></div>';
 };
 const controls=f.flat?f.groups.map(g=>'<section class="shop-extra-group"><h3>'+clean(g)+'</h3>'+all.filter(x=>x.category===g).map(control).join('')+'</section>').join(''):choices.map(control).join('');
 const total=all.reduce((n,x)=>n+x.priceCents*(current.get(x.code)||0),0);
 if(f.flat){const oldScroll=modalRoot.querySelector('.shop-extra-scroll')?.scrollTop||0;modalRoot.innerHTML='<div class="v3-modal-card shop-extra-modal" role="dialog" aria-modal="true" aria-labelledby="v3-extra-title" tabindex="-1"><h2 id="v3-extra-title">Personalize seu pacote</h2><p>Escolha somente os adicionais que deseja.</p><div class="shop-extra-scroll">'+controls+'</div><div class="v3-total"><strong>Adicionais selecionados</strong><b>'+money(total)+'</b></div><p class="v3-mini">O total e os descontos serão conferidos antes de aplicar.</p><div class="v3-action-row"><button type="button" class="v3-btn v3-btn-text" data-action="close-modal">Cancelar</button><button type="button" class="v3-btn v3-btn-primary" data-action="guided-cart-next">Aplicar escolhas</button></div></div>';modalRoot.hidden=false;modalRoot.querySelector('.shop-extra-scroll').scrollTop=oldScroll;return;}
 modalRoot.innerHTML='<div class="v3-modal-card" role="dialog" aria-modal="true" aria-labelledby="v3-extra-title" tabindex="-1"><span class="v3-eyebrow">Personalização opcional · '+(f.step+1)+' de '+f.groups.length+'</span><h2 id="v3-extra-title">'+clean(question)+'</h2><p>'+clean(description)+'</p>'+
 (f.expanded?controls:'<div class="v3-choices-stack">'+choice(group,'Sim, quero ver as opções','Confira os valores e quantidades',null,'guided-cart-expand')+choice(group,'Agora não','Sem acrescentar custo',null,'guided-cart-skip')+'</div>')+
 '<div class="v3-total"><strong>Adicionais selecionados</strong><b>'+money(total)+'</b></div><p class="v3-mini">O total do pedido e os descontos serão recalculados antes de confirmar.</p><div class="v3-action-row">'+(f.step>0?'<button type="button" class="v3-btn v3-btn-text" data-action="guided-cart-back">Voltar</button>':'')+(f.expanded?'<button type="button" class="v3-btn v3-btn-primary" data-action="guided-cart-next">'+(f.step===f.groups.length-1?'Aplicar escolhas':'Continuar')+'</button>':'')+'<button type="button" class="v3-btn v3-btn-text" data-action="close-modal">Cancelar alterações</button></div></div>';
 modalRoot.hidden=false;
}
async function moveExtraFlow({skip=false}={}){
 const f=extraFlow;if(!f)return;
 if(skip){const group=f.groups[f.step];for(const x of cartExtrasCatalog[f.productCode]||[])if(x.category===group)f.selection.delete(x.code);}
 if(!f.flat&&f.step<f.groups.length-1){f.step++;f.expanded=(cartExtrasCatalog[f.productCode]||[]).some(x=>x.category===f.groups[f.step]&&f.selection.has(x.code));renderExtraQuestion();return;}
 const item=state.cartItems[f.index];if(!item||item.productCode!==f.productCode){modalClose();return;}
 const proposed=Array.from(f.selection,([code,quantity])=>({code,quantity}));
 const proposedItems=state.cartItems.map((x,i)=>i===f.index?{...x,extras:proposed}:x);
 // No mutation or persistence before the server validates all selected quantities.
 const confirmButton=modalRoot.querySelector('[data-action="guided-cart-next"]');if(confirmButton)confirmButton.disabled=true;
 if(f.busy)return;f.busy=true;
 try{
  const data=await request('/api/v3/cart/quote',{eventType:state.eventType,eventSubtype:state.eventSubtype,paymentMethod:'pix',items:proposedItems});
  if(extraFlow!==f)return;
  const original=state.cartItems;
  const accepted=legacyCommercial?window.confirm('Confirmar personalização? Novo total no Pix: '+money(data.quote.totalCents)+'. Nenhuma cobrança será criada agora.'):await confirmShopChange({title:'Confirmar adicionais?',description:'Confira o novo valor. Nenhuma cobrança será criada agora.',total:money(data.quote.totalCents),accept:'Aplicar adicionais'});
  if(extraFlow!==f||state.cartItems!==original)return;
  if(!accepted){f.busy=false;renderExtraQuestion();return;}
  state.cartItems=proposedItems;modalClose();await openCart();
 }catch(e){f.busy=false;renderExtraQuestion();const msg=document.createElement('p');msg.setAttribute('role','alert');msg.textContent=e.message;modalRoot.querySelector('.v3-modal-card')?.prepend(msg);}
}
function cartServiceShortcuts(){
 if(!state.cartItems.length)return '';
 const atelie=!state.cartItems.some(i=>cartFamily(i.productCode)==='identity')?ateliePackages.filter(p=>p.purchaseAvailable&&p.variantCode):[];
 const retro=!state.cartItems.some(i=>cartFamily(i.productCode)==='retrospective')&&!state.cartItems.some(i=>(i.addonCodes||[]).some(c=>/^retro_/.test(c)))?retrosPackages.filter(p=>p.previewAvailable):[];
 const row=(label,key,price)=>'<button type="button" class="v115-cart-service" data-action="cart-service-options" data-value="'+key+'"><span>'+label+'</span><span><b>A partir de '+money(price)+'</b><small>Ver opções</small></span></button>';
 return atelie.length||retro.length?'<div class="v115-cart-services"><small>Complemente sua festa</small>'+(atelie.length?row('Identidade visual','identity',Math.min(...atelie.map(p=>p.priceCents))):'')+(retro.length?row('Retrospectiva','retrospective',Math.min(...retro.map(p=>p.previewPriceCents))):'')+'</div>':'';
}
function showCartServiceOptions(family){
 const isIdentity=family==='identity';
 const options=isIdentity?ateliePackages.filter(p=>p.purchaseAvailable&&p.variantCode).map(p=>({code:p.code,name:p.name,description:p.shortDescription,price:p.priceCents})):retrosPackages.filter(p=>p.previewAvailable).map(p=>({code:p.code,name:p.name,description:'Até '+p.maxPhotos+' fotos',price:p.previewPriceCents}));
 modalClose();
 modalRoot.innerHTML='<div class="v3-modal-card" role="dialog" aria-modal="true" tabindex="-1"><h2>'+(isIdentity?'Identidade visual':'Retrospectiva')+'</h2><p>Escolha um pacote. O valor e a entrega serão conferidos no carrinho.</p><div class="v115-cart-services">'+options.map(p=>'<button type="button" class="v115-cart-service" data-action="'+(isIdentity?'cart-add-identity':'retro-details')+'" data-value="'+clean(p.code)+'"><span>'+clean(p.name)+'<small>'+clean(p.description)+'</small></span><b>'+money(p.price)+'</b></button>').join('')+'</div><button class="v3-btn v3-btn-text" type="button" data-action="close-modal">← Voltar</button></div>';
 modalRoot.hidden=false;modalRoot.querySelector('[role="dialog"]')?.focus({preventScroll:true});
}
function invitationAddonGroups(item){
 if(!PRODUCTS[item.productCode])return [];
 return ADDON_GROUPS.filter(g=>(g[0]!=='confirmation'||INTERACTIVE.has(item.productCode))&&(g[0]!=='filter'||!(item.addonCodes||[]).some(code=>groupCode(code)==='moments'))&&catalog.addons.some(a=>a.group===g[0]));
}
function addonOptionLabel(group,addon){
 if(group==='save_the_date'||group==='reminder')return /animad/i.test(addon.name)?'Animado':'Estático';
 return addon.name;
}
function addonPriorityForDate(groups){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(cartEventDate))return groups;
 const event=Date.parse(cartEventDate+'T12:00:00-03:00');
 if(!Number.isFinite(event))return groups;
 const days=Math.ceil((event-Date.now())/86400000);
 if(days<0)return groups;
 // Context only changes presentation order; no available product is removed.
 const preferred=days>90?'save_the_date':days>30?'confirmation':days>7?'reminder':null;
 return preferred?groups.slice().sort((a,b)=>Number(b[0]===preferred)-Number(a[0]===preferred)):groups;
}
function cartInvitationAddons(item,i){
 return addonPriorityForDate(invitationAddonGroups(item)).map(([group,name,description])=>{
 const options=catalog.addons.filter(a=>a.group===group),selected=options.find(a=>(item.addonCodes||[]).includes(a.code));
 const title=({confirmation:'Confirmação personalizada',filter:'Filtro personalizado',moments:'Álbum da festa'})[group]||name;
 const compactDescription=({save_the_date:'Ajude seus convidados a reservarem a data da sua festa com antecedência.',reminder:'Relembre seus convidados da comemoração de um jeito especial e personalizado.',confirmation:'Tenha todas as confirmações de presença em um painel exclusivo, sem precisar procurar mensagens no WhatsApp.',filter:'Deixe as fotos dos convidados ainda mais especiais com a identidade visual da sua festa.',moments:'Reúna os registros dos seus convidados em um só lugar e reviva momentos que você talvez nem tenha visto.'})[group]||description;
 return '<article class="shop-addon-product" data-option-count="'+options.length+'"><img class="shop-addon-art" src="/images/store-covers/adicionais/'+clean(group)+'.webp" alt="'+clean(title)+'" loading="eager" decoding="async"><div class="shop-addon-product-copy"><h2>'+clean(title)+'</h2><p>'+clean(compactDescription)+'</p>'+(group==='moments'&&(item.addonCodes||[]).some(c=>groupCode(c)==='filter')?'<small>Ao escolher o álbum, o filtro individual será substituído.</small>':'')+'<div class="shop-addon-choices">'+options.map(a=>'<label><input type="checkbox" data-cart-addon-index="'+i+'" data-cart-addon-group="'+clean(group)+'" value="'+clean(a.code)+'" '+(selected?.code===a.code?'checked':'')+'><span>'+clean(options.length===1?'Adicionar':addonOptionLabel(group,a))+'</span><b>'+money(a.priceCents)+'</b></label>').join('')+'</div></div></article>';
 }).join('');
}
function cartSelectedExtras(item,i){
 const selected=[...(item.addonCodes||[]).map(getAddon).filter(Boolean).map(a=>({label:a.name,price:a.priceCents})),...(item.extras||[]).flatMap(x=>{const e=(cartExtrasCatalog[item.productCode]||[]).find(y=>y.code===x.code);return e?[{label:x.quantity+' × '+e.name,price:x.quantity*e.priceCents}]:[];})];
 return (INTERACTIVE.has(item.productCode)?'<p class="shop-cart-included">✓ Confirmação pelo WhatsApp inclusa</p>':'')+(selected.length?'<div class="shop-selected-extras">'+selected.map(x=>'<div><span>'+clean(x.label)+'</span><b>'+money(x.price)+'</b></div>').join('')+'</div>':'');
}
function hasShopAddons(){return state.cartItems.some(item=>invitationAddonGroups(item).length||(cartExtrasCatalog[item.productCode]||[]).length);}
function onShopAddons(){return !!root.querySelector('[data-shop-view="addons"]');}
function renderShopEarlyContact(){
 setShopMode(true);hideBasket();++shopRenderRevision;
 root.innerHTML='<section class="shop-shell shop-early-contact-page" data-shop-view="contact">'+shopEarlyContactHtml()+'</section>';
 root.setAttribute('aria-busy','false');shopBag();markShopHistory('contact');
 const form=root.querySelector('#shop-early-contact-form');
 form?.addEventListener('input',()=>{const get=name=>form.querySelector('[name="'+name+'"]')?.value||'';checkoutContactDraft={...checkoutContactDraft,name:get('name'),whatsapp:get('whatsapp'),instagram:get('instagram'),honoreeName:get('honoreeName'),eventDate:get('eventDate')};cartEventDate=get('eventDate');saveEarlyContact();save();});
 form?.addEventListener('submit',e=>{e.preventDefault();if(!form.reportValidity())return;if(!saveEarlyContactFromForm(form)){const p=root.querySelector('#shop-early-contact-error');p.hidden=false;p.textContent='Confira o WhatsApp, o Instagram e a data da festa.';return;}renderShopAddons({resetScroll:true});});
 window.scrollTo({top:0,behavior:'auto'});
}
function renderShopAddons({resetScroll=false}={}){
 if(!state.cartItems.length||!cartQuote){return renderCart();}
 trackStoreStage('adicionais');setShopMode(true);hideBasket();++shopRenderRevision;
 const scroll=resetScroll?0:window.scrollY;
 const blocks=state.cartItems.map((item,i)=>{
 const products=cartInvitationAddons(item,i),extras=cartExtrasHtml(item,i);
 if(!products&&!extras)return '';
 const name=PRODUCTS[item.productCode]?.title||cartQuote?.items?.find(x=>x.productCode===item.productCode)?.productName||getProduct(item.productCode)?.name||'Personalize seu pacote';
 return (state.cartItems.length>1?'<h2 class="shop-addons-family">'+clean(name)+'</h2>':'')+(products?'<div class="shop-addons-grid">'+products+'</div>':'')+extras;
 }).join('');
 root.innerHTML='<section class="shop-shell shop-addons-page" data-shop-view="addons"><button type="button" class="shop-nav-back" data-action="shop-addons-back">← Voltar à sacola</button>'+shopHeading('','Personalize sua experiência','Escolha somente os adicionais que desejar. Todos são opcionais.')+blocks+'<div class="shop-addons-footer"><div class="v3-total"><strong>Total no Pix</strong><b>'+money(cartQuote.totalCents)+'</b></div>'+(cartError?'<p role="alert" class="shop-error">'+clean(cartError)+'</p>':'')+'<button type="button" class="shop-primary" data-action="shop-addons-continue" '+(cartAddonBusy?'disabled':'')+'>'+(cartAddonBusy?'Atualizando valores…':'Continuar pedido')+'</button></div></section>';
 root.setAttribute('aria-busy',String(cartAddonBusy));shopBag();markShopHistory('addons');
 root.querySelectorAll('[data-cart-addon-index]').forEach(el=>el.addEventListener('change',()=>{void changeCartAddon(Number(el.dataset.cartAddonIndex),el.dataset.cartAddonGroup,el.checked?el.value:'');}));
 window.scrollTo({top:scroll,behavior:'instant'});
}
let cartAddonBusy=false,addonTimer=null,addonWriter=null,addonDraft=null,addonBase=null,addonRevision=0;
let cartClosedDetails=new Set();
function rememberCartDetails(){cartClosedDetails=new Set([...root.querySelectorAll('details[data-cart-group]:not([open])')].map(el=>el.dataset.cartGroup));}
function queueAddonQuote(next){
 if(!addonBase)addonBase=state.cartItems;
 addonDraft=next;addonRevision++;cartAddonBusy=true;cartError='';
 state.cartItems=next;renderShopAddons();
 clearTimeout(addonTimer);addonTimer=setTimeout(()=>{void flushAddonQuote();},120);
}
async function flushAddonQuote(){
 if(addonWriter)return addonWriter;
 addonWriter=(async()=>{
 while(addonDraft){
 const next=addonDraft,revision=addonRevision,event=state.eventType,subtype=state.eventSubtype;
 try{
 const result=await request('/api/v3/cart/quote',{eventType:event,eventSubtype:subtype,paymentMethod:'pix',items:next});
 if(state.step!=='cart'||!onShopAddons()||state.eventType!==event||state.eventSubtype!==subtype||state.cartItems!==addonDraft){addonDraft=null;addonBase=null;cartAddonBusy=false;return;}
 if(revision!==addonRevision){addonBase=next;cartQuote=result.quote;continue;}
 state.cartItems=next;cartQuote=result.quote;cartError='';save();
 }catch(e){
 if(revision!==addonRevision)continue;
 if(onShopAddons()&&state.cartItems===addonDraft){state.cartItems=addonBase;cartError=e.message||'Não foi possível atualizar os adicionais.';save();}
 }
 addonDraft=null;addonBase=null;cartAddonBusy=false;if(onShopAddons())renderShopAddons();
 }
 })();
 try{await addonWriter;}finally{addonWriter=null;}
}
async function changeCartAddon(index,group,code){
 const inAddons=onShopAddons();if(cartAddonBusy&&!inAddons)return;
 const item=state.cartItems[index];if(!item||!PRODUCTS[item.productCode]||code&&!catalog.addons.some(a=>a.code===code&&a.group===group)||group==='confirmation'&&!INTERACTIVE.has(item.productCode))return;
 let addonCodes=(item.addonCodes||[]).filter(c=>groupCode(c)!==group);
 if(code)addonCodes.push(code);
 if(group==='moments'&&code)addonCodes=addonCodes.filter(c=>groupCode(c)!=='filter');
 const next=state.cartItems.map((x,i)=>{if(i!==index)return x;const item={...x,addonCodes};return {...item,comboCode:shopUpsellCombo(item)};});
 if(inAddons){queueAddonQuote(next);return;}
 const original=state.cartItems;cartAddonBusy=true;root.querySelectorAll('[data-cart-addon-index]').forEach(el=>el.disabled=true);
 try{const result=await request('/api/v3/cart/quote',{eventType:state.eventType,eventSubtype:state.eventSubtype,paymentMethod:'pix',items:next});if(state.step!=='cart'||state.cartItems!==original||onShopAddons())return;const scroll=window.scrollY;rememberCartDetails();cartOpenDetails=new Set(Array.from(root.querySelectorAll('details[data-cart-group][open]'),el=>el.dataset.cartGroup));state.cartItems=next;cartQuote=result.quote;cartError='';save();modalClose();renderCart();window.scrollTo({top:scroll,behavior:'instant'});}
 catch(e){if(!onShopAddons()){cartError=e.message;renderCart();}}
 finally{cartAddonBusy=false;root.querySelectorAll('[data-cart-addon-index]').forEach(el=>el.disabled=false);}
}
let shopSuggestionBatch=null;
function sceneUpsellChoice(){
 const index=state.cartItems.findIndex(item=>SCENE_PRODUCTS.has(item.productCode));
 if(index<0)return null;
 const item=state.cartItems[index],product=getProduct(item.productCode);
 const current=product?.variants.find(v=>v.code===item.variantCode),scenes=Number(current?.sceneCount);
 if(scenes!==2&&scenes!==5)return null;
 const target=product.variants.find(v=>Number(v.sceneCount)===scenes+1);
 if(!target)return null;
 return {kind:'scene',key:'scene',index,productCode:item.productCode,variantCode:target.code,name:(scenes+1)+' cenas',sceneCount:scenes+1};
}
function sceneUpsellProposed(choice){
 return state.cartItems.map((item,i)=>i===choice.index?{...item,variantCode:choice.variantCode,comboCode:shopUpsellCombo({...item,variantCode:choice.variantCode})}:item);
}
function reviewShopUpsell(){state.shopUpsellReviewed=true;save();}
function shopUpsellCombo(item){
 const variant=getProduct(item.productCode)?.variants.find(v=>v.code===item.variantCode);
 const base=Number(variant?.priceCents||0)+(item.addonCodes||[]).reduce((n,code)=>n+Number(getAddon(code)?.priceCents||0),0);
 const combo=bestCombo(item.productCode,item.addonCodes||[],base);
 return combo?.discount>0?combo.code:'';
}
const upsellQuote=async items=>(await request('/api/v3/cart/quote',{eventType:state.eventType,eventSubtype:state.eventSubtype,paymentMethod:'pix',items})).quote;
function renderShopUpsell(batch){
 const {choice,quote:after,before}=batch,price=shopUpsellPrice(before,after),copy=choice.kind==='scene'?['Uma história ainda mais especial!',choice.sceneCount===3?'Leve 3 cenas, a nossa versão curta mais vendida.':'Leve 6 cenas, a nossa versão longa mais vendida.','Quero '+choice.sceneCount+' cenas']:SHOP_UPSELL_COPY[choice.key];
 const src=choice.kind==='scene'?'':choice.kind==='addon'?'/images/store-covers/adicionais/'+choice.key+'.webp':approvedCover(activeShopEvent(),choice.productCode,choice.family||'invitation');
 const family=choice.kind==='family',gain=price.discountGain,amount=price.delta<0?'Economize '+money(-price.delta):price.delta===0?'Sem acréscimo':'+ '+money(price.delta);
 const heading=gain>0?'UMA CONDIÇÃO ESPECIAL PARA VOCÊ':'UMA OPORTUNIDADE ESPECIAL PARA VOCÊ';
 const original=choice.kind==='scene'?'Manter minha quantidade de cenas':choice.key==='upgrade'?'Manter meu convite original':choice.kind==='family'?'Continuar sem este serviço':'Continuar sem este adicional';
 modalRoot.innerHTML='<div class="v3-modal-card shop-upsell shop-commercial-offer" role="dialog" aria-modal="true" aria-labelledby="shop-upsell-title" tabindex="-1" data-offer-kind="'+clean(choice.key)+'"><span class="shop-offer-kicker">'+heading+'</span><h2 id="shop-upsell-title">'+clean(copy[0])+'</h2>'+(src?'<img class="shop-offer-image" src="'+clean(src)+'" alt="'+clean(choice.name)+'" decoding="async">':'')+'<p>'+clean(copy[1])+'</p>'+(choice.replacesFilter?'<p class="shop-offer-note">Seu filtro já escolhido será substituído pelo álbum com filtro. Você paga apenas a diferença calculada na sacola.</p>':'')+'<div class="shop-offer-pricing"><small>'+(family?'Pacotes a partir de':'Complete sua experiência por')+'</small>'+(gain>0&&price.regularDelta>0?'<s>'+money(price.regularDelta)+'</s>':'')+'<strong>'+amount+'</strong>'+(gain>0?'<span>Economize '+money(gain)+' a mais nesta contratação.</span>':'')+'<small>Total '+(family?'a partir de ':'')+'no Pix: '+money(price.total)+'</small></div><div class="shop-offer-actions"><button class="v3-btn v3-btn-primary" type="button" data-action="shop-suggestions-apply">'+clean(copy[2])+'</button><button class="v3-btn v3-btn-secondary" type="button" data-action="shop-suggestions-skip">'+original+'</button></div></div>';
 modalRoot.hidden=false;const dialog=modalRoot.querySelector('[role="dialog"]');dialog.querySelector('img')?.addEventListener('error',e=>e.currentTarget.remove(),{once:true});dialog.focus({preventScroll:true});
}
async function showSceneUpsell(){
 if(state.sceneUpsellReviewed||cartAddonBusy||!cartQuote)return false;
 const choice=sceneUpsellChoice();
 if(!choice)return false;
 const original=state.cartItems,before=cartQuote,event=state.eventType;
 try{
  const proposed=sceneUpsellProposed(choice),after=await upsellQuote(proposed);
  if(state.cartItems!==original||state.eventType!==event||state.step!=='cart')return false;
  if(!Number.isSafeInteger(after?.totalCents)||after.totalCents<=before.totalCents)return false;
  shopSuggestionBatch={choice,proposed,quote:after,original,before,event};
  renderShopUpsell(shopSuggestionBatch);return true;
 }catch{return false;}
}
async function showCartSuggestions(){
 if(state.shopUpsellReviewed||cartAddonBusy||!cartQuote)return false;
 const original=state.cartItems,before=cartQuote,event=state.eventType,addons=catalog.addons||[];
 const choices=rankShopUpsells({items:original,products:catalog.products||[],addons,interactive:code=>INTERACTIVE.has(code),allowed:code=>shopEventAllowed(code,activeShopEvent()),retro:retrosPackages,identity:ateliePackages});
 const selected=await firstShopUpsell(choices,original,addons,shopUpsellCombo,upsellQuote);
 if(state.cartItems!==original||state.eventType!==event||state.step!=='cart')return false;
 if(!selected){reviewShopUpsell();return false;}
 shopSuggestionBatch={...selected,original,before,event};trackStoreStage('adicionais');renderShopUpsell(shopSuggestionBatch);return true;
}
function renderCart() {
  trackStoreStage('carrinho');
  const items=state.cartItems;
  const editorial=!legacyCommercial;
  const lines=items.map((item,i)=>{
    const priced=cartQuote?.items?.find(x=>x.productCode===item.productCode&&x.variantCode===item.variantCode);
    const product=getProduct(item.productCode);
    const name=PRODUCTS[item.productCode]?.title||priced?.productName||product?.name||ateliePackages.find(p=>'atelie_'+p.code===item.productCode)?.name||'Serviço selecionado';
    const upgrade=priced?.upgradeSuggestion;
    const suggestion=upgrade?'<div class="v105-cart-suggestion"><button type="button" class="v3-btn v3-btn-text" data-action="cart-upgrade-preview" data-value="'+i+'">Conhecer '+clean(upgrade.name)+(upgrade.savingsCents?' · economize '+money(upgrade.savingsCents):' · mesmo valor')+'</button></div>':'';
    const addons=(item.addonCodes||[]).map(code=>({code,addon:getAddon(code)})).filter(x=>x.addon);
    const variant=priced?.variantName||'';
    return '<article class="v3-cart-item v105-cart-item'+(editorial?' shop-cart-item':'')+'">'+(editorial?shopCartCover(activeShopEvent(),item.productCode,cartFamily(item.productCode)):'')+'<div class="v105-cart-item-head"><div class="v105-cart-item-copy"><strong>'+clean(name)+'</strong>'+
      (variant&&variant!==name&&(!editorial||!(/^(padrão|default)$/i.test(variant)||name.toLowerCase().endsWith(' | '+variant.toLowerCase())))?'<p class="v3-mini">'+clean(variant)+'</p>':'')+'</div>'+
      (priced?'<b class="v105-cart-price">'+money(priced.grossCents??priced.totalCents)+'</b>':'')+'</div>'+
      (!editorial&&addons.length?'<div class="v105-cart-addons"><span>Adicionais selecionados</span>'+(editorial?addons.map(({code,addon})=>'<div class="v3-line"><span>'+clean(addon.name)+' · '+money(addon.priceCents)+'</span><button type="button" class="v3-btn v3-btn-text" data-action="shop-remove-cart-addon" data-value="'+i+'|'+clean(code)+'" aria-label="Remover '+clean(addon.name)+'">Remover</button></div>').join(''):'<p>'+addons.map(x=>clean(x.addon.name)).join(' · ')+'</p>')+'</div>':'')+
      '<div class="v3-cart-edit-actions"><button type="button" class="v3-btn v3-btn-text" data-action="cart-edit" data-value="'+i+'">Alterar</button><button type="button" class="v3-btn v3-btn-text" data-action="remove-cart" data-value="'+i+'">Retirar</button></div>'+(editorial?cartSelectedExtras(item,i):cartExtrasHtml(item,i)+suggestion)+'</article>';
  }).join('');
  const totals=cartQuote?'<div class="v3-lines">'+(cartQuote.discountCents?'<div class="v3-line"><span>Subtotal</span><b>'+money(cartQuote.grossCents)+'</b></div>':'')+
    (cartQuote.discountCents?'<div class="v3-line v105-cart-discount"><span>'+ (cartQuote.combinedDiscountPercent?'Desconto combinado ('+cartQuote.combinedDiscountPercent+'%)':'Desconto do convite') +'</span><b>− '+money(cartQuote.discountCents)+'</b></div>':'')+
    '</div><div class="v3-total"><div><strong>Total no Pix</strong></div><b>'+money(cartQuote.totalCents)+'</b></div>':'';
  const notice=cartError?'<div class="v3-notice" role="alert">'+clean(cartError)+'</div>':'';
  if(editorial){
    setShopMode(true);const revision=++shopRenderRevision;
    root.innerHTML='<section class="shop-shell shop-cart" data-shop-view="cart"><button type="button" class="shop-nav-back" data-action="shop-back">← Voltar</button>'+shopHeading('','Sua sacola',items.length+' '+(items.length===1?'serviço':'serviços'))+'<div class="shop-cart-layout"><div class="shop-cart-lines"><div class="v3-cart-list">'+(lines||'<p>Sua sacola está vazia.</p>')+'</div></div><aside class="shop-cart-summary v97-cart-summary"><h2 class="shop-visually-hidden">Resumo do pedido</h2>'+totals+notice+''+(items.length&&cartQuote&&!cartError?'<button class="shop-primary shop-cart-continue" type="button" data-action="cart-unified-checkout">Continuar pedido <span aria-hidden="true">›</span></button>':'')+'<button class="shop-link shop-add-service" type="button" data-action="cart-more">+ Adicionar outro serviço</button></aside></div></section>';
    root.setAttribute('aria-busy','false');shopBag();mountShopPortfolio(root);void loadShopArt(revision);markShopHistory('cart');root.querySelectorAll('[data-cart-addon-index]').forEach(sel=>sel.addEventListener('change',async()=>{sel.disabled=true;await changeCartAddon(Number(sel.dataset.cartAddonIndex),sel.dataset.cartAddonGroup,sel.checked?sel.value:'');}));return;
  }
  panel('Seu pedido','Confira o que você escolheu.',
    '<div class="v97-cart-layout v105-cart-layout"><div class="v3-cart-scroll"><div class="v3-cart-list">'+ (lines||'<p>Seu carrinho está vazio.</p>')+'</div>'+cartServiceShortcuts()+'</div><aside class="v97-cart-summary">'+totals+notice+''+'</aside></div>',
    '<div class="v3-action-row v105-cart-actions">'+
    (items.length&&cartQuote&&!cartError?'<button class="v3-btn v3-btn-primary" type="button" data-action="cart-unified-checkout">Continuar para os dados</button>':'')+
    '<button class="v3-btn v3-btn-text" type="button" data-action="cart-more">'+(items.length?'+ Adicionar outro serviço':'Escolher serviço')+'</button></div>',4);
}
function showCartAdded(){
 modalClose();modalRoot.innerHTML='<div class="v3-modal-card v3-added-card" role="dialog" aria-modal="true" tabindex="-1" aria-labelledby="v3-added-title"><span class="v3-eyebrow">Seu pedido</span><h2 id="v3-added-title">Adicionado ao carrinho</h2><p>Você pode conferir seu pedido ou escolher outro serviço.</p><div class="v3-action-row"><button type="button" class="v3-btn v3-btn-secondary" data-action="added-more">Adicionar outro serviço</button><button type="button" class="v3-btn v3-btn-primary" data-action="added-view">Ver pedido</button></div></div>';modalRoot.hidden=false;modalRoot.querySelector('[role="dialog"]')?.focus({preventScroll:true});
}
async function openCart(){
  restoreCartCelebration();
  if(!legacyCommercial)shopView='';
  if(!state.cartItems.length){state.shopUpsellReviewed=false;save();cartRevision++;cartQuote=null;cartError='';state.step=state.eventType?'creation':'event';if(!legacyCommercial){shopNavigate('home');return;}render();return;}
  const revision=cartRevision+1;
  if(state.step==='cart'){cartEventDate=root.querySelector('#v3CartEventDate')?.value||cartEventDate;cartOpenDetails=new Set(Array.from(root.querySelectorAll('details[data-cart-group][open]'),el=>el.dataset.cartGroup));}
  hideBasket();state.step='cart';save();cartQuote=null;cartError='';cartRevision++;
  root.setAttribute('aria-busy','true');
  root.innerHTML='<section class="v3-panel v3-panel--status v3-simple-loading" role="status" aria-label="Carregando sacola"><span class="v3-simple-spinner" aria-hidden="true"></span></section>';
  if(state.cartItems.length){
    try {
      const [data]=await Promise.all([request('/api/v3/cart/quote',{eventType:state.eventType,eventSubtype:state.eventSubtype,paymentMethod:'pix',items:state.cartItems}),...state.cartItems.map(async item=>{if(!cartExtrasCatalog[item.productCode]){const response=await request('/api/v3/extras/catalog?productCode='+encodeURIComponent(item.productCode)+'&eventType='+encodeURIComponent(state.eventType)+'&eventSubtype='+encodeURIComponent(state.eventSubtype||''));cartExtrasCatalog[item.productCode]=response.extras||[];}})]);
      if(revision!==cartRevision||state.step!=='cart')return;
      cartQuote=data.quote;
    } catch(e){if(revision!==cartRevision||state.step!=='cart')return;cartError=e.message||'Não foi possível conferir o carrinho. Revise os serviços selecionados.';}
  }
  if(revision!==cartRevision||state.step!=='cart')return;
  renderCart();window.scrollTo({top:0,behavior:'auto'});
}

const shopFormatOrder=['premium','interactive_essential','interactive_gif','interactive_animated','cinematic_interactive','cinematic_video','infinite','book'];
const shopStartingCents=code=>{const prices=(getProduct(code)?.variants||[]).map(v=>Number(v.priceCents)).filter(v=>Number.isFinite(v)&&v>0);return prices.length?Math.min(...prices):0;};
const shopRank=code=>code==='cinematic_interactive'?2:code==='cinematic_video'?1:0;
const shopPriceOrder=(a,b)=>shopRank(b)-shopRank(a)||shopStartingCents(b)-shopStartingCents(a);
function groupCinematics(items){
 const cinema=items.filter(x=>SCENE_PRODUCTS.has(x.code));if(!cinema.length)return items;
 const first=cinema[0],prices=cinema.flatMap(x=>getProduct(x.code)?.variants.map(v=>Number(v.priceCents))||[]);
 const group={...first,code:'cinematic',coverCode:'cinematic',name:'Cinematográfico',description:'Uma história de cinema personalizada. Escolha em vídeo ou interativo.',price:startingPrice(prices)};
 return items.flatMap(x=>x===first?[group]:SCENE_PRODUCTS.has(x.code)?[]:[x]);
}
function shopCinematicOptions(){return shopItems().filter(x=>SCENE_PRODUCTS.has(x.code)).sort((a,b)=>a.code==='cinematic_interactive'?-1:b.code==='cinematic_interactive'?1:0);}
function shopItems(){
 if(shopFamily==='invitation')return Object.keys(PRODUCTS).sort(shopPriceOrder).filter(code=>getProduct(code)?.variants.length&&shopEventAllowed(code,activeShopEvent())).map(code=>{const p=getProduct(code),prices=p.variants.map(x=>Number(x.priceCents));return {code,name:PRODUCTS[code].title,description:formatShort[code]||PRODUCTS[code].description,price:prices.length>1?startingPrice(prices):money(prices[0]),available:true};});
 if(shopFamily==='identity')return ateliePackages.slice().sort((a,b)=>(b.purchaseAvailable?Number(b.priceCents)||0:0)-(a.purchaseAvailable?Number(a.priceCents)||0:0)).map(x=>({code:x.code,coverCode:'atelie_'+x.code,name:x.name,description:eventAtelieCopy(x.shortDescription),price:x.purchaseAvailable?money(x.priceCents):'Consultar disponibilidade',available:!!x.purchaseAvailable,source:x}));
 return retrosPackages.slice().sort((a,b)=>(b.previewAvailable?Number(b.previewPriceCents)||0:0)-(a.previewAvailable?Number(a.previewPriceCents)||0:0)).map(x=>({code:x.code,coverCode:x.productCode,name:x.name,description:'Até '+Number(x.maxPhotos)+' fotos e '+Number(x.maxVideos)+' vídeos.',price:x.previewAvailable?money(x.previewPriceCents):'Consultar disponibilidade',available:!!x.previewAvailable,source:x}));
}
function shopBag(){const bag=document.getElementById('shop-bag'),count=document.getElementById('shop-bag-count');if(count)count.textContent=String(state.cartItems.length);if(bag)bag.setAttribute('aria-label','Sacola, '+state.cartItems.length+' serviço(s)');}
function setShopMode(on){if(on)document.documentElement.dataset.libriShop='on';else delete document.documentElement.dataset.libriShop;shopBag();}
async function shopGallery(eventType){
 if(!eventType||!EVENTS.some(x=>x[0]===eventType))return [];
 if(!shopGalleryCache.has(eventType))shopGalleryCache.set(eventType,request('/api/v2/gallery?strictEvent=1&showcase=1&eventType='+encodeURIComponent(eventType)).then(r=>(r.items||[]).filter(x=>x.eventType===eventType)).catch(()=>[]));
 return shopGalleryCache.get(eventType);
}
async function loadShopArt(revision){
 const nodes=[...root.querySelectorAll('[data-shop-cover]')];const events=[...new Set([...nodes.map(n=>n.dataset.shopEvent||activeShopEvent()),activeShopEvent()].filter(Boolean))];const groups=new Map(await Promise.all(events.map(async event=>[event,await shopGallery(event)])));if(revision!==shopRenderRevision||!root.querySelector('[data-shop-view]'))return;const items=groups.get(activeShopEvent())||[];
 for(const node of nodes){
   const event=node.dataset.shopEvent||activeShopEvent(),format=node.dataset.shopCover,group=groups.get(event)||[];
   const item=(node.dataset.shopGalleryId?group.find(x=>String(x.id)===node.dataset.shopGalleryId&&x.productCode===format&&galleryThumbnail(x)):null)||group.find(x=>x.productCode===format&&galleryThumbnail(x));
   const demo=shopDemos(event,format).find(x=>x.preview);
   const src=item?galleryThumbnail(item):demo?.preview;if(!src)continue;
   const title=item?(item.themeLabel||labelForEvent()):demo.title;
   const img=document.createElement('img');img.alt=(item?'Exemplo autorizado de ':'Modelo demonstrativo · ')+title;img.decoding='async'; // Detached image must load before replacing the illustrative fallback.
   let realCover=Boolean(item);
   img.onload=()=>{if(node.isConnected&&revision===shopRenderRevision){const cap=document.createElement('span');cap.className='shop-art-label';cap.textContent=realCover?'Criação Libri':'Exemplo de formato';node.replaceChildren(img,cap);}};
   img.onerror=()=>{if(realCover&&demo?.preview&&demo.preview!==src){realCover=false;img.alt='Modelo demonstrativo · '+demo.title;img.src=demo.preview;}};
   img.src=src;
 }
 for(const node of root.querySelectorAll('[data-shop-examples]')){
   const format=node.dataset.shopExamples,event=activeShopEvent(),samples=items.filter(x=>x.productCode===format),demos=shopDemos(event,format);
   const real=samples.flatMap(x=>{const media=/^\/api\/v2\/gallery\/\d+\/media$/.test(x.mediaPath||'')?x.mediaPath:'',preview=galleryThumbnail(x),url=/^https:\/\//i.test(x.externalUrl||'')?x.externalUrl:'';if(!media&&!preview&&!url)return [];return [{key:url||media||preview,video:x.mediaType==='video'?media:'',preview,title:x.themeLabel||'Criação Libri',url:url||media||preview,real:true}];});
   if(!shopMuseGallery)shopMuseGallery=loadMuseClips();
   const muse=museGalleryClips(await shopMuseGallery).filter(x=>x.event===event&&x.format===format).map(x=>({...x,key:x.url}));
   if(revision!==shopRenderRevision||!node.isConnected)return;
   const entries=[...real,...muse.filter(x=>x.real),...demos.map(x=>({...x,key:x.url})),...muse.filter(x=>!x.real)].filter((x,i,a)=>a.findIndex(y=>y.key===x.key)===i);
   // A cinematic demonstration needs an actual playable video first, not a cover alone.
   if(SCENE_PRODUCTS.has(format))entries.sort((a,b)=>Number(Boolean(b.video))-Number(Boolean(a.video)));
   if(event==='wedding')entries.sort((a,b)=>Number(Boolean(b.real))-Number(Boolean(a.real)));
   if(event==='wedding'&&format==='infinite'){const ana=demos.find(x=>x.url.includes('casamento-de-ana-paula-carlos-roberto'));if(ana)entries.splice(0,entries.length,{...ana,key:ana.url});}
   // Prefer an explicitly selected full portfolio link over a gallery clip, but retain authorized API examples.
   if(!real.length&&demos.some(x=>x.catalogLink))entries.sort((a,b)=>Number(Boolean(b.catalogLink))-Number(Boolean(a.catalogLink)));
   if(!entries.length){node.innerHTML='<p class="shop-example-note">Ainda não há exemplos publicados para esta celebração e formato. A capa é ilustrativa; sua criação será personalizada.</p>';continue;}
   const fullLink=node.closest('.shop-detail')?.querySelector('.shop-full-demo');
   if(fullLink)fullLink.hidden=entries[0].url!==fullLink.getAttribute('href')||!entries[0].video;
   const icon='<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/><g class="muse-muted"><path d="m16 9 6 6m0-6-6 6"/></g><g class="muse-audible"><path d="M15 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/></g></svg>';
   const markup=(x,primary=false)=>'<article class="'+(x.real?'shop-real-card':'shop-demo-card')+(primary?' shop-detail-preview':'')+'">'+(x.video?'<div class="shop-video-frame"><video '+(primary?'':'controls ')+'playsinline muted loop preload="'+(primary?'metadata':'none')+'" '+(x.preview?'poster="'+clean(x.preview)+'" ':'')+'src="'+clean(x.video)+'"></video>'+(primary?'<div class="shop-preview-controls"><button class="shop-preview-play" type="button" aria-label="Reproduzir vídeo">▶</button><button class="shop-sound" type="button" data-action="shop-sound" aria-label="Ativar som" aria-pressed="false">'+icon+'</button></div>':'')+'</div>':x.preview?'<img src="'+clean(x.preview)+'" loading="lazy" decoding="async" alt="Exemplo de convite">':'')+'<strong>'+clean(x.title)+'</strong><small>'+(x.type==='clip'?(x.real?'Trecho de trabalho realizado':'Trecho de modelo demonstrativo'):x.type==='reference'?'Referência de formato semelhante':x.real?'Criação Libri autorizada':x.type==='reel'?'Trabalho do portfólio':'Modelo demonstrativo')+'</small>'+((x.video&&x.url===x.video)?'<a class="shop-video-fallback" href="'+clean(x.url)+'" target="_blank" rel="noopener noreferrer" hidden>Abrir vídeo</a>':(fullLink&&!fullLink.hidden&&x.url===fullLink.getAttribute('href')?'':'<a href="'+clean(x.url)+'" target="_blank" rel="noopener noreferrer">'+(x.type==='reference'?'Abrir referência de formato':x.real?'Abrir exemplo completo':x.type==='reel'?'Abrir apresentação em vídeo':'Abrir convite completo')+' <span aria-hidden="true">↗</span></a>'))+'</article>';
   const additional=demos.filter(x=>x.catalogLink&&x.url!==entries[0].url);
   const extraLinks=additional.length?'<div class="shop-extra-demo-links">'+additional.map(x=>'<p><a class="shop-link" href="'+clean(x.url)+'" target="_blank" rel="noopener noreferrer">'+clean(x.title)+' · '+(x.type==='reference'?'Abrir referência':'Abrir exemplo completo')+' <span aria-hidden="true">↗</span></a></p>').join('')+'</div>':'';
   node.innerHTML='<details open><summary>Convite em ação</summary><div class="shop-example-gallery">'+markup(entries[0],true)+'</div>'+extraLinks+'</details>';
   const primary=node.querySelector('.shop-detail-preview video'),sound=node.querySelector('.shop-sound'),play=node.querySelector('.shop-preview-play');
   const reflect=()=>{if(!primary)return;if(sound?.isConnected){sound.setAttribute('aria-pressed',String(!primary.muted));sound.setAttribute('aria-label',primary.muted?'Ativar som':'Silenciar');}if(play?.isConnected){play.textContent=primary.paused?'▶':'Ⅱ';play.setAttribute('aria-label',primary.paused?'Reproduzir vídeo':'Pausar vídeo');}};
   if(primary){
     primary.muted=true;primary.autoplay=!matchMedia('(prefers-reduced-motion: reduce)').matches;
     if(primary.autoplay)primary.play().catch(()=>{});
     play?.addEventListener('click',()=>{if(primary.paused)primary.play().catch(()=>{});else primary.pause();});
     for(const event of ['play','pause','volumechange'])primary.addEventListener(event,reflect);
     reflect();
   }
   node.querySelectorAll('video').forEach(v=>{
     const frame=v.closest('.shop-video-frame');
     const fit=()=>{if(v.videoWidth&&v.videoHeight&&frame){const r=v.videoWidth/v.videoHeight;frame.style.setProperty('--preview-ratio',String(r));frame.classList.add('has-ratio');}};
     v.addEventListener('loadedmetadata',fit);if(v.readyState>=1)fit();
     const onError=()=>{if(!v.isConnected||!frame)return;const poster=v.getAttribute('poster');const fallback=v.closest('article')?.querySelector('.shop-video-fallback');if(fallback)fallback.hidden=false;frame.replaceChildren();if(poster){const img=new Image();img.src=poster;img.alt='Prévia do convite';img.addEventListener('error',()=>img.remove(),{once:true});frame.append(img);}const notice=document.createElement('p');notice.className='shop-example-note';notice.textContent='Não foi possível reproduzir aqui. Abra o exemplo pelo link abaixo.';frame.append(notice);};
     v.addEventListener('error',onError,{once:true});if(v.error)onError();
   });
   node.querySelectorAll('.shop-demo-card img,.shop-real-card img').forEach(img=>{img.addEventListener('error',()=>img.remove(),{once:true});if(img.complete&&!img.naturalWidth)img.remove();});
 }
 if(root.querySelector('[data-shop-examples]'))shopAudioIntent=false;
}
function shopConfig(){
 const p=currentProduct();if(!p)return '';
 const variants=p.variants.slice().sort((a,b)=>Number(a.sceneCount||0)-Number(b.sceneCount||0));
 if(variants.length<=1)return '';
 return '<section class="shop-detail-section shop-scene-section"><h2>Escolha suas cenas</h2><p>Cada cena é um trecho animado da história, criado de acordo com o tema e o briefing. A abertura já está inclusa. Escolha a quantidade que deseja; os valores abaixo são totais.</p><fieldset class="shop-inline-scenes"><legend class="shop-scene-legend">Quantidade e preço total</legend>'+variants.map(v=>'<label><input type="radio" name="shop-inline-scene" value="'+clean(v.code)+'" '+(v.code===state.variantCode?'checked':'')+'><span><strong>'+clean(v.sceneCount?v.sceneCount+(Number(v.sceneCount)===1?' cena':' cenas'):v.name)+'</strong>'+(Number(v.sceneCount)===3?'<small class="shop-bestseller">Mais vendido · curto</small>':Number(v.sceneCount)===6?'<small class="shop-bestseller">Mais vendido · longo</small>':'')+'</span><b>'+money(v.priceCents)+'</b></label>').join('')+'</fieldset><select id="shop-variant" hidden aria-hidden="true" tabindex="-1"><option value="">Selecione uma opção</option>'+variants.map(v=>'<option value="'+clean(v.code)+'" '+(v.code===state.variantCode?'selected':'')+'>'+clean(v.name)+'</option>').join('')+'</select></section>';
}
function shopDeliveryModels(event){const key=event;event=shopEventBase(event);const models=[];for(const p of catalog?.products||[]){if(!PRODUCTS[p.code]||!commercialEventAllowed(p.code,event,shopEventDef(key)?.[3]||''))continue;for(const v of p.variants)models.push({label:PRODUCTS[p.code].title+(v.sceneCount?' · '+v.sceneCount+' cenas':'')+' · '+money(v.priceCents),item:{productCode:p.code,variantCode:v.code,addonCodes:[]}});}for(const p of ateliePackages.filter(x=>x.purchaseAvailable&&x.variantCode))models.push({label:'Identidade Visual · '+p.name+' · '+money(p.priceCents),item:{productCode:'atelie_'+p.code,variantCode:p.variantCode,addonCodes:[]}});for(const p of retrosPackages.filter(x=>x.previewAvailable&&x.variantCode))models.push({label:'Retrospectiva · '+p.name+' · '+money(p.previewPriceCents),item:{productCode:p.productCode,variantCode:p.variantCode,addonCodes:[]}});return models;}
function mountShopDelivery(context,items){bindShopDelivery(root,{date:cartEventDate,eventType:context==='home'?'':state.eventType,items,request,context,modelsForEvent:shopDeliveryModels,eventBase:shopEventBase,eventSubtype:key=>context==='home'?shopEventDef(key)?.[3]||'':state.eventSubtype,homeSelection:homeDeliverySelection,onHomeSelection:value=>{homeDeliverySelection=value;},onDate:date=>{cartEventDate=date;save();}});}
// Browser history stores only catalogue selection identifiers, no customer or payment data.
const initialShopMarker=history.state?.libriStoreHistory;
const shopHistorySession=typeof initialShopMarker?.session==='string'?initialShopMarker.session:String(Date.now())+'-'+Array.from(crypto.getRandomValues(new Uint32Array(2))).join('-');
const shopHistoryEntries=new Map();
let shopHistorySequence=Number.isSafeInteger(initialShopMarker?.id)?initialShopMarker.id:0,shopHistoryCurrent=null,shopHistoryRestoring=false,shopCheckoutPop=null,shopCheckoutLeaving=false;
const shopSelectionKeys=['eventType','eventSubtype','creation','intent','productCode','variantCode','addonCodes','ateliePackage','step','offerFinished','dismissed','addonQuestion','entryProductCode','entryViewExamples','entrySceneCount'];
function shopSnapshot(view){
 const selection={};for(const k of shopSelectionKeys)if(state[k]!==undefined)selection[k]=JSON.parse(JSON.stringify(state[k]));
 const routeKey=[view,...(view==='detail'?[shopFamily,shopCode,activeShopEvent()]:view==='catalog'?[shopFamily,activeShopEvent()]:view==='browse'?[shopBrowseFilter]:view==='events'||view==='subtype'?[shopFamily,shopEntry]:[])].join('|');
 return {view,routeKey,selection,family:shopFamily,code:shopCode,entry:shopEntry,filter:shopBrowseFilter,returnView:shopReturnView};
}
function readShopMarker(marker){
 if(marker?.session!==shopHistorySession||!Number.isSafeInteger(marker.id)||!marker.snapshot)return null;
 const s=marker.snapshot;
 if(!['home','events','subtype','browse','catalog','detail','cart','contact','addons','checkout'].includes(s.view)||!s.selection||!['','invitation','identity','retrospective'].includes(s.family))return null;
 const selection={};for(const k of shopSelectionKeys)if(Object.hasOwn(s.selection,k))selection[k]=s.selection[k];
 return {...s,selection,prior:Number.isSafeInteger(s.prior)?s.prior:null};
}
function shopHistoryUrl(view){
 const url=new URL(location.href);url.pathname='/loja';url.searchParams.set('lojaEtapa',view);url.searchParams.delete('fluxo');url.searchParams.delete('modelo');url.searchParams.delete('cenas');
 if(view==='browse'||view==='catalog'){const occasion=view==='browse'?shopBrowseFilter:activeShopEvent();url.searchParams.set('catalogo',({invitation:'convites',identity:'identidade',retrospective:'retrospectivas'})[shopFamily]||'convites');if(occasion)url.searchParams.set('ocasiao',occasion);else url.searchParams.delete('ocasiao');}
 else{url.searchParams.delete('catalogo');url.searchParams.delete('ocasiao');}
 if(view==='detail'&&shopFamily==='invitation'&&SCENE_PRODUCTS.has(shopCode)&&shopCode===state.productCode){
  url.searchParams.set('modelo',shopCode);const occasion=activeShopEvent();if(shopEventDef(occasion))url.searchParams.set('ocasiao',occasion);
  const scenes=Number(currentVariant()?.sceneCount);if(Number.isInteger(scenes)&&scenes>0)url.searchParams.set('cenas',String(scenes));
 }
 if(['cart','contact','addons','checkout'].includes(view))url.searchParams.set('sacola','1');else url.searchParams.delete('sacola');
 return url;
}
function markShopHistory(view){
 if(legacyCommercial||shopHistoryRestoring)return;
 const snapshot=shopSnapshot(view),previous=shopHistoryEntries.get(shopHistoryCurrent);
 if(previous?.routeKey===snapshot.routeKey){const saved={...snapshot,prior:previous.prior};shopHistoryEntries.set(shopHistoryCurrent,saved);history.replaceState({libriStoreHistory:{session:shopHistorySession,id:shopHistoryCurrent,snapshot:saved}},'',shopHistoryUrl(view));return;}
 const id=++shopHistorySequence,first=shopHistoryCurrent===null,saved={...snapshot,prior:shopHistoryCurrent},marker={libriStoreHistory:{session:shopHistorySession,id,snapshot:saved}};const url=shopHistoryUrl(view);
 shopHistoryEntries.set(id,saved);shopHistoryCurrent=id;
 if(first)history.replaceState(marker,'',url);else history.pushState(marker,'',url);
}
function shopBack(){
 if(shopHistoryRestoring)return;
 if(shopHistoryEntries.get(shopHistoryCurrent)?.prior!=null)history.back();
 else if(shopView==='detail')shopNavigate(shopFamily==='invitation'&&isChildEvent(state.eventType,state.eventSubtype)?'events':shopReturnView==='browse'?'browse':'catalog');
 else if(shopView==='catalog'||shopView==='subtype')shopNavigate('events');
 else shopNavigate('home');
}
async function restoreShopHistory(id){
 const target=shopHistoryEntries.get(id);if(!target||shopHistoryRestoring)return;
 shopHistoryRestoring=true;shopHistoryCurrent=id;cartRevision++;shopRenderRevision++;
 try{
  modalClose();const oldEvent=state.eventType,oldSubtype=state.eventSubtype,hasCart=state.cartItems.length>0;
  for(const k of shopSelectionKeys)if(target.selection[k]!==undefined)state[k]=JSON.parse(JSON.stringify(target.selection[k]));
  const conflicting=hasCart&&!sameCelebration(oldEvent,oldSubtype,state.eventType,state.eventSubtype);
  if(hasCart){state.eventType=oldEvent;state.eventSubtype=normalizedEventSubtype(oldEvent,oldSubtype);restoreCartCelebration();}
  shopFamily=target.family;shopCode=target.code;shopEntry=target.entry;shopBrowseFilter=target.filter;shopReturnView=target.returnView;shopError='';quote=null;liveQuoteKey='';
  if(['cart','contact','addons','checkout'].includes(target.view)){
   shopView='';await openCart();if(target.view==='contact'&&cartQuote&&state.cartItems.length)renderShopEarlyContact();if(target.view==='addons'&&cartQuote&&state.cartItems.length)renderShopAddons({resetScroll:true});
   if(target.view==='checkout'){
    const saved={...shopSnapshot(state.cartItems.length?'cart':'home'),prior:target.prior};
    shopHistoryEntries.set(id,saved);const url=new URL(location.href);url.pathname='/loja';url.searchParams.set('lojaEtapa',saved.view);if(saved.view!=='cart')url.searchParams.delete('sacola');
    history.replaceState({libriStoreHistory:{session:shopHistorySession,id,snapshot:saved}},'',url);
   }
  }
  else{
   shopView=target.view;
   if(conflicting&&(shopView==='catalog'||shopView==='detail'||shopView==='subtype')){shopView=shopFamily==='invitation'?'browse':'home';shopEntry='';}
   if(shopView==='detail'&&shopFamily==='invitation'&&currentVariant()){try{await refreshQuote();}catch(e){shopError=e.message;}}
   save();renderShop();
   if(conflicting&&target.view!==shopView)root.querySelector('.shop-shell')?.insertAdjacentHTML('afterbegin','<p role="status" class="shop-empty-bag">Sua sacola pertence à celebração atual. Você pode explorar os outros modelos sem perder a seleção.</p>');
   window.scrollTo(0,0);
  }
 }finally{shopHistoryRestoring=false;shopCheckoutLeaving=false;}
}
window.addEventListener('popstate',event=>{
 if(legacyCommercial||shopHistoryCurrent===null)return;
 const marker=event.state?.libriStoreHistory;
 const saved=readShopMarker(marker);if(!saved)return;
 shopHistoryEntries.set(marker.id,saved);shopHistorySequence=Math.max(shopHistorySequence,marker.id);
 if(marker.id===shopHistoryCurrent)return;
 if(shopHistoryEntries.get(shopHistoryCurrent)?.view==='checkout'&&!shopCheckoutLeaving){
  const back=root.querySelector('[data-v3-checkout="back"]');
  if(!back||back.disabled){history.forward();return;}
  shopCheckoutPop=marker.id;back.click();return;
 }
 void restoreShopHistory(marker.id).catch(e=>message(e.message));
});
let shopMuseGallery=null;
function visibleShopPortfolio(filter='',home=false,additional=[]){
 const entries=museGalleryClips(additional).filter(x=>x.type==='clip'&&(!filter||x.event===filter)&&(home||x.family==='invitation'));
 return shopPortfolio(entries,{home,filtered:!!filter});
}
async function loadShopGeneralGallery(revision){
 if(!shopMuseGallery)shopMuseGallery=loadMuseClips();
 const muse=await shopMuseGallery;if(revision!==shopRenderRevision||!['home','browse','catalog'].includes(shopView))return;
 const old=root.querySelector('.shop-portfolio');if(!old)return;const template=document.createElement('template');template.innerHTML=visibleShopPortfolio(shopView==='browse'?shopBrowseFilter:shopView==='catalog'?activeShopEvent():'',shopView==='home',muse);const next=template.content.firstElementChild;if(next){old.replaceWith(next);mountShopPortfolio(root);}
}
function renderShop(){
 hideBasket();setShopMode(true);const revision=++shopRenderRevision;
 const stage=storefrontStage(shopView);if(stage)trackStoreStage(stage);
 let html;
 if(shopView==='home')html=shopHome(servicePrice,(storefrontSettings.featured??['cinematic_video','cinematic_interactive']).flatMap(code=>{const p=getProduct(code);if(!p?.variants.length)return [];const prices=p.variants.map(v=>Number(v.priceCents));return [{code,name:PRODUCTS[code].title,description:formatShort[code],price:prices.length>1?startingPrice(prices):money(prices[0])}];}),storefrontSettings,shopDeliveryHtml(cartEventDate,'home',SHOP_EVENTS),visibleShopPortfolio('',true));
 else if(shopView==='browse')html=shopBrowse(SHOP_EVENTS,shopBrowseFilter,groupCinematics(shopFormatOrder.slice().sort(shopPriceOrder).flatMap(code=>{const p=getProduct(code);const event=shopBrowseFilter||SHOP_EVENTS.find(([key])=>shopEventAllowed(code,key))?.[0];if(!p?.variants.length||!event||!shopEventAllowed(code,event))return [];const prices=p.variants.map(v=>Number(v.priceCents));return [{code,event,name:PRODUCTS[code].title,description:formatShort[code],price:prices.length>1?startingPrice(prices):money(prices[0])}];})),visibleShopPortfolio(shopBrowseFilter));
 else if(shopView==='events')html=shopEvents(shopFamily,shopEntry?SHOP_EVENTS.filter(x=>shopEventAllowed(shopEntry,x[0])):SHOP_EVENTS);
 else if(shopView==='subtype'){
 const choices=state.eventType==='other'?[...(!shopEntry||shopEventAllowed(shopEntry,'birthday_adult')?[['birthday_adult','Aniversário adulto']]:[]),...(!shopEntry||shopEventAllowed(shopEntry,'celebration')?EVENT_SUBTYPES.celebration.map(([value,label])=>['celebration:'+value,label]):[]),...EVENT_SUBTYPES.other]:EVENT_SUBTYPES[state.eventType]||[];
 html=shopHeading(labelForEvent(),'Qual é a celebração?')+'<div class="shop-options">'+choices.map(x=>'<button class="shop-option" data-action="shop-subtype" data-value="'+clean(x[0])+'">'+clean(x[1])+' <span>›</span></button>').join('')+'</div>';
 }
 else if(shopView==='catalog')html=shopCatalogue(shopFamily,activeShopEvent(),shopFamily==='invitation'?groupCinematics(shopItems()):shopItems())+(shopFamily==='invitation'?visibleShopPortfolio(activeShopEvent()):'');
 else if(shopView==='detail'&&shopCode==='cinematic'&&shopFamily==='invitation'){
 html=shopCinematicChoice(activeShopEvent(),shopCinematicOptions());
 }
 else if(shopView==='detail'){
 const item=shopItems().find(x=>x.code===shopCode);if(!item){shopView='catalog';renderShop();return;}
 if(!simulationMode)trackStoreModel(shopFamily==='invitation'?item.code:item.coverCode,'view');
 const includes=shopFamily==='identity'?(item.source.scopeApproved?item.source.includedItems.map(eventAtelieCopy):[]):shopFamily==='retrospective'?(item.source.included||[]):(INVITATION_INCLUDES[item.code]||[]);
 const priced=shopFamily==='invitation'&&quote&&liveQuoteKey===quoteKey()?money(quote.totalCents):item.price;
 html=shopDetail({family:shopFamily,event:activeShopEvent(),item,includes,configuration:shopFamily==='invitation'?shopConfig():shopFamily==='retrospective'?'<p class="shop-detail-section">Até '+Number(item.source.maxVideoSeconds)+' segundos por vídeo; '+Number(item.source.maxTotalVideoSeconds)/60+' minutos de material bruto no total.</p>':'',price:priced,available:item.available&&(shopFamily!=='invitation'||Boolean(currentVariant()&&quote&&liveQuoteKey===quoteKey())),needsScenes:item.available&&shopFamily==='invitation'&&SCENE_PRODUCTS.has(item.code)&&!Boolean(currentVariant()&&quote&&liveQuoteKey===quoteKey()),showScenePrice:shopFamily==='invitation'&&SCENE_PRODUCTS.has(item.code),error:shopError,delivery:'',cinematicOptions:shopFamily==='invitation'&&SCENE_PRODUCTS.has(item.code)?shopCinematicOptions():[]});
 }else{shopView='home';renderShop();return;}
 root.innerHTML='<section class="shop-shell" data-shop-view="'+clean(shopView)+'">'+(shopView!=='home'?'<button type="button" class="shop-nav-back" data-action="shop-back">← Voltar</button>':'')+html+'</section>';markShopHistory(shopView);
 root.setAttribute('aria-busy','false');shopBag();
 void loadShopArt(revision);
 if(shopView==='home'||shopView==='browse'||(shopView==='catalog'&&shopFamily==='invitation'))void loadShopGeneralGallery(revision);
 if(shopView==='home'){mountShopTestimonials(root);mountShopDelivery('home',[]);}mountShopPortfolio(root);
 root.querySelectorAll('input[name="shop-inline-scene"]').forEach(radio=>radio.addEventListener('change',()=>{const select=root.querySelector('#shop-variant');if(radio.checked&&select){select.value=radio.value;select.dispatchEvent(new Event('change'));}}));
 root.querySelector('#shop-variant')?.addEventListener('change',async ev=>{
 const select=ev.target,value=select.value,button=root.querySelector('[data-shop-purchase]'),price=root.querySelector('.shop-detail-price'),purchase=root.querySelector('.shop-purchase');if(!button)return;
 const prev=state.variantCode;const radios=[...root.querySelectorAll('input[name="shop-inline-scene"]')];radios.forEach(r=>r.disabled=true);select.disabled=true;button.disabled=true;button.textContent='Conferindo valor…';root.setAttribute('aria-busy','true');
 let error='';try{if(!value){state.variantCode='';quote=null;liveQuoteKey='';}else{if(!currentProduct()?.variants.some(v=>v.code===value))throw new Error('Selecione uma configuração válida.');state.variantCode=value;await refreshQuote();}save();}
 catch(e){state.variantCode=prev;select.value=prev;quote=null;liveQuoteKey='';error=e.message||'Não foi possível conferir o valor.';}
 if(revision!==shopRenderRevision||!select.isConnected)return;
 const ready=Boolean(currentVariant()&&quote&&liveQuoteKey===quoteKey()),chooseScenes=SCENE_PRODUCTS.has(state.productCode)&&!ready;button.disabled=!ready&&!chooseScenes;button.textContent=ready?'Continuar':chooseScenes?'Escolher quantidade de cenas ↑':'Indisponível';button.removeAttribute('aria-haspopup');select.disabled=false;radios.forEach(r=>{r.disabled=false;r.checked=r.value===state.variantCode;});
 if(price)price.textContent=ready?money(quote.totalCents):shopItems().find(x=>x.code===shopCode)?.price||'';const total=root.querySelector('.shop-purchase-price');if(total)total.textContent=ready?money(quote.totalCents):'Escolha as cenas';
 root.querySelector('.shop-error')?.remove();if(error){const p=document.createElement('p');p.className='shop-error';p.setAttribute('role','alert');p.textContent=error;purchase?.prepend(p);}

 markShopHistory(shopView);root.setAttribute('aria-busy','false');radios.find(r=>r.checked)?.focus({preventScroll:true});
 });
}
function shopNavigate(view){shopError='';shopView=view;renderShop();window.scrollTo(0,0);}
async function openShopDetail(code,requestedScenes=0){
 if(code==='cinematic'&&shopFamily==='invitation'){if(!shopCinematicOptions().length)return;shopCode=code;shopError='';state.creation='invitation';state.intent='story';state.productCode='';state.variantCode='';state.addonCodes=[];quote=null;liveQuoteKey='';directCatalogSelection=true;shopView='detail';save();renderShop();window.scrollTo(0,0);return;}
 const item=shopItems().find(x=>x.code===code);if(!item)return;
 shopCode=code;shopError='';
 if(shopFamily==='invitation'){
  const p=getProduct(code);state.creation='invitation';state.intent=SCENE_PRODUCTS.has(code)?'story':'simple';state.productCode=code;state.variantCode=p.variants.length===1?p.variants[0].code:(SCENE_PRODUCTS.has(code)&&requestedScenes?p.variants.find(v=>Number(v.sceneCount)===requestedScenes)?.code||'':'');state.addonCodes=[];state.dismissed=[];state.addonQuestion=0;state.offerFinished=true;quote=null;liveQuoteKey='';if(state.variantCode)try{await refreshQuote();}catch(e){shopError=e.message;}
 }else if(shopFamily==='identity'){state.creation='identity';state.ateliePackage=code;}
 else state.creation='retrospective';
 directCatalogSelection=true;shopView='detail';save();renderShop();window.scrollTo(0,0);
}
async function shopChooseCategory(key){const def=shopEventDef(key);if(!def)return;return shopEventChosen(def[2],def[3]||(state.eventType===def[2]?state.eventSubtype||'':''),key);}
async function shopEventChosen(value,subtype='',categoryKey=''){
 restoreCartCelebration();subtype=normalizedEventSubtype(value,subtype);
 if(state.cartItems.length&&state.eventType&&!sameCelebration(state.eventType,state.eventSubtype,value,subtype)){pendingShopEvent={value,subtype,categoryKey};modalRoot.innerHTML='<div class="v3-modal-card" role="dialog" aria-modal="true" aria-labelledby="shop-change-title" tabindex="-1"><h2 id="shop-change-title">Trocar de celebração?</h2><p>Sua sacola atual pertence a outra celebração. Você pode voltar a ela ou começar uma nova seleção.</p><div class="v3-modal-actions"><button type="button" class="v3-btn v3-btn-primary" data-action="shop-keep-cart">Manter celebração e ver sacola</button><button type="button" class="v3-btn v3-btn-secondary" data-action="shop-new-event" data-value="'+clean(categoryKey||value)+'">Começar nova celebração e limpar sacola</button><button type="button" class="v3-btn v3-btn-text" data-action="close-modal">Cancelar</button></div></div>';modalRoot.hidden=false;modalRoot.querySelector('[role="dialog"]')?.focus();return;}
 if(state.eventType!==value||state.eventSubtype!==subtype){resetEarlyContact();cartEventDate='';cartExtrasCatalog=Object.create(null);state.eventType=value;state.eventSubtype=subtype;state.productCode='';state.variantCode='';state.addonCodes=[];state.ateliePackage='';quote=null;liveQuoteKey='';}
 if(state.cartItems.length&&!state.cartCelebration)state.cartCelebration={eventType:value,eventSubtype:subtype};
 shopBrowseFilter=categoryKey||activeShopEvent();state.shopBrowseFilter=shopBrowseFilter;
 save();if(!simulationMode)trackStoreStage('servico');
 if(EVENT_SUBTYPES[value]&&!subtype){shopNavigate('subtype');return;}
 if(shopEntry&&shopFamily==='invitation'&&!shopEventAllowed(shopEntry,activeShopEvent())){shopEntry='';state.entryProductCode='';state.entryViewExamples=false;}
 if(shopEntry){const entry=shopEntry;shopEntry='';const scenes=state.entryProductCode===entry?state.entrySceneCount:0;state.entryProductCode='';state.entrySceneCount=0;const show=state.entryViewExamples;state.entryViewExamples=false;await openShopDetail(entry,scenes);if(show){await shopGallery(state.eventType);await loadShopArt(shopRenderRevision);const examples=root.querySelector('.shop-examples details');if(examples){examples.open=true;examples.scrollIntoView({block:'start'});}}return;}
 if(shopFamily==='invitation'&&isChildEvent(value,subtype)){await openShopDetail('cinematic');return;}
 shopNavigate('catalog');
}
function openShopScenePicker(){
 const product=currentProduct();if(!product||!SCENE_PRODUCTS.has(product.code))return;
 const variants=product.variants.slice().sort((a,b)=>Number(a.sceneCount)-Number(b.sceneCount));
 if(!variants.length)return;
 modalRoot.innerHTML='<div class="v3-modal-card shop-scene-dialog" role="dialog" aria-modal="true" aria-labelledby="shop-scene-title" tabindex="-1"><span class="shop-offer-kicker">PERSONALIZE SEU CONVITE</span><h2 id="shop-scene-title">Quantas cenas você deseja?</h2><p>Cada cena é uma parte animada da história do seu convite. Quanto mais cenas, mais completa será a história. A abertura já está incluída.</p><fieldset class="shop-scene-options"><legend>Escolha a quantidade e o valor</legend>'+variants.map(v=>'<label><input type="radio" name="shop-scene-choice" value="'+clean(v.code)+'" '+(v.code===state.variantCode?'checked':'')+'><span>'+Number(v.sceneCount)+(Number(v.sceneCount)===1?' cena':' cenas')+(sceneRecommendation(v.sceneCount)?'<small class="shop-scene-recommendation">'+clean(sceneRecommendation(v.sceneCount))+'</small>':'')+'</span><strong>'+money(v.priceCents)+'</strong></label>').join('')+'</fieldset><div class="shop-scene-actions"><button type="button" class="v3-btn v3-btn-primary" data-action="shop-scene-confirm" '+(!variants.some(v=>v.code===state.variantCode)?'disabled':'')+'>Adicionar à sacola</button><button type="button" class="v3-btn v3-btn-secondary" data-action="close-modal">Voltar ao convite</button></div></div>';
 modalRoot.hidden=false;const dialog=modalRoot.querySelector('.shop-scene-dialog');
 dialog.querySelectorAll('input').forEach(input=>input.addEventListener('change',()=>{dialog.querySelector('[data-action="shop-scene-confirm"]').disabled=false;}));
 dialog.focus({preventScroll:true});
}
async function confirmShopScenes(){
 const dialog=modalRoot.querySelector('.shop-scene-dialog'),product=state.productCode,variant=dialog?.querySelector('input:checked')?.value,event=state.eventType;
 if(!dialog||!variant||!currentProduct()?.variants.some(v=>v.code===variant))return;
 const button=dialog.querySelector('[data-action="shop-scene-confirm"]');button.disabled=true;button.textContent='Conferindo valor…';
 dialog.querySelectorAll('input').forEach(x=>x.disabled=true);
 try{
  const result=await priceFor(product,variant,state.addonCodes);
  if(!dialog.isConnected||shopView!=='detail'||state.productCode!==product||state.eventType!==event)return;
  state.variantCode=variant;quote=result;liveQuoteKey=quoteKey();save();modalClose();renderShop();await handleShopAction('shop-add');
 }catch(e){
  if(!dialog.isConnected)return;
  dialog.querySelector('[role="alert"]')?.remove();const note=document.createElement('p');note.setAttribute('role','alert');note.textContent=e.message||'Não foi possível conferir o valor. Tente novamente.';dialog.querySelector('.shop-scene-actions').before(note);
  dialog.querySelectorAll('input').forEach(x=>x.disabled=false);button.disabled=false;button.textContent='Adicionar à sacola';
 }
}
async function handleShopAction(action,value){
 if(action==='shop-scene-confirm'){await confirmShopScenes();return true;}
 if(action==='shop-sound'){const v=root.querySelector('.shop-detail-preview video');if(v){v.muted=!v.muted;if(!v.muted&&v.paused)v.play().catch(()=>{v.muted=true;});}return true;}
 if(['shop-detail','shop-feature'].includes(action)||(['shop-event','shop-subtype'].includes(action)&&shopEntry))shopAudioIntent=true;
 if(action==='shop-play-example'){if(!/^\/api\/v2\/gallery\/\d+\/media$/.test(value)&&!shopPublicDemos.some(x=>x.video===value)&&shopVideoOnly.video!==value)return true;modalRoot.innerHTML='<div class="v3-modal-card shop-example-player" role="dialog" aria-modal="true" aria-label="Exemplo de convite" tabindex="-1"><button type="button" class="shop-player-close" data-action="close-modal" aria-label="Fechar vídeo">×</button><video controls playsinline autoplay src="'+clean(value)+'"></video></div>';modalRoot.hidden=false;modalRoot.querySelector('[role="dialog"]')?.focus();modalRoot.querySelector('video')?.play().catch(()=>{});return true;}

 if(action==='shop-back'){shopBack();return true;}
 if(action==='shop-keep-cart'){modalClose();shopEntry='';shopView='';await openCart();return true;}
 if(action==='shop-new-event'){const pending=pendingShopEvent;if(!pending)return true;pendingShopEvent=null;modalClose();state.cartItems=[];state.shopUpsellReviewed=false;state.sceneUpsellReviewed=false;cartQuote=null;cartError='';cartEventDate='';homeDeliverySelection={eventType:'',modelKey:''};resetEarlyContact();save();await shopEventChosen(pending.value,pending.subtype,pending.categoryKey);return true;}
 if(action==='shop-bag'){if(root.querySelector('[data-shop-view="cart"]'))return true;if(state.cartItems.length){shopView='';setShopMode(false);await openCart();}else{shopNavigate('home');root.querySelector('.shop-shell')?.insertAdjacentHTML('afterbegin','<p class="shop-empty-bag" role="status">Sua sacola está vazia. Explore nossas coleções.</p>');}return true;}
 if(action==='shop-home'){shopEntry='';shopFamily='';shopNavigate('home');return true;}
 if(action==='shop-browse'){shopFamily='invitation';shopEntry='';shopBrowseFilter='';shopNavigate('browse');return true;}
 if(action==='shop-filter'){if(value&&!shopEventDef(value))return true;shopBrowseFilter=value;state.shopBrowseFilter=value;save();renderShop();return true;}
 if(action==='shop-contact'){const contact=document.getElementById('shop-whatsapp');if(contact?.href&&!contact.hidden)window.open(contact.href,'_blank','noopener,noreferrer');else window.open('https://www.instagram.com/libriconvites/','_blank','noopener,noreferrer');return true;}
 if(action==='shop-hero'){shopReturnView='catalog';shopFamily='invitation';shopEntry='';if(state.eventType)shopNavigate('catalog');else shopNavigate('events');return true;}
 if(action==='shop-feature'){shopReturnView=shopView==='browse'?'browse':'catalog';if(value!=='cinematic'&&(!PRODUCTS[value]||!getProduct(value)?.variants.length))return true;shopFamily='invitation';shopEntry=value;if(shopView==='browse'&&shopBrowseFilter&&shopEventAllowed(value,shopBrowseFilter)){await shopChooseCategory(shopBrowseFilter);return true;}if(shopView!=='browse'&&state.eventType&&shopEventAllowed(value,activeShopEvent())){shopEntry='';await openShopDetail(value);}else shopNavigate('events');return true;}
 if(action==='shop-family'){shopReturnView='catalog';if(value==='invitation'){restoreCartCelebration();shopFamily='invitation';shopEntry='';state.entryProductCode='';state.entryViewExamples=false;shopBrowseFilter='';shopNavigate('events');return true;}if(!['identity','retrospective'].includes(value))return true;shopFamily=value;shopEntry='';if(state.eventType)shopNavigate('catalog');else shopNavigate('events');return true;}
 if(action==='shop-events'){shopNavigate('events');return true;}
 if(action==='shop-event'){if(value==='other'&&(!shopEntry||shopEventAllowed(shopEntry,value)))await shopEventChosen('other','','other');else if(shopEventDef(value)&&(!shopEntry||shopEventAllowed(shopEntry,value)))await shopChooseCategory(value);return true;}
 if(action==='shop-subtype'){
 if(value==='birthday_adult'&&state.eventType==='other'&&(!shopEntry||shopEventAllowed(shopEntry,value)))await shopChooseCategory(value);
 else if(state.eventType==='other'&&value.startsWith('celebration:')&&(!shopEntry||shopEventAllowed(shopEntry,'celebration'))&&EVENT_SUBTYPES.celebration.some(x=>x[0]===value.slice(12)))await shopEventChosen('celebration',value.slice(12),'celebration');
 else if((EVENT_SUBTYPES[state.eventType]||[]).some(x=>x[0]===value))await shopEventChosen(state.eventType,value);return true;
 }
 if(action==='shop-catalog'){shopNavigate(shopReturnView);return true;}
 if(action==='shop-cinematic-format'){if((shopCode==='cinematic'||SCENE_PRODUCTS.has(shopCode))&&shopCinematicOptions().some(x=>x.code===value)&&shopCode!==value){const count=SCENE_PRODUCTS.has(shopCode)?Number(currentVariant()?.sceneCount||0):0;await openShopDetail(value,count);}return true;}
 if(action==='shop-detail'){shopReturnView='catalog';await openShopDetail(value);return true;}
 if(action==='shop-addon'){if(!currentVariant()||!availableGroups().some(g=>g[0]===value))return true;const options=catalog.addons.filter(a=>a.group===value);if(options.length===1)await advanceGuided(value,hasGroup(value)?null:options[0].code);else openAddonGroup(value,true);return true;}
 if(action==='shop-early-back'){if(!cartAddonBusy)renderCart();return true;}
  if(action==='shop-addons-back'){if(!cartAddonBusy){cartError='';if(checkoutContactDraft.eventDate&&state.cartItems.length){renderShopEarlyContact();}else if(shopHistoryEntries.get(shopHistoryCurrent)?.prior!=null)shopBack();else renderCart();}return true;}
 if(action==='shop-extra-qty'){const inAddons=onShopAddons();const [idx,code,delta]=String(value).split('|'),index=Number(idx),item=state.cartItems[index],extra=(cartExtrasCatalog[item?.productCode]||[]).find(x=>x.code===code);if(!extra||cartAddonBusy&&!inAddons)return true;const selection=new Map((item.extras||[]).map(x=>[x.code,x.quantity]));const quantity=Math.max(0,Math.min(extra.maxQuantity,(selection.get(code)||0)+Number(delta)));if(quantity)selection.set(code,quantity);else selection.delete(code);const original=state.cartItems,proposed=original.map((x,i)=>i===index?{...x,extras:[...selection].map(([code,quantity])=>({code,quantity}))}:x);if(inAddons){queueAddonQuote(proposed);return true;}cartAddonBusy=true;try{const result=await request('/api/v3/cart/quote',{eventType:state.eventType,eventSubtype:state.eventSubtype,paymentMethod:'pix',items:proposed});if(state.cartItems===original&&state.step==='cart'&&inAddons===onShopAddons()){const scroll=window.scrollY;rememberCartDetails();state.cartItems=proposed;cartQuote=result.quote;cartError='';save();if(inAddons)renderShopAddons();else renderCart();window.scrollTo({top:scroll,behavior:'instant'});}}catch(e){if(inAddons&&onShopAddons()){cartError=e.message;renderShopAddons();}else if(!inAddons)message(e.message);}finally{cartAddonBusy=false;}return true;}
 if(action==='shop-remove-cart-addon'){const [index,code]=String(value).split('|'),item=state.cartItems[Number(index)];if(item?.addonCodes?.includes(code))await changeCartAddon(Number(index),groupCode(code),'');return true;}
 if(action==='shop-add'){
  const item=shopItems().find(x=>x.code===shopCode);if(!item?.available)return true;
  let selectionItem;if(shopFamily==='invitation'){if(SCENE_PRODUCTS.has(state.productCode)&&(!currentVariant()||!quote||liveQuoteKey!==quoteKey())){const section=root.querySelector('.shop-scene-section');if(section){section.scrollIntoView({block:'start',behavior:'smooth'});section.querySelector('input:checked,input')?.focus({preventScroll:true});}else openShopScenePicker();return true;}if(!currentVariant())return true;if(!quote||liveQuoteKey!==quoteKey())await refreshQuote();if(!quote||liveQuoteKey!==quoteKey())return true;selectionItem={productCode:state.productCode,variantCode:state.variantCode,addonCodes:[...state.addonCodes],comboCode:quote.combo?.code||''};}
  else if(shopFamily==='identity'){if(!item.source.variantCode)return true;selectionItem={productCode:'atelie_'+item.code,variantCode:item.source.variantCode,addonCodes:[]};}
  else selectionItem={productCode:item.source.productCode,variantCode:item.source.variantCode,addonCodes:[]};
  const original=state.cartItems,old=original.find(x=>cartFamily(x.productCode)===cartFamily(selectionItem.productCode));
  if(old&&(old.productCode!==selectionItem.productCode||old.variantCode!==selectionItem.variantCode)){
   const approved=await confirmShopChange({title:'Trocar serviço da sacola?',description:'O serviço anterior será substituído. Confira os itens e adicionais do novo pacote.',accept:'Substituir serviço',cancel:'Manter anterior'});
   if(!approved||state.cartItems!==original||shopView!=='detail')return true;
  }
  if(putCart(selectionItem,{replacementConfirmed:true})){shopView='';setShopMode(false);await openCart();}return true;
 }
 return false;
}

function render() {
  if(shopView){renderShop();return;}
  setShopMode(false);
  if(shouldAskName()){renderWelcome();return;}
  trackStoreStage(({event:'evento',creation:'servico',unready:'servico',atelie:'modelo','atelie-detail':'configuracao','atelie-checkout':'dados',intent:'modelo',format:'modelo',scenes:'configuracao',extras:'adicionais',review:'revisao',cart:'carrinho'})[state.step]||'evento');
  save();
  switch(state.step) {
    case 'event': renderEvent(); break;
    case 'event-subtype': renderEventSubtype();break;
    case 'creation': renderCreation(); break;
    case 'unready': renderUnready(); break;
    case 'atelie': renderAtelie(); break;
    case 'atelie-detail': renderAtelieDetail(); break;
    case 'atelie-checkout': openCart().catch(e=>message(e.message));break;
    case 'intent': renderIntent(); break;
    case 'format': renderFormats(); break;
    case 'scenes': renderScenes(); break;
    case 'extras': renderExtras(); break;
    case 'review': renderReview();openOfferModal(); break;
    case 'cart': renderCart(); break;
    default: state.step='event';renderEvent();
  }
}
let shopConfirmPending=null;
function confirmShopChange({title,description,total='',accept='Confirmar',cancel='Voltar'}){
 if(shopConfirmPending)return Promise.resolve(false);
 return new Promise(resolve=>{
  const finish=value=>{shopConfirmPending=null;modalRoot.hidden=true;modalRoot.innerHTML='';resolve(value);};
  shopConfirmPending=finish;
  modalRoot.innerHTML='<div class="v3-modal-card shop-confirm-card" role="dialog" aria-modal="true" aria-labelledby="shop-confirm-title" tabindex="-1"><h2 id="shop-confirm-title">'+clean(title)+'</h2><p>'+clean(description)+'</p>'+(total?'<div class="shop-confirm-total"><span>Total no Pix</span><strong>'+clean(total)+'</strong></div>':'')+'<div class="v3-action-row"><button type="button" class="v3-btn v3-btn-text" data-confirm-no>'+clean(cancel)+'</button><button type="button" class="v3-btn v3-btn-primary" data-confirm-yes>'+clean(accept)+'</button></div></div>';
  modalRoot.hidden=false;
  modalRoot.querySelector('[data-confirm-no]').addEventListener('click',()=>finish(false),{once:true});
  modalRoot.querySelector('[data-confirm-yes]').addEventListener('click',()=>finish(true),{once:true});
  modalRoot.querySelector('[role="dialog"]').focus({preventScroll:true});
 });
}
function modalClose() {
  if(shopConfirmPending){const finish=shopConfirmPending;finish(false);}
  shopSuggestionBatch=null;
  pendingAdd=false;
  if(modalRoot.querySelector('.v3-offer-card')&&offer&&!state.offerFinished){
    state.dismissed.push(offer.id);state.offerFinished=true;offer=null;save();
  }
  extraFlow=null;
  modalRoot.hidden = true;
  modalRoot.innerHTML = '';
}
async function showExamples(code){
 if(!getProduct(code)||!formatCodes().includes(code))return;
 modalRoot.hidden=false;modalRoot.innerHTML='<div class="v3-modal-card" role="dialog" aria-modal="true" tabindex="-1"><h2>Exemplos deste formato</h2><p class="v3-inline-loading" role="status"><span class="v3-inline-line" aria-hidden="true"></span>Preparando os exemplos…</p><button type="button" class="v3-btn v3-btn-text" data-action="close-modal">← Voltar</button></div>';
 try{
  const response=await request('/api/v2/gallery?strictEvent=1&productCode='+encodeURIComponent(code)+'&eventType='+encodeURIComponent(state.eventType));
  const cards=(response.items||[]).filter(x=>x.productCode===code&&x.eventType===state.eventType).slice(0,8).map(x=>{
    const media=/^\/api\/v2\/gallery\/\d+\/media$/.test(x.mediaPath||'')?x.mediaPath:'';
    const preview=/^\/api\/v2\/gallery\/\d+\/preview$/.test(x.previewPath||'')?x.previewPath:'';
    const url=/^https:\/\//i.test(x.externalUrl||'')?x.externalUrl:'';
    return '<article class="v3-gallery-example">'+(preview?'<img src="'+clean(preview)+'" loading="lazy" alt="Exemplo da Libri">':media&&x.mediaType==='image'?'<img src="'+clean(media)+'" loading="lazy" alt="Exemplo da Libri">':'')+
      (media&&x.mediaType==='video'?'<video controls playsinline autoplay muted loop preload="metadata" '+(preview?'poster="'+clean(preview)+'" ':'')+'src="'+clean(media)+'"></video>':'')+
      (url?'<a href="'+clean(url)+'" target="_blank" rel="noopener noreferrer">Abrir exemplo</a>':'')+
      (x.themeLabel?'<strong>'+clean(x.themeLabel)+'</strong>':'')+(x.caption?'<p>'+clean(x.caption)+'</p>':'')+'</article>';
  }).join('');
  if(modalRoot.hidden)return;
  modalRoot.innerHTML='<div class="v3-modal-card" role="dialog" aria-modal="true" aria-labelledby="v3-example-title" tabindex="-1"><h2 id="v3-example-title">'+clean(PRODUCTS[code]?.title||'Exemplos')+'</h2><p>Veja exemplos reais disponíveis deste formato. A arte do seu pedido será personalizada.</p><div class="v3-gallery-grid">'+(cards||'<p>Ainda não há exemplos publicados desse formato para esta celebração. Você pode falar com a Libri para saber mais.</p>')+'</div><button type="button" class="v3-btn v3-btn-secondary" data-action="close-modal">Voltar às opções</button></div>';
 }catch(e){if(!modalRoot.hidden)modalRoot.innerHTML='<div class="v3-modal-card" role="dialog" aria-modal="true"><p>Não foi possível carregar a galeria agora. Sua escolha foi mantida.</p><button type="button" class="v3-btn v3-btn-secondary" data-action="close-modal">← Voltar</button></div>';}
 modalRoot.querySelector('[role="dialog"]')?.focus();
}
function openAddonGroup(group,guided=false) {
  const variants = (catalog?.addons || []).filter(a => a.group === group);
  if (!variants.length) return;
  const groupItem = ADDON_GROUPS.find(x=>x[0]===group);
  const selected = state.addonCodes.find(code => groupCode(code) === group);
  const explanations = {
    save_the_date:'Escolha se prefere uma imagem sem movimento ou uma pequena animação.',
    reminder:'Escolha se prefere uma imagem sem movimento ou uma pequena animação.',
    moments:'Escolha um plano conforme a quantidade de fotos e o período em que o álbum ficará disponível. O filtro da câmera Libri está incluído.'+(hasGroup('filter')?' O filtro avulso será substituído pelo filtro incluído no álbum, e o valor será recalculado.':'') ,
    confirmation:'O convidado responde no próprio convite, e você acompanha as confirmações em um painel.',
    filter:'O filtro personalizado já vem incluído no álbum de fotos.'
  };
  modalRoot.innerHTML = '<div class="v3-modal-card" role="dialog" aria-modal="true" aria-labelledby="v3-modal-title" tabindex="-1">' +
    '<h2 id="v3-modal-title">'+clean(groupItem?.[1]||'Adicional')+'</h2><p>'+clean(explanations[group]||groupItem?.[2]||'')+'</p>' +
    '<div class="v3-modal-actions">' + variants.map(a=>{
      const extra = a.config?.photoLimit ? ' · até '+a.config.photoLimit+' fotos' : '';
      return '<button type="button" class="v3-choice '+(selected===a.code?'is-selected':'')+'" data-action="'+(guided?'guided-addon':'select-addon')+'" data-value="'+clean(a.code)+'">' +
        '<strong>'+clean(a.name)+'</strong><small>'+clean(extra || (a.code.endsWith('_animated')?'Com movimento':a.code.endsWith('_static')?'Sem movimento':''))+'</small>' +
        '<span class="v3-price">+ '+money(a.priceCents)+'</span></button>';
    }).join('') +
    (selected ? '<button class="v3-btn v3-btn-secondary" data-action="'+(guided?'guided-skip':'remove-addon')+'" data-value="'+clean(group)+'">Retirar esse adicional</button>' : '') +
    '<button type="button" class="v3-btn v3-btn-text" data-action="close-modal">← Voltar sem alterar</button></div></div>';
  modalRoot.hidden = false;
  modalRoot.querySelector('[role="dialog"]')?.focus();
}
function variantFor(productCode, sceneCount) {
  return getProduct(productCode)?.variants.find(v=>Number(v.sceneCount) === Number(sceneCount));
}
async function determineOffer() {
  if (!quote || state.offerFinished) return null;
  const current = state.productCode;
  const available = availableGroups()
    .filter(g => !hasGroup(g[0]) && !state.dismissed.includes('addon:'+g[0]));
  // When one compatible additional choice unlocks a better official combo,
  // show the actual benefit first. Never promise a discount from the catalogue alone.
  const ownedGroups=new Set(selectedAddons().map(a=>a.group));
  const eligibleGroups=new Set(available.map(g=>g[0]));
  const preferredGroup=INTERACTIVE.has(current)?['confirmation','filter','moments'].find(g=>eligibleGroups.has(g)):null;
  const comboCandidates=new Map();
  for(const combo of catalog?.combos||[]){
    if(!ownedGroups.size||Number(combo.discountValue||0)<=0)continue;
    const missing=(combo.items||[]).filter(item=>item.required!==false&&!(
      item.itemType==='addon_group'&&ownedGroups.has(item.itemCode)||
      item.itemType==='addon'&&state.addonCodes.includes(item.itemCode)||
      item.itemType==='main_product'&&current===item.itemCode));
    if(missing.length!==1)continue;
    const m=missing[0];
    if(!['addon','addon_group'].includes(m.itemType))continue;
    const options=catalog.addons.filter(a=>eligibleGroups.has(a.group)&&(!preferredGroup||a.group===preferredGroup)&&
      (m.itemType==='addon'?a.code===m.itemCode:a.group===m.itemCode))
      .filter(a=>a.group!=='moments'||!ownedGroups.has('filter'))
      .sort((a,b)=>a.priceCents-b.priceCents);
    if(options[0])comboCandidates.set(options[0].code,options[0]);
  }
  const offers=[];
  for(const addon of comboCandidates.values()){
    try{
      const alternative=await priceFor(current,state.variantCode,[...state.addonCodes,addon.code]);
      const gain=Number(alternative.comboDiscountCents||0)-Number(quote.comboDiscountCents||0);
      if(gain<=0||!alternative.combo?.name)continue;
      offers.push({id:'addon:'+addon.group,kind:'addon',addonCode:addon.code,
        delta:alternative.totalCents-quote.totalCents,gain,
        title:'Complete o combo '+alternative.combo.name,
        description:'Adicione '+addon.name+' e aproveite '+money(gain)+' a mais de desconto no convite. O valor abaixo já considera o desconto.'});
    }catch{/* Invalid or unavailable combos never block checkout. */}
  }
  if(offers.length)return offers.sort((a,b)=>a.delta-b.delta||b.gain-a.gain)[0];
  // Interactive customers already have WhatsApp confirmation for free.
  // Recommend the optional managed form before any decorative upgrade.
  const confirmation=INTERACTIVE.has(current)&&available.find(g=>g[0]==='confirmation');
  if(confirmation){
    const addon=catalog.addons.filter(a=>a.group==='confirmation').sort((a,b)=>a.priceCents-b.priceCents)[0];
    if(addon){
      try{
        const alternative=await priceFor(current,state.variantCode,[...state.addonCodes,addon.code]);
        return {id:'addon:confirmation',kind:'addon',addonCode:addon.code,delta:alternative.totalCents-quote.totalCents,
          title:'Quer acompanhar as confirmações em um painel?',
          description:'A confirmação pelo WhatsApp continua grátis. Com o formulário personalizado, os convidados respondem pelo convite e você acompanha tudo em um painel.'};
      }catch{/* An unavailable suggestion never blocks the original purchase. */}
    }
  }
  if (current === 'cinematic_video' && !state.dismissed.includes('upgrade:cinematic_interactive')) {
    const item = variantFor('cinematic_interactive',currentVariant()?.sceneCount);
    if (item) {
      try{
        const alternative = await priceFor('cinematic_interactive',item.code,state.addonCodes);
        return {
          id:'upgrade:cinematic_interactive',kind:'upgrade',
          title:'Que tal deixar seu vídeo interativo?',
          description:'O mesmo vídeo e as mesmas cenas. No final, os convidados poderão tocar nos botões para acessar as informações da festa.',
          productCode:'cinematic_interactive',variantCode:item.code,
          delta:alternative.totalCents-quote.totalCents
        };
      }catch{/* Continue to eligible add-ons. */}
    }
  }

  const groups = new Set(selectedAddons().map(a=>a.group));
  const currentCode = state.productCode;
  const nearCombo = (catalog?.combos || []).filter(c=>Number(c.discountValue||0)>0).map(c=>{
    const missing = (c.items||[]).filter(item=>item.required!==false && !(
      item.itemType === 'addon_group' && groups.has(item.itemCode) ||
      item.itemType === 'addon' && state.addonCodes.includes(item.itemCode) ||
      item.itemType === 'main_product' && currentCode === item.itemCode));
    return {combo:c,missing};
  }).filter(x=>x.missing.length===1);
  const ranked = available.sort((a,b)=>{
    const preference = {confirmation:5,filter:4,moments:3,save_the_date:2,reminder:1};
    const nearA=!preferredGroup&&nearCombo.some(x=>x.missing[0].itemCode===a[0])?10:0;
    const nearB=!preferredGroup&&nearCombo.some(x=>x.missing[0].itemCode===b[0])?10:0;
    return (nearB+(preference[b[0]]||0))-(nearA+(preference[a[0]]||0));
  });
  for (const group of ranked) {
    // A oferta sugere a opção mais acessível daquele grupo e calcula o total real.
    const choices = catalog.addons.filter(a=>a.group===group[0]).sort((a,b)=>a.priceCents-b.priceCents);
    const addon = choices[0];
    if (!addon) continue;
    const nextCodes = state.addonCodes.filter(c=>groupCode(c)!==group[0]).concat(addon.code)
      .filter(c=>group[0]!=='moments'||c!=='custom_filter');
    try {
      const alternative = await priceFor(currentCode,state.variantCode,nextCodes);
      const combo = Number(alternative.comboDiscountCents||0)>Number(quote.comboDiscountCents||0)?alternative.combo?.name:null;
      return {
        id:'addon:'+group[0],kind:'addon',addonCode:addon.code,delta:alternative.totalCents-quote.totalCents,
        title:combo ? 'Complete o pacote '+combo : 'Gostaria de acrescentar '+group[1]+'?',
        description:group[2]+(group[0]==='moments'&&ownedGroups.has('filter')?' O álbum substitui o filtro avulso pelo filtro incluído na câmera Libri; a diferença abaixo já desconta o filtro avulso.':'')+(combo?' Com essa escolha, o desconto do pacote já entra no cálculo.':'')
      };
    } catch { /* Ignorar somente uma oferta inválida. */ }
  }
  if (current === 'interactive_essential' && !state.dismissed.includes('upgrade:interactive_animated')) {
    const product = getProduct('interactive_animated');
    const variant = product?.variants?.[0];
    if (variant) {
      try{
        const alternative = await priceFor(product.code, variant.code, state.addonCodes);
        return {
          id:'upgrade:interactive_animated',kind:'upgrade',
          title:'Quer uma abertura animada para seu convite?',
          description:'Seu convite continua com os mesmos recursos. Só acrescentamos uma pequena animação especial antes de mostrar a arte principal.',
          productCode:product.code,variantCode:variant.code,
          delta:alternative.totalCents-quote.totalCents
        };
      }catch{/* Continue to eligible add-ons. */}
    }
  }
  return null;
}
async function go(target) {
  state.step=target;
  root.setAttribute('aria-busy','true');
  if (target==='extras'||target==='review') {
    loading('Preparando os detalhes','Estamos conferindo os valores do seu convite.');
    try {await refreshQuote(); offer=target==='review'?await determineOffer():null;}
    catch(e) {message(e.message);return;}
  }
  render();
  window.scrollTo({top:0,behavior:'auto'});
}
let storeActionBusy=false;
async function handleStoreClick(event) {
  const button=event.target.closest('[data-action]');
  if (!button||storeActionBusy) return;
  const action=button.dataset.action, value=button.dataset.value;
  storeActionBusy=true;
  try {
    if(action.startsWith('shop-')&&await handleShopAction(action,value))return;
    if(action==='skip-intro'){sessionStorage.setItem('libriV3IntroSeen','1');render();return;}
    if(action==='showcase-help'){document.getElementById('v3-store-help')?.click();return;}
    if(action==='showcase-home'){showcaseFamily='';showcaseCatalogFamily='';if(state.cartItems.length){await openCart();return;}state.eventType='';state.eventSubtype='';state.step='event';welcomeAnswered=false;render();return;}
    if(action==='showcase-browse'&&['invitation','identity','retrospective'].includes(value)){showcaseCatalogFamily=value;renderWelcome();window.scrollTo(0,0);return;}
    if(action==='showcase-catalog-back'){showcaseCatalogFamily='';renderWelcome();window.scrollTo(0,0);return;}
    if(action==='showcase-model'&&PRODUCTS[value]&&getProduct(value)){directCatalogSelection=true;showcaseCatalogFamily='';state.entryProductCode=value;state.entryViewExamples=false;finishWelcome();return;}
    if(action==='showcase-package'){const family=button.dataset.family;if((family==='identity'&&ateliePackages.some(p=>p.code===value))||(family==='retrospective'&&retrosPackages.some(p=>p.code===value))){showcasePackage=value;showcaseFamily=family;showcaseCatalogFamily='';finishWelcome();}return;}
    if(action==='showcase-service'&&['invitation','identity','retrospective'].includes(value)){showcaseCatalogFamily='';showcaseFamily=value;finishWelcome();return;}
    if(action==='welcome-skip'){showcaseFamily='';finishWelcome();return;}
    if(action==='retry'){await init();return;}
    if(action==='cancel-commercial-entry'){state.entryProductCode='';state.entryViewExamples=false;await go('event');return;}
    if(action==='event'){if(!EVENTS.some(x=>x[0]===value)||state.entryProductCode&&!commercialEventAllowed(state.entryProductCode,value,value==='birthday'?'Aniversário adulto':''))return;if(state.eventType===value){if(state.entryProductCode&&!EVENT_SUBTYPES[value]){await continueCommercialEntry();return;}if(showcaseFamily&&!EVENT_SUBTYPES[value]){await continueShowcaseFamily();return;}await go(EVENT_SUBTYPES[value]?'event-subtype':'creation');return;}if(state.eventType!==value&&state.cartItems.length&&!window.confirm('Alterar o tipo de evento? Os serviços serão mantidos no carrinho, mas os valores e as condições precisarão ser conferidos novamente.'))return;state.eventType=value;state.eventSubtype='';if(state.cartItems.length)state.cartCelebration={eventType:value,eventSubtype:normalizedEventSubtype(value,'')};state.creation='';state.ateliePackage='';state.intent='';state.productCode='';state.variantCode='';state.addonCodes=[];state.addonQuestion=0;quote=null;liveQuoteKey='';if(state.entryProductCode&&!EVENT_SUBTYPES[value]){await continueCommercialEntry();return;}if(showcaseFamily&&!EVENT_SUBTYPES[value]){await continueShowcaseFamily();return;}await go(EVENT_SUBTYPES[value]?'event-subtype':'creation');return;}
    if(action==='event-subtype'){if(!(EVENT_SUBTYPES[state.eventType]||[]).some(x=>x[0]===value))return;state.eventSubtype=value;if(state.cartItems.length)state.cartCelebration={eventType:state.eventType,eventSubtype:value};if(state.entryProductCode){await continueCommercialEntry();return;}if(showcaseFamily){await continueShowcaseFamily();return;}await go('creation');return;}
    if(action==='creation'){if(!['invitation','identity','retrospective'].includes(value))return;if(state.creation!==value)state.ateliePackage='';state.creation=value;await go(value==='invitation'?'intent':value==='identity'?'atelie':'unready');return;}
    if(action==='atelie-package'){if(!ateliePackages.some(p=>p.code===value))return;state.ateliePackage=value;await go('atelie-detail');return;}
    if(action==='atelie-detail'){if(state.ateliePackage)await go('atelie-detail');return;}
    if(action==='retro-details'){showRetroDetails(value);return;}
    if(action==='retro-buy'){
      const item=retrosPackages.find(p=>p.code===value);
      if(!item?.previewAvailable)return message('Pacote indisponível.');
      if(putCart({productCode:item.productCode,variantCode:item.variantCode,addonCodes:[]}))showCartAdded();return;
    }
    if(action==='atelie-buy'){
      const item=ateliePackages.find(p=>p.code===state.ateliePackage);
      if(!item?.purchaseAvailable||!item.variantCode)return message('Pacote indisponível para compra.');
      if(putCart({productCode:'atelie_'+item.code,variantCode:item.variantCode,addonCodes:[]}))showCartAdded();return;
    }
    if(action==='intent'){if(!['story','simple'].includes(value))return;if(state.intent!==value){if(state.addonCodes.length&&!confirm('Mudar o estilo? Os adicionais desta seleção serão revistos. O carrinho permanece salvo.'))return;state.intent=value;state.productCode='';state.variantCode='';state.addonCodes=[];state.addonQuestion=0;quote=null;liveQuoteKey='';}await go('format');return;}
    if(action==='product'){
      const product=getProduct(value);if(!product||!formatCodes().includes(value))return;
      if(value===state.productCode&&(SCENE_PRODUCTS.has(value)||currentVariant())){customScenes=false;await go(SCENE_PRODUCTS.has(value)?'scenes':'extras');return;}
      if(state.addonCodes.length&&!confirm('Mudar o formato? Os adicionais desta seleção serão revistos. O carrinho permanece salvo.'))return;
      state.productCode=value;
      state.variantCode=product.pricingMode==='scene_count'?'':product.variants[0]?.code||'';
      state.addonCodes=[];state.addonQuestion=0;
      state.offerFinished=false;state.dismissed=[];
      quote=null;liveQuoteKey='';customScenes=false;await go(SCENE_PRODUCTS.has(value)?'scenes':'extras');return;
    }
    if(action==='custom-scenes'){customScenes=!customScenes;render();if(customScenes)root.querySelector('#v3-scene-select')?.focus({preventScroll:true});if(customScenes)root.querySelector('.v3-custom-scenes')?.scrollIntoView({block:'nearest',behavior:'auto'});return;}
    if(action==='variant'||action==='custom-scenes-confirm'){const code=action==='variant'?value:root.querySelector('#v3-scene-select')?.value;if(state.step!=='scenes'||!currentProduct()?.variants.some(v=>v.code===code)){root.querySelector('#v3-scene-select')?.focus();return;}state.variantCode=code;state.offerFinished=false;state.addonQuestion=0;customScenes=false;await go('extras');return;}
    if(action==='show-examples'){await showExamples(value);return;}
    if(action==='guided-options'){if(!guidedBusy){const variants=catalog.addons.filter(a=>a.group===value);if(variants.length===1)await advanceGuided(value,hasGroup(value)?null:variants[0].code);else openAddonGroup(value,true);}return;}
    if(action==='guided-addon'||action==='guided-skip'){modalClose();button.disabled=true;try{await advanceGuided(action==='guided-addon'?groupCode(value):value,action==='guided-addon'?value:null);}finally{button.disabled=false;}return;}
    if(action==='guided-back'){if(guidedBusy)return;state.addonQuestion=0;await go(SCENE_PRODUCTS.has(state.productCode)?'scenes':'format');return;}
    if(action==='guided-finish'){if(guidedBusy||pendingAdd)return;state.addonQuestion=0;if(!quote||liveQuoteKey!==quoteKey())await refreshQuote();offer=directCatalogSelection||hasGroup('save_the_date')?null:await determineOffer();if(offer&&!state.offerFinished){pendingAdd=true;openOfferModal();}else addConfiguredInvite();return;}
    if(action==='addon-group'){openAddonGroup(value);return;}
    if(action==='close-modal'){modalClose();return;}
    if(action==='remove-addon'){
      state.addonCodes=state.addonCodes.filter(c=>groupCode(c)!==value);
      state.offerFinished=false;
      modalClose();await go('extras');return;
    }
    if(action==='select-addon'){
      const addon=getAddon(value);if(!addon)return;
      state.addonCodes=state.addonCodes.filter(c=>groupCode(c)!==addon.group);
      if(addon.group==='moments')state.addonCodes=state.addonCodes.filter(c=>c!=='custom_filter');
      state.addonCodes.push(value);
      state.offerFinished=false;
      modalClose();await go('extras');return;
    }
    if(action==='dismiss-offer'){
      if(offer)state.dismissed.push(offer.id);state.offerFinished=true;offer=null;const add=pendingAdd;modalClose();if(add)addConfiguredInvite();else render();return;
    }
    if(action==='accept-offer'){
      if(!offer)return;
      if(offer.kind==='upgrade'){
        state.productCode=offer.productCode;state.variantCode=offer.variantCode;
      } else if(offer.kind==='addon'){
        const item=getAddon(offer.addonCode);
        state.addonCodes=state.addonCodes.filter(code=>groupCode(code)!==item.group);
        if(item.group==='moments')state.addonCodes=state.addonCodes.filter(code=>code!=='custom_filter');
        state.addonCodes.push(item.code);
      }
      state.offerFinished=true;offer=null;const add=pendingAdd;modalClose();if(add){await refreshQuote();addConfiguredInvite();}else await go('review');return;
    }
    if(action==='add-invitation'){
      addConfiguredInvite();return;
    }
    if(action==='added-more'){modalClose();if(!legacyCommercial){shopNavigate('home');return;}await go('creation');return;} if(action==='added-view'){modalClose();await openCart();return;} if(action==='open-cart'){await openCart();return;}
    if(action==='cart-service-options'){showCartServiceOptions(value);return;}
    if(action==='cart-add-identity'){const item=ateliePackages.find(p=>p.code===value&&p.purchaseAvailable&&p.variantCode);if(!item)return; if(putCart({productCode:'atelie_'+item.code,variantCode:item.variantCode,addonCodes:[]})){modalClose();await openCart();}return;}
    if(action==='cart-more'){cartEventDate=root.querySelector('#v3CartEventDate')?.value||cartEventDate;if(!legacyCommercial){shopNavigate('home');return;}await go('creation');return;}
    if(action==='cart-edit'){
      const item=state.cartItems[Number(value)];if(!item)return;
      cartEventDate=root.querySelector('#v3CartEventDate')?.value||cartEventDate;
      const family=cartFamily(item.productCode);state.creation=family;
      if(!legacyCommercial){shopFamily=family;shopCode=family==='identity'?item.productCode.replace(/^atelie_/,''):family==='retrospective'?retrosPackages.find(p=>p.productCode===item.productCode)?.code:item.productCode;if(!shopCode)return;await openShopDetail(shopCode);if(family==='invitation'){state.variantCode=item.variantCode;state.addonCodes=[...item.addonCodes];await refreshQuote();renderShop();}return;}
      if(family==='invitation'){state.productCode=item.productCode;state.variantCode=item.variantCode;state.intent=SCENE_PRODUCTS.has(item.productCode)?'story':'simple';state.addonCodes=[...item.addonCodes];state.addonQuestion=0;state.offerFinished=true;state.dismissed=[];await go('review');}
      else if(family==='identity'){state.ateliePackage=item.productCode.replace(/^atelie_/,'');await go('atelie-detail');}
      else await go('unready');
      return;
    }
    if(action==='remove-cart'){
      const i=Number(value);
      if(Number.isInteger(i)&&i>=0&&i<state.cartItems.length)state.cartItems.splice(i,1);
      await openCart();return;
    }
    if(action==='cart-upgrade-preview'){
      const i=Number(value),item=state.cartItems[i];
      const s=cartQuote?.items?.find(x=>x.productCode===item?.productCode&&x.variantCode===item?.variantCode)?.upgradeSuggestion;
      if(!s||cartError)return;
      modalRoot.innerHTML='<div class="v3-modal-card v3-offer-card" role="dialog" aria-modal="true" aria-labelledby="v3-package-offer" tabindex="-1"><span class="v3-eyebrow">Uma sugestão para seu pedido</span><h2 id="v3-package-offer">Conheça o pacote '+clean(s.name)+'</h2><p>Os extras não contemplados serão mantidos.</p><div class="v3-offer-price">'+(s.savingsCents?'Economize '+money(s.savingsCents)+' antes dos descontos':'Pelo mesmo valor')+'</div><div class="v3-action-row"><button type="button" class="v3-btn v3-btn-text" data-action="close-modal">Agora não</button><button type="button" class="v3-btn v3-btn-primary" data-action="cart-upgrade" data-value="'+i+'">Trocar pacote</button></div></div>';modalRoot.hidden=false;modalRoot.querySelector('[role="dialog"]')?.focus({preventScroll:true});return;
    }
    if(action==='cart-upgrade'){
      const i=Number(value),item=state.cartItems[i];
      const suggestion=cartQuote?.items?.find(x=>x.productCode===item?.productCode&&x.variantCode===item?.variantCode)?.upgradeSuggestion;
      if(!item||!suggestion||cartError)return;
      state.cartItems[i]={productCode:suggestion.productCode,variantCode:suggestion.variantCode,addonCodes:[],extras:suggestion.extras};
      modalClose();await openCart();return;
    }
    if(action==='cart-extra-start'){
      const i=Number(value),item=state.cartItems[i],extras=cartExtrasCatalog[item?.productCode]||[];if(!extras.length)return;
      extraFlow={index:i,productCode:item.productCode,groups:[...new Set(extras.map(x=>x.category))],step:0,expanded:false,flat:!legacyCommercial,selection:new Map((item.extras||[]).map(x=>[x.code,x.quantity]))};
      extraFlow.expanded=extras.some(x=>x.category===extraFlow.groups[0]&&extraFlow.selection.has(x.code));renderExtraQuestion();modalRoot.querySelector('[role="dialog"]')?.focus();return;
    }
    if(action.startsWith('guided-cart-')){
      const f=extraFlow;if(!f||f.busy)return;
      if(action==='guided-cart-expand'){f.expanded=true;renderExtraQuestion();return;}
      if(action==='guided-cart-back'){f.step=Math.max(0,f.step-1);f.expanded=(cartExtrasCatalog[f.productCode]||[]).some(x=>x.category===f.groups[f.step]&&f.selection.has(x.code));renderExtraQuestion();return;}
      if(action==='guided-cart-next'||action==='guided-cart-skip'){await moveExtraFlow({skip:action==='guided-cart-skip'});return;}
      const extra=(cartExtrasCatalog[f.productCode]||[]).find(x=>x.code===value&&(f.flat||x.category===f.groups[f.step]));if(!extra)return;
      const n=Math.max(0,Math.min(extra.maxQuantity,(f.selection.get(value)||0)+(action==='guided-cart-plus'?1:-1)));
      if(n)f.selection.set(value,n);else f.selection.delete(value);
      renderExtraQuestion();return;
    }
    if(action==='shop-suggestions-apply'||action==='shop-suggestions-skip'){
      const batch=shopSuggestionBatch;if(!batch||batch.original!==state.cartItems||batch.event!==state.eventType)return;
      if(action==='shop-suggestions-apply'){
        if(batch.choice.kind==='family'){reviewShopUpsell();modalClose();shopFamily=batch.choice.family;shopEntry='';shopReturnView='catalog';shopNavigate('catalog');return;}
        try{
          const next=await upsellQuote(batch.proposed);if(shopSuggestionBatch!==batch||state.cartItems!==batch.original)return;
          if(next.totalCents!==batch.quote.totalCents||next.discountCents!==batch.quote.discountCents){batch.quote=next;renderShopUpsell(batch);const note=document.createElement('p');note.setAttribute('role','status');note.textContent='O valor foi atualizado. Confira antes de continuar.';modalRoot.querySelector('.shop-offer-pricing').before(note);return;}
          state.cartItems=batch.proposed;cartQuote=next;cartError='';save();
        }catch(e){modalRoot.querySelector('[role="alert"]')?.remove();const p=document.createElement('p');p.setAttribute('role','alert');p.textContent=e.message||'Não foi possível aplicar a oferta. Você pode continuar com sua escolha.';modalRoot.querySelector('.shop-upsell').prepend(p);return;}
      }
      if(batch.choice.kind==='scene'){state.sceneUpsellReviewed=true;save();shopSuggestionBatch=null;modalClose();renderShopEarlyContact();return;}
      reviewShopUpsell();shopSuggestionBatch=null;modalClose();
    }
    if(action==='cart-unified-checkout'||action==='shop-addons-continue'||action==='cart-single-checkout'||action==='shop-suggestions-apply'||action==='shop-suggestions-skip'){
      if(!cartQuote||!state.cartItems.length||cartAddonBusy||(cartError&&action!=='shop-addons-continue'))return;
      if(action==='shop-addons-continue')cartError='';
      if(!legacyCommercial&&action==='cart-unified-checkout'&&hasShopAddons()){if(await showSceneUpsell())return;renderShopEarlyContact();return;}
      if(!legacyCommercial&&['cart-unified-checkout','shop-addons-continue'].includes(action)&&await showCartSuggestions())return;
      cartEventDate=root.querySelector('#v3CartEventDate')?.value||cartEventDate;
      state.step='cart';save();
      setShopMode(false);hideBasket();markShopHistory('checkout');mountV3Checkout(root,{editorial:!legacyCommercial,items:state.cartItems,eventType:state.eventType,eventSubtype:state.eventSubtype||'',eventDate:cartEventDate,onDate:date=>{cartEventDate=date;save();},preferredName:conversationName,contactDraft:checkoutContactDraft,simulationMode,request,whatsappUrl:document.getElementById('shop-whatsapp')?.href||'',onBack:draft=>{checkoutContactDraft=draft||{};if(draft?.eventDate){cartEventDate=draft.eventDate;save();}if(legacyCommercial)return openCart();shopCheckoutLeaving=true;if(shopCheckoutPop!==null){const id=shopCheckoutPop;shopCheckoutPop=null;return restoreShopHistory(id);}shopBack();}});
      return;
    }
    if(action==='back'){
      const previous={
        'event-subtype':'event',creation:EVENT_SUBTYPES[state.eventType]?'event-subtype':'event',unready:'creation',atelie:'creation','atelie-detail':'atelie',intent:'creation',
        format:state.intent==='all'?'creation':'intent',scenes:'format',
        extras:SCENE_PRODUCTS.has(state.productCode)?'scenes':'format',
        review:'extras'
      };
      await go(previous[state.step]||'event');return;
    }
    if(action==='next'){
      const next={event:EVENT_SUBTYPES[state.eventType]?'event-subtype':'creation','event-subtype':'creation',creation:state.creation==='invitation'?'intent':state.creation==='identity'?'atelie':'unready',
        intent:'format',
        format:SCENE_PRODUCTS.has(state.productCode)?'scenes':'extras',
        scenes:'extras',extras:'review'};
      if(state.step==='event'&&!state.eventType)return message('Escolha o tipo de evento para continuar.');
      if(state.step==='event-subtype'&&!state.eventSubtype)return message('Escolha o tipo de celebração para continuar.');
      if(state.step==='creation'&&!state.creation)return message('Escolha o que gostaria de criar.');
      if(state.step==='intent'&&!state.intent)return message('Escolha o estilo do convite.');
      if(state.step==='format'&&!state.productCode)return message('Escolha o formato do convite.');
      if(state.step==='scenes'&&!state.variantCode)return message('Escolha quantas cenas quer no vídeo.');
      await go(next[state.step]||'event');
    }
  }catch(err){message(err.message || 'Não foi possível continuar.');}finally{storeActionBusy=false;}
}
document.querySelector('.v3-brand')?.addEventListener('click',event=>{
 if(legacyCommercial||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
 event.preventDefault();
 if(shopHistoryCurrent===null||storeActionBusy||shopHistoryRestoring)return;
 if(shopHistoryEntries.get(shopHistoryCurrent)?.view==='checkout'){
  const back=root.querySelector('[data-v3-checkout="back"]');
  if(back&&!back.disabled)back.click();
  return;
 }
 if(shopView!=='home'||root.querySelector('[data-shop-view="cart"]'))shopNavigate('home');
});
document.getElementById('shop-bag')?.addEventListener('click',handleStoreClick);
root.addEventListener('click',handleStoreClick);
modalRoot.addEventListener('click',event=>{
 if(event.target===modalRoot){if(shopSuggestionBatch){modalRoot.querySelector('[data-action="shop-suggestions-skip"]')?.click();}else modalClose();}else handleStoreClick(event);
});
document.addEventListener('keydown', event => {
  if(event.key==='Escape'&&!modalRoot.hidden){if(shopSuggestionBatch){event.preventDefault();modalRoot.querySelector('[data-action="shop-suggestions-skip"]')?.click();}else modalClose();}
  if(event.key==='Tab'&&(shopSuggestionBatch||modalRoot.querySelector('.shop-scene-dialog'))&&!modalRoot.hidden){const controls=[...modalRoot.querySelectorAll('button:not([disabled]),input:not([disabled])')];if(!controls.length)return;const first=controls[0],last=controls.at(-1);if(event.shiftKey&&(document.activeElement===first||!controls.includes(document.activeElement))){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}
});
async function init({skipRecovery=false}={}) {
  if(!simulationMode&&!skipRecovery&&pendingV3CheckoutKey()){
    const handled=await mountV3PaymentRecovery(root,{request,onMissing:()=>init({skipRecovery:true})});
    if(handled||pendingV3CheckoutKey())return;
  }
  root.setAttribute('aria-busy','true');
  const [result, atelie, retrospective] = await Promise.all([
    request('/api/v2/catalog'),
    request('/api/v2/atelie/catalog').catch(()=>({packages:[]})),
    request('/api/v3/retrospectivas/catalog').catch(()=>({packages:[]}))
  ]);
  catalog=result.catalog;
  storefrontSettings={...(result.storefront||{}),contact:result.storeContact||{}};
  if(storefrontPreview){const draft=await request('/api/admin/v2/store-config/storefront');storefrontSettings={...draft.storefront.preview,contact:result.storeContact||{}};}

  const contact=document.getElementById('shop-whatsapp');
  // Business contact explicitly supplied by the owner; Admin overrides when valid.
  const configuredPhone=String(result.storeWhatsapp||'');
  const localPhone=configuredPhone.replace(/\D/g,'');
  const normalizedPhone=/^[1-9]{2}\d{8,9}$/.test(localPhone)?'55'+localPhone:localPhone;
  const phone=/^55[1-9]{2}\d{8,9}$/.test(normalizedPhone)?normalizedPhone:'5561995705621';
  if(contact){
    if(/^[1-9]\d{9,14}$/.test(phone)&&!simulationMode){
      contact.href='https://wa.me/'+phone;
      contact.hidden=false;
    }else{contact.hidden=true;contact.removeAttribute('href');}
  }
  ateliePackages=atelie.packages || [];
  retrosPackages=retrospective.packages || [];
  if(state.ateliePackage && !ateliePackages.some(p=>p.code===state.ateliePackage)) state.ateliePackage='';
  if(!catalog?.products?.length)throw new Error('O catálogo está indisponível. Confira a loja atual.');
  if(state.entryProductCode&&!commercialEntryCode(state.entryProductCode,catalog.products))state.entryProductCode='';
  const entryUrl=new URL(location.href);
  const requested=commercialEntryCode(entryUrl.searchParams.get('modelo'),catalog.products);
  const linkedOccasion=entryUrl.searchParams.get('ocasiao')||'';
  const directCart=!legacyCommercial&&entryUrl.searchParams.get('direto')==='sacola';
  const directEvent=shopEventDef(linkedOccasion);
  const sceneParam=entryUrl.searchParams.get('cenas')||'';
  const directVariant=directCart&&requested&&SCENE_PRODUCTS.has(requested)&&/^[1-9][0-9]?$/.test(sceneParam)?getProduct(requested)?.variants.find(v=>Number(v.sceneCount)===Number(sceneParam)):null;
  if(directCart){
    entryUrl.searchParams.delete('direto');
    history.replaceState(history.state,'',entryUrl.pathname+entryUrl.search+entryUrl.hash);
  }
  const linkedMarker=!legacyCommercial?readShopMarker(history.state?.libriStoreHistory):null;
  const linkedVariant=getProduct(requested)?.variants.find(v=>v.code===linkedMarker?.selection?.variantCode);
  const restoreLinkedDetail=Boolean(requested&&linkedMarker?.view==='detail'&&linkedMarker.code===requested&&linkedMarker.selection.productCode===requested&&linkedMarker.routeKey===['detail','invitation',requested,linkedOccasion].join('|')&&String(linkedVariant?.sceneCount||'')===(entryUrl.searchParams.get('cenas')||''));
  let acceptedEntry=false;
  if(entryUrl.searchParams.has('modelo')&&!restoreLinkedDetail){
    // Recovery has already run above; never discard a pending payment or cart.
    const hasDraft=!!(state.productCode||state.ateliePackage||state.cartItems.length);
    if(requested&&(!hasDraft||window.confirm('Abrir o modelo escolhido na Central? A configuração em andamento será reiniciada, mas os serviços do carrinho serão mantidos.'))){
      acceptedEntry=true;state.entryProductCode=requested;state.entryViewExamples=entryUrl.searchParams.get('ver')==='exemplos';state.entrySceneCount=/^[1-9][0-9]?$/.test(entryUrl.searchParams.get('cenas')||'')?Number(entryUrl.searchParams.get('cenas')):0;state.step='event';state.creation='';state.intent='';state.productCode='';state.variantCode='';state.addonCodes=[];state.ateliePackage='';state.addonQuestion=0;state.offerFinished=false;state.dismissed=[];
      quote=null;liveQuoteKey='';save();
    }
    entryUrl.searchParams.delete('modelo');entryUrl.searchParams.delete('ver');entryUrl.searchParams.delete('cenas');
    history.replaceState(history.state,'',entryUrl.pathname+entryUrl.search+entryUrl.hash);
  }
  // Um código de produto desativado nunca deve ficar selecionado em rascunhos antigos.
  if(state.productCode&&!getProduct(state.productCode)){
    state.productCode='';state.variantCode='';state.addonCodes=[];state.step='format';
  }
  if(state.productCode && !currentVariant()) {
    state.variantCode='';
    state.step=SCENE_PRODUCTS.has(state.productCode)?'scenes':'format';
  }
  if(!state.eventType||(['cart','atelie-checkout'].includes(state.step)&&!state.cartItems.length)||(['review','extras','scenes','format'].includes(state.step)&&!state.productCode&&!state.intent)){
    state.step='event';if(!state.cartItems.length){state.eventType='';state.eventSubtype='';}
  }
  restoreCartCelebration();
  if(['review','extras'].includes(state.step)&&!currentVariant())state.step=state.productCode&&SCENE_PRODUCTS.has(state.productCode)?'scenes':'format';
  if(state.cartItems.length&&!requested&&!legacyCommercial){state.entryProductCode='';state.entryViewExamples=false;}
  if(state.entryProductCode&&state.step!=='event-subtype')state.step='event';
  if(state.step==='event'&&!state.eventType&&!state.cartItems.length&&!state.entryProductCode)welcomeAnswered=false;
  const restored=!legacyCommercial&&(!requested||restoreLinkedDetail)?readShopMarker(history.state?.libriStoreHistory):null;
  if(restored){const id=history.state.libriStoreHistory.id;shopHistoryEntries.set(id,restored);await restoreShopHistory(id);return;}
  if(!legacyCommercial&&acceptedEntry&&shopEventDef(linkedOccasion)&&shopEventAllowed(requested,linkedOccasion)){
    shopFamily='invitation';shopEntry=state.entryProductCode;shopView='events';
    const def=shopEventDef(linkedOccasion);
    // A complete checkout link may prepare a cart, but must never replace existing services silently.
    if(directVariant&&directEvent&&(!EVENT_SUBTYPES[def[2]]||def[3])){
      const subtype=normalizedEventSubtype(def[2],def[3]||'');
      const same=!state.cartItems.length||sameCelebration(state.eventType,state.eventSubtype,def[2],subtype);
      const old=state.cartItems.find(x=>cartFamily(x.productCode)==='invitation');
      if(same&&(!old||(old.productCode===requested&&old.variantCode===directVariant.code))){
        if(!state.cartItems.length){state.eventType=def[2];state.eventSubtype=subtype;cartExtrasCatalog=Object.create(null);}
        state.productCode=requested;state.variantCode=directVariant.code;state.creation='invitation';state.intent='story';
        state.entryProductCode='';state.entrySceneCount=0;state.entryViewExamples=false;shopEntry='';shopCode=requested;
        if(!old)putCart({productCode:requested,variantCode:directVariant.code,addonCodes:[],comboCode:''});
        else save();
        // Preserve the ordinary extras and upsell journey; no order or payment is created here.
        await openCart();return;
      }
    }
    if(state.cartItems.length&&!sameCelebration(state.eventType,state.eventSubtype,def[2],def[3]||state.eventSubtype))renderShop();
    await shopChooseCategory(linkedOccasion);return;
  }
  if(!legacyCommercial&&entryUrl.searchParams.has('catalogo')){
    const familyMap={convites:'invitation',identidade:'identity',retrospectivas:'retrospective'};
    shopFamily=familyMap[entryUrl.searchParams.get('catalogo')]||'invitation';
    const filter=entryUrl.searchParams.get('ocasiao')||'';shopBrowseFilter=shopEventDef(filter)?filter:'';
    const def=shopEventDef(shopBrowseFilter),same=!def||!state.cartItems.length||(state.eventType===def[2]&&(!def[3]||sameCelebration(state.eventType,state.eventSubtype,def[2],def[3])));
    if(shopFamily!=='invitation'){if(def&&same&&!state.cartItems.length){state.eventType=def[2];state.eventSubtype=def[3]||'';}shopView=state.eventType?'catalog':'events';}
    else if(entryUrl.searchParams.get('lojaEtapa')==='catalog'&&def&&same){if(!state.cartItems.length){state.eventType=def[2];state.eventSubtype=def[3]||'';}shopView='catalog';}
    else shopView='browse';
    state.shopBrowseFilter=shopBrowseFilter;save();renderShop();return;
  }
  if((legacyCommercial&&(state.step==='cart'||state.step==='atelie-checkout'))||(!legacyCommercial&&entryUrl.searchParams.get('sacola')==='1'&&state.cartItems.length)){await openCart();if(!legacyCommercial&&entryUrl.searchParams.get('lojaEtapa')==='addons'&&cartQuote)renderShopAddons({resetScroll:true});return;}
  if(!legacyCommercial){if(state.entryProductCode){shopFamily='invitation';shopEntry=state.entryProductCode;shopView='events';}else shopView='home';renderShop();return;}
  if(state.step==='extras'||state.step==='review'){await go(state.step);return;}
  if(state.productCode&&state.variantCode&&['format','scenes'].includes(state.step))await refreshQuote();
  render();
}
document.getElementById('v3-store-help')?.addEventListener('click',()=>{
 modalRoot.innerHTML='<div class="v3-modal-card" role="dialog" aria-modal="true" aria-labelledby="store-help-title" tabindex="-1"><h2 id="store-help-title">Como funciona a Libri</h2><ol class="v3-help-steps"><li><strong>Escolha o serviço.</strong> Veja os formatos e pacotes com os valores atuais.</li><li><strong>Monte seu pedido.</strong> Adicione apenas o que desejar e confira a previsão de entrega disponível.</li><li><strong>Confirme a contratação.</strong> Escolha Pix integral ou cartão integral e consulte as condições.</li><li><strong>Envie os dados.</strong> Após o pagamento confirmado, preencha o briefing na área do pedido. Para retrospectivas, envie os materiais pelo WhatsApp.</li><li><strong>Receba seu trabalho.</strong> A Libri prepara a arte personalizada e disponibiliza a entrega conforme o serviço contratado.</li></ol><details><summary>Quando recebo?</summary><p>Convites: conforme agenda. Ateliê e retrospectivas: mínimo de 15 dias corridos após pagamento, briefing e materiais necessários completos.</p></details><details><summary>Recebo produtos impressos?</summary><p>Não. Os serviços desta loja são digitais.</p></details><p><a href="https://www.instagram.com/libriconvites/" target="_blank" rel="noopener noreferrer">Tire suas dúvidas com a Libri no Instagram</a></p><button class="v3-btn v3-btn-secondary" data-action="close-modal">Voltar à loja</button></div>';modalRoot.hidden=false;modalRoot.querySelector('[role="dialog"]')?.focus();
});
if(!simulationMode)mountStorePrivacy();
// V3 keeps the privacy controls accessible inside its single viewport.
const site=document.querySelector('.v3-site'),privacy=document.getElementById('libri-privacy');
if(site&&privacy){site.append(privacy);const banner=document.querySelector('.libri-privacy-banner');if(banner)site.querySelector('.v3-header-shell')?.after(banner);}
init().catch(err=>message(err.message));
