import {
  api,
  dateBr,
  empty,
  esc,
  money,
  modal,
  setViewMeta,
  showToast,
  statusClass,
  viewRoot,
} from './admin-v2-core.js';

const SEARCH_MODEL_TYPES = [
  ['cinematic_video', 'Convite em vídeo'],
  ['cinematic_interactive', 'Interativo cinematográfico'],
  ['interactive_essential', 'Interativo essencial'],
  ['interactive_animated', 'Interativo animado'],
  ['interactive_gif', 'Interativo GIF'],
  ['book', 'Livro digital'],
  ['infinite', 'Convite infinito'],
  ['premium', 'Premium'],
  ['atelie_essencia', 'Identidade Visual · Essência'],
  ['atelie_encanto', 'Identidade Visual · Encanto'],
  ['atelie_universo', 'Identidade Visual · Universo'],
  ['retrospectiva_050','Retrospectiva · 50 fotos'],
  ['retrospectiva_070','Retrospectiva · 70 fotos'],
  ['retrospectiva_100','Retrospectiva · 100 fotos'],
  ['retrospectiva_150','Retrospectiva · 150 fotos'],
  ['retrospectiva_200','Retrospectiva · 200 fotos'],
  ['retrospectiva_250','Retrospectiva · 250 fotos'],
];
const SEARCH_MODEL_LABELS = Object.fromEntries(SEARCH_MODEL_TYPES);

function attentionRow(item) {
  return `
    <div class="row-card">
      <button
        class="attention-main"
        type="button"
        data-open-order="${esc(item.code)}"
      >
        <span class="status ${statusClass(item.status)}">
          ${esc(item.statusLabel)}
        </span>

        <strong style="margin-top:7px">
          ${esc(item.code)} • ${esc(item.honoreeName)}
        </strong>

        <small>
          ${esc(item.customerName)}
          • ${esc(item.attentionReason || item.nextAction || '')}
        </small>
      </button>

      ${
        item.quickWhatsappUrl
          ? `
            <a
              class="btn btn-ghost btn-small"
              href="${esc(item.quickWhatsappUrl)}"
              target="_blank"
              rel="noopener"
              style="margin-top:9px"
            >
              WhatsApp
            </a>
          `
          : ''
      }
    </div>
  `;
}

function partyRow(item, today) {
  return `
    <div class="row-card">
      <strong>
        ${esc(item.honoreeName)}
      </strong>

      <small>
        ${esc(item.customerName)} • ${esc(item.code)}
        ${item.eventDate ? ` • ${dateBr(item.eventDate)}` : ''}
      </small>

      ${
        today
          ? `
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:9px">
              <a
                class="btn btn-secondary"
                href="${esc(item.congratulationsWhatsappUrl)}"
                target="_blank"
                rel="noopener"
              >
                Abrir WhatsApp
              </a>

              <button
                class="btn btn-ghost"
                type="button"
                data-congrats="${esc(item.code)}"
                ${item.congratulationsSent ? 'disabled' : ''}
              >
                ${item.congratulationsSent ? 'Enviado ✓' : 'Marcar enviado'}
              </button>
            </div>
          `
          : ''
      }
    </div>
  `;
}

function upcomingPartyRow(item) {
  return `
                  <button
                    class="row-card"
                    type="button"
                    data-open-order="${esc(item.code)}"
                    style="text-align:left;cursor:pointer"
                  >
                    <strong>${esc(item.honoreeName)}</strong>
                    <small>
                      ${dateBr(item.eventDate)}
                      • ${esc(item.customerName)}
                      • ${esc(item.statusLabel)}
                    </small>
                  </button>
                `;
}

export async function renderCentral(openOrder,{ordersOnly=false}={}) {
  setViewMeta(
    ordersOnly?'Pedidos':'Central',
    ordersOnly?'Acompanhe suas contratações':'Visão do dia',
  );

  const data =
    await api(
      '/api/admin/v2/central',
    );

  const c =
    data.central;

  const used =
    c.capacity.reduce(
      (sum, day) =>
        sum + Number(day.usedUnits || 0),
      0,
    );

  const free =
    c.capacity.reduce(
      (sum, day) =>
        sum + Number(day.freeUnits || 0),
      0,
    );

  // The same delivery appears in both backend summaries. Keep the
  // week workload visible and place only other deliveries in a disclosure.
  const workloadCodes = new Set(
    (c.workload?.orders || []).map(item => item.code),
  );
  const otherDeliveries = (c.upcomingDeliveries || [])
    .filter(item => !workloadCodes.has(item.code));

  // Event-day-only notices belong in Festas de hoje, not in priorities.
  // Keep ready-for-production orders actionable even on their party day.
  const attentionItems = (c.attention || []).filter(item =>
    item.attentionReason !== 'Festa hoje'
      || item.status === 'ready_for_production');

  const modular=(c.modularOrders||[]);
  const pendingPayments=[...(c.pendingPayments||[]),...(c.modularQueues?.pendingPayments||[])];
  const newOrders=[...(c.newOrders||[]),...(c.modularQueues?.newOrders||[])];
  const exceptions=c.modularQueues?.exceptions||[];
  const serviceNames={convite:'Convites',identidade_visual:'Ateliê',retrospectiva:'Retrospectivas'};
  const active=modular.flatMap(o=>o.services.filter(s=>!['delivered','cancelled'].includes(s.productionStatus)).map(s=>({...s,code:o.code,honoreeName:o.honoreeName,customerName:o.customerName,status:o.parentStatus})));
  const soon=active.filter(s=>s.deliveryWindow&&s.deliveryWindow.end<=new Date(new Date(c.today+'T12:00:00Z').getTime()+6*86400000).toISOString().slice(0,10)).sort((a,b)=>a.deliveryWindow.end.localeCompare(b.deliveryWindow.end));
  // A single order-level queue. Keep distinct service reasons, not duplicate cards.
  const todayMap=new Map();
  function addToday(item,reason,due='',priority=2){
    if(!item?.code||['cancelled','finalized'].includes(item.status))return;
    const existing=todayMap.get(item.code);
    const text=String(reason||item.statusLabel||'Conferir pedido');
    if(!existing){todayMap.set(item.code,{...item,reasons:[text],due,priority});return;}
    if(!existing.quickWhatsappUrl&&item.quickWhatsappUrl)existing.quickWhatsappUrl=item.quickWhatsappUrl;
    if(!existing.reasons.includes(text))existing.reasons.push(text);
    if(due&&(!existing.due||due<existing.due))existing.due=due;
    if(priority<existing.priority){existing.priority=priority;existing.status=item.status||existing.status;existing.statusLabel=item.statusLabel||existing.statusLabel;}
  }
  for(const item of exceptions)addToday(item,item.attentionReason,'',0);
  for(const item of attentionItems){
    if(!ordersOnly&&['waiting_customer','adjustments'].includes(item.status))continue;
    addToday(item,item.attentionReason||item.nextAction,item.deliveryWindow?.end||item.deliveryEnd||'',1);
  }
  const readyOrders=newOrders.filter(o=>!o.services||o.services.some(s=>s.productionStatus==='ready')).filter(o=>o.services||o.status==='ready_for_production');
  const readyCodes=new Set(readyOrders.map(o=>o.code));
  for(const item of (ordersOnly?newOrders:readyOrders))addToday(item,'Iniciar produção',item.deliveryWindow?.end||'',2);
  if(!ordersOnly){for(const item of pendingPayments)addToday(item,item.statusLabel||'Pagamento pendente','',3);
    for(const item of (c.modularQueues?.recoverable||[]))addToday(item,'Possível retomada da compra','',3);
    for(const item of newOrders.filter(o=>o.services&&o.services.some(s=>s.productionStatus==='pending'))){addToday(item,'Conferir dados e disponibilidade','',2);}
  }
  for(const item of active.filter(x=>x.deliveryWindow?.end&&x.deliveryWindow.end<=c.today))addToday(item,(item.productName||'Serviço')+' · entrega '+dateBr(item.deliveryWindow.end),item.deliveryWindow.end,1);
  for(const item of (c.workload?.orders||[]).filter(x=>x.end&&x.end<=c.today))addToday(item,'Entrega '+dateBr(item.end),item.end,1);
  let followups=[];let followupsUnavailable=false;try{followups=(await api('/api/admin/v2/followups')).followups||[];}catch{followupsUnavailable=true;}
  for(const item of followups.filter(x=>x.nextContactDay&&x.nextContactDay<=c.today))addToday(item,'Retorno: '+(item.purpose||'Conferir contato'),item.nextContactDay,2);
  const followupByCode=new Map(followups.map(x=>[x.code,x]));
  const recoverableCodes=new Set((c.modularQueues?.recoverable||[]).map(x=>x.code));
  const paymentCodes=new Set(pendingPayments.map(x=>x.code));
  const dueCodes=new Set([...active.filter(x=>x.deliveryWindow?.end&&x.deliveryWindow.end<=c.today),...(c.workload?.orders||[]).filter(x=>x.end&&x.end<=c.today),...attentionItems.filter(x=>x.deliveryWindow?.end&&x.deliveryWindow.end<=c.today)].map(x=>x.code));
  const returnCodes=new Set(followups.filter(x=>x.nextContactDay&&x.nextContactDay<=c.today).map(x=>x.code));
  const followupAction=item=>{const f=followupByCode.get(item.code);if(!ordersOnly&&!f?.nextContactDay&&!['briefing_pending','awaiting_payment','balance_pending'].includes(item.status)&&!recoverableCodes.has(item.code))return '';return '<div class="followup-line"><small>'+(f?.lastContactAt?'Último contato: '+esc(dateBr(f.lastContactAt.slice(0,10))):'Sem contato registrado')+(f?.nextContactDay?' · Retorno '+esc(dateBr(f.nextContactDay)):'')+'</small><button type="button" class="btn btn-ghost btn-small" data-followup="'+esc(item.code)+'">Registrar contato / retorno</button></div>';};
  const todayItems=[...todayMap.values()].sort((a,b)=>a.priority===0&&b.priority!==0?-1:b.priority===0&&a.priority!==0?1:(a.due||'9999').localeCompare(b.due||'9999')||a.priority-b.priority||a.code.localeCompare(b.code)).map(x=>({...x,attentionReason:[...x.reasons,...(x.due?['Prazo '+dateBr(x.due)]:[])].join(' · '),statusLabel:!ordersOnly&&['adjustments','waiting_customer'].includes(x.status)?'Em acompanhamento':x.statusLabel||'Entrega a conferir'}));
  const filters=[['all','Todas',null],['due','Entregas até hoje',dueCodes],['ready','Prontos para produzir',readyCodes],['returns','Retornos devidos',returnCodes],['payment','Pagamentos pendentes',paymentCodes],['recovery','Recuperar vendas',recoverableCodes]];
  const filterButtons=filters.map(([key,label,codes])=>{const count=todayItems.filter(x=>!codes||codes.has(x.code)).length;return '<button type="button" class="central-focus-filter" data-central-filter="'+key+'" data-empty="'+(count===0)+'" aria-pressed="'+(key==='all')+'"><strong>'+count+'</strong><span>'+label+'</span></button>';}).join('');
  viewRoot.innerHTML = `
    ${!ordersOnly?`<section class="central-greeting" aria-label="Resumo do dia"><div><h2>Seu dia, em ordem.</h2><p>${esc(dateBr(c.today))}</p></div></section>`:''}
    ${ordersOnly?`<div class="recovery-quick"><a href="#central-recovery" class="central-recovery-link"><span><strong>Recuperar vendas</strong><small>${(c.modularQueues?.recoverable||[]).length} oportunidades para conferir</small></span><span aria-hidden="true">›</span></a></div>`:''}
    ${ordersOnly&&exceptions.length?`<section class="card admin-critical-alerts" style="margin-top:14px"><div class="section-title"><h2>Conferências necessárias</h2><span class="status">${exceptions.length}</span></div><div class="list">${exceptions.map(attentionRow).join('')}</div></section>`:''}
    <section class="card attention-center">
      <div class="section-title">
        <div>
          <h2>Precisa da sua atenção</h2>
        </div>
        <span class="status" id="central-visible-count">${todayItems.length} ${todayItems.length===1?'pedido':'pedidos'}</span>
      </div>

      ${!ordersOnly?'<div class="central-focus-filters" aria-label="Filtrar prioridades">'+filterButtons+'</div>':''}
      <div class="list central-priority-list">
        ${todayItems.map(item=>'<article class="central-priority-card" data-central-priority="'+esc(item.code)+'">'+attentionRow(item)+followupAction(item)+'</article>').join('')}
        <p id="central-priority-empty" class="muted" ${todayItems.length?'hidden':''}>Nenhuma pendência nesta fila.</p>
      </div>
    </section>

    <section class="card admin-order-search" id="advancedOrderSearch">
      <div class="section-title"><h2>${ordersOnly?'Seus pedidos':'Encontrar um pedido'}</h2></div>
      ${ordersOnly?'<p class="muted orders-list-note">Cancelados e arquivados ficam ocultos por padrão.</p>':''}
      <div class="field">
        <label for="advOrderQuery">Nome, WhatsApp ou código</label>
        <input class="input" id="advOrderQuery" type="search"
          placeholder="Buscar cliente, tema, festa ou LIBRI-..." autocomplete="off">
      </div>
      <details id="advancedOrderFilters" class="order-search-more" style="margin-top:10px">
        <summary>Mostrar mais filtros</summary>
        <p class="muted" style="font-size:12px;margin:8px 0">A busca também encontra pedidos arquivados.</p>
        <div class="form-grid">
        <div class="field"><label for="advOrderStatus">Situação</label><select class="select" id="advOrderStatus">
          <option value="">${ordersOnly?'Todas, exceto cancelados':'Todas'}</option>
          ${[['awaiting_payment','Aguardando pagamento'],['briefing_pending','Dados pendentes'],
            ['ready_for_production','Pronto para produção'],['in_production','Em produção'],
            ['waiting_customer','Aguardando cliente'],['adjustments','Ajustes'],
            ['approved','Aprovado'],['balance_pending','Saldo pendente'],
            ['ready_for_delivery','Pronto para entrega'],['finalized','Finalizado'],
            ['capacity_review','Agenda em revisão'],['cancellation_review','Cancelamento em revisão'],['cancelled','Cancelado']].map(([v,label]) => `<option value="${v}">${label}</option>`).join('')}
          </select></div>
        <div class="field"><label for="advOrderFamily">Serviço</label><select class="select" id="advOrderFamily">
          <option value="">Todos os serviços</option><option value="convite">Convites digitais</option><option value="identidade_visual">Identidade Visual</option><option value="retrospectiva">Retrospectivas</option>
          </select></div>
        <div class="field"><label for="advOrderProduct">Modelo ou pacote</label><select class="select" id="advOrderProduct">
          <option value="">Todos os formatos</option>
          ${SEARCH_MODEL_TYPES.map(([v,label]) =>
            `<option value="${v}">${label}</option>`).join('')}
          </select></div>
        <div class="field"><label for="advOrderScenes">Modelo / número de cenas</label>
          <select class="select" id="advOrderScenes">
            <option value="">Qualquer quantidade</option>
            ${Array.from({length: 8}, (_, i) => i + 1)
              .map(n => `<option value="${n}">${n} ${n === 1 ? 'cena' : 'cenas'}</option>`).join('')}
          </select>
          <small class="muted">Ex.: Interativo cinematográfico + 2 cenas.</small>
        </div>
        <div class="field"><label for="advOrderArchived">Arquivados</label><select class="select" id="advOrderArchived">
          <option value="all" ${ordersOnly?'':'selected'}>Todos</option><option value="no" ${ordersOnly?'selected':''}>Somente não arquivados</option>
          <option value="yes">Somente arquivados</option></select></div>
        <div class="field"><label for="advOrderDate">Data exata da festa</label>
          <input class="input" id="advOrderDate" type="date">
          <small class="muted">Use uma data ou escolha um período abaixo.</small>
        </div>
        <div class="field"><label for="advOrderFrom">Festa a partir de</label>
          <input class="input" id="advOrderFrom" type="date"></div>
        <div class="field"><label for="advOrderTo">Festa até</label>
          <input class="input" id="advOrderTo" type="date"></div>
        </div>
        <div class="toolbar" style="margin-top:8px;display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-secondary" id="runAdvancedOrderSearch">Buscar com filtros</button>
          <button type="button" class="btn btn-ghost" id="clearAdvancedOrderSearch">Limpar filtros</button>
        </div>
      </details>
      <div id="advancedOrderResults" class="list" style="margin-top:12px" aria-live="polite"></div>
    </section>

    <div class="section-grid" id="central-schedule-grid">
      <section class="card" id="central-parties-today">
        <div class="section-title">
          <h2>Festas de hoje</h2>
          <span class="status">${c.partiesToday.length}</span>
        </div>

        <div class="list">
          ${
            c.partiesToday.length
              ? c.partiesToday.map(
                (item) =>
                  partyRow(item, true),
              ).join('')
              : empty('Nenhuma festa hoje.')
          }
        </div>
      </section>

      <section class="card">
        <div class="section-title">
          <h2>Próximas festas</h2>
          <span class="status">${(c.partiesUpcoming || []).length}</span>
        </div>
        <div class="list">
          ${(c.partiesUpcoming || []).length
            ? c.partiesUpcoming.slice(0, 3).map(upcomingPartyRow).join('')
            : empty('Nenhuma festa próxima.')}
        </div>
        ${(c.partiesUpcoming || []).length > 3 ? `
          <details class="order-optional" style="margin-top:10px">
            <summary>Ver mais festas (${c.partiesUpcoming.length - 3})</summary>
            <div class="list" style="margin-top:10px">
              ${c.partiesUpcoming.slice(3).map(upcomingPartyRow).join('')}
            </div>
          </details>` : ''}
      </section>
      <details class="card" id="central-recovery" open><summary>Recuperar vendas (${(c.modularQueues?.recoverable||[]).length})</summary><p class="muted">Pedidos da loja sem pagamento confirmado e sem atividade recente. Confira cada pedido antes de iniciar contato. Jornadas anônimas não aparecem nesta lista.</p><div class="list">${(c.modularQueues?.recoverable||[]).map(item=>`<button type="button" class="row-card" data-open-order="${esc(item.code)}"><strong>${esc(item.code)} · ${esc(item.customerName)}</strong><small>Abrir pedido e revisar mensagem de retomada</small></button>${followupAction(item)}`).join('')||empty('Nenhuma oportunidade identificada.')}</div></details>
    <section class="card" id="central-payments">
        <div class="section-title">
          <h2>Pagamentos pendentes</h2>
          <span class="status">${pendingPayments.length}</span>
        </div>

        <div class="list">
          ${
            pendingPayments.length
              ? pendingPayments.map(
                (item) => `
                  <button
                    class="row-card"
                    type="button"
                    data-open-order="${esc(item.code)}"
                    style="text-align:left;cursor:pointer"
                  >
                    <strong>
                      ${esc(item.code)} • ${esc(item.honoreeName)}
                    </strong>
                    <small>
                      ${esc(item.customerName)}
                      • ${esc(item.paymentMethod || '')}
                      • ${esc(item.statusLabel||'Aguardando pagamento')} · ${money(item.dueCents)}
                    </small>
                  </button>${followupAction(item)}
                `,
              ).join('')
              : empty('Nenhum pagamento pendente.')
          }
        </div>
      </section>

      <details class="card order-optional" id="central-new" open>
        <summary>Novos pedidos (${newOrders.length})</summary>
        <p class="muted" style="font-size:12px;margin:0 0 10px">
          Os pedidos que precisam de ação também aparecem nas prioridades.
        </p>
        <div class="list">
          ${
            newOrders.length
              ? newOrders.map(attentionRow).join('')
              : empty('Nenhum pedido novo.')
          }
        </div>
      </details>
    </div>

    <section class="card" id="central-ongoing">
      <div class="section-title"><div><span class="eyebrow">Operação integrada</span><h2>Pedidos em andamento</h2></div><span class="status">${modular.length} pedidos</span></div>
      <div class="kpi-grid central-service-counts">${Object.entries(serviceNames).map(([family,label])=>`<article class="kpi"><span>${label}</span><strong>${active.filter(s=>s.family===family).length}</strong><small>Serviços em andamento</small></article>`).join('')}</div>
      <details class="order-optional" ${ordersOnly?'open':''}><summary>Ver pedidos em andamento (${modular.length} pedidos)</summary><div class="list">${modular.map(o=>`<button class="row-card" type="button" data-open-order="${esc(o.code)}" style="text-align:left"><strong>${esc(o.code)} • ${esc(o.honoreeName)}</strong><small>${esc(o.customerName)} • ${o.aggregate.deliveredServices}/${o.aggregate.totalServices} entregues</small>${o.services.map(s=>`<small>${esc(s.productName)} · ${esc(s.statusLabel)}${s.deliveryWindow?' · '+dateBr(s.deliveryWindow.end):''}</small>`).join('')}</button>`).join('')||empty('Nenhum pedido em andamento.')}</div>
      ${modular.length>12?'<p><a class="btn btn-secondary" href="/admin-v2?view=production">Ver todos na produção</a></p>':''}</details>
      ${soon.length?`<details class="order-optional" id="central-deadlines" style="margin-top:12px" open><summary>Prazos individuais até os próximos 7 dias, incluindo atrasados (${soon.length} serviços)</summary><div class="list">${soon.map(s=>`<button type="button" class="row-card" data-open-order="${esc(s.code)}"><strong>${esc(s.code)} · ${esc(s.productName)}</strong><small>${dateBr(s.deliveryWindow.end)} · ${esc(s.statusLabel)}</small></button>`).join('')}</div></details>`:'<div id="central-deadlines" class="muted">Nenhum prazo nos próximos 7 dias.</div>'}
    </section>
    <section class="card" id="central-workload" style="margin-top:14px">
      <div class="section-title">
        <h2>Entregas e produção • próximos 7 dias</h2>
        <span class="status">${Number(c.workload?.count || 0)} pedidos</span>
      </div>
      <p class="muted">${Number(c.workload?.scenes || 0)} cenas contratadas • Entregas que cruzam os próximos 7 dias.</p>
      <div class="list">
        ${(c.workload?.orders || []).map(item => `
          <button type="button" class="row-card" data-open-order="${esc(item.code)}"
            style="text-align:left;cursor:pointer">
            <strong>${esc(item.code)} • ${esc(item.honoreeName)}</strong>
            <small>${dateBr(item.start)} a ${dateBr(item.end)} • ${item.scenes} cenas • ${esc(item.statusLabel)}</small>
          </button>`).join('') || empty('Sem entregas em produção para os próximos sete dias.')}
      </div>
      ${otherDeliveries.length ? `
        <details class="order-optional" style="margin-top:12px">
          <summary>Outras entregas (${otherDeliveries.length})</summary>
          <p class="muted" style="font-size:12px;margin:4px 0 10px">
            Pedidos fora da fila de produção dos próximos sete dias.
          </p>
          <div class="list">
            ${otherDeliveries.map(item => `
              <button class="row-card" type="button"
                data-open-order="${esc(item.code)}"
                style="text-align:left;cursor:pointer">
                <strong>${esc(item.code)} • ${esc(item.honoreeName)}</strong>
                <small>${dateBr(item.start)} a ${dateBr(item.end)} • ${esc(item.statusLabel)}</small>
              </button>`).join('')}
          </div>
        </details>` : ''}
    </section>

    <section class="card monthly-goal-card" aria-label="Meta mensal de faturamento">
      <div class="section-title">
        <div><span class="eyebrow">Meta do mês</span><h2>Rumo aos ${money(c.finance.monthlyGoal?.targetCents || 200000)}</h2></div>
        <span class="status">${Number(c.finance.monthlyGoal?.progressPercent || 0)}%</span>
      </div>
      <div class="monthly-goal-amounts">
        <strong>${money(c.finance.monthlyGoal?.realizedCents || 0)}</strong>
        <span>de ${money(c.finance.monthlyGoal?.targetCents || 200000)}</span>
      </div>
      <div class="monthly-goal-bar" role="progressbar" aria-valuenow="${Math.max(0, Number(c.finance.monthlyGoal?.progressPercent || 0))}"
        aria-valuemin="0" aria-valuemax="100" aria-label="Progresso da meta mensal">
        <span style="width:${Math.min(100, Math.max(0, Number(c.finance.monthlyGoal?.progressPercent || 0)))}%"></span>
      </div>
      <small>${c.finance.monthlyGoal?.reached ? 'Meta alcançada! ✨' : `Faltam ${money(c.finance.monthlyGoal?.remainingCents || 0)} para sua meta.`}
        Base: recebimentos confirmados no mês, descontando estornos. Não inclui pedidos ainda não pagos.</small>
    </section>

    <div class="kpi-grid" id="central-finance-kpis" style="margin-top:14px">
      <article class="kpi">
        <span>Vendas do mês</span>
        <strong>${money(c.finance.salesCents)}</strong>
      </article>

      <article class="kpi">
        <span>Recebido no mês</span>
        <strong>${money(c.finance.cashCents)}</strong>
      </article>

      <article class="kpi">
        <span>A receber</span>
        <strong>${money(c.finance.receivableCents)}</strong>
      </article>

      <article class="kpi">
        <span>Capacidade livre • 14 dias</span>
        <strong>${(free / 100).toFixed(1)} pts</strong>
      </article>
    </div>

    <section class="card central-analytics"><div class="section-title"><div><span class="eyebrow">Loja / últimos 30 dias</span><h2>Onde as compras param</h2></div><span class="status">${Number(c.funnel?.total||0)} jornadas</span></div>
      <div class="funnel-head"><div><small>Pagamento confirmado</small><strong>${c.funnel?.total?((Number(c.funnel.outcomes?.paid||0)/c.funnel.total)*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%':'Sem dados'}</strong></div><div><small>Possível abandono</small><strong>${c.funnel?.total?((Number(c.funnel.outcomes?.inactive||0)/c.funnel.total)*100).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%':'Sem dados'}</strong></div></div>
      <p class="muted">Sacolas: <strong>${Number(c.funnel?.cart?.reached||0)}</strong> jornadas chegaram à sacola; <strong>${Number(c.funnel?.cart?.inactive||0)}</strong> ficaram inativas sem pedido criado. Não representa clientes únicos nem intenção confirmada de abandono.</p><p class="muted">Jornadas por aba que permitiram análise, não pessoas únicas nem todas as compras. Sem nova etapa registrada por 24h e sem pedido criado = possível abandono. Etapas podem ser puladas ou revisitadas.</p>
      <div class="kpi-grid">${[['paid','Com pagamento confirmado'],['order_pending','Pedido sem pagamento'],['inactive','Possível abandono'],['active','Em andamento'],['cancelled','Cancelado sem pagamento']].map(([k,label])=>`<article class="kpi"><span>${label}</span><strong>${Number(c.funnel?.outcomes?.[k]||0)}</strong></article>`).join('')}</div>
      <div class="funnel-stages" aria-label="Alcance por etapa">${(c.funnel?.stages||[]).map(s=>`<div class="row-card"><strong>${esc(({evento:'Evento',servico:'Serviço',modelo:'Modelo',configuracao:'Configuração',carrinho:'Carrinho',dados:'Dados',agenda:'Agenda',adicionais:'Adicionais',revisao:'Revisão',pagamento:'Tela de pagamento',tentativa:'Tentativa de pagamento',surpresa:'Surpresa Black Libri',redirecionamento:'Link de pagamento recebido'})[s.stage]||s.stage)}</strong><small>${Number(s.reached)} chegaram · ${Number(s.last||0)} última etapa · ${Number(s.active||0)} em andamento · ${Number(s.inactive)} possíveis abandonos</small><div class="metric-bar"><span style="width:${Math.min(100,Math.round(100*s.reached/Math.max(1,c.funnel.total)))}%"></span></div></div>`).join('')||empty('Ainda não há etapas registradas.')}</div>
      <details class="named-journeys" id="central-recovery"><summary><strong>Recuperação de sacolas com autorização</strong> · ${Number(c.funnel?.recovery?.length||0)} oportunidade(s)</summary>
        <p class="muted">Somente dados fornecidos com autorização para contato no WhatsApp, após pelo menos 24 horas sem pedido criado. O contato é manual. Não indica que a cliente deseja receber ofertas gerais.</p>
        <div class="list">${(c.funnel?.recovery||[]).map(x=>`<article class="row-card named-journey"><strong>${esc(x.name)}</strong><small>Última atualização: ${esc(dateBr(x.lastSeenAt))}</small><div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn btn-secondary" href="https://wa.me/${encodeURIComponent(String(x.whatsapp||''))}" target="_blank" rel="noopener noreferrer">Abrir WhatsApp</a><button type="button" class="btn btn-ghost" data-recovery-contact="${esc(x.recoveryId)}">Marcar contato realizado</button></div></article>`).join('')||empty('Nenhuma sacola autorizada e elegível no momento.')}</div>
      </details>
      <section class="named-journeys"><div class="section-title"><div><h2>Jornadas identificadas</h2><small>Somente quem permitiu a análise com nome. Até 100 jornadas recentes.</small></div></div><div class="list">${(c.funnel?.named||[]).map(x=>`<article class="row-card named-journey"><strong>${esc(x.name)}</strong><small>Última etapa: ${esc(({evento:'Evento',servico:'Serviço',modelo:'Modelo',configuracao:'Configuração',carrinho:'Carrinho',dados:'Dados',agenda:'Agenda',adicionais:'Adicionais',revisao:'Revisão',pagamento:'Pagamento',tentativa:'Tentativa de pagamento',surpresa:'Surpresa Black Libri',redirecionamento:'Link de pagamento'})[x.stage]||x.stage)}</small><span class="status">${esc(({paid:'Pagamento confirmado',order_pending:'Pedido sem pagamento',inactive:'Possível abandono',active:'Em andamento',cancelled:'Cancelado'})[x.outcome]||x.outcome)}</span><small>Último registro: ${esc(dateBr(x.lastSeenAt))}</small></article>`).join('')||empty('Nenhuma jornada identificada no período.')}</div></section>
    </section>
<details class="card order-optional central-shortcut-fold"><summary>Atalhos da loja e dos serviços</summary>    <nav class="admin-v3-shortcuts" aria-label="Atalhos de operação">
      <a class="admin-v3-shortcut" href="/admin-v2?view=production&service=convites">
        <strong>Convites Digitais</strong>
        <small>Ver a fila de produção</small>
      </a>
      <a class="admin-v3-shortcut" href="/admin-v2?view=production&service=atelie">
        <strong>Identidades Visuais</strong>
        <small>Pedidos e etapas do Ateliê</small>
      </a>
      <a class="admin-v3-shortcut" href="/admin-v2?view=production&service=retrospectivas">
        <strong>Retrospectivas</strong><small>Pedidos, produção e aprovação</small>
      </a>
      <a class="admin-v3-shortcut" href="/admin-v2?view=store&storeTab=atelie">
        <strong>Pacotes do Ateliê</strong>
        <small>Entregáveis, valores e disponibilidade</small>
      </a>
      <a class="admin-v3-shortcut" href="/loja" target="_blank" rel="noopener noreferrer">
        <strong>Loja de pedidos</strong>
        <small>Ver a experiência da cliente</small>
      </a>
    </nav>
</details>
    <details class="card order-optional" id="central-capacity" style="margin-top:14px">
      <summary>Ver capacidade diária dos próximos 14 dias</summary>
      <p class="muted" style="font-size:12px;margin:0 0 12px">
        ${(used / 100).toFixed(1)} pts ocupados no período.
      </p>
      <div class="capacity-strip">
        ${c.capacity.map(
          (day) => {
            const capacity =
              Number(day.capacityUnits || 0);

            const load =
              capacity > 0
                ? Math.min(
                  100,
                  Math.round(
                    (
                      Number(day.usedUnits || 0)
                      + Number(day.heldUnits || 0)
                    )
                    * 100
                    / capacity,
                  ),
                )
                : 0;

            return `
              <div class="capacity-day ${day.blocked ? 'blocked' : ''}">
                <strong>${dateBr(day.day)}</strong>
                <small>
                  ${day.blocked ? 'Bloqueado' : `${(day.freeUnits / 100).toFixed(1)} pts livres`}
                </small>
                <div class="metric-bar" style="margin-top:8px">
                  <span style="width:${load}%"></span>
                </div>
              </div>
            `;
          },
        ).join('')}
      </div>
    </details>
  `;

  // Keep search and critical exceptions visible. Other existing sections remain accessible in tabs.
  // Preserve the separate Orders screen while making Central an action-focused dashboard.
  if(ordersOnly){
    // One authoritative paginated search list. Financial/operational queues belong to Central.
    for(const selector of ['.admin-critical-alerts','.recovery-quick','.attention-center','#central-schedule-grid','#central-workload','#central-capacity','#central-ongoing','.monthly-goal-card','#central-finance-kpis','.central-analytics','.central-shortcut-fold'])viewRoot.querySelector(selector)?.remove();
    const search=viewRoot.querySelector('#advancedOrderSearch');search?.classList.add('orders-only-search');
    const tabs=document.createElement('div');tabs.className='orders-quick-filters';tabs.setAttribute('aria-label','Filtrar pedidos');
    tabs.innerHTML=[['','Todos'],['awaiting_payment','Pagamento pendente'],['in_production','Em produção'],['finalized','Entregues'],['cancelled','Cancelados']].map(([code,label])=>'<button type="button" data-orders-status="'+code+'" aria-pressed="'+(!code)+'">'+label+'</button>').join('');
    search?.querySelector('#advancedOrderResults')?.before(tabs);
    const statusControl=search?.querySelector('#advOrderStatus');
    tabs.addEventListener('click',e=>{const button=e.target.closest('[data-orders-status]');if(!button||!statusControl)return;statusControl.value=button.dataset.ordersStatus;statusControl.dispatchEvent(new Event('change'));});
    statusControl?.addEventListener('change',()=>tabs.querySelectorAll('button').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.ordersStatus===statusControl.value))));
  }else{
    const nav=document.createElement('nav');nav.className='central-section-tabs central-focus-tabs';nav.setAttribute('aria-label','Seções da Central');
    nav.innerHTML='<button type="button" data-central-section="today" aria-pressed="true">Hoje</button><button type="button" data-central-section="numbers" aria-pressed="false">Indicadores</button>';
    const todayPanel=document.createElement('section'),numbers=document.createElement('section');
    todayPanel.className='central-section-page central-focus-today';todayPanel.dataset.centralPage='today';todayPanel.setAttribute('aria-label','Hoje');
    numbers.className='central-section-page';numbers.dataset.centralPage='numbers';numbers.setAttribute('aria-label','Indicadores');numbers.hidden=true;
    for(const selector of ['.attention-center','#central-parties-today']){const el=viewRoot.querySelector(selector);if(el)todayPanel.append(el);}
    for(const selector of ['.monthly-goal-card','.central-analytics']){const el=viewRoot.querySelector(selector);if(el)numbers.append(el);}
    for(const selector of ['#central-schedule-grid','#central-workload','#central-capacity','#central-ongoing','#central-finance-kpis','.central-shortcut-fold'])viewRoot.querySelector(selector)?.remove();
    viewRoot.querySelector('#advancedOrderSearch')?.classList.add('central-compact-search');
    viewRoot.append(nav,todayPanel,numbers);
    nav.addEventListener('click',e=>{const b=e.target.closest('[data-central-section]');if(!b)return;const isToday=b.dataset.centralSection==='today';todayPanel.hidden=!isToday;numbers.hidden=isToday;nav.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));});
    todayPanel.querySelectorAll('[data-central-filter]').forEach(b=>b.addEventListener('click',()=>{const def=filters.find(x=>x[0]===b.dataset.centralFilter),codes=def?.[2];let shown=0;todayPanel.querySelectorAll('[data-central-priority]').forEach(el=>{el.hidden=!!codes&&!codes.has(el.dataset.centralPriority);if(!el.hidden)shown++;});todayPanel.querySelectorAll('[data-central-filter]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));todayPanel.querySelector('#central-visible-count').textContent=shown+' '+(shown===1?'pedido':'pedidos');todayPanel.querySelector('#central-priority-empty').hidden=shown!==0;}));
  }

  const searchButton = document.getElementById('runAdvancedOrderSearch');
  const quickSearch = document.getElementById('advOrderQuery');
  const searchResults = document.getElementById('advancedOrderResults');
  const extraFilters = document.getElementById('advancedOrderFilters');
  let searchDebounce;
  let searchRevision = 0;
  let searchPage = 0;
  const pageSize=30;
  const defaultArchived=ordersOnly?'no':'all';
  const filterIds = [
    'advOrderStatus', 'advOrderFamily', 'advOrderProduct', 'advOrderScenes',
    'advOrderDate', 'advOrderFrom', 'advOrderTo',
  ];
  const isFilterActive = () => filterIds.some(id =>
    Boolean(document.getElementById(id)?.value))
    || document.getElementById('advOrderArchived')?.value !== defaultArchived;

  const refreshFilterIndicator = () => {
    const active = isFilterActive();
    const summary = extraFilters?.querySelector('summary');
    if (summary) summary.textContent = active
      ? 'Mostrar mais filtros • ativos' : 'Mostrar mais filtros';
  };

  function orderListCard(item){
    const labels={awaiting_payment:'Aguardando pagamento',briefing_pending:'Dados pendentes',ready_for_production:'Pronto para produção',in_production:'Em produção',waiting_customer:'Em acompanhamento',adjustments:'Em acompanhamento',approved:'Aprovado',balance_pending:'Saldo pendente',ready_for_delivery:'Pronto para entrega',finalized:'Entregue',capacity_review:'Agenda em revisão',cancellation_review:'Cancelamento em revisão',cancelled:'Cancelado',awaiting_urgency_decision:'Encaixe em análise',urgency_approved:'Encaixe aprovado'};
    const services=item.modular?(item.services||[]):[{productName:item.productName||SEARCH_MODEL_LABELS[item.productCode]||item.productCode||'Modelo não informado',sceneCount:item.sceneCount,deliveryEnd:item.deliveryEnd}];
    const payment=item.totalCents==null?'Valor não informado':'Recebido '+money(item.receivedCents)+' · Total '+money(item.totalCents);
    const serviceRows=services.map(service=>'<span class="orders-service"><strong>'+esc(service.productName||SEARCH_MODEL_LABELS[service.productCode]||service.productCode||'Serviço')+'</strong>'+(Number(service.sceneCount)>0?' · '+Number(service.sceneCount)+' '+(Number(service.sceneCount)===1?'cena':'cenas'):'')+(service.deliveryEnd?' <small>Entrega '+dateBr(service.deliveryEnd)+'</small>':'')+'</span>').join('');
    return '<button class="row-card orders-list-card" type="button" data-searched-order="'+esc(item.code)+'"><span class="orders-card-top"><small>'+esc(item.code)+'</small><span class="status '+statusClass(item.status)+'">'+esc(labels[item.status]||item.status)+(item.archived?' · Arquivado':'')+'</span></span><strong class="orders-honoree">'+esc(item.honoreeName)+'</strong><small>'+esc(item.customerName)+' · Festa '+dateBr(item.eventDate)+'</small><span class="orders-services">'+serviceRows+'</span><span class="orders-card-bottom"><small>'+esc(payment)+'</small><span aria-hidden="true">›</span></span></button>';
  }

  async function runOrderSearch(page=0) {
    if(!searchResults.isConnected)return;
    searchPage=Number.isInteger(page)?Math.max(0,page):0;
    const revision = ++searchRevision;
    clearTimeout(searchDebounce);
    const hasQuery = Boolean(quickSearch?.value.trim());
    const hasExtraFilters = isFilterActive();
    refreshFilterIndicator();
    // Do not fetch (or show) every historical order when the name search is blank.
    if (!ordersOnly && !hasQuery && !hasExtraFilters) {
      searchResults.innerHTML = '';
      return;
    }
    const values = [
      ['q','advOrderQuery'], ['status','advOrderStatus'], ['family','advOrderFamily'], ['product','advOrderProduct'],
      ['scenes','advOrderScenes'], ['eventDate','advOrderDate'],
      ['archived','advOrderArchived'], ['from','advOrderFrom'], ['to','advOrderTo'],
    ];
    const params = new URLSearchParams(values.map(([key,id]) =>
      [key, document.getElementById(id).value.trim()]));
    if(ordersOnly){params.set('hideCancelled','1');params.set('limit',String(pageSize));params.set('offset',String(searchPage*pageSize));}
    const results = searchResults;
    searchButton.disabled = true;
    results.innerHTML = '<small>Buscando...</small>';
    try {
      const data = await api('/api/admin/v2/orders/search?' + params);
      if (revision !== searchRevision || !results.isConnected) return;
      const all=data.orders||[],rows=ordersOnly?all.slice(0,pageSize):all,total=Number(data.total??all.length);
      results.innerHTML = rows.map(item => ordersOnly?orderListCard(item):`
        <button class="row-card" type="button" data-searched-order="${esc(item.code)}"
          style="text-align:left;cursor:pointer">
          <strong>${esc(item.code)} • ${esc(item.honoreeName)}</strong>
          <small>${esc(item.customerName)} • Festa: ${dateBr(item.eventDate)}
            • ${item.modular?'Pedido integrado':esc(SEARCH_MODEL_LABELS[item.productCode] || item.productCode || 'Modelo não informado')}
            ${Number(item.sceneCount) > 0
              ? `• ${Number(item.sceneCount)} ${Number(item.sceneCount) === 1 ? 'cena' : 'cenas'}` : ''}
            • ${esc(item.statusLabel||({awaiting_payment:'Aguardando pagamento',briefing_pending:'Dados pendentes',ready_for_production:'Pronto para produção',in_production:'Em produção',waiting_customer:'Aguardando cliente',adjustments:'Ajustes',approved:'Aprovado',balance_pending:'Saldo pendente',ready_for_delivery:'Pronto para entrega',finalized:'Finalizado',capacity_review:'Agenda em revisão',cancellation_review:'Cancelamento em revisão',cancelled:'Cancelado'})[item.status]||item.status)} ${item.archived ? '• Arquivado' : ''}</small>
          ${item.modular?(item.services||[]).map(s=>`<small><strong>${esc(s.productName||SEARCH_MODEL_LABELS[s.productCode]||s.productCode)}</strong> · ${esc(s.statusLabel||'Aguardando')} ${s.sceneCount>0?'· '+Number(s.sceneCount)+' cenas':''}</small>`).join(''):''}
        </button>`).join('') || empty('Nenhum pedido encontrado.');
      if(ordersOnly){
        const controls=document.createElement('div');controls.className='order-pagination';
        controls.innerHTML='<small>'+(rows.length?'Mostrando '+(searchPage*pageSize+1)+'–'+(searchPage*pageSize+rows.length)+' de '+total:'Nenhum resultado')+'</small><div><button type="button" class="btn btn-ghost" data-order-page="prev" '+(!searchPage?'disabled':'')+'>Anterior</button> <button type="button" class="btn btn-secondary" data-order-page="next" '+((searchPage+1)*pageSize>=total?'disabled':'')+'>Próxima</button></div>';
        results.append(controls);controls.querySelector('[data-order-page="prev"]').onclick=()=>runOrderSearch(searchPage-1);controls.querySelector('[data-order-page="next"]').onclick=()=>runOrderSearch(searchPage+1);
      }
      results.querySelectorAll('[data-searched-order]').forEach(button =>
        button.addEventListener('click', () => openOrder(button.dataset.searchedOrder)));
    } catch (error) {
      if (revision === searchRevision) {
        results.textContent = error.message || 'Não foi possível buscar.';
      }
    } finally {
      if (revision === searchRevision) searchButton.disabled = false;
    }
  }

  searchButton?.addEventListener('click', runOrderSearch);
  quickSearch?.addEventListener('input', () => {
    clearTimeout(searchDebounce);
    // Invalidate older requests immediately so an old result never replaces
    // a newer search or reappears after clearing the field.
    ++searchRevision;
    if (!quickSearch.value.trim()) {
      if (ordersOnly || isFilterActive()) {
        searchDebounce = setTimeout(runOrderSearch, 350);
      } else {
        searchResults.innerHTML = '';
        searchButton.disabled = false;
      }
      return;
    }
    searchDebounce = setTimeout(runOrderSearch, 350);
  });
  quickSearch?.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      runOrderSearch();
    }
  });
  // A single date and a period are alternative ways to search by event date.
  document.getElementById('advOrderDate')?.addEventListener('change', event => {
    if (event.target.value) {
      document.getElementById('advOrderFrom').value = '';
      document.getElementById('advOrderTo').value = '';
    }
  });
  ['advOrderFrom', 'advOrderTo'].forEach(id =>
    document.getElementById(id)?.addEventListener('change', event => {
      if (event.target.value) document.getElementById('advOrderDate').value = '';
    }));
  ['advOrderStatus', 'advOrderFamily', 'advOrderProduct', 'advOrderScenes',
    'advOrderArchived', 'advOrderDate', 'advOrderFrom', 'advOrderTo']
    .forEach(id => document.getElementById(id)
      ?.addEventListener('change', ()=>{refreshFilterIndicator();if(ordersOnly){++searchRevision;clearTimeout(searchDebounce);searchDebounce=setTimeout(runOrderSearch,200);}}));
  document.getElementById('clearAdvancedOrderSearch')?.addEventListener('click', () => {
    for (const id of filterIds) document.getElementById(id).value = '';
    document.getElementById('advOrderArchived').value = defaultArchived;
    viewRoot.querySelectorAll('[data-orders-status]').forEach(b=>b.setAttribute('aria-pressed',String(!b.dataset.ordersStatus)));
    refreshFilterIndicator();
    void runOrderSearch();
  });

  if(ordersOnly)void runOrderSearch();
  if(followupsUnavailable)showToast('Não foi possível consultar os retornos registrados.');
  viewRoot.querySelectorAll('[data-recovery-contact]').forEach(button=>button.addEventListener('click',async()=>{
    button.disabled=true;
    try{
      await api('/api/admin/v2/store/recovery/contacted',{method:'POST',body:JSON.stringify({recoveryId:button.dataset.recoveryContact})});
      showToast('Contato realizado registrado.');
      await renderCentral(openOrder,{ordersOnly});
    }catch(error){button.disabled=false;showToast(error.message||'Não foi possível registrar contato.');}
  }));
  viewRoot.querySelectorAll('[data-followup]').forEach(button=>button.addEventListener('click',()=>{
    const code=button.dataset.followup,f=followupByCode.get(code);const close=modal('Retorno · '+code,'<p>Registre o contato somente se você realmente falou com a cliente.</p><label>Motivo <input id="followupPurpose" class="input" maxlength="120" value="'+esc(f?.purpose||'')+'"></label><label>Próximo retorno <input id="followupDay" class="input" type="date" min="'+esc(c.today)+'" value="'+esc(f?.nextContactDay&&f.nextContactDay>=c.today?f.nextContactDay:'')+'"></label><div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px"><button type="button" class="btn btn-primary" data-followup-action="contacted">Contato realizado</button><button type="button" class="btn btn-secondary" data-followup-action="schedule">Agendar retorno</button><button type="button" class="btn btn-ghost" data-followup-action="clear">Limpar retorno</button></div>',{width:'480px'});
    document.querySelectorAll('[data-followup-action]').forEach(b=>b.onclick=async()=>{b.disabled=true;try{await api('/api/admin/v2/orders/'+encodeURIComponent(code)+'/followup',{method:'POST',body:JSON.stringify({action:b.dataset.followupAction,purpose:document.getElementById('followupPurpose').value,nextContactDay:b.dataset.followupAction==='clear'?'':document.getElementById('followupDay').value})});close();showToast('Retorno registrado.');await renderCentral(openOrder,{ordersOnly});}catch(e){showToast(e.message);b.disabled=false;}});
  }));

  viewRoot
    .querySelectorAll('[data-open-order]')
    .forEach(
      (button) =>
        button.addEventListener(
          'click',
          () =>
            openOrder(
              button.dataset.openOrder,
            ),
        ),
    );

  viewRoot
    .querySelectorAll('[data-congrats]')
    .forEach(
      (button) =>
        button.addEventListener(
          'click',
          async () => {
            button.disabled = true;

            try {
              await api(
                `/api/admin/v2/orders/${button.dataset.congrats}/congratulations-sent`,
                {
                  method: 'POST',
                  body: '{}',
                },
              );

              button.textContent =
                'Enviado ✓';
            } catch (error) {
              button.disabled = false;
              showToast(error.message);
            }
          },
        ),
    );
}
