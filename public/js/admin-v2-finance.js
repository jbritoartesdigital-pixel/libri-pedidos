import {
  api,
  dateBr,
  dateTimeBr,
  empty,
  esc,
  modal,
  money,
  setViewMeta,
  showToast,
  viewRoot,
} from './admin-v2-core.js';

function movementLabel(
  row,
) {
  if (
    row.paymentType
    === 'refund'
    || row.direction
    === 'out'
  ) {
    return 'Reembolso';
  }

  if (
    row.paymentType
    === 'balance'
  ) {
    return 'Saldo';
  }

  if (
    row.paymentType
    === 'full_payment'
  ) {
    return 'Pagamento integral';
  }

  return 'Entrada';
}

function feeBreakdownHtml(row) {
  if (row.provider !== 'mercado_pago' || !row.feeKnown || !row.feeBreakdown) return '';
  const detail = row.feeBreakdown;
  const items = (detail.parts || []).map(part => `
    <div class="finance-fee-line">
      <span>${esc(part.label)}</span><strong>${money(part.amountCents)}</strong>
    </div>
  `).join('');
  return `
    <details class="finance-fee-details">
      <summary>Ver descontos</summary>
      <div class="finance-fee-breakdown">
        ${items}
        ${Number(detail.otherCents || 0) > 0 ? `
          <div class="finance-fee-line"><span>Diferença não discriminada pelo provedor</span>
            <strong>${money(detail.otherCents)}</strong></div>` : ''}
        <div class="finance-fee-line total"><span>Desconto efetivo</span>
          <strong>${money(row.feeCents)}</strong></div>
        ${detail.note ? `<small>${esc(detail.note)}</small>` : ''}
      </div>
    </details>`;
}

function todaySaoPaulo() {
  const parts =
    new Intl.DateTimeFormat(
      'en-CA',
      {
        timeZone:
          'America/Sao_Paulo',
        year:
          'numeric',
        month:
          '2-digit',
        day:
          '2-digit',
      },
    )
      .formatToParts(
        new Date(),
      );

  const map =
    Object.fromEntries(
      parts.map(
        (part) => [
          part.type,
          part.value,
        ],
      ),
    );

  return `${map.year}-${map.month}-${map.day}`;
}

// Payment receipt dates describe money already received, not future due dates.
// Input[type=date] displays DD/MM/YYYY on pt-BR browsers but returns ISO value.
export function financeReceiptDateMessage(value, today = todaySaoPaulo()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) {
    return 'Escolha uma data de recebimento válida.';
  }
  if (value > today) {
    const br = iso => iso.split('-').reverse().join('/');
    return `A data ${br(value)} ainda não chegou. Escolha até hoje (${br(today)}).`;
  }
  return '';
}

export async function renderFinance(openOrderDetail = null) {
  setViewMeta(
    'Financeiro',
    'Caixa e recebimentos',
  );

  viewRoot.innerHTML = `
    <div class="toolbar">
      <select
        id="financePreset"
        class="select"
        style="max-width:220px"
      >
        <option value="this_month">Este mês</option>
        <option value="previous_month">Mês passado</option>
        <option value="year">Este ano</option>
        <option value="custom">Personalizado</option>
      </select>

      <div
        id="financeCustomDates"
        class="hidden"
        style="display:flex;gap:8px;flex-wrap:wrap"
      >
        <input
          id="financeStart"
          class="input"
          type="date"
          style="max-width:170px"
        >

        <input
          id="financeEnd"
          class="input"
          type="date"
          style="max-width:170px"
        >
      </div>

      <input
        id="financeSearch"
        class="input"
        type="search"
        placeholder="Buscar pedido ou cliente"
        style="max-width:300px"
      >

      <button id="copyFinanceReport" class="btn btn-secondary" type="button">Copiar relatório</button>
      <button id="downloadFinanceReport" class="btn btn-secondary" type="button">Exportar TXT</button>
      <button
        id="addFinancePayment"
        class="btn btn-primary"
        type="button"
      >
        Adicionar lançamento
      </button>
    </div>

    <nav class="admin-segmented finance-tabs" aria-label="Seções financeiras">${[['summary','Resumo'],['movements','Movimentações'],['receivables','A receber'],['supplements','Complementos'],['refunds','Devoluções'],['performance','Desempenho']].map(([id,label])=>`<button type="button" data-finance-tab="${id}" aria-pressed="false">${label}</button>`).join('')}</nav>
    <div id="financeContent"></div>
  `;

  const content =
    document
      .getElementById(
        'financeContent',
      );

  const financeTabs=[...viewRoot.querySelectorAll('[data-finance-tab]')];
  let activeFinanceTab=new URLSearchParams(location.search).get('financeTab')||'summary';
  if(!financeTabs.some(b=>b.dataset.financeTab===activeFinanceTab))activeFinanceTab='summary';
  function showFinanceTab(tab){activeFinanceTab=tab;financeTabs.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.financeTab===tab)));content.querySelectorAll('[data-finance-page]').forEach(el=>el.hidden=el.dataset.financePage!==tab);}
  financeTabs.forEach(b=>b.addEventListener('click',()=>{showFinanceTab(b.dataset.financeTab);const url=new URL(location.href);url.searchParams.set('financeTab',activeFinanceTab);history.replaceState({},'',url.pathname+url.search+url.hash);}));
  showFinanceTab(activeFinanceTab);
  const preset =
    document
      .getElementById(
        'financePreset',
      );

  const customDates =
    document
      .getElementById(
        'financeCustomDates',
      );

  const startInput =
    document
      .getElementById(
        'financeStart',
      );

  const endInput =
    document
      .getElementById(
        'financeEnd',
      );

  const searchInput =
    document
      .getElementById(
        'financeSearch',
      );

  const reportButtons=['copyFinanceReport','downloadFinanceReport'].map(id=>document.getElementById(id));
  async function exportReport(download){
    if(preset.value==='custom'&&(!startInput.value||!endInput.value)){showToast('Escolha o período primeiro.');return;}
    const params=new URLSearchParams({preset:preset.value});
    if(preset.value==='custom'){params.set('start',startInput.value);params.set('end',endInput.value);}
    reportButtons.forEach(b=>b.disabled=true);
    try{
      const {report}=await api('/api/admin/v2/finance/marketing-report?'+params);
      if(!report?.text)throw new Error('Relatório indisponível.');
      if(download){
        const url=URL.createObjectURL(new Blob([report.text],{type:'text/plain;charset=utf-8'})),a=document.createElement('a');
        a.href=url;a.download=report.filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
        showToast('Relatório TXT gerado.');
      }else{
        try{await navigator.clipboard.writeText(report.text);showToast('Relatório copiado ✓');}
        catch{
          modal('Relatório comercial','<p>Selecione e copie o texto para enviar ao planejamento do Instagram.</p><textarea id="financeReportText" readonly rows="16" style="width:100%">'+esc(report.text)+'</textarea><button class="btn btn-primary" id="financeReportSelect" type="button">Selecionar texto</button>');
          const el=document.getElementById('financeReportText');
          document.getElementById('financeReportSelect').onclick=()=>{el.focus();el.select();};
        }
      }
    }catch(error){showToast(error.message||'Não foi possível gerar o relatório.');}
    finally{reportButtons.forEach(b=>b.disabled=false);}
  }
  reportButtons[0].addEventListener('click',()=>exportReport(false));
  reportButtons[1].addEventListener('click',()=>exportReport(true));

  const syncCustom =
    () => {
      customDates
        .classList
        .toggle(
          'hidden',
          preset.value
          !== 'custom',
        );
    };

  let movementOffset=0;const movementLimit=30;
  const load =
    async (keepPage=false) => {
      if(keepPage!==true)movementOffset=0;
      if (
        preset.value
        === 'custom'
        && (
          !startInput.value
          || !endInput.value
        )
      ) {
        content.innerHTML =
          empty(
            'Escolha a data inicial e final.',
          );

        return;
      }

      const params =
        new URLSearchParams({
          preset:
            preset.value,

          q:
            searchInput.value
              .trim(),
        });

      params.set('limit',String(movementLimit));params.set('offset',String(movementOffset));
      if (
        preset.value
        === 'custom'
      ) {
        params.set(
          'start',
          startInput.value,
        );

        params.set(
          'end',
          endInput.value,
        );
      }

      content.innerHTML =
        empty(
          'Carregando financeiro...',
        );

      const data =
        await api(
          `/api/admin/v2/finance?${
            params
          }`,
        );

      const finance =
        data.finance
        || {};

      const summary =
        finance.summary
        || {};

      const rows =
        finance.movements
        || [];

      const movementTotal=Number(finance.movementPagination?.total??rows.length);
      const receivables =
        finance.receivables
        || [];

      const sales=Number(summary.salesCents||0),received=Number(summary.cashInCents||0),refunds=Number(summary.refundsCents||0),count=Number(summary.salesCount||0),ticket=count>0?Math.round(sales/count):null;
      const graphValues=[['Vendas',sales],['Recebido bruto',received],['Devoluções',refunds]],max=Math.max(1,...graphValues.map(x=>Math.abs(x[1])));
      const productRows=finance.breakdown?.byProduct||[],productMax=Math.max(1,...productRows.map(p=>Math.abs(Number(p.salesCents||0))));
      content.innerHTML = `
        <div data-finance-page="summary" class="finance-page"><div class="finance-visual-grid"><section class="finance-hero"><span class="hero-kicker">LIBRI / CAIXA</span><small>Recebido bruto no período</small><strong>${money(received)}</strong><div class="finance-hero-facts"><div><span>Vendas</span><b>${money(sales)}</b></div><div><span>Ticket médio das vendas</span><b>${ticket===null?'Sem vendas':money(ticket)}</b></div></div><small>Recebimentos e vendas são medidos por datas diferentes.</small></section><section class="card finance-compare"><h2>Visão do período</h2>${graphValues.map(([label,value])=>`<div class="financial-bar-row"><span>${esc(label)}</span><strong>${money(value)}</strong><div class="financial-bar-track"><i style="width:${Math.min(100,100*Math.abs(value)/max)}%"></i></div></div>`).join('')}<small class="muted">Valores independentes, não somados. Devoluções são saídas.</small></section></div><div class="kpi-grid">
          <article class="kpi">
            <span>Vendas realizadas</span>
            <strong>
              ${money(summary.salesCents)}
            </strong>
          </article>

          <article class="kpi">
            <span>Entrou no caixa (bruto)</span>
            <strong>
              ${money(summary.cashInCents)}
            </strong>
          </article>

          <article class="kpi">
            <span>A receber • vendas do período</span>
            <strong>
              ${money(summary.receivableCents)}
            </strong>
          </article>

          <article class="kpi">
            <span>A receber • total aberto</span>
            <strong>
              ${money(summary.openReceivableAllCents)}
            </strong>
          </article>
        </div>

        <div class="kpi-grid" style="margin-top:12px">
          <article class="kpi">
            <span>Taxas e descontos Mercado Pago</span>
            <strong>
              ${summary.mercadoPagoFeesComplete
                ? money(summary.mercadoPagoFeeCents)
                : 'A conciliar'}
            </strong>
            <small>Diferença entre o valor bruto e o valor líquido creditado.</small>
            ${summary.mercadoPagoFeesComplete
              ? ''
              : `<small>${Number(summary.mercadoPagoFeePendingCount || 0)} pagamento(s)</small>`}
          </article>

          <article class="kpi">
            <span>Descontos</span>
            <strong>
              ${money(summary.discountsCents)}
            </strong>
          </article>

          <article class="kpi">
            <span>Urgência</span>
            <strong>
              ${money(summary.urgencyAmountCents)}
            </strong>
          </article>

          <article class="kpi">
            <span>Movimento líquido</span>
            <strong>
              ${summary.netCashMovementComplete
                ? money(summary.netCashMovementCents)
                : 'A conciliar'}
            </strong>
          </article>
        </div>

        </div><section class="card" data-finance-page="performance">
          <div class="section-title">
            <div><h2>Produtos mais vendidos e margem estimada</h2>
              <small>Contratações originais iniciadas no período. Valores do pedido e recebimentos rateados por produto, com centavos preservados. Complementos separados. O líquido considera recebimentos e devoluções conhecidos até hoje, não apenas no mês selecionado.</small>
            </div>
          </div>
          <div class="finance-product-chart" aria-label="Vendas por produto">${productRows.map(p=>`<div class="financial-bar-row"><span>${esc(p.productName)}</span><strong>${money(p.salesCents)}</strong><div class="financial-bar-track"><i style="width:${Math.min(100,100*Math.abs(Number(p.salesCents||0))/productMax)}%"></i></div></div>`).join('')||empty('Sem vendas no período.')}</div>
          <div class="finance-performance-grid">
            ${(finance.breakdown?.byProduct || []).map(product => `
              <div class="finance-performance-card">
                <strong>${esc(product.productName)}</strong>
                <small>${product.salesCount} venda(s) • ticket médio ${money(product.averageTicketCents)}</small>
                <div>Vendas: <strong>${money(product.salesCents)}</strong></div>
                <div>Recebido após devoluções, antes das taxas: <strong>${money(product.receivedGrossCents)}</strong></div>
                <div>Já recebido, líquido: <strong>${product.netComplete?money(product.receivedNetCents):'A conciliar'}</strong></div>
                ${product.costConfigured ? `
                  <div>Custo estimado: <strong>${money(product.totalCostCents)}</strong></div>
                  <div>Margem estimada: <strong>${product.netComplete?money(product.estimatedMarginCents):'A conciliar'}</strong></div>`
                : '<small>Configure o custo na Loja para calcular a margem.</small>'}
              </div>`).join('') || empty('Sem vendas no período.')}
          </div>
          <div class="finance-method-line">
            ${(finance.breakdown?.byPaymentMethod || []).map(item => `
              <span>${item.paymentMethod === 'pix' ? 'Pix' : 'Cartão'}:
                <strong>${item.salesCount} vendas • ${money(item.salesCents)}</strong></span>`).join(' • ')}
          </div>
        </section>

        <section class="card" data-finance-page="supplements">
          <div class="section-title"><div><h2>Complementos</h2><small>Adicionais, upgrades e novos serviços no mesmo pedido. Taxas e valores líquidos ainda sujeitos à conciliação.</small></div></div>
          <div class="kpi-grid"><article class="kpi"><span>Contratações aplicadas no período</span><strong>${money(finance.supplemental?.paidCents||0)}</strong></article><article class="kpi"><span>Recebimentos brutos</span><strong>${money(finance.supplemental?.cashCents||0)}</strong></article><article class="kpi"><span>A receber</span><strong>${money(finance.supplemental?.pendingCents||0)}</strong></article><article class="kpi"><span>Em revisão</span><strong>${money(finance.supplemental?.reviewCents||0)}</strong></article></div>
          <div class="list">${['movements','receivables','review'].flatMap(group=>(finance.supplemental?.[group]||[]).map(x=>`<div class="row-card"><strong>${esc(x.orderCode)} · ${esc(x.customerName)}</strong><small>${esc(x.kind==='upgrade'?'Upgrade':x.kind==='new_service'?'Novo serviço':'Adicionais')} · ${esc(x.status==='refunded'?'Recebido e devolvido':x.status==='paid'?'Confirmado':x.status==='review'?'Revisar':'A receber')} · ${money(x.amountCents)}${x.chargeId?(x.feeKnown?' · Taxa '+money(x.feeCents)+' · Líquido '+money(x.netCents):' · Taxa a conciliar'):''}</small><button class="btn btn-secondary btn-small" data-finance-open-order="${esc(x.orderCode)}">Abrir pedido</button></div>`)).join('')||empty('Nenhum complemento neste período ou em aberto.')}</div>
        </section>
        <section class="card" data-finance-page="refunds">
          <div class="section-title"><div><h2>Devoluções e conciliação</h2><small>Entradas históricas preservadas. Devoluções V3 pelo dia da confirmação, sem duplicar lançamentos.</small></div></div>
          <div class="kpi-grid"><article class="kpi"><span>Devoluções totais no período</span><strong>${money(summary.refundsCents||0)}</strong></article><article class="kpi"><span>Devoluções V3 confirmadas</span><strong>${money(finance.refunds?.refundCents||0)}</strong></article><article class="kpi"><span>Cobranças V3 em conferência</span><strong>${money(finance.refunds?.reviewCents||0)}</strong></article></div>
          ${finance.refunds?.unknownDateCount?'<small>Existem devoluções com data de entrada ou confirmação ainda não conciliada.</small>':''}
          <div class="list">${(finance.refunds?.movements||[]).map(x=>`<div class="row-card"><strong>${esc(x.orderCode)} · ${esc(x.customerName)}</strong><small>${x.kind==='supplement'?'Complemento':'Contratação original'} · ${x.provider==='direct_pix'?'Pix direto':'Mercado Pago'} · −${money(x.amountCents)} · ${esc(x.confirmedAt)}</small><button class="btn btn-secondary btn-small" data-finance-open-order="${esc(x.orderCode)}">Abrir pedido</button></div>`).join('')||empty('Nenhuma devolução V3 confirmada no período.')}</div>
        </section>
        <div class="finance-page">
          <section class="card" data-finance-page="movements">
            <div class="section-title">
              <h2>Movimentações</h2><span class="status">${movementTotal} lançamentos</span>
            </div>

            ${
              rows.length
                ? `
                  <div style="overflow:auto">
                    <table class="finance-table">
                      <thead>
                        <tr>
                          <th>Pedido</th>
                          <th>Cliente</th>
                          <th>Data</th>
                          <th>Tipo</th>
                          <th>Método</th>
                          <th>Bruto</th>
                          <th>Taxa</th>
                          <th>Líquido</th>
                          <th></th>
                        </tr>
                      </thead>

                      <tbody>
                        ${rows.map(
                          (row) => `
                            <tr>
                              <td>${esc(row.orderCode || '')}</td>
                              <td>${esc(row.customerName || '')}</td>
                              <td>${esc(dateBr(row.paidAt || ''))}</td>
                              <td>
                                ${esc(movementLabel(row))}
                                ${row.note ? `<small style="display:block;margin-top:3px">${esc(row.note)}</small>` : ''}
                              </td>
                              <td>${esc(row.method || row.provider || '')}</td>
                              <td>${money(row.amountCents)}</td>
                              <td>${row.feeKnown ? money(row.feeCents) : 'A conciliar'}
                                ${feeBreakdownHtml(row)}
                              </td>
                              <td>${row.netKnown ? money(row.netCents) : 'A conciliar'}</td>
                              <td>
                                <div class="finance-movement-actions">
                                  <button type="button" class="btn btn-secondary btn-small"
                                    data-finance-open-order="${esc(row.orderCode || '')}">Abrir pedido</button>
                                  ${
                                    row.editable
                                      ? `<button class="btn btn-ghost btn-small" type="button"
                                          data-edit-payment="${Number(row.id)}"
                                          data-amount-cents="${Number(row.amountCents || 0)}"
                                          data-paid-date="${esc(String(row.paidAt || '').slice(0, 10))}"
                                          data-payment-type="${esc(row.paymentType || 'deposit')}">Editar</button>
                                        <button class="btn btn-ghost btn-small" type="button"
                                          data-void-payment="${Number(row.id)}"
                                          data-void-code="${esc(row.orderCode || '')}"
                                          data-void-amount="${Number(row.amountCents || 0)}">Anular erro</button>`
                                      : ''
                                  }
                                </div>
                              </td>
                            </tr>
                          `,
                        ).join('')}
                      </tbody>
                    </table>
                  </div>
                `
                : empty(
                  'Nenhuma movimentação nesse período.',
                )
            }
          </section>

          <section class="card" data-finance-page="receivables">
            <div class="section-title">
              <h2>Saldos Pix em aberto</h2><span class="status">${receivables.length} pedidos</span>
            </div>

            <div class="list">
              ${
                receivables.length
                  ? receivables.map(
                    (item) => `
                      <div class="row-card">
                        <strong>
                          ${esc(item.orderCode)}
                          •
                          ${esc(item.honoreeName)}
                        </strong>

                        <small>
                          ${esc(item.customerName)}
                          • restante
                          ${money(item.remainingCents)}
                        </small>
                        <small>${item.saleAt?'Entrada em '+dateTimeBr(item.saleAt)+' · '+Math.max(0,Math.floor((Date.parse(todaySaoPaulo()+'T12:00:00-03:00')-Date.parse(item.saleAt))/86400000))+' dias desde o recebimento':'Data da entrada não disponível'} · ${item.deliveryWindow?.end?'Entrega prevista '+dateBr(item.deliveryWindow.end):'Sem prazo registrado'}</small>

                        <div style="margin-top:10px">
                          <button class="btn btn-ghost btn-small" data-finance-open-order="${esc(item.orderCode)}">Abrir pedido e cobrar</button>
                          <button
                            class="btn btn-secondary btn-small"
                            type="button"
                            data-receive-balance="${esc(item.orderCode)}"
                          >
                            Marcar saldo recebido
                          </button>
                        </div>
                      </div>
                    `,
                  ).join('')
                  : empty(
                    'Nenhum saldo Pix em aberto.',
                  )
              }
            </div>
          </section>
        </div>
      `;

      const movementPanel=content.querySelector('[data-finance-page="movements"]');if(movementPanel){const footer=document.createElement('div');footer.className='order-pagination';footer.innerHTML='<small>'+(rows.length?'Mostrando '+(movementOffset+1)+' a '+(movementOffset+rows.length)+' de '+movementTotal:'Nenhum lançamento')+'</small><div><button type="button" class="btn btn-ghost" data-movement-prev '+(movementOffset?'':'disabled')+'>Anterior</button> <button type="button" class="btn btn-secondary" data-movement-next '+(movementOffset+movementLimit<movementTotal?'':'disabled')+'>Próxima</button></div>';movementPanel.append(footer);footer.querySelector('[data-movement-prev]').onclick=()=>{movementOffset=Math.max(0,movementOffset-movementLimit);void load(true);};footer.querySelector('[data-movement-next]').onclick=()=>{movementOffset+=movementLimit;void load(true);};}
      showFinanceTab(activeFinanceTab);
      content.querySelectorAll('[data-finance-open-order]').forEach(button => {
        button.addEventListener('click', async () => {
          const orderCode = button.dataset.financeOpenOrder;
          if (!/^LIBRI-\d+$/.test(orderCode || '') || !openOrderDetail) return;
          button.disabled = true;
          try {
            await openOrderDetail(orderCode);
          } catch (error) {
            showToast(error.message || 'Não foi possível abrir o pedido.');
          } finally {
            button.disabled = false;
          }
        });
      });

      content
        .querySelectorAll(
          '[data-edit-payment]',
        )
        .forEach(
          (button) => {
            button.addEventListener(
              'click',
              () => {
                const paymentId =
                  button.dataset.editPayment;

                const close =
                  modal(
                    'Editar lançamento',
                    `
                      <div class="form-grid">
                        <div class="field">
                          <label for="financeEditAmount">Valor recebido</label>
                          <input
                            id="financeEditAmount"
                            class="input"
                            type="number"
                            min="0.01"
                            step="0.01"
                            value="${(
                              Number(
                                button.dataset.amountCents
                                || 0,
                              )
                              / 100
                            ).toFixed(2)}"
                          >
                        </div>

                        <div class="field">
                          <label for="financeEditDate">Data do recebimento</label>
                          <input
                            id="financeEditDate"
                            class="input"
                            type="date"
                            max="${todaySaoPaulo()}"
                            value="${esc(button.dataset.paidDate || '')}"
                          >
                          <small class="field-help">Somente hoje ou datas anteriores. Datas futuras não entram como recebimento.</small>
                        </div>

                        <div class="field">
                          <label for="financeEditType">Tipo</label>
                          <select
                            id="financeEditType"
                            class="select"
                          >
                            <option value="deposit">Entrada</option>
                            <option value="balance">Saldo</option>
                            <option value="full_payment">Pagamento integral</option>
                          </select>
                        </div>
                      </div>

                      <div class="notice info" style="margin-top:14px">
                        Apenas Pix manual pode ser corrigido aqui. Mercado Pago continua vindo da conciliação do provedor.
                      </div>

                      <div class="action-row">
                        <span></span>
                        <button
                          id="saveFinancePayment"
                          class="btn btn-primary"
                          type="button"
                        >
                          Salvar correção
                        </button>
                      </div>
                    `,
                    {
                      width:
                        '620px',
                    },
                  );

                const type =
                  document
                    .getElementById(
                      'financeEditType',
                    );

                type.value =
                  button.dataset.paymentType
                  || 'deposit';

                document
                  .getElementById(
                    'saveFinancePayment',
                  )
                  .addEventListener(
                    'click',
                    async () => {
                      const amount =
                        Number(
                          document
                            .getElementById(
                              'financeEditAmount',
                            )
                            .value,
                        );

                      const paidDate =
                        document
                          .getElementById(
                            'financeEditDate',
                          )
                          .value;

                      if (!Number.isFinite(amount) || amount <= 0) {
                        showToast('Informe um valor recebido válido.');
                        return;
                      }
                      const dateIssue = financeReceiptDateMessage(paidDate);
                      if (dateIssue) {
                        showToast(dateIssue);
                        document.getElementById('financeEditDate')?.focus();
                        return;
                      }

                      try {
                        await api(
                          `/api/admin/v2/finance/payments/${paymentId}`,
                          {
                            method:
                              'PATCH',
                            body:
                              JSON.stringify({
                                amountCents:
                                  Math.round(
                                    amount
                                    * 100,
                                  ),
                                paidDate,
                                paymentType:
                                  type.value,
                              }),
                          },
                        );

                        close();
                        showToast(
                          'Lançamento corrigido.',
                        );

                        await load();
                      } catch (error) {
                        showToast(
                          error.message,
                        );
                      }
                    },
                  );
              },
            );
          },
        );

      // Never turn an erroneous manual record into a fake refund.
      // The backend retains its history and recalculates the open balance.
      content.querySelectorAll('[data-void-payment]').forEach(button => {
        button.addEventListener('click', () => {
          const paymentId = Number(button.dataset.voidPayment);
          const code = button.dataset.voidCode;
          const amount = money(Number(button.dataset.voidAmount || 0));
          const closeVoid = modal('Anular lançamento incorreto', `
            <div class="notice info">
              <strong>${esc(code)} • ${amount}</strong><br>
              Use somente se este recebimento foi registrado por engano ou em duplicidade.
              O lançamento fica no histórico como anulado, deixa de contar no financeiro
              e o saldo do pedido é recalculado. Isso não devolve dinheiro à cliente.
              <strong> Não altera pagamentos do Mercado Pago.</strong><br><br>
              Se o pedido já foi finalizado, continuará finalizado.
              Somente o lançamento incorreto será anulado no financeiro.
            </div>
            <div class="field" style="margin-top:12px">
              <label for="voidFinanceReason">Motivo da correção</label>
              <textarea id="voidFinanceReason" class="textarea"
                placeholder="Ex.: mesmo saldo registrado duas vezes" required></textarea>
            </div>
            <div class="field">
              <label for="voidFinanceConfirm">Para confirmar, digite ANULAR</label>
              <input id="voidFinanceConfirm" class="input" autocomplete="off">
            </div>
            <div class="action-row">
              <span></span>
              <button id="voidFinanceSubmit" type="button" class="btn btn-danger">
                Anular este lançamento
              </button>
            </div>
          `, {width: '620px'});
          document.getElementById('voidFinanceSubmit')?.addEventListener('click', async event => {
            const reason = document.getElementById('voidFinanceReason')?.value.trim() || '';
            const confirmation = document.getElementById('voidFinanceConfirm')?.value.trim() || '';
            if (reason.length < 8 || confirmation !== 'ANULAR') {
              showToast('Explique o motivo e digite ANULAR para confirmar.');
              return;
            }
            const submit = event.currentTarget;
            submit.disabled = true;
            try {
              const response = await api(`/api/admin/v2/finance/payments/${paymentId}/void`, {
                method: 'POST',
                body: JSON.stringify({reason, confirmation}),
              });
              closeVoid();
              showToast(response?.result?.closedOrderPreserved
                ? 'Lançamento anulado ✓ O pedido permanece encerrado; somente o financeiro foi corrigido.'
                : 'Recebimento manual anulado e saldo recalculado ✓');
              await load();
            } catch (error) {
              submit.disabled = false;
              showToast(error.message);
            }
          });
        });
      });

      content
        .querySelectorAll(
          '[data-receive-balance]',
        )
        .forEach(
          (button) => {
            button.addEventListener(
              'click',
              async () => {
                const orderCode =
                  button.dataset.receiveBalance;

                if (
                  !confirm(
                    `Confirmar o saldo de ${orderCode} como recebido agora?`,
                  )
                ) {
                  return;
                }

                button.disabled =
                  true;

                try {
                  await api(
                    `/api/admin/v2/orders/${orderCode}/action`,
                    {
                      method:
                        'POST',
                      body:
                        JSON.stringify({
                          action:
                            'balance_received',
                        }),
                    },
                  );

                  showToast(
                    'Saldo registrado.',
                  );

                  await load();
                } catch (error) {
                  button.disabled =
                    false;

                  showToast(
                    error.message,
                  );
                }
              },
            );
          },
        );
    };

  document
    .getElementById(
      'addFinancePayment',
    )
    .addEventListener(
      'click',
      () => {
        const close =
          modal(
            'Adicionar lançamento',
            `
              <div class="form-grid">
                <div class="field">
                  <label for="financeNewOrder">Pedido</label>
                  <input
                    id="financeNewOrder"
                    class="input"
                    placeholder="LIBRI-1001"
                    autocomplete="off"
                  >
                </div>

                <div class="field">
                  <label for="financeNewType">Tipo</label>
                  <select
                    id="financeNewType"
                    class="select"
                  >
                    <option value="deposit">Entrada</option>
                    <option value="balance">Saldo</option>
                    <option value="full_payment">Pagamento integral</option>
                    <option value="refund">Reembolso / ajuste negativo</option>
                  </select>
                </div>

                <div class="field">
                  <label for="financeNewAmount">Valor</label>
                  <input
                    id="financeNewAmount"
                    class="input"
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="0,00"
                  >
                </div>

                <div class="field">
                  <label for="financeNewDate">Data</label>
                  <input
                    id="financeNewDate"
                    class="input"
                    type="date"
                    max="${todaySaoPaulo()}"
                    value="${todaySaoPaulo()}"
                  >
                  <small class="field-help">Registre a data em que o dinheiro foi recebido, até hoje.</small>
                </div>

                <div class="field full">
                  <label for="financeNewNote">Observação</label>
                  <textarea
                    id="financeNewNote"
                    class="textarea"
                    placeholder="Ex.: saldo recebido por Pix fora do sistema"
                  ></textarea>
                </div>
              </div>

              <div class="notice info" style="margin-top:14px">
                O lançamento ficará registrado no histórico do pedido. O sistema não permite receber acima do saldo aberto nem reembolsar acima do valor realmente recebido.
              </div>

              <div class="action-row">
                <span></span>
                <button
                  id="saveNewFinancePayment"
                  class="btn btn-primary"
                  type="button"
                >
                  Salvar lançamento
                </button>
              </div>
            `,
          );

        document
          .getElementById(
            'saveNewFinancePayment',
          )
          .addEventListener(
            'click',
            async (event) => {
              const orderCode =
                document
                  .getElementById(
                    'financeNewOrder',
                  )
                  .value
                  .trim()
                  .toUpperCase();

              const amount =
                Number(
                  document
                    .getElementById(
                      'financeNewAmount',
                    )
                    .value,
                );

              const paidDate =
                document
                  .getElementById(
                    'financeNewDate',
                  )
                  .value;

              const paymentType =
                document
                  .getElementById(
                    'financeNewType',
                  )
                  .value;

              const note =
                document
                  .getElementById(
                    'financeNewNote',
                  )
                  .value
                  .trim();

              if (
                !/^LIBRI-\d+$/
                  .test(
                    orderCode,
                  )
                || !Number.isFinite(
                  amount,
                )
                || amount <= 0
                || !paidDate
              ) {
                showToast(
                  'Confira pedido, valor e data.',
                );
                return;
              }

              const dateIssue = financeReceiptDateMessage(paidDate);
              if (dateIssue) {
                showToast(dateIssue);
                document.getElementById('financeNewDate')?.focus();
                return;
              }

              const button =
                event.currentTarget;

              button.disabled =
                true;

              try {
                await api(
                  '/api/admin/v2/finance/payments',
                  {
                    method:
                      'POST',
                    body:
                      JSON.stringify({
                        orderCode,
                        amountCents:
                          Math.round(
                            amount
                            * 100,
                          ),
                        paidDate,
                        paymentType,
                        note,
                      }),
                  },
                );

                close();
                showToast(
                  'Lançamento registrado ✓',
                );
                await load();
              } catch (error) {
                button.disabled =
                  false;
                showToast(
                  error.message,
                );
              }
            },
          );
      },
    );

  preset
    .addEventListener(
      'change',
      async () => {
        syncCustom();
        await load();
      },
    );

  startInput
    .addEventListener(
      'change',
      load,
    );

  endInput
    .addEventListener(
      'change',
      load,
    );

  let timer;

  searchInput
    .addEventListener(
      'input',
      () => {
        clearTimeout(
          timer,
        );

        timer =
          setTimeout(
            load,
            300,
          );
      },
    );

  syncCustom();
  await load();
}
