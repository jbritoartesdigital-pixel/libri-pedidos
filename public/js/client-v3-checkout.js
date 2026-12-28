import {trackStoreStage,storeJourneyId,finishStoreJourney} from './store-funnel.js';
// Unified V3 checkout. Short-lived draft is scoped to this browser tab and cart.
// Once a payment attempt is sent, only the exact same payload may be retried.
const esc=v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const money=v=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v/100);
const day=v=>String(v).split('-').reverse().join('/');
import {pendingV3CheckoutKey,keepV3CheckoutKey,clearV3CheckoutKey,mountV3PaymentRecovery} from './client-v3-payment-recovery.js?v=79';
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(18)),b=>b.toString(16).padStart(2,'0')).join('');
const labels={identidade_visual:'Libri Ateliê',retrospectiva:'Retrospectiva'};
export function mountV3Checkout(root,{items,eventType,eventSubtype='',eventDate='',preferredName='',contactDraft={},simulationMode=false,request,onBack,onDate=()=>{},whatsappUrl='',editorial=false}){
  trackStoreStage('dados');
  const cart={items:JSON.parse(JSON.stringify(items)),eventType,eventSubtype};
  let form={name:String(preferredName||'').trim().slice(0,60),whatsapp:'',email:'',instagram:'',honoreeName:'',...contactDraft,eventDate,paymentMethod:'pix',couponCode:'',deliveryWindow:null};
  const draftKey='libriV3CheckoutDraft:'+ (simulationMode?'test':'live');
  const draftScope=JSON.stringify(cart);
  const draftFields=['name','whatsapp','instagram','honoreeName','eventDate','paymentMethod','couponCode'];
  try{const saved=JSON.parse(sessionStorage.getItem(draftKey)||'null');if(saved?.scope===draftScope&&Date.now()-saved.time<1800000){for(const k of draftFields)if(typeof saved.fields?.[k]==='string')form[k]=saved.fields[k];}}catch{}
  function saveDraft(){try{sessionStorage.setItem(draftKey,JSON.stringify({scope:draftScope,time:Date.now(),fields:Object.fromEntries(draftFields.map(k=>[k,form[k]]))}));}catch{}}
  function clearDraft(){try{sessionStorage.removeItem(draftKey);sessionStorage.removeItem('libriV3EarlyContact:'+(simulationMode?'test':'live'));}catch{}}
  function draftInput(e){if(busy||attempt||!draftFields.includes(e.target.name))return;form[e.target.name]=e.target.value;saveDraft();}
  let quote=null,terms=null,enabled=false,options=[],accepted=new Set(),busy=false,error='',attempt=null,attemptKey=null;
  let agendaChecked=false,nextAvailability=null;
  let blackChecked=false,blackClaim=null,checkingBlack=false,urgentQuote=null,urgentAccepted=false,couponOpen=false,blackConflict=false;
  const hasInvite=cart.items.some(i=>! /^(atelie_|retrospectiva)/.test(i.productCode));
  const blackSelection=()=>blackClaim?{blackLibriClaimId:blackClaim.id,clientRequestId:attemptKey,customer:{name:form.name,whatsapp:form.whatsapp,email:form.email}}:{};
  function readForm(){
    
    const couponDetails=root.querySelector('#v3-coupon-details');if(couponDetails)couponOpen=couponDetails.open;
    for(const k of ['name','whatsapp','instagram','honoreeName','eventDate','paymentMethod','couponCode']){
      const el=root.querySelector('[name="'+k+'"]');if(el)form[k]=el.value;
    }
    const checked=root.querySelector('[name="deliveryWindow"]:checked');
    if(checked)form.deliveryWindow=options[Number(checked.value)]||null;
    accepted=new Set(Array.from(root.querySelectorAll('[data-v3-term]:checked'),x=>x.value));
    urgentAccepted=!!root.querySelector('[name="urgencyAccepted"]:checked');saveDraft();
  }
  function summary(){
    if(!quote)return '';
    const display=urgentQuote&&urgentAccepted?urgentQuote:quote;
    return '<div class="v3-lines">'+display.items.map(x=>'<div class="v3-line"><span>'+esc(x.productName)+'</span><b>'+money(x.grossCents-(x.urgencyAmountCents||0))+'</b></div>').join('')+
      (quote.discountCents?'<div class="v3-line"><span>'+esc(quote.selectedDiscount==='black_libri'?'Black Libri':quote.selectedDiscount==='coupon'?'Cupom '+quote.coupon.code:quote.selectedDiscount==='combined'?'Desconto combinado ('+quote.combinedDiscountPercent+'%)':'Desconto do convite')+'</span><b>− '+money(quote.discountCents)+'</b></div>':'')+
      (quote.blackLibri?'<p class="v3-notice"><strong>'+esc(quote.blackLibri.label)+'</strong><br>'+esc(quote.blackLibri.gift?'Presente incluído, sem custo.':quote.blackLibri.applied?'Benefício aplicado.':'Mantivemos a melhor condição disponível.')+'</p>':'')+
      (display.urgencyAmountCents?'<div class="v3-line"><span>Encaixe urgente ('+display.urgencyPercent+'%)</span><b>'+money(display.urgencyAmountCents)+'</b></div>':'')+
      (display.cardFeeCents?'<div class="v3-line"><span>Taxa de cartão</span><b>'+money(display.cardFeeCents)+'</b></div>':'')+
      '</div><div class="v3-total"><strong>Total integral</strong><b>'+money(display.totalCents)+'</b></div>';
  }
  const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  function field(name,label,type='text',required=true,max=180){
    return (editorial?'<div class="shop-checkout-field">':'')+'<label for="v3c-'+name+'">'+label+'</label><input class="v3-at-input" id="v3c-'+name+'" name="'+name+'" type="'+type+'" value="'+esc(form[name])+'" maxlength="'+max+'" '+(name==='whatsapp'?'autocomplete="tel" inputmode="tel" ':name==='email'?'autocomplete="email" ':name==='name'?'autocomplete="name" ':'')+(name==='eventDate'?'min="'+today()+'" ':'')+(name==='whatsapp'&&blackClaim?'readonly ':'')+(required?'required':'')+'>'+(editorial?'</div>':'');
  }
  function unavailableContact(){
    if(!agendaChecked||busy||options.length||!form.eventDate||urgentQuote)return '';
    const text='Olá, Libri! Gostaria de verificar a possibilidade de atendimento para '+day(form.eventDate)+'. Minha sacola: '+(quote?.items||[]).map(x=>x.productName).join(', ')+'.'+(urgentQuote?' Vi a informação sobre encaixe urgente de '+urgentQuote.urgencyPercent+'% e gostaria de consultar a disponibilidade.':'');
    const safe=/^https:\/\/wa\.me\/[1-9]\d{9,14}$/.test(whatsappUrl);
    return '<div class="v3-notice" role="status"><strong>Não há disponibilidade normal para esta data.</strong>'+(nextAvailability?'<p>Próxima janela: '+esc(day(nextAvailability.start))+' a '+esc(day(nextAvailability.end))+'. Para festas a partir de '+esc(day(nextAvailability.eventDate))+'.</p>':'<p>Não encontramos uma próxima janela no período consultado.</p>')+'<p>Fale com a Libri para consultar a possibilidade de atendimento. O encaixe depende de aprovação.</p>'+(safe&&!simulationMode?'<a class="v3-btn v3-btn-secondary" href="'+esc(whatsappUrl+'?text='+encodeURIComponent(text))+'" target="_blank" rel="noopener noreferrer">Consultar pelo WhatsApp</a>':simulationMode?'<span class="v3-mini">Consultar pelo WhatsApp (simulação)</span>':'')+'</div>';
  }
  function render(){
    const priorScroll=root.querySelector('#v3-unified-checkout>fieldset')?.scrollTop||0;
    const termRows=terms?[{family:'general',...terms.general},...terms.services]:[];
    root.innerHTML='<section class="v3-panel v97-checkout'+(editorial?' shop-checkout-editorial':'')+'">'+(!attempt?'<button type="button" class="shop-nav-back" data-v3-checkout="back" '+(busy?'disabled':'')+'>← Voltar</button>':'')+'<header class="v97-checkout-header"><h1 class="v3-title">Finalizar pedido</h1></header>'+
      (!enabled&&!busy&&terms?'<div class="v3-notice">Pagamento indisponível no momento.</div>':'')+
      (error?'<div class="v3-notice" role="alert">'+esc(error)+'</div>':'')+
      (blackConflict?'<div class="v3-black-recovery"><strong>Você já tem uma surpresa registrada!</strong><p>Seu presente não será sorteado novamente. Se a Libri enviou um código de recuperação, informe abaixo.</p><label for="v3-black-code">Código de recuperação</label><input id="v3-black-code" class="v3-at-input" autocomplete="off"><button type="button" class="v3-btn v3-btn-secondary" data-v3-checkout="black-recover">Recuperar presente</button><p class="v3-mini">Se não tiver o código, fale com a Libri antes de pagar para preservar o benefício.</p></div>':'')+
      '<form id="v3-unified-checkout"><fieldset '+(busy||attempt?'disabled':'')+' style="border:0;padding:0;margin:0;min-width:0">'+(editorial?'<div class="shop-checkout-column shop-checkout-customer">':'')+
      '<section class="v3-checkout-block" data-checkout-stage="dados"><h2><span class="v97-step-no">01</span> Seus dados</h2><div class="v3-checkout-fields">'+field('name','Seu nome','text',true,160)+field('whatsapp','WhatsApp','tel',true,30)+'<details class="v3-instagram-optional" '+(form.instagram?'open':'')+'><summary>Adicionar Instagram (opcional)</summary>'+field('instagram','Seu perfil no Instagram','text',false,31)+'<small>Para contato sobre sua encomenda, se desejar. Não autoriza mensagens promocionais.</small></details></div>'+
      '</section><section class="v3-checkout-block" data-checkout-stage="dados"><h2><span class="v97-step-no">02</span> Sua comemoração</h2>'+field('honoreeName',eventType==='birthday'?'Nome da criança ou aniversariante':'Nome do homenageado ou evento')+field('eventDate','Data do evento','date')+
      (busy&&form.eventDate?'<p class="v3-agenda-loading v3-inline-loading" role="status"><span class="v3-inline-line" aria-hidden="true"></span>Consultando a agenda da Libri…</p>':'')+
      (options.length?'<div class="v3-notice shop-checkout-agenda" data-v3-delivery-options data-checkout-stage="agenda"><strong>Escolha a previsão de entrega</strong>'+options.map((o,i)=>({o,i})).sort((a,b)=>a.o.start.localeCompare(b.o.start)).map(({o,i})=>'<label class="v3-agenda-option"><input type="radio" name="deliveryWindow" value="'+i+'" '+(form.deliveryWindow?.start===o.start&&form.deliveryWindow?.end===o.end?'checked':'')+' required> '+esc(day(o.start)+' a '+day(o.end))+(o.earliest?' · Primeira entrega disponível':'')+(o.recommended?' · Prazo recomendado pela Libri':'')+'</label>').join('')+'<p class="v3-mini">O prazo recomendado considera a data da sua festa. Você também pode escolher a primeira entrega disponível. A previsão depende de pagamento, briefing e materiais completos. A reserva só ocorre ao contratar.</p></div>':'')+
      unavailableContact()+
      (urgentQuote?'<div class="v3-notice shop-checkout-urgency" data-v3-delivery-options data-checkout-stage="agenda"><strong>Não há disponibilidade normal para esta data.</strong><p>Solicite a análise de um encaixe urgente, com adicional de '+urgentQuote.urgencyPercent+'% ('+money(urgentQuote.urgencyAmountCents)+'). Nenhuma cobrança ou reserva será criada antes da aprovação. Após registrar, você poderá consultar a Libri pelo WhatsApp com o código do pedido.</p>'+(nextAvailability?'<p>Próxima janela normal: '+esc(day(nextAvailability.start))+' a '+esc(day(nextAvailability.end))+'. Para festas a partir de '+esc(day(nextAvailability.eventDate))+'.</p>':'')+'<label><input type="checkbox" name="urgencyAccepted" '+(urgentAccepted?'checked':'')+'> Solicitar análise pelo total de '+money(urgentQuote.totalCents)+'</label></div>':'')+
      '</section>'+(editorial?'</div><div class="shop-checkout-column shop-checkout-order">':'')+'<section class="v3-checkout-block" data-checkout-stage="pagamento"><h2><span class="v97-step-no">03</span> Pagamento e resumo</h2><label for="v3c-payment">Forma de pagamento</label><select class="v3-at-input" id="v3c-payment" name="paymentMethod"><option value="pix" '+(form.paymentMethod==='pix'?'selected':'')+'>Pix integral</option><option value="card" '+(form.paymentMethod==='card'?'selected':'')+'>Cartão integral</option></select>'+'<details id="v3-coupon-details" class="v3-coupon-disclosure" '+(couponOpen||form.couponCode?'open':'')+'><summary>Tenho um cupom de desconto</summary>'+field('couponCode','Código do cupom','text',false,80)+'<button type="button" class="v3-btn v3-btn-secondary" data-v3-checkout="coupon">Aplicar</button></details>'+summary()+
      '</section><section class="v3-checkout-block" data-checkout-stage="revisao"><h2><span class="v97-step-no">04</span> Condições da contratação</h2>'+termRows.map(t=>'<div class="v3-term-row"><details><summary>'+esc(labels[t.family]||'Condições gerais')+'</summary><p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(t.body)+'</p></details><label><input type="checkbox" data-v3-term value="'+esc(t.family)+'" '+(accepted.has(t.family)?'checked':'')+' required> Li e aceito estas condições.</label></div>').join('')+
      '</section>'+(editorial?'</div>':'')+'</fieldset><div class="v3-action-row'+(editorial?' shop-checkout-action':'')+'">'+
      (!simulationMode&&!(urgentQuote&&urgentAccepted)?'<div class="v3-mini" role="note" style="width:100%;line-height:1.5;margin:0 0 8px"><strong>Após o pagamento, retorne aqui!</strong><br>Você será direcionada ao Mercado Pago. Após pagar, retorne a esta página para concluir seu pedido e preencher o briefing.</div>':'')+
      '<button type="'+(attempt?'button':'submit')+'" '+(attempt?'data-v3-checkout="retry"':'')+' class="v3-btn v3-btn-primary" '+(!enabled||busy||!quote||!terms||(!attempt&&!options.length&&!(urgentQuote&&urgentAccepted))?'disabled':'')+'>'+(busy?'Conferindo…':attempt?'Retomar a mesma tentativa':urgentQuote&&urgentAccepted?'Registrar encaixe e consultar pelo WhatsApp':simulationMode?'Simular pagamento aprovado':'Confirmar e pagar')+'</button></div></form></section>';
    const scroll=root.querySelector('#v3-unified-checkout>fieldset');if(scroll)scroll.scrollTop=priorScroll;
    root.setAttribute('aria-busy',String(busy));
  }
  async function refresh({agenda=false}={}){
    if(busy||attempt)return;
    readForm();const hadUrgency=!!urgentQuote;busy=true;error='';render();
    try{
      const selection={...cart,paymentMethod:form.paymentMethod,couponCode:form.couponCode,...(simulationMode?{simulationPreview:true}:{}),...blackSelection()};
      const [p,t]=await Promise.all([request('/api/v3/cart/quote',selection),request('/api/v3/cart/terms',selection)]);
      quote=p.quote;
      const next=t.terms;
      if(JSON.stringify(next)!==JSON.stringify(terms))accepted.clear();
      terms=next;enabled=simulationMode||t.checkoutEnabled===true;
      if(agenda||hadUrgency){
        const previousWindow=form.deliveryWindow;agendaChecked=false;nextAvailability=null;options=[];form.deliveryWindow=null;urgentQuote=null;urgentAccepted=false;
        if(!form.eventDate)throw Error('Informe a data do evento.');
        if(form.eventDate<today())throw Error('A data do evento já passou. Escolha uma data atual ou futura.');
        const result=await request('/api/v3/cart/delivery-options',{...selection,eventDate:form.eventDate,includeNextAvailability:true});
        agendaChecked=true;nextAvailability=result.delivery.nextAvailability||null;quote=result.quote;options=(result.delivery.options||[]).slice().sort((a,b)=>Number(!!b.recommended)-Number(!!a.recommended)).slice(0,3);urgentQuote=result.urgencyQuote||null;
        if(previousWindow&&options.some(o=>o.start===previousWindow.start&&o.end===previousWindow.end))form.deliveryWindow=previousWindow;
        else if(options.length)form.deliveryWindow=options.find(o=>o.recommended)||options[0];
        // A confirmed unavailable date is shown beside the date field, with contact.
      }
    }catch(e){error=e.message;quote=null;}finally{busy=false;render();}
  }
  async function pay(){
    if(busy||checkingBlack||!enabled)return;
    if(!attempt){
      const el=root.querySelector('#v3-unified-checkout');
      if(!el.reportValidity())return;
      readForm();
      if(!form.name.trim()){error='Informe seu nome.';render();root.querySelector('#v3c-name')?.focus();return;}
      if(form.instagram.trim()&&!/^@?[A-Za-z0-9._]{1,30}$/.test(form.instagram.trim())){error='Confira o perfil do Instagram (somente o @), ou deixe em branco.';render();root.querySelector('#v3c-instagram')?.focus();return;}
      const phone=form.whatsapp.replace(/\D/g,'');
      if(!/^(?:[1-9]\d{9,10}|55[1-9]\d{9,10})$/.test(phone)){error='Informe um WhatsApp válido com DDD.';render();root.querySelector('#v3c-whatsapp')?.focus();return;}
      if(!form.eventDate||form.eventDate<today()){error='Escolha uma data de evento atual ou futura.';render();root.querySelector('#v3c-eventDate')?.focus();return;}
      if(!quote||!terms||(!form.deliveryWindow&&!(urgentQuote&&urgentAccepted))||!accepted.has('general')||terms.services.some(x=>!accepted.has(x.family))){error='Confira a agenda e aceite todas as condições.';render();return;}
      if(simulationMode){
        if(urgentQuote&&urgentAccepted){error='Para simular um pagamento confirmado, escolha uma data com entrega normal disponível. O encaixe ainda dependeria de aprovação.';render();return;}
        try{const {beginCustomerSimulation}=await import('./client-v3-customer-simulation.js?v=3');beginCustomerSimulation({quote,eventType,eventSubtype,form,window:form.deliveryWindow});clearDraft();detach();}
        catch(e){error=e.message||'Não foi possível iniciar a simulação.';render();}
        return;
      }
      try{
        attemptKey=pendingV3CheckoutKey()||token();
        keepV3CheckoutKey(attemptKey);
      }catch{error='O navegador não permite guardar a tentativa com segurança. Abra a loja em outro navegador.';render();return;}
      if(hasInvite&&!blackChecked){
        trackStoreStage('surpresa');
        checkingBlack=true;
        let immediate=false,opening=true;
        try{
          const {openBlackLibriBeforePayment}=await import('./client-v2-black-libri.js?v=102-studio');
          let legacyRequestId='';try{legacyRequestId=JSON.parse(localStorage.getItem('libriV2StoreState')||'null')?.clientRequestId||'';}catch{}
          await openBlackLibriBeforePayment({legacyRequestId,customer:{name:form.name,whatsapp:form.whatsapp,email:form.email},clientRequestId:attemptKey,v3Cart:{...cart,paymentMethod:form.paymentMethod,couponCode:form.couponCode},onContinue:claim=>{
            blackChecked=true;blackConflict=false;
            if(claim?.status==='reserved')blackClaim=claim;
            if(opening&&!claim){immediate=true;return;}
            // Recalculate capacity after the gift and request a fresh confirmation.
            refresh({agenda:true});
          }});
        }catch(e){blackConflict=e?.data?.code==='black_libri_private_claim';error=blackConflict?'A reserva existe, mas precisamos confirmar a chave de recuperação.':e.message;render();return;}
        finally{opening=false;checkingBlack=false;}
        if(!immediate)return;
      }
      trackStoreStage('tentativa');
      attempt={...cart,...blackSelection(),storeJourneyId:storeJourneyId(),customer:{name:form.name,whatsapp:form.whatsapp,email:form.email,...(form.instagram.trim()?{instagram:form.instagram.trim()}: {})},honoreeName:form.honoreeName,eventDate:form.eventDate,
        paymentMethod:form.paymentMethod,couponCode:form.couponCode,...(urgentQuote&&urgentAccepted?{urgencyRequested:true,expectedTotalCents:urgentQuote.totalCents}:{deliveryWindow:{start:form.deliveryWindow.start,end:form.deliveryWindow.end},expectedTotalCents:quote.totalCents}),
        clientRequestId:attemptKey,termsAccepted:true,termsVersion:terms.general.version};
      for(const t of terms.services){
        if(t.family==='identidade_visual'){attempt.atelieTermsAccepted=true;attempt.atelieTermsVersion=t.version;}
        if(t.family==='retrospectiva'){attempt.retrospectiveTermsAccepted=true;attempt.retrospectiveTermsVersion=t.version;}
      }
    }
    busy=true;error='';render();
    try{
      const result=await request('/api/v3/cart/checkout',attempt);
      const target=result.alreadyPaid||result.urgencyRequested?result.customerAreaPath:result.checkoutUrl;
      if(!target)throw Error('Não foi possível obter o link. Retome esta mesma tentativa.');
      const url=new URL(target,location.origin);
      if(result.alreadyPaid||result.urgencyRequested?url.origin!==location.origin:url.protocol!=='https:'||!/(^|\.)mercadopago\.com(\.br)?$/.test(url.hostname))throw Error('Link de pagamento indisponível.');
      // Retain the retry key until confirmed payment; do not create a new
      // attempt merely because the browser returns from the payment provider.
      if(result.alreadyPaid)clearV3CheckoutKey(attemptKey);
      if(result.urgencyRequested){
        const code=String(result.orderCode||'');
        const safe=/^https:\/\/wa\.me\/[1-9]\d{9,14}$/.test(whatsappUrl)&&/^LIBRI-\d+$/.test(code);
        const message='Olá, Libri! Registrei a solicitação de encaixe '+code+' para '+day(form.eventDate)+'. Gostaria de consultar a possibilidade de atendimento.';
        clearDraft();detach();finishStoreJourney();
        root.innerHTML='<section class="v3-panel" role="status"><h1 class="v3-title">Encaixe solicitado!</h1><p>Pedido '+esc(code)+' em análise. Nenhuma cobrança foi criada. O pagamento será liberado somente se a Libri aprovar.</p>'+summary()+'<div class="v3-action-row">'+(safe?'<a class="v3-btn v3-btn-primary" href="'+esc(whatsappUrl+'?text='+encodeURIComponent(message))+'" target="_blank" rel="noopener noreferrer">Consultar pelo WhatsApp</a>':'')+'<a class="v3-btn v3-btn-secondary" href="'+esc(url.pathname+url.search)+'">Acompanhar meu pedido</a></div></section>';
        root.setAttribute('aria-busy','false');return;
      }
      if(!result.alreadyPaid&&!result.urgencyRequested)trackStoreStage('redirecionamento');clearDraft();finishStoreJourney();location.assign(url.href);
    }catch(e){const invalidContact=e?.data?.code==='checkout_invalid'&&['Confira seus dados de contato.','Confira o perfil do Instagram (somente o @), ou deixe em branco.'].includes(e.message);if(invalidContact&&!blackClaim){clearV3CheckoutKey(attemptKey);attempt=null;attemptKey=null;blackChecked=false;error=e.message;}else{error=e.message+' Retome a mesma tentativa para evitar duplicidade.';}busy=false;render();}
  }
  root.addEventListener('input',draftInput);
  root.addEventListener('click',handleClick);
  root.addEventListener('change',handleChange);
  root.addEventListener('submit',handleSubmit);root.addEventListener('focusin',observeStage);root.addEventListener('pointerdown',observeStage);
  function observeStage(e){const stage=e.target.closest?.('[data-checkout-stage]')?.dataset.checkoutStage;if(stage&&!busy&&!attempt)trackStoreStage(stage);}
  function detach(){root.removeEventListener('input',draftInput);root.removeEventListener('click',handleClick);root.removeEventListener('change',handleChange);root.removeEventListener('submit',handleSubmit);root.removeEventListener('focusin',observeStage);root.removeEventListener('pointerdown',observeStage);}
  function handleClick(e){
    const action=e.target.closest('[data-v3-checkout]')?.dataset.v3Checkout;if(!action)return;
    if(action==='back'&&!busy&&!attempt){readForm();detach();onBack({name:form.name,whatsapp:form.whatsapp,instagram:form.instagram,honoreeName:form.honoreeName,eventDate:form.eventDate});}

    if(action==='coupon')refresh({agenda:!!form.eventDate});
    if(action==='black-recover')recoverBlack();
    if(action==='retry'&&attemptKey){detach();mountV3PaymentRecovery(root,{request,credential:{clientRequestId:attemptKey},onMissing:()=>{root.addEventListener('input',draftInput);root.addEventListener('click',handleClick);root.addEventListener('change',handleChange);root.addEventListener('submit',handleSubmit);root.addEventListener('focusin',observeStage);root.addEventListener('pointerdown',observeStage);pay();}});}
  }
  function handleChange(e){
    if(busy||attempt)return;
    if(e.target.name==='whatsapp'&&!blackClaim){blackChecked=false;blackConflict=false;}
    if(e.target.name==='eventDate'){readForm();onDate(form.eventDate);agendaChecked=false;nextAvailability=null;options=[];form.deliveryWindow=null;urgentQuote=null;urgentAccepted=false;if(form.eventDate&&form.eventDate<today()){error='A data do evento já passou. Escolha uma data atual ou futura.';render();}else if(form.eventDate&&e.target.validity.valid)refresh({agenda:true});else render();return;}
    if(e.target.name==='urgencyAccepted'){readForm();render();return;}
    if(e.target.name==='deliveryWindow'){readForm();trackStoreStage('agenda');}
    if(e.target.hasAttribute('data-v3-term')){readForm();trackStoreStage('revisao');}
    if(e.target.name==='paymentMethod'||e.target.name==='couponCode'){trackStoreStage('pagamento');refresh({agenda:!!form.eventDate});}
  }
  function handleSubmit(e){if(e.target.id==='v3-unified-checkout'){e.preventDefault();pay();}}
  async function recoverBlack(){
    if(busy||checkingBlack||attempt)return;
    const key=root.querySelector('#v3-black-code')?.value.trim().toLowerCase()||'';
    if(!/^[a-f0-9]{36}$/.test(key)){error='Confira o código enviado pela Libri.';render();return;}
    readForm();busy=true;error='';render();
    try{
      const status=await request('/api/v3/cart/black/status',{...cart,paymentMethod:form.paymentMethod,couponCode:form.couponCode,customer:{name:form.name,whatsapp:form.whatsapp,email:''},clientRequestId:key});
      if(status.claim?.status!=='reserved')throw Error('Não foi encontrada uma reserva válida para esse código.');
      keepV3CheckoutKey(key);attemptKey=key;blackClaim=status.claim;blackChecked=true;blackConflict=false;
    }catch(e){error=e.message;busy=false;render();return;}
    busy=false;render();await refresh({agenda:true});
  }
  render();refresh({agenda:!!form.eventDate});
}
