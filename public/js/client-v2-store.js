import {publicProductAllowed,REMINDER_PRODUCT} from './libri-public-assortment.js?v=1';
import {trackStoreStage,storeJourneyId,finishStoreJourney} from './store-funnel.js';
import {
  api,
  app,
  dateBr,
  esc,
  loading,
  modal,
  money,
  randomId,
  setSubtitle,
  showToast,
} from './client-v2-core.js?v=114';

import { inputHtml } from './client-v2-area.js?v=20261124-v119&detail=147';
import { prepareMercadoPagoTab, sendToMercadoPago, closeMercadoPagoTab, waitingCustomerAreaPath } from './client-v2-mercadopago-tab.js?v=20261027-mp-return-1';
import { captureFieldViewport, restoreFieldViewport } from './client-v2-viewport.js';
import { removeCouponFromCart, quoteWithCouponRecovery } from './client-v2-coupon.js';
import { sceneLinkSelection } from './v2-scene-links.js?v=20261026-scene-links-1';
import { compactManualAddonGroups, compactManualAddonsHtml, isMomentsPlan } from './client-v2-manual-addon-groups.js?v=20261210-private-2';
import { openBlackLibriBeforePayment, openBlackLibriPrizeDetails } from './client-v2-black-libri.js?v=20261124-atelier-gift-v3';

const EVENT_TYPES = [
  {
    value:
      'birthday',
    label:
      'Aniversário',
  },
  {
    value:
      '15_years',
    label:
      '15 Anos',
  },
  {
    value:
      'wedding',
    label:
      'Casamento',
  },
  {
    value:
      'celebration',
    label:
      'Chá / Celebração',
  },
  {
    value:
      'other',
    label:
      'Outro',
  },
];

const ADDON_GROUP_LABELS = {
  confirmation: 'Confirmação de Presença Libri (opcional)',
  filter: 'Filtro personalizado',
  save_the_date: 'Save the Date',
  reminder: 'Lembrete',
  moments: 'Álbum da Festa',
  retrospectiva: 'Retrospectiva',
  extras: 'Outros adicionais',
};

const STORE_KEY =
  'libriV2StoreState';

const STORE_KEY_SIMULATION =
  'libriV2StoreStateSimulation';

function simulationModeFromUrl() {
  return new URLSearchParams(
    window.location.search,
  ).get('simular') === '1';
}

function storeKeyFor(
  simulationMode = false,
) {
  return simulationMode
    ? STORE_KEY_SIMULATION
    : STORE_KEY;
}

function emptyState(
  productSlug,
) {
  const params =
    new URLSearchParams(
      window.location.search,
    );

  const simulationMode =
    params.get('simular')
    === '1';

  return {
    simulationMode,

    simulationUrgency:
      false,

    step:
      productSlug
        ? 1
        : 0,

    deepProductSlug:
      productSlug || '',

    catalog:
      null,

    terms:
      null,

    event: {
      type:
        params.get('evento')
        || '',
      subtype:
        '',
      honoreeName:
        '',
      date:
        '',
    },

    customer: {
      name:
        '',
      whatsapp:
        '',
      email:
        '',
    },

    selection: {
      productSlug:
        productSlug || '',
      productCode:
        '',
      variantCode:
        '',
      addonCodes: [],
      comboCode:
        '',
      couponCode:
        '',
      paymentMethod:
        'pix',
    },

    deliveryWindow:
      null,

    delivery:
      null,

    quote:
      null,

    activeAddonGroup:
      '',

    termsAccepted:
      false,

    clientRequestId:
      randomId(
        'checkout_',
      ),
  };
}

function readSaved(
  productSlug,
) {
  try {
    const simulationMode =
      simulationModeFromUrl();

    const raw =
      localStorage.getItem(
        storeKeyFor(
          simulationMode,
        ),
      );

    if (!raw) {
      return emptyState(
        productSlug,
      );
    }

    const saved =
      JSON.parse(raw);

    if (
      productSlug
      && saved.deepProductSlug
      !== productSlug
    ) {
      return emptyState(
        productSlug,
      );
    }

    return {
      ...emptyState(
        productSlug,
      ),
      ...saved,

      simulationMode,
      deepProductSlug:
        productSlug
        || saved.deepProductSlug
        || '',
      customer: {
        ...emptyState(productSlug).customer,
        ...(saved.customer && typeof saved.customer === 'object'
          ? saved.customer : {}),
      },
      selection: {
        ...emptyState(
          productSlug,
        ).selection,
        ...(saved.selection || {}),
        productSlug:
          productSlug
          || saved.selection
            ?.productSlug
          || '',
      },
    };
  } catch {
    return emptyState(
      productSlug,
    );
  }
}

let warnedStorageUnavailable = false;

function persist(
  state,
) {
  const {
    catalog,
    terms,
    quote,
    delivery,
    ...save
  } =
    state;

  try {
    localStorage.setItem(
      storeKeyFor(
        state.simulationMode,
      ),
      JSON.stringify(
        save,
      ),
    );
  } catch (error) {
    // iOS Safari can deny storage or run out of quota. Storage failure
    // must not turn an optional offer into a mandatory purchase.
    // Keep the in-memory state so the customer can finish this session.
    if (!['QuotaExceededError', 'SecurityError', 'NotAllowedError']
      .includes(error?.name)) throw error;
    if (!warnedStorageUnavailable) {
      warnedStorageUnavailable = true;
      showToast('Seu navegador não salvou o progresso. Continue sem fechar esta aba.');
    }
  }
}

function productFor(
  state,
) {
  return state.catalog
    ?.products
    ?.find(
      (product) =>
        product.code
        === state.selection.productCode
        || product.slug
        === state.selection.productSlug,
    )
    || null;
}

function variantFor(
  state,
) {
  const product =
    productFor(state);

  if (!product) {
    return null;
  }

  return product.variants
    ?.find(
      (variant) =>
        variant.code
        === state.selection.variantCode,
    )
    || product.variants
      ?.find(
        (variant) =>
          variant.isDefault,
      )
    || product.variants
      ?.[0]
    || null;
}

function removeVideoConfirmation(state) {
  if (productFor(state)?.code !== 'cinematic_video') {
    return false;
  }
  const selected = state.selection.addonCodes || [];
  const compatible = selected.filter(code =>
    code !== 'confirmation_libri'
    && addonByCode(state, code)?.group !== 'confirmation');
  if (compatible.length === selected.length) {
    return false;
  }
  state.selection.addonCodes = compatible;
  state.selection.comboCode = '';
  state.quote = null;
  state.delivery = null;
  state.deliveryWindow = null;
  return true;
}

function selectProduct(
  state,
  product,
) {
  state.selection.productCode =
    product.code;

  state.selection.productSlug =
    product.slug;

  const removedConfirmation = removeVideoConfirmation(state);

  const shortDefault =
    Number(
      product.config
        ?.recommendedShortScenes
      || 3,
    );

  const variant =
    (
      product.pricingMode
      === 'scene_count'
        ? product.variants
          ?.find(
            (item) =>
              Number(
                item.sceneCount,
              )
              === shortDefault,
          )
        : null
    )
    || product.variants
      ?.find(
        (item) =>
          item.isDefault,
      )
    || product.variants
      ?.[0];

  state.selection.variantCode =
    variant?.code || '';

  state.quote =
    null;

  state.delivery =
    null;

  state.deliveryWindow =
    null;

  return removedConfirmation;
}

function actionRow(
  {
    back = true,
    nextLabel = 'Continuar',
    nextId = 'nextBtn',
  } = {},
) {
  return `
    <div class="action-row">
      ${
        back
          ? `
            <button
              id="backBtn"
              class="btn btn-ghost"
              type="button"
            >
              Voltar
            </button>
          `
          : '<span></span>'
      }

      <button
        id="${esc(nextId)}"
        class="btn btn-primary btn-large"
        type="button"
      >
        ${esc(nextLabel)}
      </button>
    </div>
  `;
}

function progress(
  state,
) {
  const skipConfiguration =
    Boolean(
      productFor(
        state,
      ),
    )
    && !needsConfigurationChoice(
      productFor(
        state,
      ),
    );

  const total =
    skipConfiguration
      ? 10
      : 11;

  const adjustedStep =
    state.step
    - (
      skipConfiguration
      && state.step >= 3
        ? 1
        : 0
    );

  const current =
    Math.min(
      total,
      adjustedStep + 1,
    );

  return `
    ${
      state.simulationMode
        ? `
          <div class="simulation-banner">
            <strong>Modo de teste</strong>
            <span>Nenhum pedido, cobrança, agenda ou lançamento financeiro será criado.</span>
          </div>
        `
        : ''
    }

    <div class="progress-shell">
      <div class="progress-top">
        <strong>Seu pedido</strong>
        <span class="progress-label">
          ${current} de ${total}
        </span>
      </div>

      <div class="progress-track">
        <span style="width:${(current / total) * 100}%"></span>
      </div>
    </div>
  `;
}

function bindBack(
  state,
  render,
  {
    targetStep = null,
  } = {},
) {
  document
    .getElementById(
      'backBtn',
    )
    ?.addEventListener(
      'click',
      () => {
        state.step =
          targetStep
          === null
            ? Math.max(
              0,
              state.step - 1,
            )
            : Math.max(
              0,
              targetStep,
            );

        persist(state);
        render();
      },
    );
}

function eventLabel(
  value,
) {
  return EVENT_TYPES.find(
    (item) =>
      item.value === value,
  )?.label
  || value
  || '';
}

function addonGroupLabel(value) {
  const key = String(value || 'extras').trim();
  if (ADDON_GROUP_LABELS[key]) return ADDON_GROUP_LABELS[key];
  return key.replace(/_/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
}

function addonByCode(
  state,
  code,
) {
  return (
    state.catalog?.addons
    || []
  ).find(
    (addon) =>
      addon.code
      === code,
  )
  || null;
}

function comboByCode(
  state,
  code,
) {
  return (
    state.catalog?.combos
    || []
  ).find(
    (combo) =>
      combo.code
      === code,
  )
  || null;
}

function comboMatchesSelection(
  state,
  combo,
) {
  const selectedCodes =
    new Set(
      state.selection.addonCodes
      || [],
    );

  const selectedGroups =
    new Set(
      [
        ...selectedCodes,
      ]
        .map(
          (code) =>
            addonByCode(
              state,
              code,
            )
              ?.group,
        )
        .filter(
          Boolean,
        ),
    );

  const product =
    productFor(
      state,
    );

  return (
    combo?.items
    || []
  )
    .filter(
      (item) =>
        item.required
        !== false,
    )
    .every(
      (item) => {
        if (
          item.itemType
          === 'main_product'
        ) {
          return item.itemCode
            === product?.code;
        }

        if (
          item.itemType
          === 'addon'
        ) {
          return selectedCodes.has(
            item.itemCode,
          );
        }

        if (
          item.itemType
          === 'addon_group'
        ) {
          return selectedGroups.has(
            item.itemCode,
          );
        }

        return false;
      },
    );
}

function needsConfigurationChoice(
  product,
) {
  if (!product) {
    return false;
  }

  if (
    product.pricingMode
    === 'scene_count'
  ) {
    return true;
  }

  return Number(
    product.variants
      ?.length
    || 0,
  ) > 1;
}

function approximateVideoDuration(
  sceneCount,
) {
  const scenes =
    Number(
      sceneCount,
    );

  const ranges = {
    1:
      '10 a 20 segundos',
    2:
      '20 a 30 segundos',
    3:
      '25 a 35 segundos',
    4:
      '30 a 40 segundos',
    5:
      '40 a 50 segundos',
    6:
      '45 a 60 segundos',
    7:
      '55 segundos a 1min10',
    8:
      '1min a 1min20',
  };

  return ranges[scenes]
    || '';
}

function sceneVariantsHtml(
  product,
  currentVariant,
) {
  if (
    product.pricingMode
    !== 'scene_count'
  ) {
    return (
      product.variants
      || []
    )
      .map(
        (variant) => `
          <label class="choice-card ${currentVariant?.code === variant.code ? 'selected' : ''}">
            <input
              type="radio"
              name="variant"
              value="${esc(variant.code)}"
              ${currentVariant?.code === variant.code ? 'checked' : ''}
            >
            <span class="choice-main">
              <strong>${esc(variant.label)}</strong>
              <small>${money(variant.priceCents)}</small>
            </span>
          </label>
        `,
      )
      .join('');
  }

  const groups = [
    {
      label:
        'Mais curto',
      min:
        1,
      max:
        4,
      defaultScene:
        Number(
          product.config
            ?.recommendedShortScenes
          || 3,
        ),
    },
    {
      label:
        'Mais completo',
      min:
        5,
      max:
        8,
      defaultScene:
        Number(
          product.config
            ?.recommendedCompleteScenes
          || 6,
        ),
    },
  ];

  return groups
    .map(
      (group) => `
        <div class="section-block">
          <span class="muted">
            ${esc(group.label)}
          </span>

          <div class="grid two" style="margin-top:8px">
            ${(product.variants || [])
              .filter(
                (variant) =>
                  Number(
                    variant.sceneCount,
                  )
                  >= group.min
                  && Number(
                    variant.sceneCount,
                  )
                  <= group.max,
              )
              .map(
                (variant) => `
                  <label class="choice-card ${currentVariant?.code === variant.code ? 'selected' : ''}">
                    <input
                      type="radio"
                      name="variant"
                      value="${esc(variant.code)}"
                      ${currentVariant?.code === variant.code ? 'checked' : ''}
                    >

                    <span class="choice-main">
                      <strong>${esc(variant.label)}</strong>
                      <small>
                        ${money(variant.priceCents)}
                      </small>

                      ${
                        approximateVideoDuration(
                          variant.sceneCount,
                        )
                          ? `
                            <small class="scene-duration">
                              Vídeo de aproximadamente
                              ${esc(approximateVideoDuration(variant.sceneCount))}
                            </small>
                          `
                          : ''
                      }
                    </span>
                  </label>
                `,
              )
              .join('')}
          </div>
        </div>
      `,
    )
    .join('');
}

function selectedAddonGroups(
  state,
) {
  return new Set(
    (state.selection.addonCodes || [])
      .map(
        (code) =>
          addonByCode(
            state,
            code,
          )
            ?.group,
      )
      .filter(
        Boolean,
      ),
  );
}

function comboMissingGroups(
  state,
  combo,
) {
  const selectedCodes =
    new Set(
      state.selection.addonCodes
      || [],
    );

  const groups =
    selectedAddonGroups(
      state,
    );

  const missing = [];

  for (
    const item
    of combo?.items
    || []
  ) {
    if (
      item.required
      === false
    ) {
      continue;
    }

    if (
      item.itemType
      === 'addon'
      && !selectedCodes.has(
        item.itemCode,
      )
    ) {
      missing.push({
        type:
          'addon',
        code:
          item.itemCode,
      });
    }

    if (
      item.itemType
      === 'addon_group'
      && !groups.has(
        item.itemCode,
      )
    ) {
      missing.push({
        type:
          'group',
        code:
          item.itemCode,
      });
    }
  }

  return missing;
}

function interactiveUpgradeOffer(
  state,
) {
  const currentProduct =
    productFor(
      state,
    );

  if (
    currentProduct?.code
    !== 'cinematic_video'
  ) {
    return null;
  }

  const currentVariant =
    variantFor(
      state,
    );

  const interactiveProduct =
    (
      state.catalog.products
      || []
    )
      .find(
        (product) =>
          product.code
          === 'cinematic_interactive',
      );

  if (
    !currentVariant
    || !interactiveProduct
  ) {
    return null;
  }

  const interactiveVariant =
    (
      interactiveProduct.variants
      || []
    )
      .find(
        (variant) =>
          Number(
            variant.sceneCount,
          )
          === Number(
            currentVariant.sceneCount,
          ),
      );

  if (!interactiveVariant) {
    return null;
  }

  return {
    kind:
      'product_upgrade',
    product:
      interactiveProduct,
    variant:
      interactiveVariant,
    priceDeltaCents:
      Math.max(
        0,
        Number(
          interactiveVariant.priceCents
          || 0,
        )
        - Number(
          currentVariant.priceCents
          || 0,
        ),
      ),
  };
}

function progressiveAddonOffer(
  state,
  group,
  configuredCombos = [],
) {
  const choices =
    (
      state.catalog.addons
      || []
    )
      .filter(
        (addon) =>
          addon.group
          === group,
      );

  if (!choices.length) {
    return null;
  }

  const comboEntry =
    configuredCombos
      .find(
        (entry) =>
          entry.missing
            .some(
              (missing) =>
                (
                  missing.type
                  === 'group'
                  && missing.code
                    === group
                )
                || (
                  missing.type
                  === 'addon'
                  && choices
                    .some(
                      (choice) =>
                        choice.code
                        === missing.code,
                    )
                ),
            ),
      );

  return {
    kind:
      'addon',
    group,
    choices,
    combo:
      comboEntry
        ?.combo
      || null,
  };
}

function finalRecommendation(
  state,
) {
  /*
   * Se as escolhas já formaram um combo com desconto,
   * oferecemos primeiro o benefício já conquistado.
   */
  if (
    state.quote
      ?.suggestedCombo
  ) {
    return {
      kind:
        'combo',
      combo:
        state.quote
          .suggestedCombo,
    };
  }

  const groups =
    selectedAddonGroups(
      state,
    );

  const configuredCombos =
    (
      state.catalog.combos
      || []
    )
      .filter(
        (combo) =>
          Number(
            combo.discountValue
            || 0,
          )
          > 0,
      )
      .map(
        (combo) => ({
          combo,
          missing:
            comboMissingGroups(
              state,
              combo,
            ),
        }),
      )
      .filter(
        (entry) =>
          entry.missing.length
          === 1,
      )
      .sort(
        (
          left,
          right,
        ) =>
          (
            right.combo.items
              ?.filter(
                item =>
                  item.required
                  !== false,
              )
              .length
            || 0
          )
          - (
            left.combo.items
              ?.filter(
                item =>
                  item.required
                  !== false,
              )
              .length
            || 0
          ),
      );

  /*
   * FUNIL PROGRESSIVO
   *
   * 1. Vídeo básico sem adicionais -> tornar interativo.
   * 2. Produto interativo sem confirmação -> Confirmação.
   * 3. Interativo + Confirmação sem Álbum -> Álbum da Festa.
   * 4. Só depois, completar outro combo que esteja a uma peça.
   *
   * Uma única oferta é mostrada no fim da configuração.
   */
  if (
    productFor(state)
      ?.code
    === 'cinematic_video'
    && groups.size
      === 0
  ) {
    const upgrade =
      interactiveUpgradeOffer(
        state,
      );

    if (upgrade) {
      return upgrade;
    }
  }

  const interactive =
    [
      'cinematic_interactive',
      'interactive_essential',
      'interactive_animated',
      'interactive_gif',
      'book',
      'infinite',
    ].includes(
      productFor(state)
        ?.code,
    );

  if (
    interactive
    && !groups.has(
      'confirmation',
    )
  ) {
    return progressiveAddonOffer(
      state,
      'confirmation',
      configuredCombos,
    );
  }

  if (
    interactive
    && groups.has(
      'confirmation',
    )
    && !groups.has(
      'moments',
    )
  ) {
    return progressiveAddonOffer(
      state,
      'moments',
      configuredCombos,
    );
  }

  if (
    state.quote?.combo
  ) {
    return null;
  }

  if (
    configuredCombos.length
  ) {
    const entry = configuredCombos.find(candidate =>
      productFor(state)?.code !== 'cinematic_video'
      || !candidate.missing.some(missing =>
        (missing.type === 'group' && missing.code === 'confirmation')
        || (missing.type === 'addon'
          && addonByCode(state, missing.code)?.group === 'confirmation')));
    if (!entry) return null;

    const missing =
      entry.missing[0];

    const choices =
      missing.type
      === 'addon'
        ? [
          addonByCode(
            state,
            missing.code,
          ),
        ]
          .filter(Boolean)
        : (
          state.catalog.addons
          || []
        )
          .filter(
            addon =>
              addon.group
              === missing.code,
          );

    if (
      choices.length
    ) {
      return {
        kind:
          'addon',
        group:
          missing.type
          === 'group'
            ? missing.code
            : choices[0].group,
        choices,
        combo:
          entry.combo,
      };
    }
  }

  return null;
}

function recommendationTitle(
  offer,
) {
  if (
    offer?.kind
    === 'product_upgrade'
  ) {
    return 'Quer deixar seu convite interativo?';
  }

  if (
    offer?.kind
    === 'combo'
  ) {
    return `Suas escolhas formam o combo ${offer.combo.name}`;
  }

  if (
    offer?.combo
  ) {
    return `Falta só um item para o combo ${offer.combo.name}`;
  }

  return {
    save_the_date:
      'Uma sugestão para avisar com antecedência',
    reminder:
      'Uma sugestão para perto da festa',
    confirmation:
      'Quer organizar as confirmações também?',
    moments:
      'Quer guardar as fotos dos convidados?',
  }[
    offer?.group
  ]
  || 'Uma última sugestão';
}

function recommendationReason(
  state,
  offer,
) {
  if (
    offer?.kind
    === 'product_upgrade'
  ) {
    return 'O vídeo continua como você escolheu. A diferença é que os convidados recebem um link com botões para acessar as informações da festa, em vez de assistir somente ao vídeo.';
  }

  if (
    offer?.kind
    === 'combo'
  ) {
    return 'As escolhas que você já fez formam um combo com desconto. Vale aplicar o benefício antes de seguir.';
  }

  if (
    offer?.group
    === 'confirmation'
  ) {
    return 'Seu convite interativo pode ter confirmação simples de presença sem custo adicional. A Confirmação Libri é opcional e ajuda a organizar e acompanhar as respostas, com confirmação livre ou lista de convidados.';
  }

  if (
    offer?.group
    === 'moments'
  ) {
    return 'Você já adicionou organização ao convite. O Álbum da Festa é o próximo passo para reunir as fotos enviadas pelos convidados.';
  }

  if (
    offer?.group
    === 'save_the_date'
  ) {
    return 'Seu pedido já está bem encaminhado e este item completa uma combinação com benefício, ajudando a avisar a data com antecedência.';
  }

  if (
    offer?.group
    === 'reminder'
  ) {
    return 'Este item completa uma combinação útil para reforçar o evento perto da data da festa.';
  }

  if (
    offer?.combo
  ) {
    return `Falta só este item para o combo ${offer.combo.name}. Por isso ele aparece como a última sugestão.`;
  }

  return 'Esta é a próxima melhoria mais útil para a configuração que você montou.';
}

function comboSavingsForOffer(
  state,
  offer,
  promoAddon,
) {
  if (!offer?.combo) {
    return 0;
  }

  if (
    offer.kind
    === 'combo'
  ) {
    return Number(
      offer.combo
        .discountCents
      || 0,
    );
  }

  const baseCents =
    Number(
      state.quote
        ?.productCents
      || 0,
    )
    + Number(
      state.quote
        ?.addonsCents
      || 0,
    )
    + Number(
      promoAddon
        ?.priceCents
      || 0,
    );

  if (
    offer.combo
      .discountType
    === 'percent'
  ) {
    return Math.max(
      0,
      Math.round(
        baseCents
        * Number(
          offer.combo
            .discountValue
          || 0,
        )
        / 100,
      ),
    );
  }

  return Math.max(
    0,
    Math.min(
      baseCents,
      Number(
        offer.combo
          .discountValue
        || 0,
      ),
    ),
  );
}

function showDeliveryChangeNotice(
  state,
  render,
  message =
    'Esse adicional aumentou a produção necessária para o seu pedido.',
) {
  const close =
    modal(
      'Seu prazo precisa ser ajustado',
      `
        <div class="notice info">
          <strong>${esc(message)}</strong>
          <p style="margin:8px 0 0">
            A faixa que você escolheu antes não comporta mais essa configuração.
            Seu pedido continua salvo. Escolha uma nova faixa disponível para seguir.
          </p>
        </div>

        <div class="action-row">
          <span></span>
          <button
            id="chooseNewDeliveryWindow"
            class="btn btn-primary"
            type="button"
          >
            Escolher nova faixa
          </button>
        </div>
      `,
    );

  document
    .getElementById(
      'chooseNewDeliveryWindow',
    )
    ?.addEventListener(
      'click',
      () => {
        close();
        state.step = 4;
        persist(state);
        render();
      },
    );
}

async function refreshDeliveryForSelection(
  state,
) {
  const data =
    await api(
      '/api/v2/delivery-options',
      {
        method:
          'POST',
        body:
          JSON.stringify({
            selection:
              state.selection,
            eventType:
              state.event.type
              || null,
            eventSubtype: state.event.subtype || '',
            eventDate:
              state.event.date,
            limit:
              6,
          }),
      },
    );

  state.delivery =
    data.delivery;

  const stillAvailable =
    (
      data.delivery.options
      || []
    )
      .find(
        option =>
          option.start
          === state.deliveryWindow
            ?.start
          && option.end
          === state.deliveryWindow
            ?.end,
      );

  if (
    stillAvailable
  ) {
    state.deliveryWindow =
      stillAvailable;
    return true;
  }

  state.deliveryWindow =
    data.delivery.options
      ?.find(
        option =>
          option.recommended,
      )
    || data.delivery.options
      ?.[0]
    || null;

  return false;
}

async function continueAfterRecommendation(
  state,
  render,
) {
  state.step =
    7;

  // All offers are optional. Never require an extra quote/API call here.
  // render() persists once; the step is already in memory if Safari
  // temporarily denies localStorage.
  render();
}

function addonGroups(
  state,
) {
  const groups =
    new Map();

  const selected =
    new Set(
      state.selection.addonCodes
      || [],
    );

  const hasMoments =
    [
      ...selected,
    ]
      .some(
        (code) =>
          addonByCode(
            state,
            code,
          )
            ?.group
          === 'moments',
      );

  for (
    const addon
    of state.catalog.addons
    || []
  ) {
    if (
      addon.group
      === 'moments_extra'
      && !hasMoments
    ) {
      continue;
    }

    if (
      addon.group
      === 'filter'
      && hasMoments
    ) {
      continue;
    }

    // No vídeo puro não há botão para abrir a confirmação.
    if (
      productFor(state)?.code === 'cinematic_video'
      && addon.group === 'confirmation'
    ) {
      continue;
    }

    const key =
      addon.group
      === 'moments_extra'
        ? 'moments'
        : (
          addon.group
          || 'extras'
        );

    if (!groups.has(key)) {
      groups.set(
        key,
        [],
      );
    }

    groups.get(key).push(
      addon,
    );
  }

  return [
    ...groups.entries(),
  ];
}

function addonExplanation(
  addon,
) {
  if (!addon) {
    return null;
  }

  const config =
    addon.config
    || {};

  if (
    addon.group
    === 'confirmation'
  ) {
    return {
      intro:
        'Este adicional é opcional. Seu convite interativo pode ter confirmação simples de presença sem a Confirmação Libri.',
      items: [
        'Com a Confirmação Libri, você acompanha as respostas de maneira organizada.',
        'Você escolhe confirmação livre ou por lista de convidados.',
        'Na lista de convidados, os nomes e limites são configurados no aplicativo Libri RSVP.',
      ],
    };
  }

  if (
    addon.group
    === 'filter'
  ) {
    return {
      intro:
        'Filtro personalizado para o seu evento.',
      items: [
        'Pode ser preparado para Instagram ou para o App Libri.',
        'No Álbum da Festa, o filtro do App Libri já está incluído e não é cobrado separado.',
      ],
    };
  }

  if (
    addon.group
    === 'save_the_date'
  ) {
    return {
      intro:
        'Uma peça extra para avisar a data da festa com antecedência.',
      items: [
        addon.code
          .includes(
            'animated',
          )
          ? 'Versão animada.'
          : 'Versão estática.',
        'É entregue separadamente do convite principal para você enviar antes.',
      ],
    };
  }

  if (
    addon.group
    === 'reminder'
  ) {
    return {
      intro:
        'Uma peça extra para lembrar os convidados quando a festa estiver mais perto.',
      items: [
        addon.code
          .includes(
            'animated',
          )
          ? 'Versão animada.'
          : 'Versão estática.',
        'É entregue separadamente para facilitar o reenvio próximo ao evento.',
      ],
    };
  }

  if (addon.group === 'retrospectiva') {
    return {
      intro: 'Retrospectiva de fotos e vídeos da família, preparada pela Libri.',
      items: [
        `Até ${Number(config.maxPhotos || 0)} fotos e ${Number(config.maxVideos || 0)} vídeos caseiros.`,
        'Inclui abertura personalizada, músicas, animações e dedicatória final.',
        ...(config.captions ? ['Inclui legendas.'] : []),
        'Após contratar, combine o envio de fotos e vídeos com a Libri.',
      ],
    };
  }

  if (
    addon.group
    === 'moments'
  ) {
    const items = [];

    if (
      Number(
        config.photoLimit,
      ) > 0
    ) {
      items.push(
        `Até ${Number(config.photoLimit)} fotos.`,
      );
    }

    if (
      Number(
        config.availabilityDays,
      ) > 0
    ) {
      items.push(
        `Período de disponibilidade: ${Number(config.availabilityDays)} dias.`,
      );
    }

    if (
      config.filterIncluded
    ) {
      items.push(
        'Filtro personalizado para o App Libri incluído.',
      );
    }

    return {
      intro:
        'Álbum digital da festa para guardar as fotos enviadas pelos convidados.',
      items,
    };
  }

  if (
    addon.group
    === 'moments_extra'
  ) {
    return {
      intro:
        'Complemento do Álbum da Festa.',
      items: [
        `Acrescenta ${Number(config.extraPhotos || 100)} fotos ao limite do plano escolhido.`,
      ],
    };
  }

  return null;
}

function addonExplanationHtml(
  addon,
) {
  const explanation =
    addonExplanation(
      addon,
    );

  if (!explanation) {
    return '';
  }

  return `
    <div class="addon-explanation">
      <strong>O que você leva</strong>
      <p>${esc(explanation.intro)}</p>
      ${
        explanation.items
          ?.length
          ? `
            <ul>
              ${explanation.items
                .map(
                  (item) =>
                    `<li>${esc(item)}</li>`,
                )
                .join('')}
            </ul>
          `
          : ''
      }
    </div>
  `;
}

function addonFamilySummary(
  state,
  addons,
) {
  const selected =
    addons.filter(
      (addon) =>
        (
          state.selection.addonCodes
          || []
        ).includes(
          addon.code,
        ),
    );

  if (
    selected.length
  ) {
    return selected
      .map(
        (addon) =>
          addon.name,
      )
      .join(' + ');
  }

  const prices =
    addons
      .filter(
        (addon) =>
          addon.group
          !== 'moments_extra',
      )
      .map(
        (addon) =>
          Number(
            addon.priceCents
            || 0,
          ),
      )
      .filter(
        (value) =>
          value > 0,
      );

  if (!prices.length) {
    return 'Ver opções';
  }

  return `A partir de ${
    money(
      Math.min(
        ...prices,
      ),
    )
  }`;
}

async function updateQuote(state, options = {}) {
  // Retry only explicit coupon errors from the server, never silently use
  // old totals after an expired or exhausted coupon is removed.
  return quoteWithCouponRecovery(state, async () => {
    const result = await api('/api/v2/quote', {
      method: 'POST',
      body: JSON.stringify({
        selection: state.selection,
        eventType: state.event.type || null,
        eventSubtype: state.event.subtype || '',
      }),
    });
    return result.quote;
  }, persist, options);
}

async function refreshConfigurationQuote(
  state,
) {
  try {
    await updateQuote(
      state,
    );
  } catch {
    state.quote =
      null;
  }
}

function quoteSavingsHtml(quote) {
  const couponCode = String(quote?.coupon?.code || '').trim();
  const comboDiscount = Math.max(0, Number(quote?.comboDiscountCents || 0));
  const couponDiscount = Math.max(0, Number(quote?.couponDiscountCents || 0));
  const hasDiscount = comboDiscount > 0 || couponDiscount > 0;
  const originalCents = Number(quote?.productCents || 0)
    + Number(quote?.addonsCents || 0);
  const urgencyCents = Math.max(0, Number(quote?.urgency?.amountCents || 0));
  const cardFeeCents = Math.max(0, Number(quote.cardFeeCents || 0));

  return `
    ${couponCode ? `
      <div class="coupon-applied" role="status">
        <span aria-hidden="true">✓</span>
        Cupom <strong>${esc(couponCode)}</strong> aplicado
      </div>
    ` : ''}
    ${hasDiscount ? `
      <div class="quote-row">
        <span>Valor original (convite e adicionais)</span>
        <del class="quote-original-value">${money(originalCents)}</del>
      </div>
      ${comboDiscount > 0 ? `
        <div class="quote-row quote-discount">
          <span>Desconto do combo</span>
          <strong>− ${money(comboDiscount)}</strong>
        </div>
      ` : ''}
      ${couponCode ? `
        <div class="quote-row quote-discount">
          <span>Desconto do cupom</span>
          <strong>− ${money(couponDiscount)}</strong>
        </div>
      ` : ''}
      <div class="quote-row">
        <span>Valor com descontos</span>
        <strong>${money(quote.subtotalCents)}</strong>
      </div>
    ` : cardFeeCents > 0 ? `
      <div class="quote-row">
        <span>Valor do convite e adicionais</span>
        <strong>${money(quote.baseTotalCents)}</strong>
      </div>
    ` : ''}
    ${urgencyCents > 0 ? `
      <div class="quote-row">
        <span>Adicional de urgência</span>
        <strong>+ ${money(urgencyCents)}</strong>
      </div>
    ` : ''}
    ${cardFeeCents > 0 ? `
      <div class="quote-row">
        <span>Acréscimo no cartão (taxa 4,97%)</span>
        <strong>+ ${money(cardFeeCents)}</strong>
      </div>
    ` : ''}
  `;
}

function totalOnlyHtml(
  quote,
) {
  if (!quote) {
    return '';
  }

  return `
    <div class="quote-card">
      ${quoteSavingsHtml(quote)}
      <div class="quote-row total">
        <span>Total</span>
        <strong>${money(quote.totalCents)}</strong>
      </div>
    </div>
  `;
}

function quoteHtml(
  quote,
) {
  if (!quote) {
    return '';
  }

  return `
    <div class="quote-card">
      ${quoteSavingsHtml(quote)}
      <div class="quote-row total">
        <span>Total</span>
        <strong>${money(quote.totalCents)}</strong>
      </div>

      ${
        quote.payment?.method
        === 'pix'
          ? `
            ${quote.payment.depositPercent === 50 ? `
              <div class="quote-row">
                <span>Entrada excepcional autorizada pela Libri (50%)</span>
                <strong>${money(quote.payment.depositCents)}</strong>
              </div>
              <div class="quote-row">
                <span>Saldo restante após a entrada</span>
                <strong>${money(quote.payment.balanceCents)}</strong>
              </div>
            ` : `
              <div class="quote-row">
                <span>Pagamento integral antecipado no Pix</span>
                <strong>${money(quote.payment.depositCents)}</strong>
              </div>
            `}
          `
          : `
            <div class="quote-row">
              <span>Pagamento</span>
              <strong>100% no cartão</strong>
            </div>
          `
      }
    </div>
  `;
}

async function openExamples(
  product,
) {
  try {
    const data =
      await api(
        `/api/v2/gallery?productCode=${
          encodeURIComponent(
            product.code,
          )
        }`,
      );

    const items =
      data.items
      || data.gallery
      || [];

    if (!items.length) {
      modal(
        'Exemplos',
        `
          <div class="empty-state">
            Ainda não há exemplos publicados para este formato.
          </div>
        `,
      );

      return;
    }

    if (
      items.length === 1
      && items[0].externalUrl
    ) {
      window.open(
        items[0].externalUrl,
        '_blank',
        'noopener,noreferrer',
      );

      return;
    }

    modal(
      `Exemplos • ${product.name}`,
      `
        <div class="gallery-grid">
          ${items.map(
            (item) => {
              const interactiveLink =
                item.externalUrl
                || '';

              const visual =
                item.mediaType
                === 'video'
                && item.mediaPath
                  ? `
                    <video
                      controls
                      playsinline
                      preload="metadata"
                      src="${esc(item.mediaPath)}"
                    ></video>
                  `
                  : (
                    item.previewPath
                    || item.mediaPath
                  )
                    ? `
                      <img
                        loading="lazy"
                        alt="${esc(item.themeLabel || product.name)}"
                        src="${esc(item.previewPath || item.mediaPath)}"
                      >
                    `
                    : `
                      <div class="gallery-interactive-placeholder">
                        <span>Experiência interativa</span>
                        <strong>Abra o convite para testar como ele funciona.</strong>
                      </div>
                    `;

              return `
                <article class="gallery-item">
                  ${visual}

                  <div class="gallery-copy">
                    <strong>${esc(item.themeLabel || 'Inspiração Libri')}</strong>

                    ${
                      item.eventType
                        ? `<small>${esc(item.eventType)}</small>`
                        : ''
                    }

                    ${
                      item.caption
                        ? `<p>${esc(item.caption)}</p>`
                        : ''
                    }

                    ${
                      interactiveLink
                        ? `
                          <a
                            class="btn btn-secondary gallery-open-demo"
                            href="${esc(interactiveLink)}"
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            Abrir convite interativo
                          </a>
                        `
                        : ''
                    }
                  </div>
                </article>
              `;
            },
          ).join('')}
        </div>
      `,
      {
        wide:
          true,
      },
    );
  } catch {
    modal(
      'Exemplos',
      `
        <div class="empty-state">
          Ainda não há exemplos publicados para este formato.
        </div>
      `,
    );
  }
}

function renderEventGate(
  state,
  render,
) {
  app.innerHTML = `
    <section class="hero-card">
      <span class="eyebrow">Comece por aqui ✦</span>

      <h1>Qual é o seu evento?</h1>

      <p>
        Essa escolha só ajuda a mostrar o caminho certo.
        O convite continua sendo criado do zero para você.
      </p>

      <div class="grid two section-block">
        ${EVENT_TYPES.map(
          (item) => `
            <label class="choice-card ${
              state.event.type
              === item.value
                ? 'selected'
                : ''
            }">
              <input
                type="radio"
                name="eventType"
                value="${item.value}"
                ${
                  state.event.type
                  === item.value
                    ? 'checked'
                    : ''
                }
              >

              <span class="choice-main">
                <strong>${esc(item.label)}</strong>
              </span>
            </label>
          `,
        ).join('')}
      </div>

      ${state.event.type === 'birthday' ? `<div class="grid two section-block">${['Aniversário infantil','Aniversário adulto'].map(value => `<label class="choice-card ${state.event.subtype === value ? 'selected' : ''}"><input type="radio" name="birthdaySubtype" value="${value}" ${state.event.subtype === value ? 'checked' : ''}><span class="choice-main"><strong>${value}</strong></span></label>`).join('')}</div>` : ''}
      ${actionRow({
        back:
          false,
        nextLabel:
          'Ver convites',
      })}
    </section>
  `;

  app
    .querySelectorAll(
      '[name="eventType"]',
    )
    .forEach(
      (input) =>
        input.addEventListener(
          'change',
          async () => {
            if (state.event.type !== input.value) state.event.subtype = '';
            state.event.type =
              input.value;

            persist(state);
            renderEventGate(
              state,
              render,
            );
          },
        ),
    );

  app.querySelectorAll('[name="birthdaySubtype"]').forEach(input => input.addEventListener('change', () => {
    state.event.subtype = input.value; persist(state); renderEventGate(state, render);
  }));

  document
    .getElementById(
      'nextBtn',
    )
    .addEventListener(
      'click',
      () => {
        if (
          !state.event.type
        ) {
          showToast(
            'Escolha o tipo de evento.',
          );

          return;
        }

        if (state.event.type === 'birthday' && !['Aniversário infantil','Aniversário adulto'].includes(state.event.subtype)) {
          showToast('Escolha aniversário infantil ou adulto.'); return;
        }
        state.step = 1;
        persist(state);
        render();
      },
    );
}

function renderProducts(
  state,
  render,
) {
  const products =
    (state.catalog.products || []).filter(p=>publicProductAllowed(p.code,state.event.type,state.event.subtype)).map(p=>p.code===REMINDER_PRODUCT?{...p,name:'Lembrete Animado'}:p);

  const current =
    productFor(state);

  app.innerHTML = `
    <section class="page-card">
      ${progress(state)}

      <div class="page-head">
        <span class="eyebrow">Formato</span>
        <h1 class="page-title">
          Escolha a experiência
        </h1>
        <p class="page-subtitle">
          Todos os convites são personalizados.
          Os exemplos servem só como inspiração.
        </p>
      </div>

      <div class="product-grid">
        ${products.map(
          (product) => {
            const starting =
              product.variants?.length
                ? Math.min(
                  ...product.variants.map(
                    (variant) =>
                      Number(
                        variant.priceCents
                        || 0,
                      ),
                  ),
                )
                : 0;

            return `
              <article
                class="product-card ${
                  current?.code
                  === product.code
                    ? 'selected'
                    : ''
                }"
                data-product="${esc(product.code)}"
              >
                <span class="tag">
                  ${esc(product.pricingMode === 'scene_count'
                    ? 'Narrativa'
                    : 'Experiência')}
                </span>

                <h3>${esc(product.name)}</h3>

                <p>${esc(product.shortDescription || '')}</p>

                <span class="price">
                  ${
                    starting
                      ? `a partir de ${money(starting)}`
                      : ''
                  }
                </span>

                <button
                  class="btn btn-link examples-btn"
                  type="button"
                  data-examples="${esc(product.code)}"
                >
                  Ver exemplos
                </button>
              </article>
            `;
          },
        ).join('')}
      </div>

      ${actionRow({
        back:
          !state.deepProductSlug,
        nextLabel:
          'Continuar',
      })}
    </section>
  `;

  app
    .querySelectorAll(
      '[data-product]',
    )
    .forEach(
      (card) => {
        card.addEventListener(
          'click',
          (event) => {
            if (
              event.target.closest(
                '.examples-btn',
              )
            ) {
              return;
            }

            const product =
              products.find(
                (item) =>
                  item.code
                  === card.dataset.product,
              );

            if (!product) {
              return;
            }

            const removedConfirmation = selectProduct(
              state,
              product,
            );
            if (removedConfirmation) {
              showToast('A Confirmação Libri é exclusiva de convites interativos e foi retirada da seleção.');
            }

            persist(state);
            renderProducts(
              state,
              render,
            );
          },
        );
      },
    );

  app
    .querySelectorAll(
      '[data-examples]',
    )
    .forEach(
      (button) => {
        button.addEventListener(
          'click',
          (event) => {
            event.stopPropagation();

            const product =
              products.find(
                (item) =>
                  item.code
                  === button.dataset.examples,
              );

            if (product) {
              openExamples(
                product,
              );
            }
          },
        );
      },
    );

  bindBack(
    state,
    render,
  );

  document
    .getElementById(
      'nextBtn',
    )
    .addEventListener(
      'click',
      async () => {
        if (
          !productFor(state)
        ) {
          showToast(
            'Escolha o formato do convite.',
          );

          return;
        }

        await refreshConfigurationQuote(
          state,
        );

        state.step =
          needsConfigurationChoice(
            productFor(
              state,
            ),
          )
            ? 2
            : 3;

        persist(state);
        render();
      },
    );
}

function renderConfiguration(
  state,
  render,
) {
  const product =
    productFor(state);

  const currentVariant =
    variantFor(state);

  app.innerHTML = `
    <section class="page-card">
      ${progress(state)}

      <div class="page-head">
        <span class="eyebrow">Configuração</span>
        <h1 class="page-title">
          ${esc(product.name)}
        </h1>
        <p class="page-subtitle">
          Primeiro, escolha a versão do seu convite.
          Os adicionais vêm depois da janela de entrega.
        </p>
      </div>

      ${
        needsConfigurationChoice(
          product,
        )
          ? `
            <div class="section-block">
              <h2 class="section-title">
                ${
                  product.pricingMode
                  === 'scene_count'
                    ? 'Quantidade de cenas'
                    : 'Configuração'
                }
              </h2>

              ${product.pricingMode === 'scene_count' ? `
                <p class="muted" style="margin-top:-4px">
                  Cada cena é um momento diferente da história. A abertura está incluída e fica fora da contagem de cenas.
                  O tempo mostrado é aproximado e pode variar conforme falas, transições e ritmo da animação.
                </p>
              ` : ''}

              <div>
                ${sceneVariantsHtml(
                  product,
                  currentVariant,
                )}
              </div>
            </div>
          `
          : ''
      }

      ${actionRow()}
    </section>
  `;

  app
    .querySelectorAll(
      '[name="variant"]',
    )
    .forEach(
      (input) => {
        input.addEventListener(
          'change',
          async () => {
            state.selection.variantCode =
              input.value;

            state.selection.comboCode =
              '';

            await refreshConfigurationQuote(
              state,
            );

            persist(state);
            renderConfiguration(
              state,
              render,
            );
          },
        );
      },
    );

  bindBack(
    state,
    render,
  );

  document
    .getElementById(
      'nextBtn',
    )
    .addEventListener(
      'click',
      async () => {
        loading(
          'Calculando seu pedido...',
        );

        try {
          await updateQuote(state);
          state.step = 3;
          persist(state);
          render();
        } catch (error) {
          showToast(
            error.message,
          );

          renderConfiguration(
            state,
            render,
          );
        }
      },
    );
}

function renderDetails(
  state,
  render,
) {
  const eventKnown =
    Boolean(
      state.event.type,
    );

  app.innerHTML = `
    <section class="page-card">
      ${progress(state)}

      <div class="page-head">
        <span class="eyebrow">Data da festa</span>
        <h1 class="page-title">
          Quando vai acontecer?
        </h1>
        <p class="page-subtitle">
          Com a data, eu consigo mostrar apenas as janelas de entrega que realmente cabem na agenda.
        </p>
      </div>

      <div class="form-grid">
        ${
          !eventKnown
            ? `
              <div class="field">
                <label for="eventType">Tipo de evento</label>
                <select id="eventType" class="select">
                  <option value="">Selecione</option>
                  ${EVENT_TYPES.map(
                    (item) => `
                      <option
                        value="${item.value}"
                        ${
                          state.event.type
                          === item.value
                            ? 'selected'
                            : ''
                        }
                      >
                        ${esc(item.label)}
                      </option>
                    `,
                  ).join('')}
                </select>
              </div>
            `
            : ''
        }

        <div class="field">
          <label for="honoreeName">
            Nome da criança, casal ou evento
          </label>
          <input
            id="honoreeName"
            class="input"
            value="${esc(state.event.honoreeName)}"
          >
        </div>

        <div class="field">
          <label for="eventDate">Data da festa</label>
          <input
            id="eventDate"
            class="input"
            type="date"
            value="${esc(state.event.date)}"
          >
        </div>

        <div class="field full">
          <label for="eventSubtype">
            Algum subtipo ou observação do evento?
            <span class="muted">(opcional)</span>
          </label>
          <input
            id="eventSubtype"
            class="input"
            placeholder="Ex.: chá revelação, bodas..."
            ${state.event.type === 'birthday' && ['Aniversário infantil','Aniversário adulto'].includes(state.event.subtype) ? 'readonly' : ''}
            value="${esc(state.event.subtype)}"
          >
        </div>
      </div>

      ${actionRow({
        nextLabel:
          'Ver datas de entrega',
      })}
    </section>
  `;

  const capture = () => {
    if (
      !eventKnown
    ) {
      state.event.type =
        document
          .getElementById(
            'eventType',
          )
          .value;
    }

    state.event.honoreeName =
      document
        .getElementById(
          'honoreeName',
        )
        .value
        .trim();

    state.event.date =
      document
        .getElementById(
          'eventDate',
        )
        .value;

    state.event.subtype =
      document
        .getElementById(
          'eventSubtype',
        )
        .value
        .trim();

    persist(state);
  };

  app
    .querySelectorAll(
      'input,select',
    )
    .forEach((element) => {
      const update = () => {
        element.classList.remove('input-error');
        element.removeAttribute('aria-invalid');
        capture();
      };
      element.addEventListener('input', update);
      element.addEventListener('change', update);
    });

  bindBack(
    state,
    render,
    {
      targetStep:
        needsConfigurationChoice(
          productFor(
            state,
          ),
        )
          ? 2
          : 1,
    },
  );

  document
    .getElementById(
      'nextBtn',
    )
    .addEventListener(
      'click',
      async () => {
        capture();
        const requiredFields = [
          { value: state.event.type, label: 'Tipo de evento', id: 'eventType' },
          { value: state.event.honoreeName, label: 'Nome da criança, casal ou evento', id: 'honoreeName' },
          { value: state.event.date, label: 'Data da festa', id: 'eventDate' },
        ];
        const missing = requiredFields.filter(field => !String(field.value || '').trim());
        if (missing.length) {
          for (const field of missing) {
            const element = document.getElementById(field.id);
            element?.classList.add('input-error');
            element?.setAttribute('aria-invalid', 'true');
          }
          const first = document.getElementById(missing[0].id);
          first?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          first?.focus();
          showToast(`Preencha: ${missing.map(field => field.label).join(', ')}.`);
          return;
        }

        loading(
          'Procurando a melhor janela...',
          'A agenda está sendo calculada.',
        );

        try {
          const data =
            await api(
              '/api/v2/delivery-options',
              {
                method:
                  'POST',
                body:
                  JSON.stringify({
                    selection:
                      state.selection,

                    eventType:
                      state.event.type
                      || null,
                    eventSubtype: state.event.subtype || '',

                    eventDate:
                      state.event.date,

                    limit:
                      6,
                  }),
              },
            );

          state.delivery =
            data.delivery;

          state.deliveryWindow =
            data.delivery.options
              ?.find(
                (option) =>
                  option.recommended,
              )
            || data.delivery.options
              ?.[0]
            || null;

          state.step = 4;
          persist(state);
          render();
        } catch (error) {
          showToast(
            error.message,
          );

          renderDetails(
            state,
            render,
          );
        }
      },
    );
}

function renderDelivery(
  state,
  render,
) {
  const options =
    (state.delivery?.options || [])
      .slice()
      .sort(
        (a, b) =>
          a.start.localeCompare(b.start)
          || a.end.localeCompare(b.end),
      );

  const urgencyPercent = Math.max(1, Math.min(100,
    Number(state.catalog?.rules?.urgencyPercent || 30)));
  const urgencyBaseCents = Number(state.quote?.subtotalCents ?? state.quote?.totalCents ?? 0);
  const urgencyAmountCents = Math.round(urgencyBaseCents * urgencyPercent / 100);
  const urgencyTotalCents = urgencyBaseCents + urgencyAmountCents;

  app.innerHTML = `
    <section class="page-card">
      ${progress(state)}

      <div class="page-head">
        <span class="eyebrow">Entrega</span>
        <h1 class="page-title">
          Escolha uma janela
        </h1>
        <p class="page-subtitle">
          Escolha uma faixa de 3 dias para o prazo de entrega.
          A produção pode ser concluída em menos dias dentro dessa faixa.
          A recomendação é apenas uma sugestão: você pode escolher
          qualquer faixa disponível, inclusive anterior à recomendada.
        </p>
      </div>

      ${
        options.length
          ? `
            <div class="delivery-grid">
              ${options.map(
                (option) => {
                  const selected =
                    state.deliveryWindow?.start
                    === option.start
                    && state.deliveryWindow?.end
                    === option.end;

                  return `
                    <label class="delivery-card ${
                      selected
                        ? 'selected'
                        : ''
                    }">
                      <input
                        type="radio"
                        name="delivery"
                        value="${esc(option.start)}|${esc(option.end)}"
                        ${
                          selected
                            ? 'checked'
                            : ''
                        }
                      >

                      <span class="delivery-copy">
                        <strong>
                          ${dateBr(option.start)}
                          a
                          ${dateBr(option.end)}
                        </strong>

                        <small>
                          ${
                            option.recommended
                              ? '⭐ Recomendado para sua data'
                              : 'Disponível'
                          }
                        </small>
                      </span>
                    </label>
                  `;
                },
              ).join('')}
            </div>
          `
          : `
            <div class="notice info">
              <strong>Esta data precisa de análise de encaixe.</strong>
              <div style="margin-top:6px">Se for aprovado, será aplicado um adicional de <strong>${urgencyPercent}%</strong> após os descontos. Nenhuma cobrança é feita agora.</div>
            </div>
            <div class="quote-card urgency-preview">
              <div class="quote-row"><span>Adicional de urgência</span><strong>+ ${money(urgencyAmountCents)}</strong></div>
              <div class="quote-row total"><span>Total se aprovado</span><strong>${money(urgencyTotalCents)}</strong></div>
            </div>
          `
      }

      ${actionRow({
        nextLabel:
          options.length
            ? 'Continuar'
            : 'Solicitar análise de encaixe',
      })}
    </section>
  `;

  app
    .querySelectorAll(
      '[name="delivery"]',
    )
    .forEach(
      (input) => {
        input.addEventListener(
          'change',
          () => {
            const [
              start,
              end,
            ] =
              input.value.split('|');

            state.deliveryWindow = {
              start,
              end,
            };

            persist(state);
            renderDelivery(
              state,
              render,
            );
          },
        );
      },
    );

  bindBack(
    state,
    render,
  );

  document
    .getElementById(
      'nextBtn',
    )
    .addEventListener(
      'click',
      async () => {
        if (!options.length) {
          state.step =
            5;

          persist(state);
          render();
          return;
        }

        if (
          !state.deliveryWindow
        ) {
          showToast(
            'Escolha uma janela de entrega.',
          );

          return;
        }

        state.step = 5;
        persist(state);
        render();
      },
    );
}

function renderAddons(
  state,
  render,
) {
  removeVideoConfirmation(state);
  const normalizedSelection =
    new Set(
      state.selection.addonCodes
      || [],
    );

  const hasMomentsBase =
    [
      ...normalizedSelection,
    ]
      .some(
        (code) =>
          addonByCode(
            state,
            code,
          )
            ?.group
          === 'moments',
      );

  if (!hasMomentsBase) {
    normalizedSelection.delete(
      'moments_extra_100',
    );
  } else {
    normalizedSelection.delete(
      'custom_filter',
    );
  }

  state.selection.addonCodes =
    [
      ...normalizedSelection,
    ];

  const selectedAddons =
    new Set(
      state.selection.addonCodes
      || [],
    );

  const groups =
    addonGroups(
      state,
    );

  const activeGroup =
    state.activeAddonGroup
    || '';

  app.innerHTML = `
    <section class="page-card">
      ${progress(state)}

      <div class="page-head">
        <span class="eyebrow">Adicionais</span>
        <h1 class="page-title">
          Quer adicionar algo?
        </h1>
        <p class="page-subtitle">
          Se houver mais de uma opção, abra para escolher. Adicionais simples podem ser marcados direto.
        </p>
      </div>

      ${
        groups.length
          ? `
            <div class="addon-families">
              ${groups.map(
                ([groupName, addons]) => {
                  const open =
                    activeGroup
                    === groupName;

                  const familySelected =
                    addons.some(
                      (addon) =>
                        selectedAddons.has(
                          addon.code,
                        ),
                    );

                  if (
                    addons.length
                    === 1
                  ) {
                    const addon =
                      addons[0];

                    return `
                      <label class="choice-card addon-single ${
                        selectedAddons.has(addon.code)
                          ? 'selected'
                          : ''
                      }">
                        <input
                          type="checkbox"
                          name="addon"
                          value="${esc(addon.code)}"
                          ${
                            selectedAddons.has(addon.code)
                              ? 'checked'
                              : ''
                          }
                        >

                        <span class="choice-main">
                          <strong>${esc(addon.name)}</strong>
                          <small>+ ${money(addon.priceCents)}</small>
                          ${addonExplanationHtml(addon)}
                        </span>
                      </label>
                    `;
                  }

                  return `
                    <div class="addon-family ${
                      open
                        ? 'open'
                        : ''
                    } ${
                      familySelected
                        ? 'selected'
                        : ''
                    }">
                      <button
                        class="addon-family-toggle"
                        type="button"
                        data-addon-family="${esc(groupName)}"
                      >
                        <span class="addon-family-copy">
                          <strong>${esc(addonGroupLabel(groupName))}</strong>
                          <small>${esc(addonFamilySummary(state, addons))}</small>
                        </span>

                        <span class="addon-family-action">
                          ${open ? 'Fechar' : 'Ver opções'}
                        </span>
                      </button>

                      ${
                        open
                          ? `
                            <div class="addon-family-options grid two">
                              ${addons.map(
                                (addon) => `
                                  <label class="choice-card ${
                                    selectedAddons.has(addon.code)
                                      ? 'selected'
                                      : ''
                                  }">
                                    <input
                                      type="checkbox"
                                      name="addon"
                                      value="${esc(addon.code)}"
                                      ${
                                        selectedAddons.has(addon.code)
                                          ? 'checked'
                                          : ''
                                      }
                                    >

                                    <span class="choice-main">
                                      <strong>${esc(addon.name)}</strong>
                                      <small>+ ${money(addon.priceCents)}</small>
                                      ${addonExplanationHtml(addon)}
                                    </span>
                                  </label>
                                `,
                              ).join('')}
                            </div>
                          `
                          : ''
                      }
                    </div>
                  `;
                },
              ).join('')}
            </div>
          `
          : `
            <div class="muted">
              Nenhum adicional disponível no momento.
            </div>
          `
      }

      ${totalOnlyHtml(state.quote)}

      ${actionRow()}
    </section>
  `;

  app
    .querySelectorAll(
      '[data-addon-family]',
    )
    .forEach(
      (button) => {
        button.addEventListener(
          'click',
          () => {
            state.activeAddonGroup =
              state.activeAddonGroup
              === button.dataset.addonFamily
                ? ''
                : button.dataset.addonFamily;

            persist(state);
            renderAddons(
              state,
              render,
            );
          },
        );
      },
    );

  app
    .querySelectorAll(
      '[name="addon"]',
    )
    .forEach(
      (input) => {
        input.addEventListener(
          'change',
          async () => {
            const set =
              new Set(
                state.selection.addonCodes,
              );

            const changedAddon =
              addonByCode(
                state,
                input.value,
              );

            if (
              input.checked
            ) {
              if (
                changedAddon?.group
              ) {
                for (
                  const code
                  of [
                    ...set,
                  ]
                ) {
                  const current =
                    addonByCode(
                      state,
                      code,
                    );

                  if (
                    current?.group
                    === changedAddon.group
                  ) {
                    set.delete(
                      code,
                    );
                  }
                }
              }

              if (
                changedAddon?.group
                === 'moments'
              ) {
                set.delete(
                  'custom_filter',
                );
              }

              set.add(
                input.value,
              );
            } else {
              set.delete(
                input.value,
              );
            }

            const hasMoments =
              [
                ...set,
              ]
                .some(
                  (code) =>
                    addonByCode(
                      state,
                      code,
                    )
                      ?.group
                    === 'moments',
                );

            if (!hasMoments) {
              set.delete(
                'moments_extra_100',
              );
            }

            state.selection.addonCodes =
              [
                ...set,
              ];

            const combo =
              comboByCode(
                state,
                state.selection.comboCode,
              );

            if (
              combo
              && !comboMatchesSelection(
                state,
                combo,
              )
            ) {
              state.selection.comboCode =
                '';
            }

            await refreshConfigurationQuote(
              state,
            );

            persist(state);
            renderAddons(
              state,
              render,
            );
          },
        );
      },
    );

  bindBack(
    state,
    render,
  );

  document
    .getElementById(
      'nextBtn',
    )
    .addEventListener(
      'click',
      async () => {
        loading(
          'Conferindo a agenda...',
        );

        try {
          await updateQuote(state);

          if (
            (state.delivery?.options || [])
              .length
          ) {
            const sameWindow =
              await refreshDeliveryForSelection(
                state,
              );

            if (!sameWindow) {
              persist(state);

              showDeliveryChangeNotice(
                state,
                render,
                'Os adicionais escolhidos aumentaram a carga de produção do pedido.',
              );

              return;
            }
          }

          state.step = 6;
          persist(state);
          render();
        } catch (error) {
          showToast(
            error.message,
          );

          renderAddons(
            state,
            render,
          );
        }
      },
    );
}

function renderRecommendation(
  state,
  render,
) {
  const offer =
    finalRecommendation(
      state,
    );

  if (!offer) {
    continueAfterRecommendation(
      state,
      render,
    )
      .catch(
        error =>
          showToast(
            error.message,
          ),
      );

    return;
  }

  const promoAddon =
    offer.kind
    === 'addon'
      ? (
        offer.choices
        || []
      )
        .slice()
        .sort(
          (a, b) =>
            Number(
              a.priceCents
              || 0,
            )
            - Number(
              b.priceCents
              || 0,
            ),
        )
        [0]
      : null;

  const comboSavingsCents =
    comboSavingsForOffer(
      state,
      offer,
      promoAddon,
    );

  const reason =
    recommendationReason(
      state,
      offer,
    );

  app.innerHTML = `
    <section class="page-card promo-stage">
      ${progress(state)}

      <div class="page-head">
        <span class="eyebrow">Pedido configurado</span>
        <h1 class="page-title">
          Está quase pronto
        </h1>
        <p class="page-subtitle">
          Antes de seguir para seus dados, há só uma oferta opcional para este pedido.
        </p>
      </div>

      ${totalOnlyHtml(state.quote)}
    </section>

    <!-- Fora de .page-card: backdrop-filter cria containing block para fixed. -->
    <div class="promo-backdrop" id="promoBackdrop">
        <div class="promo-sheet" role="dialog" aria-modal="true"
          aria-label="Oferta opcional" tabindex="-1">
          <div class="promo-content">
            <span class="promo-kicker">Um extra para sua festa</span>

        <strong class="promo-title">
          ${esc(recommendationTitle(offer))}
        </strong>

        ${
          offer.kind
          === 'product_upgrade'
            ? `
              <p class="promo-copy">
                Seu <strong>vídeo continua igual</strong>, com as mesmas cenas.
                Por mais <strong>${money(offer.priceDeltaCents)}</strong>,
                você recebe também uma <strong>página interativa</strong> para os convidados acessarem pelo link.
              </p>
            `
            : offer.kind
              === 'combo'
                ? `
                  <p class="promo-copy">
                    Suas escolhas já liberaram
                    <strong>${esc(offer.combo.name)}</strong>.
                    Aplique agora e economize
                    <strong>${money(offer.combo.discountCents || 0)}</strong>.
                  </p>
                `
                : promoAddon
                  ? `
                <p class="promo-copy">
                  Leve
                  <strong>${esc(promoAddon.name)}</strong>
                  por mais
                  <strong>${money(promoAddon.priceCents)}</strong>
                  neste pedido.
                  ${
                    offer.combo
                      ? ` Ao adicionar, você completa o combo <strong>${esc(offer.combo.name)}</strong>.`
                      : ''
                  }
                </p>
              `
              : ''
        }

            <details class="promo-details">
              <summary>Veja o que está incluído</summary>
              <div class="promo-why">
                <strong>Por que estou te sugerindo isso?</strong>
          <p>${esc(reason)}</p>
        </div>

        ${
          offer.combo
          && comboSavingsCents > 0
            ? `
              <div class="promo-saving">
                Com esta escolha, seu pedido entra no
                <strong>${esc(offer.combo.name)}</strong>
                e você economiza
                <strong>${money(comboSavingsCents)}</strong>.
              </div>
            `
            : ''
        }

        ${
          promoAddon
            ? addonExplanationHtml(
              promoAddon,
            )
            : offer.kind
              === 'product_upgrade'
                ? `
                  <div class="addon-explanation">
                    <strong>Na prática, o que seus convidados podem fazer?</strong>
                    <ul>
                      <li><strong>Assistir ao vídeo</strong> personalizado da festa.</li>
                      <li><strong>Confirmar presença pelo WhatsApp</strong> em um botão.</li>
                      <li><strong>Abrir a localização</strong> diretamente no mapa.</li>
                      <li><strong>Ver sugestões de presentes ou Pix</strong>, se você optar por incluir.</li>
                    </ul>
                    <p>Você compartilha <strong>um único link</strong>, com vídeo e botões interativos.
                      A confirmação avançada com lista de convidados é um adicional separado.</p>
                  </div>
                `
                : ''
        }

            </details>
          </div>

          <div class="promo-actions">
          <button
            id="skipFinalOffer"
            class="btn btn-ghost"
            type="button"
          >
            ${offer.kind === 'product_upgrade' ? 'Não, quero apenas o vídeo' : 'Agora não'}
          </button>

          <button
            id="acceptFinalOffer"
            class="btn btn-primary"
            type="button"
          >
            ${
              offer.kind
              === 'product_upgrade'
                ? `Quero vídeo + interativo por + ${money(offer.priceDeltaCents)}`
                : offer.kind
                  === 'combo'
                    ? `Aplicar e economizar ${money(offer.combo.discountCents || 0)}`
                    : promoAddon
                      ? `Adicionar por ${money(promoAddon.priceCents)}`
                      : 'Adicionar'
            }
          </button>
          </div>
        </div>
      </div>
  `;

  // O foco fica no pop-up, não em controles da etapa ao fundo.
  document.querySelector('.promo-sheet')?.focus({ preventScroll: true });
  document.querySelector('.promo-sheet')?.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      document.getElementById('skipFinalOffer')?.click();
    }
  });

  bindBack(
    state,
    render,
  );

  document
    .getElementById(
      'skipFinalOffer',
    )
    .addEventListener(
      'click',
      async (event) => {
        const button = event.currentTarget;
        if (button.disabled) return;
        button.disabled = true;
        button.textContent = 'Abrindo seus dados...';

        try {
          await continueAfterRecommendation(state, render);
        } catch (error) {
          // Avoid sending the customer back to the same popup forever.
          // Their choice to decline is saved in the in-memory step.
          console.error('Falha ao avançar após oferta opcional:', error?.name);
          showToast('Não foi possível abrir seus dados. Tente novamente.');
          button.disabled = false;
          button.textContent = offer.kind === 'product_upgrade'
            ? 'Não, quero apenas o vídeo' : 'Agora não';
        }
      },
    );

  document
    .getElementById(
      'acceptFinalOffer',
    )
    .addEventListener(
      'click',
      async () => {
        const button =
          document
            .getElementById(
              'acceptFinalOffer',
            );

        button.disabled =
          true;

        try {
          if (
            offer.kind
            === 'product_upgrade'
          ) {
            state.selection.productCode =
              offer.product.code;

            state.selection.productSlug =
              offer.product.slug;

            state.selection.variantCode =
              offer.variant.code;

            if (
              state.deepProductSlug
            ) {
              state.deepProductSlug =
                offer.product.slug;

              const nextUrl =
                new URL(
                  window.location.href,
                );

              nextUrl.pathname =
                `/pedido/${offer.product.slug}`;

              window.history
                .replaceState(
                  {},
                  '',
                  nextUrl,
                );
            }

            state.selection.comboCode =
              '';

            await updateQuote(
              state,
            );

            const sameWindow =
              await refreshDeliveryForSelection(
                state,
              );

            if (
              (state.delivery?.options || [])
                .length
              && !sameWindow
            ) {
              persist(state);

              showDeliveryChangeNotice(
                state,
                render,
                'O upgrade para Interativo aumentou a carga de produção do pedido.',
              );

              return;
            }

            await continueAfterRecommendation(
              state,
              render,
            );

            return;
          }

          if (
            offer.kind
            === 'combo'
          ) {
            state.selection.comboCode =
              offer.combo.code;

            await updateQuote(
              state,
            );

            await continueAfterRecommendation(
              state,
              render,
            );

            return;
          }

          const selected =
            promoAddon
              ?.code;

          if (!selected) {
            await continueAfterRecommendation(
              state,
              render,
            );
            return;
          }

          const addon =
            addonByCode(
              state,
              selected,
            );

          const set =
            new Set(
              state.selection.addonCodes,
            );

          if (
            addon?.group
          ) {
            for (
              const code
              of [
                ...set,
              ]
            ) {
              if (
                addonByCode(
                  state,
                  code,
                )
                  ?.group
                === addon.group
              ) {
                set.delete(
                  code,
                );
              }
            }
          }

          if (
            addon?.group
            === 'moments'
          ) {
            set.delete(
              'custom_filter',
            );
          }

          set.add(
            selected,
          );

          state.selection.addonCodes =
            [
              ...set,
            ];

          if (
            offer.combo
          ) {
            state.selection.comboCode =
              offer.combo.code;
          }

          await updateQuote(
            state,
          );

          const sameWindow =
            await refreshDeliveryForSelection(
              state,
            );

          if (
            (state.delivery?.options || [])
              .length
            && !sameWindow
          ) {
            persist(state);

            showDeliveryChangeNotice(
              state,
              render,
              offer.kind === 'product_upgrade'
                ? 'O upgrade para Interativo aumentou a carga de produção do pedido.'
                : 'Essa oferta aumentou a carga de produção do pedido.',
            );

            return;
          }

          await continueAfterRecommendation(
            state,
            render,
          );
        } catch (error) {
          button.disabled =
            false;

          showToast(
            error.message,
          );
        }
      },
    );
}

function renderCustomer(
  state,
  render,
) {
  app.innerHTML = `
    <section class="page-card">
      ${progress(state)}

      <div class="page-head">
        <span class="eyebrow">Seus dados</span>
        <h1 class="page-title">
          Agora, só o essencial
        </h1>
        <p class="page-subtitle">
          As informações do convite serão preenchidas depois da confirmação do pagamento.
        </p>
      </div>

      <div class="form-grid">
        <div class="field">
          <label for="customerName">Seu nome</label>
          <input
            id="customerName"
            class="input"
            autocomplete="name"
            value="${esc(state.customer.name)}"
          >
        </div>

        <div class="field">
          <label for="whatsapp">WhatsApp</label>
          <input
            id="whatsapp"
            class="input"
            inputmode="tel"
            autocomplete="tel"
            value="${esc(state.customer.whatsapp)}"
          >
        </div>

        <div class="field">
          <label for="email">E-mail <span class="muted">(opcional)</span></label>
          <input
            id="email"
            class="input"
            type="email"
            autocomplete="email"
            value="${esc(state.customer.email)}"
          >
        </div>
      </div>

      <div class="section-block">
        <button
          id="toggleCoupon"
          class="btn btn-link"
          type="button"
          aria-controls="couponBox"
          aria-expanded="${state.selection.couponCode ? 'true' : 'false'}"
        >
          ${state.quote?.coupon ? 'Alterar cupom' : 'Adicionar cupom'}
        </button>

        <div
          id="couponBox"
          class="field ${
            state.selection.couponCode
              ? ''
              : 'hidden'
          }"
          style="max-width:360px"
        >
          <label for="couponCode">Código do cupom</label>
          <input
            id="couponCode"
            class="input"
            value="${esc(state.selection.couponCode || '')}"
            autocomplete="off"
            autocapitalize="characters"
            aria-describedby="couponFeedback"
          >
          <div class="coupon-actions">
            <button type="button" class="btn btn-secondary btn-small" id="applyCoupon">
              Aplicar cupom
            </button>
            <button type="button" class="btn btn-ghost btn-small" id="removeCoupon">
              Remover cupom
            </button>
          </div>
          <small id="couponFeedback" class="coupon-feedback" aria-live="polite"></small>
        </div>
      </div>

      ${state.couponNotice ? `
        <p class="notice info" role="status" id="couponRecoveryNotice">${esc(state.couponNotice)}</p>
      ` : ''}

      ${totalOnlyHtml(state.quote)}

      ${actionRow({
        nextLabel:
          (state.delivery?.options || []).length
            || state.deliveryWindow
            ? 'Revisar pedido'
            : 'Conferir disponibilidade',
      })}
    </section>
  `;

  const capture = () => {
    state.customer.name =
      document
        .getElementById(
          'customerName',
        )
        .value
        .trim();

    state.customer.whatsapp =
      document
        .getElementById(
          'whatsapp',
        )
        .value
        .trim();

    state.customer.email =
      document
        .getElementById(
          'email',
        )
        .value
        .trim();

    persist(state);
  };

  app
    .querySelectorAll(
      'input',
    )
    .forEach((element) => {
      const update = () => {
        element.classList.remove('input-error');
        element.removeAttribute('aria-invalid');
        capture();
      };
      element.addEventListener('input', update);
      element.addEventListener('change', update);
    });

  document
    .getElementById(
      'toggleCoupon',
    )
    .addEventListener(
      'click',
      () => {
        document
          .getElementById(
            'couponBox',
          )
          .classList
          .remove(
            'hidden',
          );

        document
          .getElementById(
            'toggleCoupon',
          )
          .setAttribute('aria-expanded', 'true');

        document
          .getElementById(
            'couponCode',
          )
          .focus();
      },
    );

  const couponInput = document.getElementById('couponCode');
  const couponFeedback = document.getElementById('couponFeedback');

  const showCouponError = (message) => {
    if (couponFeedback) {
      couponFeedback.textContent = message;
      couponFeedback.classList.add('coupon-feedback-error');
    }
    couponInput?.classList.add('input-error');
    couponInput?.setAttribute('aria-invalid', 'true');
    couponInput?.focus();
  };

  const applyCoupon = async () => {
    capture();
    const code = String(couponInput?.value || '').trim().toUpperCase();
    if (!code) {
      showCouponError('Digite o código do cupom para aplicar.');
      return false;
    }
    const previousCode = state.selection.couponCode;
    const previousQuote = state.quote;
    const button = document.getElementById('applyCoupon');
    if (button) button.disabled = true;

    try {
      state.selection.couponCode = code;
      await updateQuote(state, { recoverInvalidCoupon: false });
      if (!state.quote?.coupon || state.quote.coupon.code.toUpperCase() !== code) {
        throw new Error('Não foi possível validar este cupom.');
      }
      state.couponNotice = '';
      persist(state);
      renderCustomer(state, render);
      showToast('Cupom aplicado! Confira a economia no resumo.');
      return true;
    } catch (error) {
      state.selection.couponCode = previousCode;
      state.quote = previousQuote;
      persist(state);
      showCouponError(error.message || 'Não foi possível aplicar o cupom.');
      return false;
    } finally {
      if (button) button.disabled = false;
    }
  };

  document.getElementById('applyCoupon')?.addEventListener('click', () => {
    void applyCoupon();
  });
  couponInput?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      void applyCoupon();
    }
  });
  couponInput?.addEventListener('input', () => {
    if (couponFeedback) {
      couponFeedback.textContent = '';
      couponFeedback.classList.remove('coupon-feedback-error');
    }
  });

  document.getElementById('removeCoupon')?.addEventListener('click', async () => {
    capture();
    // Clear the persisted state BEFORE any network call, never roll back.
    removeCouponFromCart(state, persist);
    renderCustomer(state, render);
    try {
      await updateQuote(state);
      persist(state);
      renderCustomer(state, render);
      showToast('Cupom removido. Total sem desconto atualizado.');
    } catch {
      state.quote = null;
      showToast('Cupom removido. Não foi possível atualizar o total agora.');
    }
  });

  document
    .getElementById(
      'backBtn',
    )
    ?.addEventListener(
      'click',
      () => {
        state.step = 5;
        persist(state);
        render();
      },
    );

  document
    .getElementById(
      'nextBtn',
    )
    .addEventListener(
      'click',
      async () => {
        capture();
        const enteredCoupon = String(couponInput?.value || '').trim().toUpperCase();
        if (enteredCoupon !== state.selection.couponCode) {
          if (enteredCoupon) {
            // An invalid pasted coupon must not prevent checkout.
            const applied = await applyCoupon();
            if (!applied) {
              const reason = couponFeedback?.textContent || 'Cupom não validado';
              removeCouponFromCart(state, persist,
                `${reason} A compra continua sem esse desconto.`);
              showToast('Cupom não aplicado. Continuando sem desconto.');
            }
          } else if (state.selection.couponCode) {
            removeCouponFromCart(state, persist);
          }
        }

        const requiredFields = [
          { value: state.customer.name, label: 'Seu nome', id: 'customerName' },
          { value: state.customer.whatsapp, label: 'WhatsApp', id: 'whatsapp' },
        ];
        const missing = requiredFields.filter(field => !String(field.value || '').trim());

        if (missing.length) {
          for (const field of missing) {
            const element = document.getElementById(field.id);
            element?.classList.add('input-error');
            element?.setAttribute('aria-invalid', 'true');
          }

          const first = document.getElementById(missing[0].id);
          first?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          first?.focus();

          showToast(
            `Preencha: ${missing.map(field => field.label).join(', ')}.`,
          );

          return;
        }

        loading(
          'Conferindo a disponibilidade...',
        );

        try {
          // A etapa e o prazo escolhido ficam salvos no aparelho, mas
          // a lista de janelas não. Nunca tratar uma lista vazia ou ausente
          // no navegador como prova de que só resta urgência.
          const hadSelectedWindow = Boolean(
            state.deliveryWindow?.start
            && state.deliveryWindow?.end,
          );

          await updateQuote(state);
          const sameWindow = await refreshDeliveryForSelection(state);
          const regularWindows = state.delivery?.options || [];

          if (regularWindows.length) {
            if (!sameWindow) {
              state.step = 4;
              persist(state);
              render();
              showToast(
                'Há janelas de entrega disponíveis. Confira o prazo para continuar.',
              );
              return;
            }

            state.step = 8;
            persist(state);
            render();
            return;
          }

          // Se uma faixa anteriormente escolhida ficou indisponível,
          // a cliente precisa ver e aceitar a nova condição antes de pedir encaixe.
          if (hadSelectedWindow) {
            state.step = 4;
            persist(state);
            render();
            showToast(
              'A disponibilidade mudou. Confira a entrega antes de continuar.',
            );
            return;
          }

          if (state.simulationMode) {
            state.simulationUrgency = true;
            state.step = 8;
            persist(state);
            render();
            return;
          }

          const result = await api(
            '/api/v2/urgency/request',
            {
              method: 'POST',
              body: JSON.stringify({
                clientRequestId: state.clientRequestId,
                customer: state.customer,
                event: state.event,
                selection: state.selection,
              }),
            },
          );

          localStorage.removeItem(
            storeKeyFor(state.simulationMode),
          );
          window.location.href = result.order.customerAreaPath;
        } catch (error) {
          // Uma janela também pode liberar entre a consulta e a solicitação.
          // O backend devolve a agenda correta; recuperamos o fluxo sem
          // apagar nome, WhatsApp, email ou configurações escolhidas.
          if (
            error.data?.details?.code === 'regular_delivery_available'
          ) {
            const serverDelivery = error.data?.details?.details?.delivery;
            if (serverDelivery?.options?.length) {
              state.delivery = serverDelivery;
              state.deliveryWindow =
                serverDelivery.options.find(option => option.recommended)
                || serverDelivery.options[0];
              state.step = 4;
              persist(state);
              render();
              showToast(
                'Uma janela de entrega ficou disponível. Confirme o prazo para continuar.',
              );
              return;
            }
          }

          showToast(error.message);
          renderCustomer(state, render);
        }
      },
    );
}

function renderReview(
  state,
  render,
) {
  const product =
    productFor(state);

  const variant =
    variantFor(state);

  const addons =
    state.catalog.addons
      ?.filter(
        (addon) =>
          state.selection.addonCodes
            .includes(
              addon.code,
            ),
      )
    || [];

  app.innerHTML = `
    <section class="page-card">
      ${progress(state)}

      <div class="page-head">
        <span class="eyebrow">Revisão</span>
        <h1 class="page-title">
          Confira seu pedido
        </h1>
        <p class="page-subtitle">
          Depois desta revisão você escolhe a forma de pagamento.
          Os dados do convite serão preenchidos depois da confirmação.
        </p>
      </div>

      <dl class="review-list">
        <div class="review-line">
          <dt>Cliente</dt>
          <dd>
            ${esc(state.customer.name)}
            •
            ${esc(state.customer.whatsapp)}
          </dd>
        </div>

        <div class="review-line">
          <dt>Evento</dt>
          <dd>
            ${esc(eventLabel(state.event.type))}
            •
            ${esc(state.event.honoreeName)}
            •
            ${esc(dateBr(state.event.date))}
          </dd>
        </div>

        <div class="review-line">
          <dt>Convite</dt>
          <dd>
            ${esc(product?.name || '')}
            ${
              variant?.label
                ? ` • ${esc(variant.label)}`
                : ''
            }
          </dd>
        </div>

        <div class="review-line">
          <dt>Adicionais</dt>
          <dd>
            ${
              addons.length
                ? addons.map(
                  (addon) =>
                    esc(addon.name),
                ).join(', ')
                : 'Nenhum'
            }
          </dd>
        </div>

        <div class="review-line">
          <dt>Entrega</dt>
          <dd>
            ${
              state.simulationUrgency
                ? 'Em uma compra real: análise de encaixe'
                : `${esc(dateBr(state.deliveryWindow?.start))} a ${esc(dateBr(state.deliveryWindow?.end))}`
            }
          </dd>
        </div>

        ${
          state.quote?.coupon
            ? `
              <div class="review-line">
                <dt>Cupom</dt>
                <dd>${esc(state.quote.coupon.code)} aplicado ✓</dd>
              </div>
            `
            : ''
        }
      </dl>

      <div class="section-block">
        ${state.couponNotice ? `<p class="notice info" role="status">${esc(state.couponNotice)}</p>` : ''}
        ${totalOnlyHtml(state.quote)}
      </div>

      ${actionRow({
        nextLabel:
          'Escolher pagamento',
      })}
    </section>
  `;

  bindBack(
    state,
    render,
  );

  document
    .getElementById(
      'nextBtn',
    )
    .addEventListener(
      'click',
      () => {
        state.step = 9;
        persist(state);
        render();
      },
    );
}

async function renderPayment(
  state,
  render,
) {
  try {
    await updateQuote(state);
  } catch (error) {
    state.quote = null;
    state.step = 7;
    persist(state);
    renderCustomer(state, render);
    showToast(error.message || 'Não foi possível conferir o total. Tente novamente.');
    return;
  }

  app.innerHTML = `
    <section class="page-card">
      ${progress(state)}

      ${state.couponNotice ? `<p class="notice info" role="status">${esc(state.couponNotice)}</p>` : ''}

      <div class="page-head">
        <span class="eyebrow">Pagamento</span>
        <h1 class="page-title">
          Como você prefere pagar?
        </h1>
        <p class="page-subtitle">
          ${
            state.simulationMode
              ? 'Escolha uma forma de pagamento apenas para conferir como o pedido ficaria. Nenhuma cobrança será aberta.'
              : 'Na próxima etapa você lê e aceita as condições antes de abrir o Mercado Pago.'
          }
        </p>
      </div>

      <div class="grid two">
        <label class="choice-card ${
          state.selection.paymentMethod
          === 'pix'
            ? 'selected'
            : ''
        }">
          <input
            type="radio"
            name="paymentMethod"
            value="pix"
            ${
              state.selection.paymentMethod
              === 'pix'
                ? 'checked'
                : ''
            }
          >

          <span class="choice-main">
            <strong>Pix</strong>
            <small>
              Pagamento integral antecipado para confirmar o pedido.
              Você paga 100% com segurança pelo Mercado Pago.
            </small>
          </span>
        </label>

        <label class="choice-card ${
          state.selection.paymentMethod
          === 'card'
            ? 'selected'
            : ''
        }">
          <input
            type="radio"
            name="paymentMethod"
            value="card"
            ${
              state.selection.paymentMethod
              === 'card'
                ? 'checked'
                : ''
            }
          >

          <span class="choice-main">
            <strong>Cartão</strong>
            <small>
              Pagamento integral pelo Mercado Pago. Acréscimo para compensar taxa de 4,97%, informado no total. Parcelamento conforme o checkout.
            </small>
          </span>
        </label>
      </div>

      <div class="section-block">
        ${quoteHtml(state.quote)}
      </div>

      ${actionRow()}
    </section>
  `;

  app
    .querySelectorAll(
      '[name="paymentMethod"]',
    )
    .forEach(
      (input) => {
        input.addEventListener(
          'change',
          async () => {
            state.selection.paymentMethod =
              input.value;

            persist(state);

            loading(
              'Atualizando o valor...',
            );

            try {
              await updateQuote(state);
            } finally {
              renderPayment(
                state,
                render,
              );
            }
          },
        );
      },
    );

  bindBack(
    state,
    render,
  );

  document
    .getElementById(
      'nextBtn',
    )
    .addEventListener(
      'click',
      () => {
        state.step = 10;
        persist(state);
        render();
      },
    );
}

function renderTerms(
  state,
  render,
) {
  app.innerHTML = `
    <section class="page-card">
      ${progress(state)}

      <div class="page-head">
        <span class="eyebrow">Condições</span>
        <h1 class="page-title">
          Só falta confirmar
        </h1>
        <p class="page-subtitle">
          ${
            state.simulationMode
              ? 'Você pode conferir as condições e, em seguida, testar o briefing que a cliente preencheria. Nenhuma cobrança será criada.'
              : 'Leia as condições do pedido e, depois do aceite, siga para o pagamento.'
          }
        </p>
      </div>

      <div class="section-block">
        ${quoteHtml(state.quote)}
      </div>

      <div class="terms-box">
        <strong>Condições do pedido</strong>

        <p class="muted">
          Versão ${esc(state.terms?.version || '')}
        </p>

        <button
          id="readTerms"
          class="btn btn-ghost"
          type="button"
        >
          Ler todas as condições
        </button>

        ${
          state.simulationMode
            ? `
              <div class="notice info" style="margin-top:14px">
                No modo de teste, o aceite não é registrado e nenhuma cobrança é criada.
              </div>
            `
            : `
              <label class="checkline">
                <input
                  id="termsAccepted"
                  type="checkbox"
                  ${state.termsAccepted ? 'checked' : ''}
                >

                <span>
                  Li e concordo com as Condições do Pedido.
                </span>
              </label>
            `
        }
      </div>

      ${actionRow({
        nextId:
          'payBtn',
        nextLabel:
          state.simulationMode
            ? 'Testar o briefing da cliente'
            : 'Ir para o pagamento',
      })}
    </section>
  `;

  document
    .getElementById(
      'readTerms',
    )
    .addEventListener(
      'click',
      () => {
        modal(
          `Condições • ${state.terms.version}`,
          `<pre>${esc(state.terms.body)}</pre>`,
        );
      },
    );

  document
    .getElementById(
      'termsAccepted',
    )
    ?.addEventListener(
      'change',
      (event) => {
        state.termsAccepted =
          event.target.checked;

        persist(state);
      },
    );

  bindBack(
    state,
    render,
  );

  // O modal chama checkoutNow no clique real do botão de continuação,
  // preservando a abertura da aba do Mercado Pago no Safari/iOS.
  const checkoutNow = async () => {
        if(!state.simulationMode)trackStoreStage('tentativa');
        const checkoutTab = prepareMercadoPagoTab();

        const button =
          document
            .getElementById(
              'payBtn',
            );

        button.disabled =
          true;

        button.textContent =
          'Abrindo pagamento...';

        try {
          const result =
            await api(
              '/api/v2/checkout/start',
              {
                method:
                  'POST',
                body:
                  JSON.stringify({
                    storeJourneyId:state.simulationMode?null:storeJourneyId(),
                    clientRequestId:
                      state.clientRequestId,
                    customer:
                      state.customer,
                    event:
                      state.event,
                    selection:
                      state.selection,
                    deliveryWindow:
                      state.deliveryWindow,
                    termsAccepted:
                      true,
                    termsVersion:
                      state.terms.version,
                    blackLibriExpiredAcknowledged:state.blackLibriExpiredAcknowledged === true,
                  }),
              },
            );

          if(result.order?.customerAreaPath)finishStoreJourney();
          if (
            !result.payment
              ?.checkoutUrl
          ) {
            if (result.order?.customerAreaPath) {
              closeMercadoPagoTab(checkoutTab);
              localStorage.removeItem(
                storeKeyFor(
                  state.simulationMode,
                ),
              );
              window.location.href = result.order.customerAreaPath;
              return;
            }
            throw new Error(
              'O pagamento não ficou disponível. Tente novamente.',
            );
          }

          localStorage.removeItem(
            storeKeyFor(
              state.simulationMode,
            ),
          );

          const waitingPath = waitingCustomerAreaPath(
            result.order?.customerAreaPath,
          );
          sendToMercadoPago(checkoutTab, result.payment.checkoutUrl);
          window.location.href = waitingPath;
        } catch (error) {
          closeMercadoPagoTab(checkoutTab);
          button.disabled =
            false;

          button.textContent =
            'Ir para o pagamento';

          if (
            error.data?.code
            === 'terms_changed'
          ) {
            const termsData =
              await api(
                '/api/v2/terms/current',
              );

            state.terms =
              termsData.terms;

            state.termsAccepted =
              false;

            persist(state);
            renderTerms(
              state,
              render,
            );

            showToast(
              'As condições foram atualizadas. Leia a nova versão.',
            );

            return;
          }

          if (
            error.data?.code
            === 'delivery_window_unavailable'
          ) {
            state.step = 4;
            state.deliveryWindow =
              null;
            persist(state);
            render();

            showToast(
              'Essa janela acabou de ficar indisponível. Escolha outra.',
            );

            return;
          }

          showToast(
            error.message,
          );
        }
  };

  document
    .getElementById(
      'payBtn',
    )
    .addEventListener(
      'click',
      async () => {
        if (state.simulationMode) {
          state.step = 11;
          persist(state);
          render();
          return;
        }

        state.termsAccepted =
          document
            .getElementById(
              'termsAccepted',
            )
            .checked;

        if (
          !state.termsAccepted
        ) {
          showToast(
            'Leia e aceite as condições para continuar.',
          );

          return;
        }

        // Verifica a campanha AGORA, não só quando a página abriu.
        // Quem deixou o carrinho aberto antes da ativação verá os balões.
        try {
          const live=await api('/api/v2/black-libri/info',{cache:'no-store'});
          state.blackLibriEnabled=live.enabled===true;
          if (state.blackLibriEnabled) {
            await openBlackLibriBeforePayment({
              customer:state.customer,
              clientRequestId:state.clientRequestId,
              selection:state.selection,
              event:state.event,
              onContinue:claim => {
                state.blackLibriExpiredAcknowledged=claim?.status==='expired';
                checkoutNow();
              }
            });
            return;
          }
          checkoutNow();
        } catch (error) {
          // Nunca cobrar sem verificar a promoção quando o endpoint falha.
          showToast(error.message||'Não conseguimos verificar a Black Libri. Tente novamente.');
        }
      },
    );
}

// Simulated answers remain in memory in this tab. They are sent only to the
// read-only schema endpoint to reveal conditional questions, never persisted.
let simulationBriefingAnswers = {};
let simulationBriefingSection = 0;
let simulationBriefingRenderRevision = 0;

async function renderBriefingSimulation(state, render, { preservePosition = false, control = null } = {}) {
  const revision = ++simulationBriefingRenderRevision;
  if (!preservePosition) {
    loading('Abrindo o formulário de teste...', 'As respostas não serão salvas no servidor.');
  }
  const product = productFor(state);
  const response = await api('/api/v2/briefing-simulation', {
    method: 'POST',
    body: JSON.stringify({
      productCode: product?.code || state.selection.productCode,
      eventType: state.event.type,
      addonCodes: state.selection.addonCodes || [],
      data: simulationBriefingAnswers,
    }),
  });
  if (revision !== simulationBriefingRenderRevision) return;
  const sections = response.schema.sections || [];
  if (!sections.length) throw new Error('O briefing de teste não tem etapas.');
  const viewport = preservePosition ? captureFieldViewport(control) : null;
  simulationBriefingSection = Math.min(simulationBriefingSection, sections.length - 1);
  const section = sections[simulationBriefingSection];
  const sectionUploads = response.schema.uploadRules.filter(rule =>
    (section.id === 'appearance' && ['person_photos', 'outfit_photos'].includes(rule.fieldKey))
    || (section.id === 'references' && rule.fieldKey === 'reference_files'));
  app.innerHTML = `
    <section class="page-card">
      <div class="simulation-banner">
        <strong>Simulação do briefing • sem pagamento</strong>
        <span>Veja as mesmas perguntas do formulário real.
          As respostas de teste são usadas apenas para atualizar perguntas condicionais, sem salvar pedidos, fotos ou pagamentos.</span>
      </div>
      <div class="page-head">
        <span class="eyebrow">Etapa ${simulationBriefingSection + 1} de ${sections.length}</span>
        <h1 class="page-title">${esc(section.title)}</h1>
        <p class="page-subtitle">${esc(section.description || 'Preencha apenas para visualizar como as perguntas funcionam.')}</p>
      </div>
      <div class="form-grid">
        ${(section.fields || []).map(def => inputHtml(
          def, simulationBriefingAnswers[def.key])).join('')}
      </div>
      ${sectionUploads.length ? `
        <div class="notice info" style="margin-top:14px">
          <strong>Fotos solicitadas no pedido real</strong>
          ${sectionUploads.map(rule => `<p>${esc(rule.label)}: ${rule.min} a ${rule.max} imagens.
            ${esc(rule.help)}</p>`).join('')}
          <small>Para sua segurança, o teste não recebe nem armazena fotos.</small>
        </div>` : ''}
      <div class="action-row" style="margin-top:18px">
        <button id="simBriefingPrev" class="btn btn-ghost" type="button">
          ${simulationBriefingSection ? 'Voltar etapa' : 'Voltar às condições'}
        </button>
        <button id="simBriefingNext" class="btn btn-primary btn-large" type="button">
          ${simulationBriefingSection === sections.length - 1
            ? 'Concluir visualização' : 'Próxima etapa'}
        </button>
      </div>
    </section>
  `;

  restoreFieldViewport(viewport, app);

  const updateAnswer = input => {
    const key = input.dataset.field;
    if (!key) return;
    if (input.dataset.multi === '1') {
      const values = new Set(Array.isArray(simulationBriefingAnswers[key])
        ? simulationBriefingAnswers[key] : []);
      if (input.checked) values.add(input.value);
      else values.delete(input.value);
      simulationBriefingAnswers[key] = [...values];
    } else if (input.type !== 'radio' || input.checked) {
      simulationBriefingAnswers[key] = input.value;
    }
  };
  app.querySelectorAll('[data-field]').forEach(input => {
    const isChoice = input.type === 'checkbox' || input.type === 'radio';
    input.addEventListener(isChoice ? 'change' : 'input', async () => {
      updateAnswer(input);
      if (isChoice) {
        try { await renderBriefingSimulation(state, render, { preservePosition: true, control: input }); }
        catch (error) { showToast(error.message); }
      }
    });
    if (!isChoice && ['pix_key', 'pix_holder', 'age'].includes(input.dataset.field)) {
      input.addEventListener('change', async () => {
        try {
          await renderBriefingSimulation(state, render, {
            preservePosition: true, control: input,
          });
        } catch (error) { showToast(error.message); }
      });
    }
  });
  document.getElementById('simBriefingPrev')?.addEventListener('click', () => {
    if (simulationBriefingSection > 0) {
      simulationBriefingSection -= 1;
      renderBriefingSimulation(state, render).catch(error => showToast(error.message));
    } else {
      state.step = 10;
      render();
    }
  });
  document.getElementById('simBriefingNext')?.addEventListener('click', () => {
    if (simulationBriefingSection < sections.length - 1) {
      simulationBriefingSection += 1;
      renderBriefingSimulation(state, render).catch(error => showToast(error.message));
      return;
    }
    modal('Briefing visualizado 💛', `
      <div class="notice success">
        <strong>Você percorreu o formulário da cliente.</strong>
        <p>Esta foi apenas uma simulação. Nenhum pedido ou pagamento foi criado
          e nenhuma resposta ou imagem foi salva no servidor.</p>
      </div>
      <button id="restartSimulation" class="btn btn-primary" type="button">
        Simular outro pedido
      </button>`);
    document.getElementById('restartSimulation')?.addEventListener('click', () => {
      simulationBriefingAnswers = {};
      simulationBriefingSection = 0;
      localStorage.removeItem(storeKeyFor(true));
      window.location.href = '/pedido?simular=1';
    });
  });
}

export async function startStore(
  productSlug = '',
) {
  setSubtitle(
    'Faça seu pedido',
  );

  const state =
    readSaved(
      productSlug,
    );

  loading(
    'Carregando os convites...',
  );

  const [
    catalogData,
    termsData,
    blackLibriData,
  ] =
    await Promise.all([
      api(
        '/api/v2/catalog',
      ),
      api(
        '/api/v2/terms/current',
      ),
      api('/api/v2/black-libri/info').catch(() => ({ enabled:false })),
    ]);

  state.catalog =
    catalogData.catalog;

  state.terms =
    termsData.terms;
  state.blackLibriEnabled = blackLibriData.enabled === true;

  // Também corrige carrinhos em andamento salvos no navegador.
  removeVideoConfirmation(state);

  if (
    productSlug
  ) {
    const product =
      state.catalog.products
        .find(
          (item) =>
            item.slug
            === productSlug,
        );

    if (!product) {
      throw new Error(
        'Este formato de convite não foi encontrado.',
      );
    }

    selectProduct(
      state,
      product,
    );

    // Share links choose a specific scene count from the current active
    // catalogue. They never override the catalogue price or invent a variant.
    const linkedScenes = sceneLinkSelection(product, window.location.search);
    if (linkedScenes.variant) {
      state.selection.variantCode = linkedScenes.variant.code;
      // A previously saved checkout must show the linked scene count before
      // it can proceed. Keep customer/event fields, but recalculate pricing.
      state.step = 2;
      state.quote = null;
      state.delivery = null;
      state.deliveryWindow = null;
      state.selection.comboCode = '';
    } else if (linkedScenes.requested) {
      showToast('Esta quantidade de cenas não está disponível. Escolha uma opção do catálogo.');
    }

    await refreshConfigurationQuote(
      state,
    );

    state.step =
      Math.max(
        needsConfigurationChoice(
          product,
        )
          ? 2
          : 3,
        state.step,
      );
  }

  const render = () => {
    if(!state.simulationMode){const stage=['evento','modelo','configuracao','dados','agenda','adicionais','adicionais','dados','revisao','pagamento','revisao'][state.step];if(stage)trackStoreStage(stage);}
    persist(state);

    if (
      state.step === 0
    ) {
      renderEventGate(
        state,
        render,
      );

      return;
    }

    if (
      state.step === 1
    ) {
      renderProducts(
        state,
        render,
      );

      return;
    }

    if (
      state.step === 2
    ) {
      if (
        !needsConfigurationChoice(
          productFor(
            state,
          ),
        )
      ) {
        state.step = 3;
        persist(state);
        render();
        return;
      }

      renderConfiguration(
        state,
        render,
      );

      return;
    }

    if (
      state.step === 3
    ) {
      renderDetails(
        state,
        render,
      );

      return;
    }

    if (
      state.step === 4
    ) {
      renderDelivery(
        state,
        render,
      );

      return;
    }

    if (
      state.step === 5
    ) {
      renderAddons(
        state,
        render,
      );

      return;
    }

    if (
      state.step === 6
    ) {
      renderRecommendation(
        state,
        render,
      );

      return;
    }

    if (
      state.step === 7
    ) {
      renderCustomer(
        state,
        render,
      );

      return;
    }

    if (
      state.step === 8
    ) {
      renderReview(
        state,
        render,
      );

      return;
    }

    if (
      state.step === 9
    ) {
      renderPayment(
        state,
        render,
      );

      return;
    }

    if (state.step === 11 && state.simulationMode) {
      renderBriefingSimulation(state, render).catch(error => {
        showToast(error.message);
        state.step = 10;
        persist(state);
        renderTerms(state, render);
      });
      return;
    }

    renderTerms(state, render);
  };

  render();
}

function manualTerms(
  order,
) {
  return `
    <div class="terms-box">
      <strong>
        Condições do pedido
      </strong>

      <p class="muted">
        Versão ${esc(order.terms?.version || '')}
      </p>

      <button
        id="manualReadTerms"
        class="btn btn-ghost"
        type="button"
      >
        Ler condições
      </button>

      <label class="checkline">
        <input
          id="manualAcceptTerms"
          type="checkbox"
        >

        <span>
          Li e concordo com as Condições do Pedido.
        </span>
      </label>
    </div>
  `;
}

export async function startManualOrder(
  token,
) {
  setSubtitle(
    'Pedido preparado para você',
  );

  loading(
    'Abrindo seu pedido...',
  );

  const data =
    await api(
      `/api/v2/manual-order/${
        token
      }`,
    );

  document.body.classList.add('libri-legacy-manual');
  let order =
    data.order;

  const manualBlackStatus=await api(
    '/api/v2/manual-order/'+encodeURIComponent(token)+'/black-libri/status',
    {method:'POST',body:'{}'}
  ).catch(()=>({enabled:false}));
  let manualBlackEnabled=manualBlackStatus.enabled===true;

  let addonOffer = data.addonOffer || { editable: false, available: [] };
  const contractedAddonCodes = order.items.filter(item => item.item_type === 'addon')
    .map(item => item.item_code);
  let selectedManualAddonCodes = [];
  let manualAddonQuote = null;
  let manualAddonQuotePending = false;
  let manualQuoteSerial = 0;
  let originalProductCode = addonOffer.currentProductCode
    || order.pricing.snapshot?.product?.code || '';
  let originalVariantCode = addonOffer.currentVariantCode
    || order.pricing.snapshot?.variant?.code || '';
  let selectedManualProductCode = originalProductCode;
  let selectedManualVariantCode = originalVariantCode;
  let manualUpsellSeen=false;
  const manualUpsell=data.upsell||null;
  const manualProductChanged = () =>
    selectedManualProductCode !== originalProductCode
    || selectedManualVariantCode !== originalVariantCode;

  const render = () => {
    const paymentPending =
      order.payment
      && order.payment.status
      !== 'approved'
      && order.payment.checkoutUrl;
    const appliedPrize=order.pricing.snapshot?.blackLibri||null;
    const promoPending=manualBlackEnabled && !appliedPrize &&
      !order.alreadyPaid && !paymentPending;
    const promoDiscount=Number(order.pricing.snapshot?.blackLibriDiscountCents||0);

    app.innerHTML = `
      <section class="page-card">
        <div class="manual-hero">
          <span class="eyebrow">
            Pedido preparado pela Libri
          </span>

          <h1 class="page-title">
            Olá, ${esc(String(order.customerName||'').trim().split(/\s+/)[0])}!
          </h1>

          <p class="page-subtitle">
            Confira o que combinamos antes de seguir para o pagamento.
          </p>

          <span class="manual-code">
            ${esc(order.code)}
          </span>
        </div>

        <dl class="review-list">
          <div class="review-line">
            <dt>Evento</dt>
            <dd>
              ${esc(order.event.honoreeName)}
              •
              ${esc(dateBr(order.event.date))}
            </dd>
          </div>

          <div class="review-line">
            <dt>Itens</dt>
            <dd>
              <div style="display:flex;align-items:center;flex-wrap:wrap;gap:10px">
                <span id="manualUpdatedItems">${order.items.map(item => esc(item.name_snapshot)).join(', ')}</span>
                ${addonOffer.editable && addonOffer.products?.length && !paymentPending
                  ? '<button id="manualChangeProduct" type="button" class="btn btn-ghost">Alterar</button>'
                  : ''}
              </div>
            </dd>
          </div>

          <div class="review-line">
            <dt>Entrega</dt>
            <dd>
              ${esc(dateBr(order.deliveryWindow.start))}
              a
              ${esc(dateBr(order.deliveryWindow.end))}
            </dd>
          </div>

          ${appliedPrize ? `
          <div class="review-line">
            <dt>Antes da promoção</dt>
            <dd>${money(order.pricing.snapshot?.blackLibriOriginal?.totalCents ?? order.pricing.totalCents)}</dd>
          </div>
          <div class="review-line">
            <dt>🎁 ${promoDiscount>0?'Desconto Black Libri':'Presente Black Libri'}</dt>
            <dd>${promoDiscount>0?'-'+money(promoDiscount):esc(appliedPrize.label)}</dd>
          </div>` : ''}
          <div class="review-line">
            <dt>${promoPending?'Total antes da surpresa':'Total'}</dt>
            <dd id="manualUpdatedTotal">${money(order.pricing.totalCents)}</dd>
          </div>

          <div class="review-line ${promoPending?'hidden':''}">
            <dt>Pagamento</dt>
            <dd id="manualUpdatedDeposit">
              ${
                order.paidDirectly
                  ? 'Pix direto • recebimento confirmado'
                  : order.pricing.paymentMethod === 'pix'
                    ? `Pix • ${order.pricing.depositPercent === 50 ? 'entrada de ' : 'integral de '}${money(order.pricing.depositCents)}`
                    : `Cartão • integral de ${money(order.pricing.depositCents)}`
              }
            </dd>
          </div>
          ${order.pricing.balanceCents > 0 ? `
            <div class="review-line ${promoPending?'hidden':''}">
              <dt>Saldo após a entrada</dt>
              <dd id="manualUpdatedBalance">${money(order.pricing.balanceCents)}</dd>
            </div>` : ''}
        </dl>
        ${appliedPrize ? `
          <section class="card section-block" aria-label="Presente da Black Libri">
            <strong>🎁 Seu presente Black Libri</strong>
            <p>Você pode consultar o presente que recebeu quando quiser.</p>
            <button class="btn btn-secondary" type="button" id="manualViewBlackLibriPrize">
              Ver meu presente
            </button>
          </section>
        ` : ''}

        ${addonOffer.editable && !order.alreadyPaid && !paymentPending ? `
          <div id="manualAddonQuoteFeedback" class="notice info compact-notice hidden" role="status"></div>
        ` : ''}

        ${addonOffer.editable && addonOffer.available.length && !order.alreadyPaid && !paymentPending ? `
          <section class="card section-block legacy-inline-addons" id="manualAddonOffer" aria-label="Adicionais opcionais">
            <div class="section-title">
              <h2>Adicionais opcionais</h2>
            </div>
            <p class="muted">
              Você pode adicionar opções ao convite antes de pagar.
              O formato e as cenas podem ser alterados no botão acima.
              A condição de pagamento autorizada pela Libri não muda.
            </p>
            <div class="manual-addon-groups">
              ${compactManualAddonsHtml(addonOffer.available, selectedManualAddonCodes,
                contractedAddonCodes, money, esc)}
            </div>
          </section>
        ` : ''}

        ${
          order.alreadyPaid
            ? `
              <div class="notice success section-block">
                ${order.paidDirectly ? 'Pix recebido e confirmado ✓' : 'Pagamento confirmado ✓'}
              </div>

              <div class="action-row">
                <span></span>

                <a
                  class="btn btn-primary btn-large"
                  href="${esc(order.customerAreaPath)}"
                >
                  Abrir meu pedido
                </a>
              </div>
            `
            : paymentPending
              ? `
                <div class="notice info section-block">
                  Seu checkout já foi criado.
                </div>

                <div class="action-row">
                  <span></span>

                  <a
                    class="btn btn-primary btn-large"
                    href="${esc(order.payment.checkoutUrl)}"
                    target="_blank"
                    rel="noopener noreferrer"
                    id="manualPendingPay"
                  >
                    Continuar pagamento
                  </a>
                </div>
              `
              : promoPending ? `
                <section class="card section-block" aria-label="Black Libri">
                  <div class="section-title"><h2>🎈 Uma surpresa antes do total!</h2></div>
                  <p>Escolha um balão e descubra o presente especial da Libri. O valor final aparecerá aqui antes de pagar.</p>
                  <button id="manualRevealPrize" type="button" class="btn btn-primary btn-large">
                    Descobrir meu presente
                  </button>
                </section>
              ` : `
                ${appliedPrize?'<p class="notice success">Seu presente Black Libri foi aplicado ao pedido!</p>':''}
                <section class="private-coupon"><strong>Tem um cupom de desconto?</strong><p>${order.pricing.snapshot?.coupon?.code ? 'Cupom: '+esc(order.pricing.snapshot.coupon.code) : 'Fale com a Libri antes de pagar para conferir seu cupom.'}</p></section>
                ${manualTerms(order)}
                <div class="action-row">
                  <span></span>
                  <button id="manualPay" class="btn btn-primary btn-large" type="button">
                    Ir para o pagamento
                  </button>
                </div>
              `
        }
      </section>
    `;

    if(manualAddonQuote){const el=document.getElementById('manualUpdatedTotal');if(el)el.textContent=money(manualAddonQuote.totalCents);}
    document.getElementById('manualViewBlackLibriPrize')?.addEventListener('click',()=>{
      void openBlackLibriPrizeDetails(order.pricing.snapshot?.blackLibri,{
        paid: order.alreadyPaid === true
      }).catch(error=>showToast(error.message||'Não conseguimos abrir o presente.'));
    });

    const updateManualSummary = () => {
      const quote = manualAddonQuote;
      const totalCents = quote?.totalCents ?? order.pricing.totalCents;
      const depositCents = quote?.depositCents ?? order.pricing.depositCents;
      const balanceCents = quote?.balanceCents ?? order.pricing.balanceCents;
      const total = document.getElementById('manualUpdatedTotal');
      const deposit = document.getElementById('manualUpdatedDeposit');
      const balance = document.getElementById('manualUpdatedBalance');
      const items = document.getElementById('manualUpdatedItems');
      if (total) total.textContent = money(totalCents);
      if (deposit) deposit.textContent = order.pricing.paymentMethod === 'pix'
        ? `Pix • ${order.pricing.depositPercent === 50 ? 'entrada de ' : 'integral de '}${money(depositCents)}`
        : `Cartão • integral de ${money(depositCents)}`;
      if (balance) balance.textContent = money(balanceCents);
      if (items) {
        const product = order.items.find(item => item.item_type === 'product');
        const originalAddons = order.items.filter(item => item.item_type !== 'product')
          .map(item => item.name_snapshot);
        const name = quote?.productChanged
          ? `${quote.product.name}${quote.product.pricingMode === 'scene_count' ? ` • ${quote.variant.label}` : ''}`
          : product?.name_snapshot || '';
        items.textContent = [name, ...originalAddons, ...(quote?.addons || []).map(a => a.name)]
          .filter(Boolean).join(', ');
      }
    };
    updateManualSummary();
    const addonFeedback = document.getElementById('manualAddonQuoteFeedback');
    const paymentButton = document.getElementById('manualPay');
    const refreshManualQuote = async () => {
      const serial = ++manualQuoteSerial;
      manualAddonQuote = null;
      const changed = manualProductChanged() || selectedManualAddonCodes.length > 0;
      manualAddonQuotePending = changed;
      if (paymentButton) paymentButton.disabled = changed;
      updateManualSummary();
      if (!changed) {
        if (addonFeedback) addonFeedback.classList.add('hidden');
        return;
      }
      if (addonFeedback) {
        addonFeedback.classList.remove('hidden');
        addonFeedback.textContent = 'Conferindo formato, cenas, adicionais e agenda...';
      }
      try {
        const response = await api(`/api/v2/manual-order/${token}/addons/quote`, {
          method: 'POST',
          body: JSON.stringify({
            addonCodes: selectedManualAddonCodes,
            productCode: selectedManualProductCode,
            variantCode: selectedManualVariantCode,
          }),
        });
        if (serial !== manualQuoteSerial) return;
        manualAddonQuote = response.result;
        manualAddonQuotePending = false;
        updateManualSummary();
        if (addonFeedback) {
          addonFeedback.textContent = promoPending
            ? 'Adicionais conferidos. O total final aparecerá depois do presente Black Libri.'
            : `Novo total: ${money(manualAddonQuote.totalCents)} • ${order.pricing.depositPercent === 50 ? 'Entrada de 50%' : 'Pagamento integral'}: ${money(manualAddonQuote.depositCents)}${manualAddonQuote.balanceCents > 0 ? ` • Saldo posterior: ${money(manualAddonQuote.balanceCents)}` : ''}. Confira antes de pagar.`;
        }
        if (paymentButton) paymentButton.disabled = false;
      } catch (error) {
        if (serial !== manualQuoteSerial) return;
        manualAddonQuotePending = false;
        updateManualSummary();
        if (addonFeedback) {
          addonFeedback.classList.remove('hidden');
          addonFeedback.textContent = error.message || 'Não foi possível calcular essa alteração.';
        }
        if (paymentButton) paymentButton.disabled = true;
      }
    };

    const syncManualAddonSelection = () => {
      const checkedCodes = () => [...document.querySelectorAll('[data-manual-addon="1"]:checked')]
        .map(input => input.value).filter(Boolean);
      let codes = checkedCodes();
      const extraRow = document.getElementById('manualMomentsExtraRow');
      const hasAlbum = contractedAddonCodes.some(isMomentsPlan) || codes.some(isMomentsPlan);
      if (extraRow) {
        extraRow.classList.toggle('hidden', !hasAlbum);
        if (!hasAlbum) {
          const extra = extraRow.querySelector('input');
          if (extra) extra.checked = false;
          codes = checkedCodes();
        }
      }
      selectedManualAddonCodes = codes;
      for (const details of document.querySelectorAll('[data-manual-addon-group]')) {
        if (details.tagName !== 'DETAILS') continue;
        const group = details.dataset.manualAddonGroup;
        const data = compactManualAddonGroups(addonOffer.available).find(x => x.key === group);
        if (!data) continue;
        const chosen = data.options.find(option => codes.includes(option.code));
        const price = details.querySelector('[data-addon-price]');
        const label = details.querySelector('[data-addon-choice]');
        const selectedOption = chosen
          ? details.querySelector(`input[value="${chosen.code}"]`)?.closest('label')
          : null;
        if (price) price.textContent = chosen ? money(chosen.priceCents)
          : 'A partir de ' + money(data.minPriceCents);
        if (label) label.textContent = selectedOption?.querySelector('span')?.textContent
          || 'Toque para escolher';
      }
      void refreshManualQuote();
    };
    document.querySelectorAll('[data-manual-addon="1"], [name^="manualAddonGroup_"]')
      .forEach(input => input.addEventListener('change', syncManualAddonSelection));

    document.getElementById('manualChangeProduct')?.addEventListener('click', () => {
      const products = addonOffer.products || [];
      modal('Alterar formato e cenas', `
        <p class="muted">Escolha outro formato ou quantidade de cenas.
          O novo valor será mostrado antes do pagamento.</p>
        <div class="field">
          <label for="manualProductSelect">Formato do convite</label>
          <select class="input" id="manualProductSelect">
            ${products.map(p => `<option value="${esc(p.code)}" ${p.code === selectedManualProductCode ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label for="manualVariantSelect">Quantidade de cenas / modelo</label>
          <select class="input" id="manualVariantSelect"></select>
        </div>
        <button id="manualApplyProduct" class="btn btn-primary" type="button">Conferir novo valor</button>
      `);
      const productField = document.getElementById('manualProductSelect');
      const variantField = document.getElementById('manualVariantSelect');
      const renderVariants = () => {
        const p = products.find(item => item.code === productField.value);
        variantField.innerHTML = (p?.variants || []).map(v =>
          `<option value="${esc(v.code)}">${esc(v.label)} • ${money(v.priceCents)}</option>`
        ).join('');
        if (p?.code === selectedManualProductCode) {
          variantField.value = selectedManualVariantCode;
        }
      };
      productField.addEventListener('change', renderVariants);
      renderVariants();
      document.getElementById('manualApplyProduct')?.addEventListener('click', () => {
        const p = products.find(item => item.code === productField.value);
        const v = p?.variants.find(item => item.code === variantField.value);
        if (!p || !v) {
          showToast('Escolha um formato e modelo disponíveis.');
          return;
        }
        selectedManualProductCode = p.code;
        selectedManualVariantCode = v.code;
        document.querySelector('#modalRoot .modal-close')?.click();
        void refreshManualQuote();
      });
    });

    document.getElementById('manualPendingPay')?.addEventListener('click', event => {
      event.preventDefault();
      const checkoutTab = prepareMercadoPagoTab();
      try {
        const waitingPath = waitingCustomerAreaPath(order.customerAreaPath);
        sendToMercadoPago(checkoutTab, order.payment.checkoutUrl);
        window.location.href = waitingPath;
      } catch (error) {
        closeMercadoPagoTab(checkoutTab);
        showToast(error.message);
      }
    });

    document
      .getElementById(
        'manualReadTerms',
      )
      ?.addEventListener(
        'click',
        () => {
          modal(
            `Condições • ${order.terms.version}`,
            `<pre>${esc(order.terms.body)}</pre>`,
          );
        },
      );

    // Oferta única antes do balão ou do pagamento. A aceitação é explícita;
    // o servidor reaplica a cotação na contratação, sem criar outra cobrança.
    const maybeManualUpsell=(continueAction)=>{
      if(manualUpsellSeen||!manualUpsell||!addonOffer.editable||order.alreadyPaid||paymentPending||manualAddonQuotePending||manualProductChanged()||selectedManualAddonCodes.length)return false;
      manualUpsellSeen=true;
      const u=manualUpsell,q=u.quote;
      const termsAccepted=!!document.getElementById('manualAcceptTerms')?.checked;
      const offeredAddon=addonOffer.available.find(a=>(u.addonCodes||[]).includes(a.code)&&!contractedAddonCodes.includes(a.code));
      const artGroup=offeredAddon?.group;
      const art=artGroup&&['confirmation','filter','save_the_date','reminder','moments','retrospectiva','moments_extra'].includes(artGroup)?'/images/store-covers/adicionais/'+artGroup+'.webp':(u.productCode==='cinematic_interactive'?'/images/store-covers/infantil/cinematic_interactive.webp':'/images/libri-colecao-convites.webp');
      const close=modal(u.title,`<div class="manual-upsell-card private-upsell"><span class="manual-upsell-kicker">UMA SUGESTÃO PARA SEU PEDIDO</span><img class="private-addon-art" src="${esc(art)}" alt="" loading="eager"><p>${esc(u.description)}</p><div class="manual-upsell-delta"><small>Por apenas mais</small><strong>${money(q.increaseCents)}</strong></div><div class="manual-upsell-totals"><span>Novo total <b>${money(q.totalCents)}</b></span>${q.depositPercent===50?`<span>Entrada de 50% <b>${money(q.depositCents)}</b></span><span>Saldo posterior <b>${money(q.balanceCents)}</b></span>`:''}</div><p class="muted">Opcional. Seu pedido original continua disponível.</p><div class="action-row"><button type="button" class="btn btn-ghost" id="manualUpsellSkip">Continuar sem este adicional</button><button type="button" class="btn btn-primary" id="manualUpsellAccept">Quero adicionar</button></div></div>`);
      document.getElementById('manualUpsellSkip')?.addEventListener('click',()=>{close();continueAction();});
      document.getElementById('manualUpsellAccept')?.addEventListener('click',()=>{
        close();selectedManualAddonCodes=[...u.addonCodes];selectedManualProductCode=u.productCode;selectedManualVariantCode=u.variantCode;manualAddonQuote=q;render();const accept=document.getElementById('manualAcceptTerms');if(accept)accept.checked=termsAccepted;showToast('Sugestão adicionada. Confira o novo total e continue.');
      });
      return true;
    };
    const payManualNow=async()=>{
          const checkoutTab = prepareMercadoPagoTab();

          const button =
            document
              .getElementById(
                'manualPay',
              );

          button.disabled =
            true;

          button.textContent =
            'Abrindo pagamento...';

          try {
            const result =
              await api(
                `/api/v2/manual-order/${
                  token
                }/start-payment`,
                {
                  method:
                    'POST',
                  body:
                    JSON.stringify({
                      termsAccepted:
                        true,
                      termsVersion:
                        order.terms.version,
                      addonCodes: selectedManualAddonCodes,
                      productCode: selectedManualProductCode,
                      variantCode: selectedManualVariantCode,
                      expectedTotalCents: manualAddonQuote?.totalCents ?? order.pricing.totalCents,
                    }),
                },
              );

            // O Pix direto pode ter sido registrado enquanto esta página
            // estava aberta. A API retorna o pedido, nunca outro checkout.
            if (result.result?.alreadyPaid) {
              closeMercadoPagoTab(checkoutTab);
              window.location.href =
                result.result.customerAreaPath;
              return;
            }

            const checkoutUrl =
              result.result
                ?.payment
                ?.checkoutUrl
              || result.result
                ?.checkoutUrl
              || result.payment
                ?.checkoutUrl;

            if (!checkoutUrl) {
              throw new Error(
                'O pagamento não ficou disponível.',
              );
            }

            const waitingPath = waitingCustomerAreaPath(order.customerAreaPath);
            sendToMercadoPago(checkoutTab, checkoutUrl);
            window.location.href = waitingPath;
          } catch (error) {
            closeMercadoPagoTab(checkoutTab);
            button.disabled =
              false;

            button.textContent =
              'Ir para o pagamento';

            showToast(
              error.message,
            );
          }
    };
    const revealManualPrize=async()=>{
      if (manualAddonQuotePending ||
        ((selectedManualAddonCodes.length||manualProductChanged())&&!manualAddonQuote)) {
        showToast('Confira os adicionais antes de descobrir seu presente.');
        return;
      }
      if(maybeManualUpsell(()=>void revealManualPrize()))return;
      const selection={
        addonCodes:[...selectedManualAddonCodes],
        productCode:selectedManualProductCode,
        variantCode:selectedManualVariantCode,
        expectedTotalCents:manualAddonQuote?.totalCents ?? order.pricing.totalCents
      };
      try {
        await openBlackLibriBeforePayment({
          manualToken:token,manualSelection:selection,
          onContinue:async claim=>{
            if (!claim || claim.status!=='reserved') {
              showToast('Este presente não está disponível neste pedido.');
              return;
            }
            try {
              const res=await api(
                '/api/v2/manual-order/'+encodeURIComponent(token)+'/black-libri/apply',
                {method:'POST',body:JSON.stringify(selection)}
              );
              if (!res.order?.pricing?.snapshot?.blackLibri) {
                throw new Error('O total do pedido não foi atualizado. Atualize a página.');
              }
              order=res.order;
              manualBlackEnabled=false;
              addonOffer={editable:false,available:[],products:[]};
              selectedManualAddonCodes=[];
              manualAddonQuote=null;
              manualAddonQuotePending=false;
              selectedManualProductCode=order.pricing.snapshot.product?.code||'';
              selectedManualVariantCode=order.pricing.snapshot.variant?.code||'';
              originalProductCode=selectedManualProductCode;originalVariantCode=selectedManualVariantCode;
              render();
              showToast('Seu presente foi aplicado ao total do pedido!');
            } catch(error) {
              showToast(error.message||'Não foi possível aplicar o presente. Atualize a página.');
            }
          }
        });
      } catch(error) {
        showToast(error.message||'Não foi possível abrir a surpresa.');
      }
    };
    document.getElementById('manualRevealPrize')?.addEventListener('click',revealManualPrize);

    document.getElementById('manualPay')?.addEventListener('click',async()=>{
      if (manualAddonQuotePending
        || (selectedManualAddonCodes.length && !manualAddonQuote)
        || (manualProductChanged() && !manualAddonQuote)) {
        showToast('Confira o valor atualizado dos adicionais antes de pagar.');
        return;
      }
      if (!document.getElementById('manualAcceptTerms')?.checked) {
        showToast('Leia e aceite as condições para continuar.');
        return;
      }
      if(maybeManualUpsell(()=>void payManualNow()))return;
      await payManualNow();
    });
  };

  render();
}

