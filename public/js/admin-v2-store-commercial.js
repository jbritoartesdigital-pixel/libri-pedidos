import {
  api,
  esc,
  modal,
  money,
  showToast,
} from './admin-v2-core.js';

function displayDiscount(type,value){return value==null?'':type==='fixed'?(Number(value)/100).toFixed(2).replace('.',','):String(value);}
function readCommercialAmount(id,fixed){const raw=document.getElementById(id).value.trim();if(!raw)throw Error('Informe o valor.');if(fixed){if(!/^\d+(?:,\d{1,2})?$/.test(raw))throw Error('Informe reais com vírgula, por exemplo 25,90.');const [whole,frac='']=raw.split(',');const cents=Number(whole)*100+Number(frac.padEnd(2,'0'));if(!Number.isSafeInteger(cents)||cents>100000000)throw Error('Valor inválido.');return cents;}if(!/^\d+$/.test(raw)||Number(raw)>100)throw Error('Informe um percentual inteiro de 0 a 100.');return Number(raw);}
function bindDiscountType(typeId,valueId){const type=document.getElementById(typeId),value=document.getElementById(valueId);const update=()=>{value.placeholder=type.value==='fixed'?'R$ 25,90':'10 (%)';value.inputMode=type.value==='fixed'?'decimal':'numeric';};type.addEventListener('change',()=>{value.value='';update();});update();}
function confirmDiscount(previous,type,value,minimum,oldMinimum){const before=previous?discountLabel(previous.discountType,previous.discountValue):'Não configurado';const after=discountLabel(type,value);return previous&&previous.discountType===type&&Number(previous.discountValue)===value&&(minimum===undefined||minimum===oldMinimum)||confirm('Conferir desconto: '+before+' → '+after+(minimum===undefined?'':' · pedido mínimo '+money(oldMinimum||0)+' → '+money(minimum))+'?');}
function discountLabel(
  type,
  value,
) {
  const amount =
    Number(
      value
      || 0,
    );

  if (amount === 0) {
    return 'desconto a definir';
  }

  return type === 'percent'
    ? `${amount}%`
    : money(
        amount,
      );
}

function comboItemLabel(
  item,
) {
  const labels = {
    confirmation:
      'Confirmação Libri',
    save_the_date:
      'Save the Date',
    reminder:
      'Lembrete',
    moments:
      'Álbum da Festa',
    filter:
      'Filtro',
  };

  if (
    item.itemType
    === 'addon_group'
  ) {
    return labels[
      item.itemCode
    ]
    || item.itemCode;
  }

  return item.itemCode;
}

function comboEditor(
  combo,
  config,
  reload,
) {
  const editing =
    Boolean(
      combo,
    );

  const currentItems =
    combo?.items
    || [];

  const preservedItems =
    currentItems
      .filter(
        (item) =>
          item.itemType
          !== 'addon',
      );

  const close =
    modal(
      editing
        ? `Editar ${combo.name}`
        : 'Novo combo',
      `
        <div class="form-grid">
          <div class="field">
            <label for="comboCode">Código</label>
            <input
              id="comboCode"
              class="input"
              value="${esc(combo?.code || '')}"
              ${editing ? 'readonly' : ''}
              placeholder="ex.: festa_completa"
            >
          </div>

          <div class="field">
            <label for="comboName">Nome</label>
            <input
              id="comboName"
              class="input"
              value="${esc(combo?.name || '')}"
            >
          </div>

          <div class="field full">
            <label for="comboDescription">Descrição</label>
            <textarea id="comboDescription" class="textarea">${esc(combo?.description || '')}</textarea>
          </div>

          <div class="field">
            <label for="comboDiscountType">Desconto</label>
            <select id="comboDiscountType" class="select">
              <option value="percent" ${combo?.discountType === 'percent' ? 'selected' : ''}>Percentual</option>
              <option value="fixed" ${combo?.discountType === 'fixed' ? 'selected' : ''}>Valor fixo (R$)</option>
            </select>
          </div>

          <div class="field">
            <label for="comboDiscountValue">Valor do desconto</label>
            <input
              id="comboDiscountValue"
              class="input"
              type="text" inputmode="decimal" value="${esc(displayDiscount(combo?.discountType,combo?.discountValue??0))}"
            >
          </div>

          <div class="field">
            <label for="comboActive">Ativo</label>
            <select id="comboActive" class="select">
              <option value="1" ${combo?.active !== false ? 'selected' : ''}>Sim</option>
              <option value="0" ${combo?.active === false ? 'selected' : ''}>Não</option>
            </select>
          </div>
        </div>

        <div class="section-title" style="margin-top:16px">
          <h3>Adicionais incluídos</h3>
        </div>

        <div class="list">
          ${(config.addons || []).map(
            (addon) => {
              const checked =
                currentItems.some(
                  (item) =>
                    item.itemType === 'addon'
                    && item.itemCode === addon.code,
                );

              return `
                <label class="checkline">
                  <input
                    type="checkbox"
                    name="comboAddon"
                    value="${esc(addon.code)}"
                    ${checked ? 'checked' : ''}
                  >
                  <span>
                    <strong>${esc(addon.name)}</strong>
                    • ${money(addon.priceCents)}
                  </span>
                </label>
              `;
            },
          ).join('')}
        </div>

        <button
          id="saveCombo"
          class="btn btn-primary"
          type="button"
          style="margin-top:16px"
        >
          Salvar combo
        </button>
      `,
      {
        width:
          '720px',
      },
    );

  bindDiscountType('comboDiscountType','comboDiscountValue');
  document
    .getElementById('saveCombo')
    .addEventListener(
      'click',
      async (event) => {
        const button =
          event.currentTarget;

        const code =
          document
            .getElementById('comboCode')
            .value
            .trim()
            .toLowerCase()
            .replace(
              /\s+/g,
              '_',
            );

        const name =
          document
            .getElementById('comboName')
            .value
            .trim();

        if (
          !code
          || !name
        ) {
          showToast('Preencha código e nome do combo.');
          return;
        }

        const addonItems =
          [
            ...document
              .querySelectorAll(
                '[name="comboAddon"]:checked',
              ),
          ]
            .map(
              (input) => ({
                itemType:
                  'addon',
                itemCode:
                  input.value,
                required:
                  true,
              }),
            );

        const items = [
          ...preservedItems,
          ...addonItems,
        ];

        if (!items.length) {
          showToast('Escolha ao menos um adicional.');
          return;
        }

        button.disabled =
          true;

        try {
          const nextType=document.getElementById('comboDiscountType').value,nextValue=readCommercialAmount('comboDiscountValue',nextType==='fixed');
          if(!confirmDiscount(combo,nextType,nextValue)){button.disabled=false;return;}
          await api(
            `/api/admin/v2/store-config/combos/${encodeURIComponent(code)}`,
            {
              method:
                'PUT',
              body:
                JSON.stringify({
                  name,
                  description:
                    document
                      .getElementById('comboDescription')
                      .value
                      .trim(),
                  discountType:
                    document
                      .getElementById('comboDiscountType')
                      .value,
                  discountValue: nextValue,
                  active:
                    document
                      .getElementById('comboActive')
                      .value === '1',
                  items,
                }),
            },
          );

          close();
          showToast('Combo salvo ✓');
          await reload();
        } catch (error) {
          button.disabled =
            false;
          showToast(error.message);
        }
      },
    );
}

export function renderStoreCombos(
  panel,
  config,
  reload,
) {
  panel.innerHTML = `
    <section class="settings-card">
      <div class="section-title">
        <h2>Combos</h2>
        <button
          id="newCombo"
          class="btn btn-primary"
          type="button"
        >
          Novo combo
        </button>
      </div>

      <div class="list">
        ${(config.combos || []).map(
          (combo) => `
            <div class="row-card">
              <strong>${esc(combo.name)}</strong>
              <small>
                ${esc(combo.code)}
                • ${discountLabel(combo.discountType, combo.discountValue)}
                • ${combo.active ? 'ativo' : 'inativo'}
                ${(combo.items || []).length
                  ? `<br>Inclui: ${esc(combo.items.map(comboItemLabel).join(' + '))}`
                  : ''}
              </small>

              <button
                class="btn btn-ghost"
                type="button"
                data-edit-combo="${esc(combo.code)}"
                style="margin-top:8px"
              >
                Editar
              </button>
            </div>
          `,
        ).join('') || '<div class="empty">Nenhum combo cadastrado.</div>'}
      </div>
    </section>
  `;

  document
    .getElementById('newCombo')
    .addEventListener(
      'click',
      () =>
        comboEditor(
          null,
          config,
          reload,
        ),
    );

  panel
    .querySelectorAll('[data-edit-combo]')
    .forEach(
      (button) =>
        button.addEventListener(
          'click',
          () =>
            comboEditor(
              (config.combos || [])
                .find(
                  (item) =>
                    item.code
                    === button.dataset.editCombo,
                ),
              config,
              config,
              reload,
            ),
        ),
    );
}

function couponEditor(
  coupon,
  config,
  reload,
) {
  const editing =
    Boolean(
      coupon,
    );

  const close =
    modal(
      editing
        ? `Editar ${coupon.code}`
        : 'Novo cupom',
      `
        <div class="form-grid">
          <div class="field">
            <label for="couponAdminCode">Código</label>
            <input
              id="couponAdminCode"
              class="input"
              value="${esc(coupon?.code || '')}"
              ${editing ? 'readonly' : ''}
              placeholder="EX.: CLIENTE10"
            >
          </div>

          <div class="field">
            <label for="couponAdminType">Tipo</label>
            <select id="couponAdminType" class="select">
              <option value="percent" ${coupon?.discountType === 'percent' ? 'selected' : ''}>Percentual</option>
              <option value="fixed" ${coupon?.discountType === 'fixed' ? 'selected' : ''}>Valor fixo (R$)</option>
            </select>
          </div>

          <div class="field">
            <label for="couponAdminValue">Valor</label>
            <input
              id="couponAdminValue"
              class="input"
              type="text" inputmode="decimal" value="${esc(displayDiscount(coupon?.discountType,coupon?.discountValue??0))}"
            >
          </div>

          <div class="field">
            <label for="couponAdminMin">Pedido mínimo (R$)</label>
            <input
              id="couponAdminMin"
              class="input"
              type="text" inputmode="decimal"
              value="${esc(displayDiscount('fixed',coupon?.minOrderCents??0))}"
            >
          </div>

          <div class="field">
            <label for="couponAdminMax">Limite total de usos</label>
            <input
              id="couponAdminMax"
              class="input"
              type="number"
              min="1"
              value="${esc(coupon?.maxUses ?? '')}"
              placeholder="Sem limite"
            >
          </div>

          <div class="field">
            <label for="couponAdminPerCustomer">Limite por cliente</label>
            <input
              id="couponAdminPerCustomer"
              class="input"
              type="number"
              min="1"
              value="${esc(coupon?.maxUsesPerCustomer ?? '')}"
              placeholder="Sem limite"
            >
          </div>

          <div class="field">
            <label for="couponAdminFrom">Válido a partir de</label>
            <input
              id="couponAdminFrom"
              class="input"
              type="date"
              value="${esc((coupon?.validFrom || '').slice(0,10))}"
            >
          </div>

          <div class="field">
            <label for="couponAdminUntil">Válido até (23h59 de Brasília)</label>
            <input
              id="couponAdminUntil"
              class="input"
              type="date"
              value="${esc((coupon?.validUntil || '').slice(0,10))}"
            >
          </div>

          <div class="field">
            <label for="couponAdminActive">Ativo</label>
            <select id="couponAdminActive" class="select">
              <option value="1" ${coupon?.active !== false ? 'selected' : ''}>Sim</option>
              <option value="0" ${coupon?.active === false ? 'selected' : ''}>Não</option>
            </select>
          </div>

          <div class="field">
            <label for="couponAdminMinScenes">Mínimo de cenas</label>
            <input id="couponAdminMinScenes" class="input" type="number" min="1" max="8" value="${esc(coupon?.restrictions?.minScenes ?? '')}" placeholder="Qualquer">
          </div>

          <div class="field">
            <label for="couponAdminMaxScenes">Máximo de cenas</label>
            <input id="couponAdminMaxScenes" class="input" type="number" min="1" max="8" value="${esc(coupon?.restrictions?.maxScenes ?? '')}" placeholder="Qualquer">
          </div>
        </div>

        <div class="section-block">
          <strong>Produtos permitidos</strong>
          <div class="grid two" style="margin-top:8px">
            ${(config.products || []).map(product => `
              <label class="checkline">
                <input type="checkbox" name="couponProduct" value="${esc(product.code)}" ${(coupon?.restrictions?.productCodes || []).includes(product.code) ? 'checked' : ''}>
                <span>${esc(product.name)}</span>
              </label>
            `).join('')}
          </div>
        </div>

        <div class="section-block">
          <strong>Eventos permitidos</strong>
          <div class="grid two" style="margin-top:8px">
            ${[
              ['birthday','Aniversário'],
              ['15_years','15 Anos'],
              ['wedding','Casamento'],
              ['celebration','Chá / Celebração'],
              ['other','Outro'],
            ].map(([value,label]) => `
              <label class="checkline">
                <input type="checkbox" name="couponEvent" value="${esc(value)}" ${(coupon?.restrictions?.eventTypes || []).includes(value) ? 'checked' : ''}>
                <span>${esc(label)}</span>
              </label>
            `).join('')}
          </div>
        </div>

        <div class="section-block">
          <strong>Adicionais permitidos</strong>
          <div class="grid two" style="margin-top:8px">
            ${(config.addons || []).map(addon => `
              <label class="checkline">
                <input type="checkbox" name="couponAddon" value="${esc(addon.code)}" ${(coupon?.restrictions?.addonCodes || []).includes(addon.code) ? 'checked' : ''}>
                <span>${esc(addon.name)}</span>
              </label>
            `).join('')}
          </div>
          <small class="muted">Sem seleção = vale para todos.</small>
        </div>

        <button
          id="saveCoupon"
          class="btn btn-primary"
          type="button"
          style="margin-top:16px"
        >
          Salvar cupom
        </button>
      `,
      {
        width:
          '720px',
      },
    );

  bindDiscountType('couponAdminType','couponAdminValue');
  document
    .getElementById('saveCoupon')
    .addEventListener(
      'click',
      async (event) => {
        const button =
          event.currentTarget;

        const code =
          document
            .getElementById('couponAdminCode')
            .value
            .trim()
            .toUpperCase();

        if (!code) {
          showToast('Informe o código do cupom.');
          return;
        }
        if (!/^[A-Z0-9][A-Z0-9_-]*$/.test(code)) {
          showToast('Use apenas letras, números, hífen ou underline no código do cupom.');
          document.getElementById('couponAdminCode')?.focus();
          return;
        }

        const nullableNumber =
          (id) => {
            const value =
              document
                .getElementById(id)
                .value
                .trim();

            return value
              ? Number(value)
              : null;
          };

        button.disabled =
          true;

        try {
          const nextType=document.getElementById('couponAdminType').value,nextValue=readCommercialAmount('couponAdminValue',nextType==='fixed');const nextMin=readCommercialAmount('couponAdminMin',true);
          if(!confirmDiscount(coupon,nextType,nextValue,nextMin,Number(coupon?.minOrderCents||0))){button.disabled=false;return;}
          await api(
            `/api/admin/v2/store-config/coupons/${encodeURIComponent(code)}`,
            {
              method:
                'PUT',
              body:
                JSON.stringify({
                  discountType:
                    document
                      .getElementById('couponAdminType')
                      .value,
                  discountValue: nextValue,
                  minOrderCents: nextMin,
                  maxUses:
                    nullableNumber('couponAdminMax'),
                  maxUsesPerCustomer:
                    nullableNumber('couponAdminPerCustomer'),
                  validFrom:
                    document
                      .getElementById('couponAdminFrom')
                      .value
                    || null,
                  validUntil:
                    document
                      .getElementById('couponAdminUntil')
                      .value
                    || null,
                  active:
                    document
                      .getElementById('couponAdminActive')
                      .value === '1',
                  restrictions: {
                    productCodes:
                      [
                        ...document.querySelectorAll(
                          '[name="couponProduct"]:checked',
                        ),
                      ].map(
                        input => input.value,
                      ),
                    eventTypes:
                      [
                        ...document.querySelectorAll(
                          '[name="couponEvent"]:checked',
                        ),
                      ].map(
                        input => input.value,
                      ),
                    addonCodes:
                      [
                        ...document.querySelectorAll(
                          '[name="couponAddon"]:checked',
                        ),
                      ].map(
                        input => input.value,
                      ),
                    minScenes:
                      nullableNumber(
                        'couponAdminMinScenes',
                      ),
                    maxScenes:
                      nullableNumber(
                        'couponAdminMaxScenes',
                      ),
                  },
                }),
            },
          );

          await reload();
          close();
          showToast('Cupom salvo ✓');
        } catch (error) {
          button.disabled =
            false;
          showToast(error.message);
        }
      },
    );
}

export function renderStoreCoupons(
  panel,
  config,
  reload,
  {referrals=false}={},
) {
  panel.innerHTML = `
    ${referrals?`<section class="settings-card"><div class="section-title"><div><h2>Indicação automática</h2><small>Configure uma única vez para as clientes pagas.</small></div><button type="button" class="btn btn-secondary" id="referralProgram">Configurar</button></div><p class="muted" id="referralProgramStatus">Consultando configuração…</p></section>`:''}
    <section class="settings-card">
      <div class="section-title">
        <h2>${referrals?'Cupons de indicação':'Cupons promocionais'}</h2>
        ${referrals?'':`<button
          id="newCoupon"
          class="btn btn-primary"
          type="button"
        >
          Novo cupom
        </button>`}
      </div>

      <div class="list">
        ${(config.coupons || []).filter(c=>Boolean(c.isReferral)===referrals).map(
          (coupon) => `
            <div class="row-card">
              <strong>${esc(coupon.code)}</strong>
              <small>
                ${discountLabel(coupon.discountType, coupon.discountValue)}
                • ${coupon.active ? 'ativo' : 'inativo'}
                • ${Number(coupon.useCount || 0)} uso(s)
                ${referrals&&coupon.validUntil?' • Válido até '+esc(new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo'}).format(new Date(coupon.validUntil))):''}
              </small>

              <button
                class="btn btn-ghost"
                type="button"
                data-edit-coupon="${esc(coupon.code)}"
                style="margin-top:8px"
              >
                Editar
              </button>
            </div>
          `,
        ).join('') || '<div class="empty">Nenhum cupom cadastrado.</div>'}
      </div>
    </section>
  `;

  if(referrals){
  const endpoint='/api/admin/v2/store-config/v3/referral-program';
  let referralConfig=null;
  api(endpoint).then(({result})=>{referralConfig=result;const el=panel.querySelector('#referralProgramStatus');if(el)el.textContent=result?'Ativo para novos códigos · '+discountLabel(result.discountType,result.discountValue)+' · '+result.maxUses+' usos por código · validade de 12 meses':'Ainda não configurado. Nenhum desconto será ativado sem sua definição.';}).catch(()=>{const el=panel.querySelector('#referralProgramStatus');if(el)el.textContent='Não foi possível consultar.';});
  panel.querySelector('#referralProgram').onclick=()=>{
    const close=modal('Indicação automática','<p>O código individual aparece na área da cliente após o pagamento confirmado. Os novos códigos são válidos por 12 meses após a emissão. Os existentes mantêm suas condições.</p><label>Tipo <select id="referralProgramType"><option value="percent">Percentual (%)</option><option value="fixed">Valor fixo (R$)</option></select></label><label>Desconto <input class="input" id="referralProgramValue" type="text" inputmode="decimal" value="'+esc(displayDiscount(referralConfig?.discountType,referralConfig?.discountValue))+'"></label><label>Usos por código <input class="input" id="referralProgramUses" type="number" min="1" value="'+esc(referralConfig?.maxUses??'')+'"></label><button class="btn btn-primary" id="saveReferralProgram">Salvar programa</button>',{width:'460px'});
    document.getElementById('referralProgramType').value=referralConfig?.discountType||'percent';bindDiscountType('referralProgramType','referralProgramValue');
    document.getElementById('saveReferralProgram').onclick=async e=>{
      const discountType=document.getElementById('referralProgramType').value,maxUses=Number(document.getElementById('referralProgramUses').value);let discountValue;try{discountValue=readCommercialAmount('referralProgramValue',discountType==='fixed');}catch(error){showToast(error.message);return;}
      if(!Number.isSafeInteger(discountValue)||discountValue<1||!Number.isSafeInteger(maxUses)||maxUses<1){showToast('Informe os valores.');return;}
      if(!confirm('Ativar indicação automática para clientes pagas com '+discountLabel(discountType,discountValue)+' e '+maxUses+' usos por código?'))return;
      e.currentTarget.disabled=true;try{await api(endpoint,{method:'PUT',body:JSON.stringify({discountType,discountValue,maxUses,confirmed:true})});close();await reload();showToast('Programa salvo.');}catch(error){showToast(error.message);e.currentTarget.disabled=false;}
    };
  };

  }
  document
    .getElementById('newCoupon')
    ?.addEventListener(
      'click',
      () =>
        couponEditor(
          null,
          config,
          reload,
        ),
    );

  panel
    .querySelectorAll('[data-edit-coupon]')
    .forEach(
      (button) =>
        button.addEventListener(
          'click',
          () =>
            couponEditor(
              (config.coupons || [])
                .find(
                  (item) =>
                    item.code
                    === button.dataset.editCoupon,
                ),
              config,
              reload,
            ),
        ),
    );
}
