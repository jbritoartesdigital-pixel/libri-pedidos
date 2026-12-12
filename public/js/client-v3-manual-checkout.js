// The manual link is a checkout for an existing order, not a new order or revision UI.
import {SHOP_UPSELL_COPY} from './client-v3-shop-upsell.js?v=1';
import {approvedCover} from './client-v3-shop.js?v=47';
import {openBlackLibriBeforePayment} from './client-v2-black-libri.js?v=109';
const esc=v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const money=v=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(v||0)/100);
const day=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')?v.split('-').reverse().join('/'):'A confirmar';
// Match the commercial language of the V3 storefront, not the legacy V2 controls.
const groupNames={confirmation:'Formulário de confirmação',filter:'Filtro personalizado',moments:'Álbum de fotos',save_the_date:'Save the Date',reminder:'Lembrete da festa',retrospectiva:'Retrospectiva',moments_extra:'Mais fotos para o álbum'};
const groupOrder=['save_the_date','reminder','confirmation','filter','moments','retrospectiva','moments_extra'];
const isMomentsPlan=code=>/^moments_(festa|premium|exclusive)$/.test(code);
const shortVariant=a=>a.code.endsWith('_static')?'Estático':a.code.endsWith('_animated')?'Animado':({moments_festa:'Festa',moments_premium:'Premium',moments_exclusive:'Exclusive',moments_extra_100:'+100 fotos'}[a.code]||a.name);
function manualGroups(addons){const groups=new Map();for(const a of addons){if(!groups.has(a.group))groups.set(a.group,[]);groups.get(a.group).push(a);}return [...groups].sort(([a],[b])=>(groupOrder.includes(a)?groupOrder.indexOf(a):99)-(groupOrder.includes(b)?groupOrder.indexOf(b):99)).map(([key,options])=>({key,label:groupNames[key]||options[0].name,options:options.slice().sort((a,b)=>a.priceCents-b.priceCents),minPriceCents:Math.min(...options.map(a=>a.priceCents))}));}
const suggestionCopy={confirmation:'Acompanhe as respostas e escolha confirmação livre ou por lista de convidados.',filter:'Uma câmera com filtro personalizado para os convidados registrarem a festa.',moments:'Reúna os registros dos convidados em um álbum digital com filtro incluso.',save_the_date:'Avise seus convidados sobre a data com antecedência.',reminder:'Relembre os convidados perto da comemoração.'};
function safePay(v){try{const u=new URL(v);return u.protocol==='https:'&&/(^|\.)mercadopago\.com(\.br)?$/.test(u.hostname)?u.href:null;}catch{return null;}}
export async function startV3ManualCheckout(root,{token,api}){
 const endpoint='/api/v2/customer-area/'+encodeURIComponent(token)+'/v3/manual-checkout';
 const c=await api(endpoint+'/catalog');
 let quote=c.quote,extrasOpen=true,busy=false,error='',terms=false,black=null,suggestionSeen=false;
 let quoting=false,quoteTimer=null,quoteWriter=null,quoteRevision=0;
 const chosen=new Map(),quantities=new Map();let invitationVariant=c.invitationVariant,savedVariant=c.invitationVariant,identityVariant=null,savedIdentity=null,activeTerms=c.terms;let savedChosen=new Map(),savedQuantities=new Map(),couponCode=c.couponCode||'',savedCoupon=couponCode;
 const selection=()=>({revisionVersion:c.revisionVersion,couponCode,...(invitationVariant?{invitationVariant}:{}),...(identityVariant?{identityVariant,identityTermsVersion:activeTerms.services.find(t=>t.family==='identidade_visual')?.version}:{}),addonCodes:[...chosen.values()].filter(Boolean),extras:[...quantities].filter(([,q])=>q>0).map(([code,quantity])=>({code,quantity}))});
 const request=(action,data={})=>api(endpoint+'/'+action,{method:'POST',body:JSON.stringify(data)});
 const grouped=manualGroups(c.addons);
 const albumSelected=()=>Boolean(c.ownedAddonCodes?.some(isMomentsPlan)||[...chosen.values()].some(isMomentsPlan));
 const blocked=g=>g==='moments'&&chosen.has('filter')||g==='filter'&&chosen.has('moments')||g==='moments_extra'&&!albumSelected();
 root.classList.add('libri-manual-checkout');
 document.body.classList.add('libri-manual-body');
 const familyMap={convite:'invitation',identidade_visual:'identity',retrospectiva:'retrospective'};
 const coverFor=i=>approvedCover(c.event.type||'birthday',i.productCode,familyMap[i.family]||'invitation')||'/images/libri-colecao-'+({convite:'convites',identidade_visual:'identidade',retrospectiva:'retrospectiva'}[i.family]||'convites')+'.webp';
 const addonArt=g=>{const src=({retrospectiva:'/images/libri-colecao-retrospectiva.webp',identity:'/images/libri-colecao-identidade.webp',moments_extra:'/images/store-covers/adicionais/moments.webp',invite_extra_honoree:coverFor(quote.items.find(i=>i.family==='convite')||{family:'convite',productCode:invitationVariant?.productCode})})[g]||(['confirmation','filter','save_the_date','reminder','moments'].includes(g)?'/images/store-covers/adicionais/'+g+'.webp':'/images/libri-colecao-convites.webp');return '<img class="private-addon-art" src="'+esc(src)+'" alt="" loading="lazy" width="64" height="64">';};
 function itemsHtml(){return quote.items.map(i=>'<article class="manual-cart-item"><div class="private-product-copy"><img class="private-product-cover" src="'+esc(coverFor(i))+'" alt="" loading="eager"><div><h3>'+esc(i.productName)+'</h3><p>'+esc(i.variantName)+'</p>'+(i.family==='convite'&&c.invitationVariants?.length&&!black?'<button type="button" class="studio-manual-inline" data-manual-action="format">Alterar</button>':'')+'</div></div><strong>'+money(i.totalCents)+'</strong>'+((i.addons.length||i.extras.length)?'<div class="manual-included"><strong>Inclusos no pedido</strong><p>'+esc([...i.addons,...i.extras.map(x=>x.quantity+' × '+x.name)].join(' · '))+'</p></div>':'')+'</article>').join('');}
 const selectionBox=selected=>'<span class="studio-manual-checkbox" data-checked="'+Boolean(selected)+'" aria-hidden="true"></span>';
 const optionArrow='<span class="studio-manual-chevron" aria-hidden="true"></span>';
 function extrasHtml(){
 const rows=grouped.filter(g=>(g.key!=='moments_extra'||albumSelected())&&!(g.key==='confirmation'&&invitationVariant?.productCode==='cinematic_video')).map(g=>{
 const value=chosen.get(g.key)||'',selected=g.options.find(a=>a.code===value),disabled=blocked(g.key)||busy;
 if(g.options.length===1&&g.key!=='filter'){
 const a=g.options[0];
 return '<label class="manual-v110-row studio-manual-row"><input type="checkbox" data-manual-choice="'+esc(g.key)+'" value="'+esc(a.code)+'" '+(value?'checked ':'')+(disabled?'disabled':'')+'>'+addonArt(g.key)+'<span class="studio-manual-copy"><strong>'+esc(g.label)+'</strong>'+(g.key==='confirmation'?'<small>Confirmação simples pelo WhatsApp já inclusa no convite.</small>':'')+'</span><b>+'+money(a.priceCents)+'</b></label>';
 }
 return '<button type="button" class="manual-v110-row studio-manual-row studio-manual-expand" data-manual-open="'+esc(g.key)+'" aria-pressed="'+Boolean(selected)+'" '+(g.key==='filter'&&g.options.length===1?'':'aria-haspopup="dialog" ')+(disabled?'disabled':'')+'>'+selectionBox(selected)+addonArt(g.key)+'<span class="studio-manual-copy"><strong>'+esc(g.label)+'</strong>'+(selected?'<small>'+esc(shortVariant(selected))+'</small>':'')+'</span><span class="studio-manual-price"><b>'+(selected?money(selected.priceCents):'A partir de '+money(g.minPriceCents))+'</b><small>'+(selected?(g.key==='filter'?'Retirar':'Alterar'):(g.key==='filter'?'Adicionar':'Ver opções'))+'</small></span>'+(g.key==='filter'&&g.options.length===1?'':optionArrow)+'</button>';
 }).join('');
 return '<div class="manual-extras-list">'+rows+(c.identityOptions?.length?'<button type="button" class="manual-v110-row studio-manual-row studio-manual-expand" data-manual-action="identity" aria-haspopup="dialog" aria-pressed="'+Boolean(identityVariant)+'" '+(busy?'disabled':'')+'>'+selectionBox(identityVariant)+addonArt('identity')+'<span class="studio-manual-copy"><strong>Identidade visual</strong>'+(identityVariant?'<small>'+esc(c.identityOptions.find(v=>v.variantCode===identityVariant.variantCode)?.name||'')+'</small>':'')+'</span><span class="studio-manual-price"><b>'+(identityVariant?money(c.identityOptions.find(v=>v.variantCode===identityVariant.variantCode).priceCents):'A partir de '+money(Math.min(...c.identityOptions.map(v=>v.priceCents))))+'</b><small>'+(identityVariant?'Alterar':'Ver opções')+'</small></span>'+optionArrow+'</button>':'')+c.extras.map(x=>x.code==='invite_extra_honoree'?{...x,priceCents:['cinematic_video','cinematic_interactive'].includes(invitationVariant?.productCode)?4000:2000}:x).map(x=>'<article class="manual-extra manual-v110-row studio-manual-quantity-row"><label class="studio-manual-quantity-choice"><input type="checkbox" data-manual-quantity-toggle="'+esc(x.code)+'" '+((quantities.get(x.code)||0)>0?'checked ':'')+(busy?'disabled':'')+'>'+addonArt(x.code)+'<span class="studio-manual-copy"><strong>'+esc(x.name)+'</strong><small>'+money(x.priceCents)+' por unidade</small></span></label><label><span class="manual-quantity-label">Quantidade</span><input type="number" min="0" max="'+x.maxQuantity+'" step="1" data-manual-extra="'+esc(x.code)+'" value="'+(quantities.get(x.code)||0)+'"></label></article>').join('')+'</div>';
 }
 function openStudioDialog(title,html){
 const d=document.createElement('dialog');d.className='studio-manual-dialog';d.setAttribute('aria-label',title);
 d.innerHTML='<div class="studio-manual-dialog-head"><h2>'+esc(title)+'</h2><button type="button" class="studio-manual-close" aria-label="Fechar">×</button></div>'+html;
 document.body.append(d);
 const close=()=>{if(d.open)d.close();};d.addEventListener('close',()=>d.remove(),{once:true});
 d.querySelector('.studio-manual-close').onclick=close;
 d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close();}});
 d.showModal();return {d,close};
 }
 function openOptions(group){
 const g=grouped.find(x=>x.key===group);if(!g||blocked(group)||busy)return;
 if(group==='filter'&&g.options.length===1){if(chosen.has(group))chosen.delete(group);else chosen.set(group,g.options[0].code);refresh();return;}
 const selected=chosen.get(group);
 const {d,close}=openStudioDialog(g.label,addonArt(g.key)+(group==='moments'?'<p>Inclui o filtro personalizado na câmera Libri.</p>':'')+'<div class="studio-manual-option-list">'+g.options.map(a=>'<button type="button" class="studio-manual-option" data-option="'+esc(a.code)+'" aria-pressed="'+(selected===a.code)+'"><span>'+esc(shortVariant(a))+'</span><b>+'+money(a.priceCents)+'</b></button>').join('')+'</div>'+(selected?'<button type="button" class="studio-manual-text" data-option="">Retirar adicional</button>':'')+'<button type="button" class="studio-manual-text" data-dismiss>Voltar</button>');
 d.addEventListener('click',e=>{const opt=e.target.closest('[data-option]');if(opt){const value=opt.dataset.option;if(value)chosen.set(group,value);else chosen.delete(group);if(!albumSelected())chosen.delete('moments_extra');close();refresh();}else if(e.target.closest('[data-dismiss]'))close();});
 }
 function openIdentity(){
 const options=c.identityOptions||[];
 const {d,close}=openStudioDialog('Identidade visual',addonArt('identity')+'<p>Escolha um pacote do Libri Ateliê. Entrega mínima de 15 dias após pagamento e briefing completo.</p><div class="studio-manual-option-list">'+options.map(v=>'<button type="button" class="studio-manual-option" data-identity="'+esc(v.variantCode)+'" aria-pressed="'+(identityVariant?.variantCode===v.variantCode)+'"><span>'+esc(v.name)+'<small style="display:block;font-weight:400">'+esc(v.description)+'</small></span><b>'+money(v.priceCents)+'</b></button>').join('')+'</div>'+(identityVariant?'<button type="button" class="studio-manual-text" data-identity="">Retirar identidade visual</button>':''));
 d.addEventListener('click',e=>{const b=e.target.closest('[data-identity]');if(!b)return;const v=options.find(x=>x.variantCode===b.dataset.identity);identityVariant=v?{productCode:v.productCode,variantCode:v.variantCode}:null;terms=false;close();refresh();});
 }
 function openFormat(){
 const options=c.invitationVariants||[];
 const {d,close}=openStudioDialog('Alterar convite','<p>Escolha o formato e a quantidade de cenas. O total será conferido antes de pagar.</p><label class="studio-format-field">Formato<select data-format>'+[...new Map(options.map(v=>[v.productCode,v.name])).entries()].map(([code,name])=>'<option value="'+esc(code)+'" '+(code===invitationVariant?.productCode?'selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label><label class="studio-format-field">Configuração<select data-variant></select></label><button class="studio-format-save" type="button" data-apply-format>Atualizar valor</button>');
 const product=d.querySelector('[data-format]'),variant=d.querySelector('[data-variant]');
 const fill=()=>{variant.innerHTML=options.filter(v=>v.productCode===product.value).map(v=>'<option value="'+esc(v.variantCode)+'" '+(v.variantCode===invitationVariant?.variantCode?'selected':'')+'>'+esc(v.variantName)+' · '+money(v.priceCents)+'</option>').join('');};fill();product.onchange=fill;
 d.querySelector('[data-apply-format]').onclick=()=>{invitationVariant={productCode:product.value,variantCode:variant.value};if(product.value==='cinematic_video')chosen.delete('confirmation');terms=false;close();refresh();};
 }
 function render(){
 const firstName=String(c.customerName||'').trim().split(/\s+/)[0],hasExtras=Boolean(c.addons.length||c.extras.length||c.identityOptions?.length);
 root.innerHTML='<section class="manual-shell"><header class="manual-heading"><small>'+esc(c.orderCode)+'</small><h1>'+(firstName?'Olá, '+esc(firstName)+'!':'Olá!')+'</h1><p>Confira os detalhes e finalize seu pedido.</p></header>'+
 '<div class="manual-scroll">'+(error?'<p class="manual-error" role="alert">'+esc(error)+'</p>':'')+
 '<div class="studio-manual-section-title">Seu pedido</div><div class="manual-event"><strong>'+esc(c.event.honoreeName)+'</strong><span>Festa: '+day(c.event.date)+'</span><span>Entrega: '+day(c.deliveryWindow.start)+(c.deliveryWindow.end!==c.deliveryWindow.start?' a '+day(c.deliveryWindow.end):'')+'</span></div>'+itemsHtml()+
 (hasExtras&&!black?'<section class="studio-manual-addons"><button type="button" data-manual-action="extras" aria-expanded="'+extrasOpen+'" aria-controls="manualOptionalAddons" class="studio-manual-addons-toggle private-addons-launch" '+(busy?'disabled':'')+'><span><strong>Adicionais opcionais</strong><small>Personalize sua celebração</small></span><b>'+(extrasOpen?'Recolher':'Ver opções ›')+'</b></button><div id="manualOptionalAddons" '+(extrasOpen?'':'hidden')+'>'+(extrasOpen?extrasHtml():'')+'</div></section>':'')+
 '<section class="private-coupon"><strong>Tem um cupom de desconto?</strong>'+(c.couponCode||black?'<p>'+(couponCode?'Cupom: '+esc(couponCode):'Condição promocional preservada')+'</p>':'<div class="private-coupon-row"><input type="text" aria-label="Código do cupom" data-manual-coupon maxlength="40" placeholder="Digite seu cupom" value="'+esc(couponCode)+'" '+(busy?'disabled':'')+'><button type="button" data-manual-action="coupon" '+(busy?'disabled':'')+'>Aplicar</button></div>')+(quote.couponComparison?'<small role="status">'+(quote.couponComparison.applied?'Cupom aplicado ao total.':'A melhor condição de desconto foi mantida.')+'</small>':'')+'</section>'+
 '</div><div class="manual-terms-fixed"><details class="manual-terms"><summary>Termos da contratação</summary><div>'+esc(activeTerms.general.body)+'</div>'+activeTerms.services.map(t=>'<div>'+esc(t.body)+'</div>').join('')+'</details><label class="manual-terms-check"><input type="checkbox" data-manual-terms '+(terms?'checked ':'')+(busy?'disabled':'')+'> Li e aceito os termos da contratação.</label></div>'+
 '<footer class="manual-footer">'+(quoting?'<p class="manual-quote-status" role="status">Atualizando valores…</p>':'')+'<div class="manual-total"><div><strong>'+(c.paymentMethod==='pix'?'Total no Pix':'Total no cartão')+'</strong>'+(quote.discountCents?'<small>Desconto: − '+money(quote.discountCents)+'</small>':'')+(quote.blackLibri?'<small>Black Libri: '+esc(quote.blackLibri.label)+'</small>':'')+'</div><b>'+money(quote.totalCents)+'</b></div>'+
 (quote.depositPercent===50?'<div class="manual-payment-split"><span>Entrada: <b>'+money(quote.depositCents)+'</b></span><span>Saldo: '+money(quote.balanceCents)+'</span></div>':'')+
 '<button class="manual-primary" type="button" data-manual-action="pay" '+(busy||quoting?'disabled':'')+'>'+(busy||quoting?'Conferindo…':quote.depositPercent===50?'Pagar entrada':'Continuar para pagamento')+'</button></footer></section>';
 root.setAttribute('aria-busy',String(busy||quoting));
 }
 function redrawQuote(){
 const y=window.scrollY;render();window.scrollTo(0,y);
 }
 function refresh(){
 if(busy)return;
 quoteRevision++;quoting=true;error='';redrawQuote();
 clearTimeout(quoteTimer);quoteTimer=setTimeout(()=>{void flushQuote();},120);
 }
 async function flushQuote(){
 if(quoteWriter)return quoteWriter;
 quoteWriter=(async()=>{
 while(quoting){
 const revision=quoteRevision, payload=selection(),snapshot={identity:identityVariant,variant:invitationVariant,chosen:new Map(chosen),quantities:new Map(quantities),coupon:couponCode};
 try{
 const result=await request('quote',payload);
 if(result.terms&&JSON.stringify(result.terms)!==JSON.stringify(activeTerms)){activeTerms=result.terms;terms=false;}
 quote=result.quote;savedIdentity=snapshot.identity;savedChosen=snapshot.chosen;savedQuantities=snapshot.quantities;savedVariant=snapshot.variant;savedCoupon=snapshot.coupon;
 if(revision!==quoteRevision)continue;
 }catch(e){
 if(revision!==quoteRevision)continue;
 error=e.message||'Não foi possível conferir a alteração.';couponCode=savedCoupon;invitationVariant=savedVariant;identityVariant=savedIdentity;chosen.clear();for(const [k,v] of savedChosen)chosen.set(k,v);quantities.clear();for(const [k,v] of savedQuantities)quantities.set(k,v);
 }
 quoting=false;redrawQuote();
 }
 })();
 try{await quoteWriter;}finally{quoteWriter=null;}
 }
 async function payFinal(){
 busy=true;error='';render();
 try{
  const finalSelection={...selection(),...(black?.status==='reserved'?{blackLibriClaimId:black.id}:{})};
  const final=await request('quote',finalSelection);quote=final.quote;if(final.terms&&JSON.stringify(final.terms)!==JSON.stringify(activeTerms)){activeTerms=final.terms;terms=false;busy=false;error='As condições foram atualizadas. Confira e aceite novamente.';render();return;}render();
  const result=await request('finish',{...finalSelection,id:c.revisionId,termsAccepted:true,confirmed:true,expectedTotalCents:quote.totalCents});
  const url=safePay(result.payment?.checkoutUrl);if(url){location.assign(url);return;}
  location.reload();
 }catch(e){
  // A provider failure can happen after the terms were recorded. Reopen the same
  // order rather than attempting another checkout or repeating its acceptance.
  try{const area=await api('/api/v2/customer-area/'+encodeURIComponent(token)+'/v3/briefing');if(area.briefing&&!area.briefing.revision){location.reload();return;}}catch{}
  error=e.message||'Não foi possível continuar. Reabra seu pedido para conferir o pagamento.';busy=false;render();
 }
 }
 async function findSuggestion(){
 for(const group of ['confirmation','filter','moments','save_the_date','reminder']){
  if(chosen.has(group)||blocked(group)||group==='confirmation'&&invitationVariant?.productCode==='cinematic_video')continue;
  const g=grouped.find(x=>x.key===group);if(!g)continue;
  const a=g.options[0];
  try{const next=(await request('quote',{...selection(),addonCodes:[...selection().addonCodes,a.code]})).quote;
   if(next.totalCents>quote.totalCents)return {group,a,next,delta:next.totalCents-quote.totalCents};
  }catch{/* Incompatible suggestions never block the original checkout. */}
 }
 return null;
 }
 function showSuggestion({group,a,next,delta}){
 const copy=SHOP_UPSELL_COPY[group]||[groupNames[group]||a.name,suggestionCopy[group]||a.name,'Quero adicionar'];
 const {d,close}=openStudioDialog(copy[0],'<div class="private-upsell"><span class="private-upsell-kicker">Uma sugestão para seu pedido</span>'+addonArt(group)+'<p>'+esc(copy[1])+'</p><div class="studio-manual-offer"><small>Por apenas mais</small><strong>'+money(delta)+'</strong></div><div class="studio-manual-offer-total"><span>Novo total <b>'+money(next.totalCents)+'</b></span>'+(next.depositPercent===50?'<span>Entrada <b>'+money(next.depositCents)+'</b></span><span>Saldo <b>'+money(next.balanceCents)+'</b></span>':'')+'</div><div class="studio-manual-dialog-actions"><button type="button" id="manualV3SuggestionAccept">Quero adicionar</button><button type="button" id="manualV3SuggestionSkip">Continuar sem este adicional</button></div></div>');
 d.classList.add('private-upsell-dialog');
 d.querySelector('#manualV3SuggestionSkip').onclick=()=>{close();finish();};
 d.querySelector('#manualV3SuggestionAccept').onclick=()=>{close();chosen.set(group,a.code);quote=next;savedChosen=new Map(chosen);savedQuantities=new Map(quantities);error='';render();};
 }
 async function finish(){
 if(busy||quoting)return;
 if(!terms){error='Leia e aceite os termos da contratação para continuar.';render();return;}
 if(!quote.items.some(i=>i.family==='convite')||black){await payFinal();return;}
 if(!suggestionSeen){suggestionSeen=true;busy=true;error='';render();const offer=await findSuggestion();busy=false;render();if(offer){showSuggestion(offer);return;}}
 busy=true;error='';render();
 let continuation=null;
 try{
  await openBlackLibriBeforePayment({manualV3Endpoint:endpoint,manualV3Selection:selection(),onContinue:claim=>{black=claim?.status==='reserved'?claim:{status:'unavailable'};continuation=payFinal();}});
  if(continuation){await continuation;return;}
  // The overlay owns its own click handlers and calls onContinue after the
  // balloon is selected. Closing it leaves the cart intact.
  busy=false;render();
 }catch(e){error=e.message;busy=false;render();}
 }
 root.addEventListener('change',e=>{
 if(e.target.matches('[data-manual-terms]')){terms=e.target.checked;return;}
 if(busy||black)return;
 if(e.target.matches('[data-manual-choice]')){const g=e.target.dataset.manualChoice;if(e.target.checked&&e.target.value)chosen.set(g,e.target.value);else chosen.delete(g);if(!albumSelected())chosen.delete('moments_extra');refresh();}
 if(e.target.matches('[data-manual-quantity-toggle]')){const code=e.target.dataset.manualQuantityToggle;quantities.set(code,e.target.checked?Math.max(1,quantities.get(code)||0):0);refresh();return;}
 if(e.target.matches('[data-manual-extra]')){const n=Number(e.target.value),max=Number(e.target.max);quantities.set(e.target.dataset.manualExtra,Number.isInteger(n)?Math.max(0,Math.min(max,n)):0);refresh();}
 });
 root.addEventListener('click',e=>{
 if(busy)return;
 const open=e.target.closest('[data-manual-open]');if(open&&!black){openOptions(open.dataset.manualOpen);return;}
 const action=e.target.closest('[data-manual-action]')?.dataset.manualAction;
 if(action==='identity'&&!black){openIdentity();return;}
 if(action==='format'&&!black){openFormat();return;}
 if(action==='extras'&&!black){const y=window.scrollY;extrasOpen=!extrasOpen;error='';render();window.scrollTo(0,y);root.querySelector('[data-manual-action="extras"]')?.focus({preventScroll:true});return;}
 if(action==='coupon'&&!c.couponCode&&!black){couponCode=root.querySelector('[data-manual-coupon]')?.value.trim().toUpperCase()||'';refresh();return;}
 if(action==='pay')finish();
 });
 render();
}
