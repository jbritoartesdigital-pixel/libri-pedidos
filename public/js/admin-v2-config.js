import {renderStorefront} from './admin-v3-storefront.js?v=1';
import {renderRetrospectiveStore} from './admin-v3-retrospective-store.js?v=83';
import {renderV3Campaigns} from './admin-v2-campaigns-v3.js';
import {
  api,
  esc,
  money,
  dateTimeBr,
  showToast,
  setViewMeta,
  viewRoot,
} from './admin-v2-core.js';

import {
  renderStoreProducts,
  renderStoreAddons,
} from './admin-v2-store-products.js?v=20261124-admin-v3-82&integral=151';

import {
  renderStoreSettings,
  renderStoreTerms,
  renderStoreContracts,
  renderStoreGallery,
} from './admin-v2-store-settings.js?v=156';

import {
  renderStoreCombos,
  renderStoreCoupons,
} from './admin-v2-store-commercial.js?v=151';
import { renderBlackLibri } from './admin-v2-black-libri.js?v=20261124-v95';
import { renderAtelieStore } from './admin-v2-atelie.js?v=20261124-admin-v3-83';

async function renderStoreHistory(panel,offset=0){
 panel.innerHTML='<section class="card"><p>Consultando histórico…</p></section>';
 try{
 const {history}=await api('/api/admin/v2/store-config/history?offset='+offset+'&limit=30');
 if(!panel.isConnected)return;
 const labels={variant:'Preço de modelo',addon:'Preço de adicional',coupon:'Cupom',setting:'Configuração'};
 const fieldLabels={price_cents:'Preço',discount_type:'Tipo de desconto',discount_value:'Desconto',min_order_cents:'Pedido mínimo',max_uses:'Limite de usos',max_uses_per_customer:'Limite por cliente',valid_from:'Início',valid_until:'Fim',active:'Ativo',restrictions_json:'Restrições',value:'Valor'};
 const display=(x,key,value)=>value===null?'Não definido':key==='price_cents'||key==='min_order_cents'||key==='discount_value'&&x.discount_type==='fixed'?money(value):key==='discount_value'&&x.discount_type==='percent'?value+'%':key==='active'?(value?'Sim':'Não'):key==='discount_type'?(value==='fixed'?'Valor fixo':'Percentual'):String(value);
 panel.innerHTML='<section class="card"><div class="section-title"><h2>Histórico de configurações</h2><span class="status">'+history.total+'</span></div><p class="muted">Registra alterações a partir desta versão. Restaurar afeta apenas novas contratações e configurações atuais; não modifica pedidos já registrados. Chaves Pix e dados de contato não são guardados neste histórico.</p><div class="list">'+(history.items.map(item=>'<details class="row-card"><summary><strong>'+esc(labels[item.kind]||item.kind)+' · '+esc(item.key)+'</strong><small> '+esc(dateTimeBr(item.changedAt))+'</small></summary><div>'+Object.entries(item.after).filter(([k,v])=>!item.before||item.before[k]!==v).map(([k,v])=>'<p><strong>'+esc(fieldLabels[k]||k)+'</strong><br>'+esc(item.before?display(item.before,k,item.before[k]):'Novo')+' → '+esc(display(item.after,k,v))+'</p>').join('')+(item.before?'<button class="btn btn-secondary" type="button" data-undo-history="'+item.id+'">Restaurar valor anterior</button>':'<small>Criação: desative o cupom pela seção Cupons, se necessário.</small>')+'</div></details>').join('')||'<p>Nenhuma alteração registrada.</p>')+'</div><p class="muted">'+(history.items.length?'Mostrando '+(offset+1)+' a '+(offset+history.items.length)+' de '+history.total:'0 registros')+'</p><button type="button" class="btn btn-ghost" data-history-prev '+(offset?'':'disabled')+'>Anterior</button> <button type="button" class="btn btn-secondary" data-history-next '+(offset+30<history.total?'':'disabled')+'>Próxima</button></section>';
 panel.querySelector('[data-history-prev]').onclick=()=>renderStoreHistory(panel,Math.max(0,offset-30));
 panel.querySelector('[data-history-next]').onclick=()=>renderStoreHistory(panel,offset+30);
 panel.querySelectorAll('[data-undo-history]').forEach(b=>b.onclick=async()=>{if(!confirm('Restaurar os valores anteriores? Se outra edição tiver ocorrido, a restauração será bloqueada.'))return;b.disabled=true;try{await api('/api/admin/v2/store-config/history/'+b.dataset.undoHistory+'/undo',{method:'POST',body:JSON.stringify({confirmed:true})});showToast('Configuração restaurada.');await renderStoreHistory(panel,offset);}catch(e){showToast(e.message);b.disabled=false;}});
 }catch(e){if(panel.isConnected)panel.textContent=e.message;}
}
export async function renderStore() {
  setViewMeta(
    'Loja',
    'Catálogo e configurações',
  );

  const data =
    await api(
      '/api/admin/v2/store-config',
    );

  const config =
    data.config;

  viewRoot.innerHTML = `
    <div class="store-simulation-action"><a class="btn btn-primary" href="/loja?simular=1" target="_blank" rel="noopener noreferrer">Simular pedido</a><p class="muted">Teste a loja e a Black sem criar pedidos, cobranças ou reservas.</p></div>
    <div class="store-navigation admin-store-navigation" aria-label="Organização da loja">
      <div class="store-navigation-group">
        <span class="store-navigation-label">Catálogo e vitrine</span>
        <div class="store-navigation-buttons">
          <button type="button" class="settings-tab" data-store-tab="storefront">Minha loja</button>
          <button type="button" class="settings-tab active" data-store-tab="products">Convites e preços</button>
          <button type="button" class="settings-tab" data-store-tab="atelie">Identidade Visual</button>
          <button type="button" class="settings-tab" data-store-tab="retrospectives">Retrospectivas</button>
          <button type="button" class="settings-tab" data-store-tab="addons">Adicionais</button>
          <button type="button" class="settings-tab" data-store-tab="combos">Combos</button>
          <button type="button" class="settings-tab" data-store-tab="gallery">Galeria</button>
        </div>
      </div>
      <div class="store-navigation-group">
        <span class="store-navigation-label">Promoções</span>
        <div class="store-navigation-buttons">
          <button type="button" class="settings-tab" data-store-tab="coupons">Cupons</button>
          <button type="button" class="settings-tab" data-store-tab="campaigns">Campanhas combinadas</button>
          <button type="button" class="settings-tab" data-store-tab="black-libri">Black Libri</button>
        </div>
      </div>
      <div class="store-navigation-group">
        <span class="store-navigation-label">Administração</span>
        <div class="store-navigation-buttons">
          <button type="button" class="settings-tab" data-store-tab="settings">Configurações</button><button type="button" class="settings-tab" data-store-tab="history">Histórico</button>
          <button type="button" class="settings-tab" data-store-tab="terms">Termos</button>
          <button type="button" class="settings-tab" data-store-tab="contracts">Contratos</button>
        </div>
      </div>
    </div>

    <div id="storePanel"></div>
  `;

  const panel =
    document.getElementById(
      'storePanel',
    );

  const renderTab =
    (tab) => {
      document
        .querySelectorAll(
          '[data-store-tab]',
        )
        .forEach(
          (button) =>
            button.classList.toggle(
              'active',
              button.dataset.storeTab
              === tab,
            ),
        );

      if(tab==='storefront'){void renderStorefront(panel,config);return;}
      if(tab==='history'){void renderStoreHistory(panel);return;}
      if(tab==='retrospectives'){void renderRetrospectiveStore(panel);return;}
      if (tab === 'atelie') {
        void renderAtelieStore(panel);
        return;
      }

      if (
        tab === 'products'
      ) {
        renderStoreProducts(
          panel,
          config,
          renderStore,
        );
        return;
      }

      if (
        tab === 'addons'
      ) {
        renderStoreAddons(
          panel,
          config,
          renderStore,
        );
        return;
      }

      if (
        tab === 'combos'
      ) {
        renderStoreCombos(
          panel,
          config,
          renderStore,
        );
        return;
      }

      if (
        tab === 'coupons'
      ) {
        renderStoreCoupons(
          panel,
          config,
          renderStore,
        );
        return;
      }

      if(tab==='campaigns'){void renderV3Campaigns(panel);return;}
      if (tab === 'black-libri') {
        renderBlackLibri(panel);
        return;
      }

      if (
        tab === 'settings'
      ) {
        renderStoreSettings(
          panel,
          config,
        );
        return;
      }

      if (
        tab === 'terms'
      ) {
        renderStoreTerms(
          panel,
          config,
          renderStore,
        );
        return;
      }

      if (
        tab === 'contracts'
      ) {
        renderStoreContracts(
          panel,
          config,
          renderStore,
        );
        return;
      }

      renderStoreGallery(
        panel,
        config,
        renderStore,
      );
    };

  const availableTabs = new Set([
    'storefront', 'products', 'atelie', 'retrospectives', 'addons', 'combos', 'gallery',
    'coupons', 'campaigns', 'black-libri', 'settings', 'terms', 'contracts', 'history',
  ]);
  document.querySelectorAll('[data-store-tab]').forEach(button =>
    button.addEventListener('click', () => {
      const tab = button.dataset.storeTab;
      if (!availableTabs.has(tab)) return;
      const url = new URL(window.location.href);
      url.searchParams.set('storeTab', tab);
      history.replaceState({}, '', url.pathname + url.search + url.hash);
      renderTab(tab);
    })
  );

  const initial = new URLSearchParams(window.location.search).get('storeTab');
  renderTab(availableTabs.has(initial) ? initial : 'products');
}
