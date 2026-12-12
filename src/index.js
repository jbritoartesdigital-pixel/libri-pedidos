import {orderShareInfo,orderShareMeta,renderOrderSharePng} from './lib/v3-order-share.js';
import {serveCalendarFeed} from './lib/v3-calendar-feed.js';
import {
  fail,
  json,
} from './lib/http.js';

/* ==================================================
   ADMIN V2 | PASSKEY
================================================== */

import {
  requireAdminPasskeyAuth,
  requireRecentAdminSession,
  adminSessionActor,
} from './lib/v2-admin-passkey.js';

import {
  handleAdminPasskeyV2Api,
} from './routes/admin-passkey-v2.js';

import {
  handleAdminV2CoreApi,
} from './routes/admin-v2-core.js';

import {
  handleAdminAgendaV2Api,
} from './routes/admin-agenda-v2.js';

import {
  handleAdminFinanceV2Api,
} from './routes/admin-finance-v2.js';

import {
  handleAdminNotificationsV2Api,
} from './routes/admin-notifications-v2.js';

import {
  handleAdminOrderZipV2Api,
} from './routes/admin-order-zip-v2.js';

import {
  handleAdminOrdersV2Api,
} from './routes/admin-orders-v2.js';
import { handleAdminBriefingV2Api } from './routes/admin-briefing-v2.js';


import {
  handleAdminStoreConfigV2Api,
} from './routes/admin-store-config-v2.js';

import {
  handleAdminContractsV2Api,
} from './routes/admin-contracts-v2.js';
import { handleAdminBlackLibriV2Api } from './routes/admin-black-libri-v2.js';

/* ==================================================
   CLIENTE V2
================================================== */

import {
  handlePublicV2Api,
} from './routes/public-v2.js';

import {
  handlePublicManualOrderV2Api,
} from './routes/public-manual-order-v2.js';

import {
  handleCustomerAreaV2Api,
} from './routes/customer-area-v2.js';

import {
  handleCustomerPreviewV2Api,
} from './routes/customer-preview-v2.js';

import {
  handleCustomerContractsV2Api,
} from './routes/customer-contracts-v2.js';

import { runV2Scheduler } from './lib/v2-scheduler.js';
import {guardV3LegacyAdmin,guardV3LegacyCustomer} from './lib/v3-legacy-guard.js';
import {handleCustomerBriefingV3Api,handleAdminBriefingV3Api} from './routes/briefing-v3.js';
import { handleAdminAtelieV3Api } from './routes/admin-atelie-v3.js';
import { handlePublicCartV3Api } from './routes/public-cart-v3.js';

/* ==================================================
   LIBRI CONVITES
   PORTAL DE PEDIDOS
   WORKER PRINCIPAL
================================================== */

const V2_PRODUCT_PATHS =
  new Set([
    '/pedido/cinematografico-video',
    '/pedido/cinematografico-interativo',
    '/pedido/interativo',
    '/pedido/interativo-animado',
    '/pedido/interativo-gif',
    '/pedido/livro',
    '/pedido/infinito',
  ]);

function isClientV2Page(
  pathname,
) {
  if (
    pathname === '/pedido'
    || pathname === '/pedido/'
  ) {
    return true;
  }

  const normalized =
    pathname.endsWith('/')
      ? pathname.slice(
        0,
        -1,
      )
      : pathname;

  if (
    V2_PRODUCT_PATHS.has(
      normalized,
    )
  ) {
    return true;
  }

  if (
    /^\/pedido\/manual\/ord_[a-f0-9]{36}\/?$/
      .test(
        pathname,
      )
  ) {
    return true;
  }

  return /^\/meu-pedido\/ord_[a-f0-9]{36}\/?$/
    .test(
      pathname,
    );
}

function isAdminV2Page(
  pathname,
) {
  return pathname === '/admin-v2'
    || pathname === '/admin-v2/';
}

function redirectTo(
  request,
  pathname,
) {
  const target =
    new URL(
      request.url,
    );

  target.pathname =
    pathname;

  target.search = '';

  return Response.redirect(
    target.toString(),
    308,
  );
}

function isLegacyPublicApi(
  pathname,
) {
  return (
    pathname === '/api/catalog'
    || pathname === '/api/terms/current'
    || pathname === '/api/quote'
    || pathname === '/api/orders'
    || pathname.startsWith('/api/orders/')
    || pathname === '/api/drafts'
    || pathname.startsWith('/api/drafts/')
  );
}

async function serveStaticShell(
  request,
  env,
  assetPath,
) {
  if (
    request.method !== 'GET'
    && request.method !== 'HEAD'
  ) {
    return fail(
      'Método não permitido.',
      405,
    );
  }

  const assetUrl =
    new URL(
      request.url,
    );

  assetUrl.pathname =
    assetPath;

  assetUrl.search = '';

  const assetRequest =
    new Request(
      assetUrl.toString(),
      {
        method:
          'GET',

        headers:
          request.headers,
      },
    );

  const response =
    await env.ASSETS.fetch(
      assetRequest,
    );

  const headers =
    new Headers(
      response.headers,
    );

  headers.set(
    'cache-control',
    'no-store, max-age=0',
  );

  headers.set(
    'x-content-type-options',
    'nosniff',
  );

  if (
    request.method === 'HEAD'
  ) {
    return new Response(
      null,
      {
        status:
          response.status,

        statusText:
          response.statusText,

        headers,
      },
    );
  }

  return new Response(
    response.body,
    {
      status:
        response.status,

      statusText:
        response.statusText,

      headers,
    },
  );
}

// Encapsula apenas falhas 5xx administrativas. Não registra dados, body ou URL do pedido.
function withAdminErrorId(response) {
  if (response.status < 500 || response.headers.has('x-libri-error-id')) {
    return response;
  }
  const errorId = 'ERR-' + crypto.randomUUID()
    .replace(/-/g, '').slice(0, 12).toUpperCase();
  console.error('Admin V2 HTTP failure', errorId, 'status', response.status);
  const headers = new Headers(response.headers);
  headers.set('x-libri-error-id', errorId);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function handleAdminV2Api(
  request,
  env,
  url,
) {
  /*
   * As rotas de autenticação precisam estar acessíveis
   * antes da proteção geral. Cada rota sensível dentro
   * de /auth valida a própria sessão quando necessário.
   */
  if (
    url.pathname
      .startsWith(
        '/api/admin/v2/auth/',
      )
  ) {
    const authResponse =
      await handleAdminPasskeyV2Api(
        request,
        env,
        url,
      );

    return authResponse
      || fail(
        'Rota de autenticação V2 não encontrada.',
        404,
      );
  }

  const authFailure =
    await requireAdminPasskeyAuth(
      request,
      env,
    );

  if (
    authFailure
  ) {
    return authFailure;
  }

  const sensitive=request.method!=='GET'&&request.method!=='HEAD'&&(/^\/api\/admin\/v2\/store-config\//.test(url.pathname)||/^\/api\/admin\/v2\/storage\/retention\/.+\/purge$/.test(url.pathname)||/^\/api\/admin\/v2\/finance\//.test(url.pathname)||/^\/api\/admin\/v2\/orders\/LIBRI-\d+\/(?:v3\/(?:finance|cancellation|revision|revisions)\/|legacy-price$|reconcile-payment$|edit(?:\/release-checkout)?$)/.test(url.pathname));
  let auditId=null;
  if(sensitive){
    // A confirmed incoming Pix is a bookkeeping entry, not a transfer/refund.
    // Keep authenticated session, confirmation, idempotency and sensitive audit.
    let receipt=request.method==='POST'&&/^\/api\/admin\/v2\/orders\/LIBRI-\d+\/v3\/finance\/(pix|balance)$/.test(url.pathname);
    if(request.method==='POST'&&url.pathname==='/api/admin/v2/finance/payments'){
      // The legacy endpoint also accepts refunds; those still require recent authentication.
      try{const input=await request.clone().json();receipt=['deposit','balance','full_payment'].includes(input?.paymentType);}catch{receipt=false;}
    }
    if(!receipt){const fresh=await requireRecentAdminSession(request,env);if(fresh)return fresh;}
    const actor=await adminSessionActor(request,env);
    const audit=await env.DB.prepare('INSERT INTO v2_admin_sensitive_audit(route,method,session_id,device_label,occurred_at) VALUES(?,?,?,?,?)').bind(url.pathname,request.method,actor?.sessionId??null,actor?.deviceLabel??null,new Date().toISOString()).run();auditId=audit.meta?.last_row_id||null;
  }
  const audited=async response=>{if(auditId)try{await env.DB.prepare('UPDATE v2_admin_sensitive_audit SET response_status=? WHERE id=?').bind(response.status,auditId).run();}catch{/* Do not replay a completed write when audit finalization fails. */}return response;};
  const v3=await handleAdminBriefingV3Api(request,env,url);
  if(v3)return audited(v3);
  const guarded=await guardV3LegacyAdmin(request,env.DB,url);
  if(guarded)return audited(guarded);
  const handlers = [
    handleAdminV2CoreApi,
    handleAdminAgendaV2Api,
    handleAdminFinanceV2Api,
    handleAdminNotificationsV2Api,
    handleAdminOrderZipV2Api,
    handleAdminOrdersV2Api,
    handleAdminBriefingV2Api,
    handleAdminStoreConfigV2Api,
    handleAdminAtelieV3Api,
    handleAdminContractsV2Api,
    handleAdminBlackLibriV2Api,
  ];

  for (
    const handler
    of handlers
  ) {
    const response =
      await handler(
        request,
        env,
        url,
      );

    if (
      response
    ) {
      return audited(response);
    }
  }

  return audited(fail('Rota administrativa V2 não encontrada.',404));
}

async function handleCustomerV2Api(
  request,
  env,
  url,
) {
  /*
   * As rotas mais específicas vêm antes do núcleo público
   * para evitar que a área privada fique acoplada ao checkout.
   */
  const v3=await handleCustomerBriefingV3Api(request,env,url);
  if(v3)return v3;
  const guarded=await guardV3LegacyCustomer(request,env.DB,url);
  if(guarded)return guarded;
  const handlers = [
    handleCustomerAreaV2Api,
    handleCustomerPreviewV2Api,
    handleCustomerContractsV2Api,
    handlePublicManualOrderV2Api,
    handlePublicV2Api,
  ];

  for (
    const handler
    of handlers
  ) {
    const response =
      await handler(
        request,
        env,
        url,
      );

    if (
      response
    ) {
      return response;
    }
  }

  return fail(
    'Rota V2 não encontrada.',
    404,
  );
}

const app = {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(runV2Scheduler(env).then(result => {
      console.log('V2 scheduler', JSON.stringify(result));
    }));
  },
  async fetch(
    request,
    env,
    ctx,
  ) {
    const url =
      new URL(
        request.url,
      );

    /* ==================================================
       API
    ================================================== */

    if (
      url.pathname
        .startsWith(
          '/api/',
        )
    ) {
      try {
        /* ==================================================
           ADMIN V2
        ================================================== */

        if (
          url.pathname
            .startsWith(
              '/api/admin/v2/',
            )
        ) {
          return withAdminErrorId(await handleAdminV2Api(
            request,
            env,
            url,
          ));
        }

        /* ==================================================
           ADMIN V1 | APOSENTADO
        ================================================== */

        if (
          url.pathname
            .startsWith(
              '/api/admin/',
            )
        ) {
          return fail(
            'O Admin antigo foi aposentado. Use /admin-v2.',
            410,
            {
              redirect:
                '/admin-v2',
            },
          );
        }

        // Cotação de carrinho V3 isolada. NUNCA executa pagamento.
        if(url.pathname.startsWith('/api/v3/calendar/'))return await serveCalendarFeed(request,env.DB,url);
        if(url.pathname.startsWith('/api/v3/')) {
          const result=await handlePublicCartV3Api(request,env,url);
          return result || fail('Rota V3 não encontrada.',404);
        }

        /* ==================================================
           CLIENTE / PÚBLICO V2
        ================================================== */

        if (
          url.pathname
            .startsWith(
              '/api/v2/',
            )
        ) {
          return await handleCustomerV2Api(
            request,
            env,
            url,
          );
        }

        /* ==================================================
           PÚBLICO V1 | APOSENTADO
        ================================================== */

        if (
          isLegacyPublicApi(
            url.pathname,
          )
        ) {
          return fail(
            'O portal antigo foi aposentado. Use /pedido.',
            410,
            {
              redirect:
                '/pedido',
            },
          );
        }

        return fail(
          'Rota não encontrada.',
          404,
        );
      } catch (
        error
      ) {
        // ID não contém dados pessoais. Permite correlacionar o relatório
        // do Admin com uma falha inesperada nos logs do Cloudflare.
        const errorId = 'ERR-' + crypto.randomUUID()
          .replace(/-/g, '').slice(0, 12).toUpperCase();
        console.error('API error', errorId, error);

        return json(
          {
            ok:
              false,

            error:
              'Não foi possível concluir esta ação agora.',

            errorId,

            devMessage:
              env.ENVIRONMENT
                === 'development'
                ? String(
                  error?.stack
                  || error,
                )
                : undefined,
          },
          500,
          { 'x-libri-error-id': errorId },
        );
      }
    }

    /* ==================================================
       REDIRECIONAMENTOS DO PORTAL LEGADO
    ================================================== */

    if (
      [
        '/',
        '/index.html',
      ].includes(
        url.pathname,
      )
    ) {
      // Preserve only public marketing tags; all other legacy parameters stay excluded.
      const target=new URL('/pedido',url.origin);
      for(const key of ['utm_source','utm_medium','utm_campaign','utm_content','utm_term','gclid','fbclid']){
        const value=url.searchParams.get(key);if(value&&value.length<=180)target.searchParams.set(key,value);
      }
      return Response.redirect(target.toString(),308);
    }

    if (
      [
        '/admin',
        '/admin/',
        '/admin.html',
      ].includes(
        url.pathname,
      )
    ) {
      return redirectTo(
        request,
        '/admin-v2',
      );
    }

    /* ==================================================
       SHELL VISUAL V2
    ================================================== */

    if (
      isAdminV2Page(
        url.pathname,
      )
    ) {
      return serveStaticShell(
        request,
        env,
        '/admin-v2.html',
      );
    }

    // V3 is the main storefront only after release. Explicit legacy links, simulations,
    // product paths and private customer/admin paths are preserved.
    if (env.LIBRI_V3_CHECKOUT_ENABLED==='true'&&['/pedido','/pedido/'].includes(url.pathname)&&url.searchParams.get('versao')!=='2'&&(![...url.searchParams.keys()].some(k=>!/^utm_|^(gclid|fbclid|ref)$/.test(k))||url.searchParams.has('catalogo')||url.searchParams.has('lojaEtapa'))) {
      return serveStaticShell(request,env,'/client-v3.html');
    }
    // Existing public model links now enter the storefront, not the old wizard.
    // Do not touch private order URLs or explicit V2/simulation links.
    const commercialModels={
      '/pedido/cinematografico-video':'cinematic_video',
      '/pedido/cinematografico-interativo':'cinematic_interactive',
      '/pedido/interativo':'interactive_essential',
      '/pedido/interativo-animado':'interactive_animated',
      '/pedido/interativo-gif':'interactive_gif',
      '/pedido/livro':'book',
      '/pedido/infinito':'infinite',
      '/pedido/premium':'premium'
    };
    const commercialModel=commercialModels[url.pathname.replace(/\/$/,'')];
    if(env.LIBRI_V3_CHECKOUT_ENABLED==='true'&&commercialModel&&url.searchParams.get('versao')!=='2'&&!url.searchParams.has('simular')&&['GET','HEAD'].includes(request.method)){
      const target=new URL(url);
      target.pathname='/loja';
      target.searchParams.set('modelo',commercialModel);
      target.searchParams.delete('fluxo');
      target.searchParams.delete('catalogo');
      target.searchParams.delete('lojaEtapa');
      target.searchParams.delete('sacola');
      return new Response(null,{status:302,headers:{location:target.toString(),'cache-control':'no-store, max-age=0'}});
    }
    // Dedicated V3 routes remain valid.
    if (['/loja','/loja/','/pedido-v3','/pedido-v3/'].includes(url.pathname)) {
      return serveStaticShell(request, env, '/client-v3.html');
    }

    // Private order link previews contain only the shareable coupon, never the customer name or event details.
    const shareImage=url.pathname.match(/^\/meu-pedido\/(ord_[a-f0-9]{36})\/preview\.png$/);
    const sharePage=url.pathname.match(/^\/meu-pedido\/(ord_[a-f0-9]{36})\/?$/);
    if(shareImage&&['GET','HEAD'].includes(request.method)){
      const info=await orderShareInfo(env.DB,shareImage[1],url.searchParams.get('entrega')==='2');
      return new Response(request.method==='HEAD'?null:await renderOrderSharePng(info),{headers:{'content-type':'image/png','cache-control':'private, no-store, max-age=0'}});
    }
    if(sharePage&&request.method==='GET'){
      const shell=await serveStaticShell(request,env,'/client-v2.html');
      if(!shell.ok)return shell;
      const info=await orderShareInfo(env.DB,sharePage[1],url.searchParams.get('entrega')==='2');
      const html=await shell.text(),headers=new Headers(shell.headers);
      headers.delete('content-length');headers.delete('etag');headers.delete('content-encoding');
      return new Response(html.replace('</head>',orderShareMeta(info,sharePage[1])+'\n</head>'),{status:shell.status,headers});
    }

    if (
      isClientV2Page(
        url.pathname,
      )
    ) {
      return serveStaticShell(
        request,
        env,
        '/client-v2.html',
      );
    }

    /* ==================================================
       ARQUIVOS ESTÁTICOS
    ================================================== */

    return env.ASSETS.fetch(
      request,
    );
  },
};



export default {...app,async fetch(request,env,ctx){const response=await app.fetch(request,env,ctx);const headers=new Headers(response.headers);headers.set('x-content-type-options','nosniff');headers.set('referrer-policy','no-referrer');const path=new URL(request.url).pathname;if(/^\/(?:meu-pedido(?:\/|$)|admin(?:-v2)?(?:[/.]|$)|api\/(?:admin|v2\/(?:customer-area|manual-order|urgency))(?:\/|$))/.test(path)){headers.set('cache-control','private, no-store, max-age=0');headers.set('x-robots-tag','noindex, nofollow');}return new Response(response.body,{status:response.status,statusText:response.statusText,headers});}};
