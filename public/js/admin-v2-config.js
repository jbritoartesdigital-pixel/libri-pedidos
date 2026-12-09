import {renderRetrospectiveStore} from './admin-v3-retrospective-store.js?v=83';
import {renderV3Campaigns} from './admin-v2-campaigns-v3.js';
import {
  api,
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
} from './admin-v2-store-settings.js?v=149';

import {
  renderStoreCombos,
  renderStoreCoupons,
} from './admin-v2-store-commercial.js?v=151';
import { renderBlackLibri } from './admin-v2-black-libri.js?v=20261124-v95';
import { renderAtelieStore } from './admin-v2-atelie.js?v=20261124-admin-v3-83';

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
        <span class="store-navigation-label">Catálogo</span>
        <div class="store-navigation-buttons">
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
          <button type="button" class="settings-tab" data-store-tab="settings">Configurações</button>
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
    'products', 'atelie', 'retrospectives', 'addons', 'combos', 'gallery',
    'coupons', 'campaigns', 'black-libri', 'settings', 'terms', 'contracts',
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
