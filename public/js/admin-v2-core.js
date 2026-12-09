import { recordAdminDiagnostic } from './admin-v2-diagnostics.js';

export const app =
  document.getElementById('adminApp');

export const authGate =
  document.getElementById('authGate');

export const viewRoot =
  document.getElementById('viewRoot');

export const viewTitle =
  document.getElementById('viewTitle');

export const viewEyebrow =
  document.getElementById('viewEyebrow');

export const modalRoot =
  document.getElementById('modalRoot');

const toast =
  document.getElementById('toast');

export const state = {
  view: 'central',
  auth: null,
  currentOrder: null,
};

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function money(cents) {
  return new Intl.NumberFormat(
    'pt-BR',
    {
      style: 'currency',
      currency: 'BRL',
    },
  ).format(
    Number(cents || 0) / 100,
  );
}

export function dateBr(value) {
  if (!value) return '';

  const date =
    /^\d{4}-\d{2}-\d{2}$/.test(value)
      ? new Date(`${value}T12:00:00Z`)
      : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return new Intl.DateTimeFormat(
    'pt-BR',
    {
      timeZone:
        /^\d{4}-\d{2}-\d{2}$/.test(value)
          ? 'UTC'
          : 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    },
  ).format(date);
}

export function dateTimeBr(value) {
  if (!value) return '';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return new Intl.DateTimeFormat(
    'pt-BR',
    {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    },
  ).format(date);
}

export async function api(path, options = {}) {
  const method = String(options.method || 'GET').toUpperCase();
  let response;
  try {
    response = await fetch(
      path,
      {
        credentials: 'same-origin',
        ...options,
        headers: {
          ...(options.body
          && !(options.body instanceof FormData)
            ? {
              'content-type':
                'application/json',
            }
            : {}),
          ...(options.headers || {}),
        },
      },
    );
  } catch (error) {
    recordAdminDiagnostic({ type: 'NETWORK', route: path, method });
    throw error;
  }

  const contentType =
    response.headers.get('content-type')
    || '';

  const data =
    contentType.includes('application/json')
      ? await response.json()
      : null;

  if (!response.ok) {
    if (response.status !== 401) {
      recordAdminDiagnostic({
        type: 'HTTP',
        route: path,
        method,
        status: response.status,
        errorId: response.headers.get('x-libri-error-id') || data?.errorId,
      });
    }
    const error =
      new Error(
        data?.error
        || data?.message
        || `Erro ${response.status}`,
      );

    error.status =
      response.status;

    error.data =
      data;

    if(response.status===401&&(data?.details?.code||data?.code)==='admin_reauthentication_required'){
      // No automatic replay of a sensitive write. Preserve the current form.
      if(confirm('Confirme sua Passkey novamente para continuar. Depois, salve a alteração outra vez.')){
        try{const {login}=await import('./admin-v2-auth.js?v=150');await login();showToast('Acesso confirmado. Salve a alteração novamente.');error.message='Acesso confirmado. Salve a alteração novamente.';}catch(e){error.message=e.message||'Não foi possível confirmar a Passkey.';}
      }
      throw error;
    }
    if (response.status === 401 && !String(path).includes('/api/admin/v2/auth/')) {
      window.dispatchEvent(
        new CustomEvent('libri-admin-unauthorized'),
      );
    }

    throw error;
  }

  return data;
}

let toastTimer;

export function showToast(message) {
  clearTimeout(toastTimer);

  toast.textContent =
    message;

  toast.classList.remove('hidden');

  toastTimer =
    setTimeout(
      () =>
        toast.classList.add('hidden'),
      2800,
    );
}

export function modal(
  title,
  html,
  {
    width = '920px',
  } = {},
) {
  const previousFocus=document.activeElement;
  modalRoot.classList.toggle('order-drawer-root',/^LIBRI-\d+\b/.test(title));
  modalRoot.innerHTML = `
    <section
      class="modal"
      style="width:min(${esc(width)},100%)"
      role="dialog"
      aria-modal="true"
    >
      <header class="modal-head">
        <h2>${esc(title)}</h2>

        <button
          class="close-btn"
          type="button"
          aria-label="Fechar"
        >
          ×
        </button>
      </header>

      <div class="modal-body">
        ${html}
      </div>
    </section>
  `;

  modalRoot.classList.remove('hidden');
  modalRoot.setAttribute('aria-hidden', 'false');

  const close = () => {
    modalRoot.classList.add('hidden');
    modalRoot.setAttribute('aria-hidden', 'true');
    modalRoot.innerHTML = '';modalRoot.classList.remove('order-drawer-root');
    if(previousFocus?.isConnected)previousFocus.focus({preventScroll:true});
  };

  modalRoot
    .querySelector('.close-btn')
    .addEventListener('click', close);

  modalRoot.onclick=event=>{if(event.target===modalRoot)close();};
  modalRoot.onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();close();}if(event.key==='Tab'){const items=[...modalRoot.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex="0"]')].filter(el=>el.getClientRects().length);if(!items.length)return;const first=items[0],last=items.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}};
  modalRoot.querySelector('.close-btn')?.focus({preventScroll:true});

  return close;
}

export function setViewMeta(title, eyebrow) {
  viewTitle.textContent =
    title;

  viewEyebrow.textContent =
    eyebrow;
}

export function loading(label = 'Carregando...') {
  viewRoot.innerHTML = `
    <div class="card admin-loading" role="status"><img src="/images/libri-emblem.png" alt="" width="44" height="44"><strong>${esc(label==='Carregando...'?'Preparando seu painel':label)}</strong><span class="admin-loading-line" aria-hidden="true"></span></div>
  `;
}

export function empty(label) {
  return `
    <div class="empty">
      ${esc(label)}
    </div>
  `;
}

export function statusClass(status) {
  if (
    [
      'ready_for_delivery',
      'finalized',
      'approved',
    ].includes(status)
  ) {
    return 'green';
  }

  if (
    [
      'balance_pending',
      'waiting_customer',
      'awaiting_urgency_decision',
    ].includes(status)
  ) {
    return 'yellow';
  }

  if (
    [
      'in_production',
      'ready_for_production',
    ].includes(status)
  ) {
    return 'blue';
  }

  return '';
}

export function bindNav(onChange) {
  document
    .querySelectorAll('[data-view]')
    .forEach(
      (button) => {
        button.addEventListener(
          'click',
          () => {
            onChange(button.dataset.view);
          },
        );
      },
    );
}

export function setBellCount(count) {
  const bubble =
    document.getElementById('bellCount');

  bubble.textContent =
    String(count || 0);

  bubble.classList.toggle(
    'hidden',
    !count,
  );
}
