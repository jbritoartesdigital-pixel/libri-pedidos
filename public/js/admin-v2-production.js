import {
  api,
  dateBr,
  empty,
  esc,
  setViewMeta,
  statusClass,
  viewRoot,
  showToast,
} from './admin-v2-core.js';

const ATELIE_STAGES = [
  ['', 'Todas as etapas artísticas'],
  ['briefing', 'Briefing'],
  ['art_direction', 'Direção de arte'],
  ['creation', 'Criação'],
  ['revision', 'Em revisão (histórico)'],
  ['approval', 'Aprovação'],
  ['delivery', 'Entrega']
];
const ART_STAGE_LABELS = Object.fromEntries(ATELIE_STAGES);

const STATUS_OPTIONS = [
  ['', 'Em aberto'],
  ['briefing_pending', 'Aguardando dados'],
  ['ready_for_production', 'Prontos para produzir'],
  ['in_production', 'Em produção'],
  ['waiting_customer', 'Aguardando cliente'],
  ['balance_pending', 'Saldo pendente'],
  ['ready_for_delivery', 'Prontos para entregar'],
  ['finalized', 'Finalizados'],
];

export async function renderProduction(openOrder) {
  setViewMeta(
    'Produção',
    'Convites, identidades visuais e retrospectivas',
  );

  viewRoot.innerHTML = `
    <nav class="admin-segmented production-service-tabs" aria-label="Área de produção">${[['','Todos'],['convites','Convites'],['atelie','Ateliê'],['retrospectivas','Retrospectivas']].map(([v,label])=>`<button type="button" data-production-service="${v}" aria-pressed="false">${label}</button>`).join('')}</nav>
    <div class="toolbar admin-v3-production-filters">
      <label class="admin-v3-filter hidden">
        <span>Serviço</span>
        <select id="productionService" class="select" aria-label="Filtrar serviço">
          <option value="">Todos os serviços</option>
          <option value="convites">Convites Digitais</option>
          <option value="atelie">Identidade Visual · Ateliê</option>
          <option value="retrospectivas">Retrospectivas</option>
        </select>
      </label>
      <label class="admin-v3-filter admin-v3-art-filter hidden" id="productionArtFilter">
        <span>Etapa artística</span>
        <select id="productionArtStage" class="select" aria-label="Filtrar etapa artística">
          ${ATELIE_STAGES.map(([value,label])=>`<option value="${esc(value)}">${esc(label)}</option>`).join('')}
        </select>
      </label>
      <input
        id="productionSearch"
        class="input"
        type="search"
        placeholder="Buscar pedido, cliente ou WhatsApp"
        style="max-width:360px"
      >

      <select
        id="productionStatus"
        class="select"
        style="max-width:240px"
      >
        ${STATUS_OPTIONS.map(
          ([value, label]) => `
            <option value="${esc(value)}">
              ${esc(label)}
            </option>
          `,
        ).join('')}
      </select>

      <select id="productionWhen" class="select hidden" aria-label="Período">
        <option value="">Todas as datas</option>
        <option value="today">Hoje</option>
        <option value="week">Esta semana</option>
        <option value="new">Novos</option>
        <option value="in_production">Em produção</option>
      </select>
    </div>
    <div class="production-workbar">
      <div class="admin-quick-filters" aria-label="Prioridade">
        <button type="button" data-production-quick="all" aria-pressed="false">Todas as entregas</button>
        <button type="button" data-production-quick="late" aria-pressed="false">Atrasadas</button>
      </div>
      <div class="admin-segmented production-layout" aria-label="Visualização">${[['list','Lista'],['board','Kanban']].map(([v,label])=>`<button type="button" data-production-layout="${v}" aria-pressed="false">${label}</button>`).join('')}</div>
    </div>
    <p id="productionFinalizedHelp" class="muted hidden" style="font-size:12px;margin:0 0 8px">
      Exibindo pedidos finalizados. Os que já foram arquivados continuam na seção Arquivados.
    </p>
    <div id="productionList" class="order-list"></div>
  `;

  const list =
    document.getElementById(
      'productionList',
    );

  let timer;
  let requestSequence = 0;
  let layout='list',quick='all',currentData=null;
  try{if(localStorage.getItem('libriProductionLayout')==='board')layout='board';}catch{}
  const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const familyMap={convites:'convite',atelie:'identidade_visual',retrospectivas:'retrospectiva'};
  const stages=[
    ['ready_for_production','Próximos a produzir'],
    ['in_production','Em produção'],
    ['ready_for_delivery','Aprovados e prontos para entregar'],
    ['waiting_customer','Aguardando cliente'],
    ['briefing_pending','Aguardando dados'],
    ['balance_pending','Saldo pendente'],
    ['finalized','Entregues'],
    ['other','Outras situações']
  ];
  const v3Stage={pending:'briefing_pending',ready:'ready_for_production',in_production:'in_production',waiting_customer:'waiting_customer',adjustments:'in_production',approved:'ready_for_delivery',delivered:'finalized'};
  const groupStage=(status)=>({adjustments:'in_production',approved:'ready_for_delivery'}[status]||status||'other');
  const nextAction={briefing_pending:'Conferir dados',ready_for_production:'Iniciar produção',in_production:'Continuar produção',waiting_customer:'Abrir ficha',balance_pending:'Conferir saldo',ready_for_delivery:'Conferir entrega',finalized:'Consultar histórico',other:'Abrir ficha'};
  function visibleServices(o){
    return (o.services||[]).filter(s=>s.productionStatus!=='cancelled'&&(!familyMap[serviceControl.value]||familyMap[serviceControl.value]===s.family));
  }
  function quickActions(o,s){
    const wa=String(o.whatsapp||'').replace(/\D/g,'');
    return '<div class="production-quick-actions" style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">'+(/^\d{10,15}$/.test(wa)?'<a class="btn btn-ghost btn-small" target="_blank" rel="noopener noreferrer" href="https://wa.me/'+wa+'">WhatsApp</a>':'')+'<button type="button" class="btn btn-ghost btn-small" data-copy-production="'+esc(o.code)+'" data-copy-service="'+esc(s?.productName||'')+'">Copiar ficha</button><a class="btn btn-ghost btn-small" href="/api/admin/v2/orders/'+encodeURIComponent(o.code)+'/download-folder" download>ZIP</a></div>';
  }
  function productionItems(orders,v3Orders){
    const status=document.getElementById('productionStatus').value;
    const when=document.getElementById('productionWhen').value;
    const items=[];
    function add(o,s,raw){
      const stage=groupStage(raw);
      const end=s?s.deliveryWindow?.end:o.deliveryWindow?.end;
      const start=s?s.deliveryWindow?.start:o.deliveryWindow?.start;
      if(stage==='cancelled'||(status==='finalized'?stage!=='finalized':stage==='finalized'))return;
      if(status&&stage!==status)return;
      if(when==='new'&&!['ready_for_production','briefing_pending'].includes(stage))return;
      if(when==='in_production'&&stage!=='in_production')return;
      if(quick==='late'&&(!end||end>=today()||stage==='finalized'))return;
      items.push({o,s,stage:stages.some(([k])=>k===stage)?stage:'other',start,end});
    }
    for(const o of v3Orders)for(const s of visibleServices(o))add(o,s,v3Stage[s.productionStatus]);
    for(const o of orders)add(o,null,o.status);
    return items.sort((a,b)=>String(a.end||'9999-12-31').localeCompare(String(b.end||'9999-12-31'))||String(a.start||'9999-12-31').localeCompare(String(b.start||'9999-12-31'))||String(a.o.code).localeCompare(String(b.o.code)));
  }
  function itemCard({o,s,stage,start,end},isBoard){
    const family=s?.family|| (o.service==='atelie'?'identidade_visual':'convite');
    const familyLabel={convite:'Convite digital',identidade_visual:'Ateliê',retrospectiva:'Retrospectiva'}[family]||'Serviço';
    const product=s?.productName||o.productName||familyLabel;
    const theme=s?.theme||(!s?o.theme:'');
    const sceneCount=s?.sceneCount||(!s?o.sceneCount:0);
    const late=stage!=='finalized'&&end&&end<today();
    const deadline=end?(start&&start!==end?dateBr(start)+' a '+dateBr(end):dateBr(end)):'A definir';
    const label=stages.find(([k])=>k===stage)?.[1]||'Acompanhamento';
    const order=o;
    const risk=!s&&order.risk?'<small class="risk-reason">Prazo: '+esc(order.risk.label)+(order.risk.reason?' · '+esc(order.risk.reason):'')+'</small>':'';
    const action=nextAction[stage]||'Abrir ficha';
    const meta=[theme,product,sceneCount?sceneCount+' cenas':''].filter(Boolean).join(' · ');
    return '<article class="'+(isBoard?'board-item':'order-card')+'" style="display:flex;flex-direction:column;align-items:stretch;gap:8px;min-width:0">'+
      '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;flex-wrap:wrap"><div><small class="muted">'+esc(o.code)+' · '+esc(familyLabel)+'</small><h3 style="margin:3px 0;overflow-wrap:anywhere">'+esc(o.honoreeName||o.customerName||'Pedido')+'</h3></div><div style="text-align:right"><small class="muted">Entrega</small><br><strong>'+esc(deadline)+'</strong>'+(late?'<br><span class="risk-badge risk-high">Atrasada</span>':'')+'</div></div>'+
      '<div class="order-meta">'+esc(meta)+'<br>'+esc(o.customerName||'')+(o.eventDate?' · Festa '+esc(dateBr(o.eventDate)):'')+'</div>'+
      risk+(o.capacityReview?'<small class="risk-reason">Conferir disponibilidade na agenda</small>':'')+
      '<button type="button" class="btn btn-secondary" data-open-order="'+esc(o.code)+'" data-open-family="'+esc(s?.family||'')+'">'+esc(action)+'</button>'+
      quickActions(o,s)+'</article>';
  }
  function board(items){
    return '<div class="production-board" aria-label="Bancada de produção por etapa">'+stages.filter(([k])=>items.some(x=>x.stage===k)).map(([k,label])=>{
      const lane=items.filter(x=>x.stage===k);
      return '<section class="board-lane"><header><h3>'+esc(label)+'</h3><span>'+lane.length+'</span></header><div class="board-items">'+lane.map(x=>itemCard(x,true)).join('')+'</div></section>';
    }).join('')+'</div><p class="muted board-note">Cada cartão representa um serviço. As ações são realizadas na ficha.</p>';
  }
  function syncWorkbar(){viewRoot.querySelectorAll('[data-production-layout]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.productionLayout===layout)));viewRoot.querySelectorAll('[data-production-quick]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.productionQuick===quick)));}
  syncWorkbar();
  const serviceControl = document.getElementById('productionService');
  const stageControl = document.getElementById('productionArtStage');
  const initialService = new URLSearchParams(window.location.search).get('service');
  if(['atelie','convites','retrospectivas'].includes(initialService)) serviceControl.value=initialService;
  const initialStage = new URLSearchParams(window.location.search).get('artStage');
  if(ATELIE_STAGES.some(([code])=>code===initialStage)) stageControl.value=initialStage;

  function syncService() {
    const art = serviceControl.value==='atelie';
    viewRoot.querySelectorAll('[data-production-service]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.productionService===serviceControl.value)));
    document.getElementById('productionArtFilter')?.classList.toggle('hidden',!art);
    if(!art)stageControl.value='';
    const url = new URL(window.location.href);
    if(serviceControl.value)url.searchParams.set('service',serviceControl.value);
    else url.searchParams.delete('service');
    if(art && stageControl.value)url.searchParams.set('artStage',stageControl.value);
    else url.searchParams.delete('artStage');
    history.replaceState({},'',url.pathname+url.search+url.hash);
  }
  syncService();

  const load = async () => {
    if(!list.isConnected)return;
    const currentRequest = ++requestSequence;
    const q =
      document
        .getElementById('productionSearch')
        .value
        .trim();

    const status =
      document
        .getElementById('productionStatus')
        .value;

    const when =
      document
        .getElementById('productionWhen')
        .value;

    document.getElementById('productionFinalizedHelp')?.classList.toggle(
      'hidden',
      status !== 'finalized',
    );
    list.innerHTML =
      empty('Carregando...');

    const params =
      new URLSearchParams();

    if (q) params.set('q', q);
    // Active groups combine equivalent V2/V3 stages locally. Request the completed queue only explicitly.
    if (status==='finalized') params.set('status', status);
    if (['today','week'].includes(when)) params.set('when', when);
    if (serviceControl.value)params.set('service',serviceControl.value);
    if (serviceControl.value==='atelie' && stageControl.value)
      params.set('artStage',stageControl.value);

    let data;
    try {
      data=await api(`/api/admin/v2/production?${params}`);
    } catch(e) {
      if(currentRequest===requestSequence)list.innerHTML=empty('Não foi possível consultar a fila. '+e.message);
      return;
    }
    if(currentRequest!==requestSequence||!list.isConnected)return;
    currentData=data;renderRows();
  };
  function renderRows(){
    if(!currentData||!list.isConnected)return;
    const items=productionItems(currentData.orders||[],currentData.v3Orders||[]);
    if(!items.length){list.innerHTML=empty('Nenhum serviço nesta fila.');return;}
    if(layout==='board'){list.innerHTML=board(items);return;}
    list.innerHTML=stages.filter(([k])=>items.some(x=>x.stage===k)).map(([k,label])=>{
      const group=items.filter(x=>x.stage===k);
      return '<section style="display:grid;gap:8px;margin:0 0 14px"><h3 style="margin:8px 0 0;font-size:14px">'+esc(label)+' · '+group.length+'</h3>'+group.map(x=>itemCard(x,false)).join('')+'</section>';
    }).join('');
  }

  viewRoot.querySelectorAll('[data-production-layout]').forEach(b=>b.addEventListener('click',()=>{layout=b.dataset.productionLayout;try{localStorage.setItem('libriProductionLayout',layout);}catch{}syncWorkbar();renderRows();}));
  viewRoot.querySelectorAll('[data-production-quick]').forEach(b=>b.addEventListener('click',()=>{quick=b.dataset.productionQuick;const status=document.getElementById('productionStatus');if(quick==='late'&&status.value==='finalized'){status.value='';syncWorkbar();load();return;}syncWorkbar();renderRows();}));
  viewRoot.querySelectorAll('[data-production-service]').forEach(b=>b.addEventListener('click',()=>{serviceControl.value=b.dataset.productionService;serviceControl.dispatchEvent(new Event('change'));}));
  serviceControl.addEventListener('change',()=>{
    stageControl.value='';
    const statusControl=document.getElementById('productionStatus');

    syncService();
    load();
  });
  stageControl.addEventListener('change',()=>{syncService();load();});

  document
    .getElementById('productionStatus')
    .addEventListener('change', () => {
      // The date presets "Novos" and "Em produção" impose a different
      // status on the API and would silently hide completed orders.
      quick='all';syncWorkbar();
      const status = document.getElementById('productionStatus').value;
      const period = document.getElementById('productionWhen');
      if (status === 'finalized' && ['new', 'in_production'].includes(period.value)) {
        period.value = '';
      }
      load();
    });

  document
    .getElementById('productionWhen')
    .addEventListener(
      'change',
      ()=>{quick='all';syncWorkbar();load();},
    );

  document
    .getElementById('productionSearch')
    .addEventListener(
      'input',
      () => {
        clearTimeout(timer);
        timer =
          setTimeout(load, 280);
      },
    );

  list.addEventListener(
    'click',
    async (event) => {
      const copy=event.target.closest('[data-copy-production]');
      if(copy){const o=[...(currentData?.orders||[]),...(currentData?.v3Orders||[])].find(x=>x.code===copy.dataset.copyProduction);if(!o)return;const lines=[o.code,o.honoreeName,'Cliente: '+(o.customerName||''),'Festa: '+dateBr(o.eventDate),copy.dataset.copyService||o.productName||'',...(o.services||[]).filter(x=>!copy.dataset.copyService||x.productName===copy.dataset.copyService).map(x=>x.productName+' · '+x.statusLabel+' · '+dateBr(x.deliveryWindow?.end)),o.nextAction||''].filter(Boolean);try{await navigator.clipboard.writeText(lines.join('\n'));showToast('Ficha resumida copiada ✓');}catch{showToast('Não foi possível copiar a ficha.');}return;}
      const button =
        event.target.closest(
          '[data-open-order]',
        );

      if (button) {
        openOrder(
          button.dataset.openOrder,{tab:'production',family:button.dataset.openFamily||''},
        );
      }
    },
  );

  await load();
}
