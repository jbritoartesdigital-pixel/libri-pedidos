import { api, esc, money, showToast } from './admin-v2-core.js';

const cents = value => Math.round(Number(value || 0) * 100);
const reais = value => (Number(value || 0) / 100).toFixed(2);
const sum = values => values.map(x=>x).join('');
const selectedItems = options => options.current.items || [];
const productRow = options => selectedItems(options).find(x=>x.type==='product');
const addonRows = options => selectedItems(options).filter(x=>x.type==='addon');
function renderProductVariants(form,options){
  const select=form.querySelector('#adminEditProduct');
  const variant=form.querySelector('#adminEditVariant');
  const chosen=options.catalog.products.find(p=>p.code===select.value);
  const current=productRow(options);
  const currentConfig=current?.config||{};
  if(!chosen){
    variant.innerHTML='<option value="">Produto atual mantido</option>';
    variant.disabled=true;
    const knownOriginal=options.catalog.products.some(p=>p.code===currentConfig.productCode);
    form.querySelector('#adminEditLegacyScenes').disabled=knownOriginal;
    return;
  }
  const values=chosen.variants||[];
  const defaultValue=chosen.code===currentConfig.productCode
    ? (values.find(v=>Number(v.sceneCount)===Number(currentConfig.sceneCount)
      && Number(currentConfig.sceneCount)>0)?.code
      || currentConfig.variantCode)
    : values.find(v=>v.isDefault)?.code;
  variant.innerHTML=values.map(v=>`<option value="${esc(v.code)}"
    ${v.code===defaultValue?'selected':''}>${esc(v.label)} • ${money(v.priceCents)}</option>`).join('');
  variant.disabled=false;
  form.querySelector('#adminEditLegacyScenes').disabled=true;
  form.querySelector('#adminEditLegacyScenes').value='';
}
function capture(form,options){
  const product=productRow(options);
  const currentConfig=product?.config||{};
  const productCode=form.querySelector('#adminEditProduct').value;
  const useOriginal=productCode==='__keep__';
  const variantCode=useOriginal ? '' : form.querySelector('#adminEditVariant').value;
  const sceneOverride=useOriginal && !form.querySelector('#adminEditLegacyScenes').disabled
    ? form.querySelector('#adminEditLegacyScenes').value.trim() : '';
  return {productCode:useOriginal?'':productCode,variantCode,
    sceneCountOverride:sceneOverride||null,
    addonCodes:[...form.querySelectorAll('[data-edit-addon]:checked')].map(x=>x.value),
    manualDiscountCents:cents(form.querySelector('#adminEditDiscount').value),
    priceAdjustmentCents:cents(form.querySelector('#adminEditAdjustment').value),
    paymentDepositPercent:form.querySelector('#adminEditDepositPercent')?.value
      ? Number(form.querySelector('#adminEditDepositPercent').value)
      : options.current.paymentDepositPercent,
    expectedTotalCents:options.current.totalCents,
    expectedRevision:options.current.revision,
    note:form.querySelector('#adminEditNote').value.trim(),
  };
}
function cardHtml(options){
  const current=options.current;
  const original=productRow(options);
  const cfg=original?.config||{};
  const known=options.catalog.products.some(p=>p.code===cfg.productCode);
  const paid=current.paidCents;
  const productOptions=options.catalog.products.map(p=>
    `<option value="${esc(p.code)}" ${p.code===cfg.productCode?'selected':''}>${esc(p.name)}</option>`).join('');
  const selectedAddonCodes=new Set(addonRows(options).map(x=>x.code));
  const addons=options.catalog.addons.map(a=>
    `<label class="admin-edit-addon"><input type="checkbox" data-edit-addon value="${esc(a.code)}"
      ${selectedAddonCodes.has(a.code)?'checked':''}>
      <span><strong>${esc(a.name)}</strong><small> ${money(a.priceCents)}</small></span></label>`).join('');
  const inactive=addonRows(options).filter(a=>!options.catalog.addons.some(x=>x.code===a.code));
  return `<div class="admin-edit-order">
    <div class="admin-edit-intro">
      <strong>Alterações combinadas pelo WhatsApp</strong>
      <small>Revise a diferença antes de salvar. Nenhum Pix ou pagamento no cartão será modificado automaticamente.</small>
    </div>
    <div class="admin-edit-totals"><span>Total atual <b>${money(current.totalCents)}</b></span>
      <span>Já recebido <b>${money(paid)}</b></span>
      <span>Saldo atual <b>${money(Math.max(0,current.totalCents-paid))}</b></span></div>
    ${current.pendingMercadoPago ? `
      <div class="notice info">
        <strong>Cobrança integral já aberta</strong>
        <p>Não crie outro pedido. Para autorizar 50%, confirme o encerramento do checkout
          antigo no Mercado Pago. O código, brinde, cenas e briefing do pedido serão preservados.</p>
        ${current.canReleaseOldCheckout ? `
          <button id="adminEditReleaseCheckout" class="btn btn-secondary" type="button">
            Encerrar checkout antigo para autorizar 50%
          </button>` : '<small>Há pagamento ou status incompatível. Confira o Financeiro.</small>'}
      </div>` : ''}
    <div class="field"><label for="adminEditProduct">Produto contratado</label>
      <select id="adminEditProduct" class="select">
      <option value="__keep__" selected>Manter: ${esc(original?.name||'produto atual')} (sem reajuste)</option>
      ${productOptions}</select></div>
    <div class="field"><label for="adminEditVariant">Versão / quantidade de cenas do catálogo</label>
      <select id="adminEditVariant" class="select" disabled></select>
      <small>Para alterar cenas, selecione o produto acima e escolha a nova versão. Apenas adicionar extras mantém o valor do convite.</small></div>
    <div class="field"><label for="adminEditLegacyScenes">Cenas do modelo antigo (se não estiver no catálogo)</label>
      <input type="number" id="adminEditLegacyScenes" class="input" inputmode="numeric"
        min="1" max="30" placeholder="Ex.: 7" value="${Number(cfg.sceneCount)||''}"></div>
    <details><summary>Adicionar ou retirar adicionais</summary>
      <div class="admin-edit-addons">${addons||'<small>Sem adicionais ativos no catálogo.</small>'}</div>
      ${inactive.length?`<small>Preservados (fora do catálogo atual): ${inactive.map(x=>esc(x.name)).join(', ')}</small>`:''}
    </details>
    <div class="admin-edit-grid">
      <div class="field"><label for="adminEditDiscount">Desconto manual adicional (R$)</label>
        <input id="adminEditDiscount" type="number" class="input" inputmode="decimal" min="0"
          step="0.01" value="${reais(current.manualDiscountCents)}"></div>
      <div class="field"><label for="adminEditAdjustment">Ajuste combinado de preço (R$)</label>
        <input id="adminEditAdjustment" type="number" class="input" inputmode="decimal"
          step="0.01" value="${reais(current.priceAdjustmentCents)}"></div>
    </div>
    <small>Use ajuste positivo para cobrar uma cena ou serviço fora do catálogo. Um desconto adicional não altera descontos anteriores.</small>
    ${current.paymentMethod==='pix' ? `
      <div class="field admin-edit-deposit">
        <label for="adminEditDepositPercent">Pagamento Pix combinado com a cliente</label>
        <select id="adminEditDepositPercent" class="select"
          ${!current.canEditDeposit ? 'disabled' : ''}>
          <option value="100" ${current.paymentDepositPercent!==50 ? 'selected' : ''}>
            100% antecipado (padrão)
          </option>
          <option value="50" ${current.paymentDepositPercent===50 ? 'selected' : ''}>
            Exceção autorizada: 50% de entrada
          </option>
        </select>
        <small>${current.canEditDeposit
          ? 'Só a administradora autoriza 50%. O link do pedido e o brinde permanecem iguais. A cliente pagará a nova entrada dentro do pedido original.'
          : current.canReleaseOldCheckout
            ? 'Primeiro encerre a cobrança integral acima. Depois selecione 50%, confira o valor e salve.'
            : 'Condição bloqueada porque há pagamento recebido, reserva sem identificação ou etapa incompatível. Confira o Financeiro.'
        }</small>
      </div>
    ` : '<p class="notice info">Cartão permanece 100% integral. A exceção de 50% é somente para Pix.</p>'}
    <div class="field"><label for="adminEditNote">O que foi combinado no WhatsApp?</label>
      <textarea id="adminEditNote" class="textarea" rows="2" maxlength="800"
        placeholder="Ex.: acrescentar mais uma cena e confirmação, desconto autorizado"></textarea></div>
    <p id="adminEditQuote" role="status" class="admin-edit-quote">Confira o novo valor antes de salvar.</p>
    <div class="admin-edit-buttons">
      <button id="adminEditPreview" class="btn btn-secondary" type="button">Conferir alteração</button>
      <button id="adminEditSave" class="btn btn-primary" type="button" disabled>Salvar alterações</button>
      <button id="adminEditCancel" class="btn btn-ghost" type="button">Fechar</button>
    </div>
    <small>O endereço original do pedido continua válido para a cliente: não envie outro link de compra.
      Apenas um checkout antigo do Mercado Pago poderá ser encerrado, após sua confirmação.
      Para pagamentos já recebidos, confira o Financeiro e não gere segunda cobrança.</small>
  </div>`;
}
function manualServiceSectionHtml(data){
  const serviceOptions=[
    ...(data.products||[]).flatMap(p=>(p.variants||[]).map(v=>({value:'product|'+p.code+'|'+v.code,name:p.name+' · '+v.label,cents:v.priceCents}))),
    ...(data.retrospectives||[]).map(r=>({value:'retrospective|'+r.code+'|',name:r.name,cents:r.priceCents})),
  ];
  const records=(data.services||[]).map(s=>'<details class="notice admin-manual-service-record" data-manual-service="'+s.id+'"><summary><strong>'+esc(s.title)+'</strong> · '+money(s.agreedCents)+'</summary>'
    +'<div class="field"><label>Valor (R$)</label><input class="input" data-manual-amount type="number" step="0.01" min="0.01" value="'+reais(s.agreedCents)+'"></div>'
    +'<div class="field"><label>Pagamento</label><select class="select" data-manual-payment><option value="pending" '+(s.paymentStatus!=='paid'?'selected':'')+'>Pendente</option><option value="paid" '+(s.paymentStatus==='paid'?'selected':'')+'>Pago</option></select></div>'
    +'<div class="field"><label>Entrega</label><select class="select" data-manual-delivery><option value="pending" '+(s.deliveryStatus!=='delivered'?'selected':'')+'>Pendente</option><option value="delivered" '+(s.deliveryStatus==='delivered'?'selected':'')+'>Entregue</option></select></div>'
    +'<div class="field"><label>Link de entrega</label><input class="input" data-manual-url type="url" value="'+esc(s.deliveryUrl||'')+'" placeholder="https://..."></div>'
    +'<div class="field"><label>Observação</label><textarea class="textarea" data-manual-note rows="2">'+esc(s.note||'')+'</textarea></div>'
    +'<button type="button" class="btn btn-secondary" data-manual-save>Salvar serviço</button></details>').join('');
  const options=serviceOptions.map(x=>'<option value="'+esc(x.value)+'" data-cents="'+Number(x.cents||0)+'">'+esc(x.name)+'</option>').join('');
  return '<section class="card admin-manual-service" style="margin-top:16px"><h3>Serviços adicionais</h3>'
    +'<p><small>Contratações posteriores ficam no mesmo pedido sem alterar o convite, briefing ou produção original.</small></p>'+records
    +(options?'<details><summary>Adicionar novo serviço</summary><div class="field"><label>Novo serviço / pacote</label><select id="adminManualServiceCatalog" class="select">'+options+'</select></div>'
      +'<div class="field"><label>Valor combinado (R$)</label><input type="number" min="0.01" step="0.01" id="adminManualServiceAmount" class="input"></div>'
      +'<div class="field"><label>Pagamento</label><select id="adminManualServicePayment" class="select"><option value="pending">Pendente</option><option value="paid">Pago</option></select></div>'
      +'<div class="field"><label>Entrega</label><select id="adminManualServiceDelivery" class="select"><option value="pending">Pendente</option><option value="delivered">Entregue</option></select></div>'
      +'<div class="field"><label>Link de entrega</label><input id="adminManualServiceUrl" class="input" type="url" placeholder="https://..."></div>'
      +'<div class="field"><label>Referência do acordo</label><textarea id="adminManualServiceNote" maxlength="800" rows="2" class="textarea"></textarea></div>'
      +'<button type="button" class="btn btn-secondary" id="adminManualServiceAdd">Registrar novo serviço</button></details>':'')+'</section>';
}
export function bindAdminOrderEditing(detail,onChanged,close,reopen){
  const toggle=document.getElementById('editAdminOrder');
  const panel=document.getElementById('adminEditOrderPanel');
  if(!toggle||!panel)return;
  let options=null;
  let verified=null;
  const hide=()=>{panel.classList.add('hidden');toggle.setAttribute('aria-expanded','false');};
  const begin=async()=>{
    toggle.disabled=true;
    try {
      const [response,manualResponse]=await Promise.all([
        api(`/api/admin/v2/orders/${detail.order.code}/edit`),
        api(`/api/admin/v2/orders/${detail.order.code}/manual-services`),
      ]);
      options=response.result;
      panel.innerHTML=cardHtml(options)+manualServiceSectionHtml(manualResponse.result);
      panel.classList.remove('hidden');
      toggle.setAttribute('aria-expanded','true');
      const form=panel;
      const p=form.querySelector('#adminEditProduct');
      const original=productRow(options);
      const originalCode=original?.config?.productCode||'';
      const isKnown=options.catalog.products.some(item=>item.code===originalCode);
      p.value='__keep__';
      renderProductVariants(form,options);
      const preview=form.querySelector('#adminEditQuote');
      const save=form.querySelector('#adminEditSave');
      const invalidate=()=>{verified=null;save.disabled=true;
        preview.textContent='Alterações não conferidas. Confira o novo total antes de salvar.';};
      form.querySelector('.admin-edit-order').querySelectorAll('input,textarea,select').forEach(el=>
        el.addEventListener('input',invalidate));
      p.addEventListener('change',()=>{renderProductVariants(form,options);invalidate();});
      form.querySelector('#adminEditCancel').addEventListener('click',hide);
      const manualSelect=form.querySelector('#adminManualServiceCatalog');
      const manualAmount=form.querySelector('#adminManualServiceAmount');
      const manualAdd=form.querySelector('#adminManualServiceAdd');
      if(manualSelect&&manualAdd){
        let manualRequestKey=crypto.randomUUID();
        const suggestAmount=()=>{
          manualAmount.value=reais(Number(manualSelect.selectedOptions[0]?.dataset.cents||0));
        };
        suggestAmount();
        manualSelect.addEventListener('change',suggestAmount);
        for(const element of [manualSelect,manualAmount,form.querySelector('#adminManualServiceNote')]){
          element.addEventListener('input',()=>{manualRequestKey=crypto.randomUUID();});
        }
        manualAdd.addEventListener('click',async()=>{
          const [kind,catalogCode,variantCode]=manualSelect.value.split('|');
          const agreedCents=cents(manualAmount.value);
          const note=form.querySelector('#adminManualServiceNote').value.trim();
          const paymentStatus=form.querySelector('#adminManualServicePayment').value;
          const deliveryStatus=form.querySelector('#adminManualServiceDelivery').value;
          const deliveryUrl=form.querySelector('#adminManualServiceUrl').value.trim();
          if(!Number.isSafeInteger(agreedCents)||agreedCents<=0||note.length<5){
            showToast('Informe o valor e descreva o acordo (mínimo 5 caracteres).');return;
          }
          if(!confirm('Registrar este serviço no mesmo pedido '+detail.order.code
            +'? O valor original, os pagamentos e a produção anterior não serão alterados.'))return;
          manualAdd.disabled=true;
          try{
            await api(`/api/admin/v2/orders/${detail.order.code}/manual-services`,{
              method:'POST',body:JSON.stringify({
                kind,catalogCode,variantCode,agreedCents,note,paymentStatus,deliveryStatus,deliveryUrl,requestKey:manualRequestKey,confirmed:true,
              }),
            });
            showToast('Serviço complementar registrado no pedido.');
            close();
            if(onChanged)await onChanged();
            await reopen(detail.order.code,onChanged);
          }catch(error){showToast(error.message||'Erro ao registrar serviço.');manualAdd.disabled=false;}
        });
      }
      form.querySelectorAll('[data-manual-save]').forEach(button=>button.addEventListener('click',async()=>{
        const record=button.closest('[data-manual-service]'); const id=record.dataset.manualService;
        const body={agreedCents:cents(record.querySelector('[data-manual-amount]').value),
          paymentStatus:record.querySelector('[data-manual-payment]').value,
          deliveryStatus:record.querySelector('[data-manual-delivery]').value,
          deliveryUrl:record.querySelector('[data-manual-url]').value.trim(),
          note:record.querySelector('[data-manual-note]').value.trim()};
        button.disabled=true;
        try{await api(`/api/admin/v2/orders/${detail.order.code}/manual-services/${id}`,{method:'PATCH',body:JSON.stringify(body)});
          showToast('Serviço atualizado.'); await begin();
        }catch(error){showToast(error.message);button.disabled=false;}
      }));
      form.querySelector('#adminEditReleaseCheckout')?.addEventListener('click', async event => {
        if (!confirm(
          'O checkout do Mercado Pago de 100% será cancelado após conferir se não houve pagamento.\n\n'
          + 'O pedido da cliente NÃO será apagado: brinde, cenas, briefing e link original serão mantidos.\n\n'
          + 'Você confirma que deseja autorizar uma nova entrada de 50% neste mesmo pedido?'
        )) return;
        const button=event.currentTarget;
        button.disabled=true;
        try {
          const response=await api(
            `/api/admin/v2/orders/${detail.order.code}/edit/release-checkout`,
            {method:'POST',body:JSON.stringify({confirmCancellation:true})},
          );
          showToast(response.result.cancelled
            ? 'Checkout anterior encerrado. Pedido e brinde preservados. Selecione 50%.'
            : 'Checkout já encerrado. Selecione 50% para esta cliente.');
          await begin();
          const select=panel.querySelector('#adminEditDepositPercent');
          if (select && !select.disabled) {
            select.value='50';
            select.dispatchEvent(new Event('input',{bubbles:true}));
          }
        } catch(error){
          button.disabled=false;
          showToast(error.message || 'Não foi possível confirmar o cancelamento do checkout.');
        }
      });
      form.querySelector('#adminEditPreview').addEventListener('click',async e=>{
        const button=e.currentTarget;button.disabled=true;
        try {
          const body=capture(form,options);
          const r=await api(`/api/admin/v2/orders/${detail.order.code}/edit`,{
            method:'POST',body:JSON.stringify(body),
          });
          verified=JSON.stringify(body);
          const v=r.result;
          save.disabled=!v.changed||options.current.pendingMercadoPago;
          preview.innerHTML=`<strong>Novo total: ${money(v.newTotalCents)}</strong>
            <span>Entrada Pix autorizada: ${v.depositPercent}% • ${money(v.depositCents)}</span>
            ${v.balanceCents > 0 ? `<span>Saldo contratado: ${money(v.balanceCents)}</span>` : ''}
            <span>Produto / cenas: ${money(v.productDifferenceCents || 0)} de alteração</span>
            <span>Adicionais: ${money(v.addonDifferenceCents || 0)} de alteração</span>
            <span>Diferença total: ${money(v.newTotalCents-v.beforeTotalCents)}</span>
            <span>Já recebido: ${money(v.paidCents)}</span>
            <span>Saldo após alteração: ${money(v.remainingCents)}</span>
            <small>${esc(v.note)}</small>`;
        }catch(err){verified=null;save.disabled=true;preview.textContent=err.message;}
        finally{button.disabled=false;}
      });
      save.addEventListener('click',async()=>{
        const body=capture(form,options);
        if(!verified||verified!==JSON.stringify(body)){invalidate();return;}
        if(body.note.length<5){showToast('Explique o que foi combinado com a cliente.');return;}
        if(!confirm(`Salvar alteração no mesmo pedido ${detail.order.code}? A entrada Pix será de ${body.paymentDepositPercent}% conforme a prévia. Brinde, briefing e link do pedido permanecem; nenhum novo pedido ou pagamento será criado agora.`))return;
        save.disabled=true;
        try {
          const answer=await api(`/api/admin/v2/orders/${detail.order.code}/edit`,{
            method:'PATCH',body:JSON.stringify(body),
          });
          close();
          showToast(answer.result.briefingNeedsReview
            ? 'Pedido atualizado. Confira o briefing após alterar cenas/adicionais.'
            : `Pedido atualizado: Pix ${answer.result.depositPercent}% • ${money(answer.result.depositCents)} agora ✓`);
          if(onChanged)await onChanged();
          await reopen(detail.order.code,onChanged);
        }catch(err){showToast(err.message);save.disabled=false;}
      });
    }catch(error){showToast(error.message);}
    finally{toggle.disabled=false;}
  };
  toggle.addEventListener('click',()=>{if(!panel.classList.contains('hidden')){hide();return;}begin();});
}
