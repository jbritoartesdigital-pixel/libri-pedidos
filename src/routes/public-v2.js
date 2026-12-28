import {publicSelectionIssue,publicProductAllowed,REMINDER_PRODUCT} from '../../public/js/libri-public-assortment.js';
import {loadPublicStorefront} from '../lib/v3-storefront-settings.js';
import {restrictPublicMomentsCatalog,containsPrivateMomentsAddon,PRIVATE_MOMENTS_MESSAGE} from '../lib/public-moments-catalog.js';
import {safeLinkStoreOrder} from '../lib/v3-store-funnel.js';
import {syncV3SupplementPayment} from '../lib/v3-supplement-payment.js';
import {
  fail,
  json,
  readJson,
  normalizeWhatsapp,
} from '../lib/http.js';
import { blackLibriOperational, blackLibriStatus, revealBlackLibri, reservedBlackLibriForCheckout, applyBlackLibriToQuote } from '../lib/v2-black-libri.js';

import {
  loadV2Catalog,
} from '../lib/v2-catalog.js';
import { listAteliePackages } from '../lib/v3-atelie-catalog.js';
import { productionDaysForQuote } from '../lib/v3-production-policy.js';
import { buildV2BriefingSimulationSchema } from '../lib/v2-customer-area.js';

import {
  calculateCommercialV2Quote,
} from '../lib/v2-commercial-pricing.js';

import {
  findV2DeliveryOptions,
} from '../lib/v2-agenda.js';

import {
  requestV2UrgencyReview,
  resumeV2Payment,
  startV2Checkout,
  V2CheckoutError,
} from '../lib/v2-checkout.js';

import {
  syncMercadoPagoOrder,
  validateMercadoPagoWebhook,
} from '../lib/v2-mercadopago.js';

// Only the public business contact is exposed, never other Admin settings.
// Expose only explicitly configured business contact fields, never address or CPF.
async function publicStoreContact(db) {
  const rows=await db.prepare("SELECT key,value FROM v2_settings WHERE key IN ('company_email','company_city','company_state','company_document','company_business_hours')").all();
  const s=Object.fromEntries((rows.results||[]).map(x=>[x.key,String(x.value||'').trim()]));
  const email=/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s.company_email||'')?s.company_email.slice(0,160):'';
  const doc=(s.company_document||'').replace(/\D/g,'');
  const cnpj=doc.length===14?doc.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/,'$1.$2.$3/$4-$5'):'';
  return {email,city:(s.company_city||'').slice(0,80),state:(s.company_state||'').slice(0,40),hours:(s.company_business_hours||'').slice(0,120),cnpj};
}

async function publicStoreWhatsapp(db) {
  const row = await db.prepare("SELECT value FROM v2_settings WHERE key='libri_whatsapp' LIMIT 1").first();
  const phone = String(row?.value || '').replace(/\D/g, '');
  return /^[1-9]\d{9,14}$/.test(phone) ? phone : null;
}

function cleanPublicGalleryCode(
  value,
) {
  return String(
    value
    || '',
  )
    .trim()
    .slice(
      0,
      120,
    );
}

async function listPublicV2Gallery(
  env,
  url,
) {
  const productCode =
    cleanPublicGalleryCode(
      url.searchParams
        .get(
          'productCode',
        ),
    );

  const eventType =
    cleanPublicGalleryCode(
      url.searchParams
        .get(
          'eventType',
        ),
    );

  const strictEvent=url.searchParams.get('strictEvent')==='1'&&!!eventType;
  const showcase=url.searchParams.get('showcase')==='1';
  const result =
    await env.DB
      .prepare(
        `
          SELECT
            id,
            product_code,
            event_type,
            theme_label,
            preview_r2_key,
            media_r2_key,
            external_url,
            media_type,
            caption
          FROM v2_gallery_items
          WHERE
            active = 1
            AND (? = 0 OR authorization_confirmed_at IS NOT NULL)
            AND (
              ? = ''
              OR product_code = ?
            )
            AND (
              ? = ''
              OR (? = 0 AND (event_type IS NULL OR event_type = ''))
              OR event_type = ?
            )
          ORDER BY
            sort_order,
            id
          LIMIT 60
        `,
      )
      .bind(
        showcase?1:0,
        productCode,
        productCode,
        eventType,
        strictEvent?1:0,
        eventType,
      )
      .all();

  return (
    result.results
    || []
  )
    .map(
      (row) => ({
        id:
          row.id,

        productCode:
          row.product_code,

        eventType:
          row.event_type
          || '',

        themeLabel:
          row.theme_label
          || '',

        mediaType:
          row.media_type
          || (
            row.media_r2_key
              ? 'image'
              : 'external'
          ),

        caption:
          row.caption
          || '',

        previewPath:
          row.preview_r2_key
            ? `/api/v2/gallery/${
              row.id
            }/preview`
            : '',

        mediaPath:
          row.media_r2_key
            ? `/api/v2/gallery/${
              row.id
            }/media`
            : '',

        externalUrl:
          /^https:\/\//i
            .test(
              row.external_url
              || '',
            )
            ? row.external_url
            : '',

        url:
          /^https:\/\//i
            .test(
              row.external_url
              || '',
            )
            ? row.external_url
            : '',
      }),
    );
}

async function streamPublicV2Gallery(
  env,
  id,
  kind,
) {
  if (!env.FILES) {
    return fail(
      'Galeria indisponível.',
      503,
    );
  }

  const numericId =
    Number.parseInt(
      id,
      10,
    );

  if (
    !Number.isInteger(
      numericId,
    )
    || numericId <= 0
  ) {
    return fail(
      'Item da galeria não encontrado.',
      404,
    );
  }

  const field =
    kind
    === 'preview'
      ? 'preview_r2_key'
      : 'media_r2_key';

  const row =
    await env.DB
      .prepare(
        `
          SELECT
            ${
              field
            } AS r2_key
          FROM v2_gallery_items
          WHERE
            id = ?
            AND active = 1
          LIMIT 1
        `,
      )
      .bind(
        numericId,
      )
      .first();

  if (
    !row
    || !row.r2_key
  ) {
    return fail(
      'Mídia não encontrada.',
      404,
    );
  }

  const object =
    await env.FILES
      .get(
        row.r2_key,
      );

  if (!object) {
    return fail(
      'Mídia não encontrada.',
      404,
    );
  }

  const headers =
    new Headers();

  object.writeHttpMetadata(
    headers,
  );

  headers.set(
    'cache-control',
    'public, max-age=3600',
  );

  headers.set(
    'content-disposition',
    'inline',
  );

  headers.set(
    'x-content-type-options',
    'nosniff',
  );

  return new Response(
    object.body,
    {
      headers,
    },
  );
}

async function readActiveV2Terms(
  db,
) {
  return db
    .prepare(
      `
        SELECT
          version,
          body,
          content_hash,
          published_at
        FROM v2_terms_versions
        WHERE active = 1
        ORDER BY published_at DESC
        LIMIT 1
      `,
    )
    .first();
}

function requestError(
  error,
) {
  if (
    error
    instanceof V2CheckoutError
  ) {
    return fail(
      error.message,
      error.status,
      {
        code:
          error.code,

        ...(
          error.details
            ? {
              details:
                error.details,
            }
            : {}
        ),
      },
    );
  }

  return fail(
    String(
      error?.message
      || 'Confira os dados enviados.',
    ),
    422,
  );
}

export async function handlePublicV2Api(
  request,
  env,
  url,
) {
  const method =
    request.method
      .toUpperCase();

  const path =
    url.pathname;

  /* ==================================================
     WEBHOOK MERCADO PAGO
  ================================================== */

  if (
    method === 'POST'
    && path
      === '/api/v2/payments/mercado-pago/webhook'
  ) {
    let body = {};

    try {
      body =
        await request
          .json();
    } catch {
      body = {};
    }

    const valid =
      await validateMercadoPagoWebhook(
        request,
        env,
        url,
        body,
      );

    if (!valid) {
      return fail(
        'Assinatura de webhook inválida.',
        401,
      );
    }

    const providerOrderId =
      String(
        url.searchParams
          .get(
            'data.id',
          )
        || url.searchParams
          .get(
            'data_id',
          )
        || body
          ?.data
          ?.id
        || '',
      )
        .trim();

    if (
      body
        ?.type
      && body.type
        !== 'order'
    ) {
      return json({
        ok: true,
        ignored: true,
      });
    }

    if (!providerOrderId) {
      return fail(
        'Order do Mercado Pago não informada.',
        422,
      );
    }

    /*
     * Não confiamos no status vindo no webhook.
     * Consultamos a Order diretamente no Mercado Pago.
     */
    const supplement=await syncV3SupplementPayment(env,providerOrderId);
    const result=supplement.found?supplement:await syncMercadoPagoOrder(env,providerOrderId);

    return json({
      ok: true,
      result,
    });
  }

  /* ==================================================
     GALERIA PÚBLICA V2
  ================================================== */

  if (
    method === 'GET'
    && path
      === '/api/v2/gallery'
  ) {
    return json({
      ok:
        true,

      items:
        await listPublicV2Gallery(
          env,
          url,
        ),
    });
  }

  const galleryContentMatch =
    path.match(
      /^\/api\/v2\/gallery\/(\d+)\/(media|preview)$/,
    );

  if (
    method === 'GET'
    && galleryContentMatch
  ) {
    return streamPublicV2Gallery(
      env,
      galleryContentMatch[1],
      galleryContentMatch[2],
    );
  }

  // Nova categoria na vitrine V3: apenas apresentação, sem preços nem checkout.
  // Nunca expõe rascunhos internos ao público.
  if (method === 'GET' && path === '/api/v2/atelie/catalog') {
    return json({
      ok:true,
      packages:await listAteliePackages(env.DB),
      purchaseAvailable:false
    });
  }

  // Public commercial projection: read-only prices from the same active catalogue.
  // No operational settings, internal capacity, discounts or customer data.
  if (method === 'GET' && path === '/api/v2/commercial-catalog') {
    const codes = new Set(['cinematic_video','cinematic_interactive','interactive_essential','interactive_gif','interactive_animated','book','infinite','premium']);
    const catalog = await loadV2Catalog(env.DB);
    const products = catalog.products.filter(p=>codes.has(p.code)&&p.variants.length&&(!url.searchParams.has('eventType')||publicProductAllowed(p.code,url.searchParams.get('eventType'),url.searchParams.get('eventSubtype')))).map(p=>({
      code:p.code, name:p.code===REMINDER_PRODUCT?'Lembrete Animado':p.name, shortDescription:p.code===REMINDER_PRODUCT?'Experiência complementar para relembrar o evento.':p.shortDescription, pricingMode:p.pricingMode,
      variants:p.variants.map(v=>({code:v.code,label:v.label,sceneCount:v.sceneCount,priceCents:v.priceCents}))
    }));
    const origin=request.headers.get('origin');
    const headers={Vary:'Origin'};
    if(origin==='https://libriconvites.com.br'||origin==='https://www.libriconvites.com.br')headers['Access-Control-Allow-Origin']=origin;
    return json({ok:true,products},200,headers);
  }

  /* ==================================================
     CATÁLOGO V2
  ================================================== */

  if (
    method === 'GET'
    && path
      === '/api/v2/catalog'
  ) {
    const catalog =
      await loadV2Catalog(
        env.DB,
      );

    // A loja V2 continua exclusiva dos convites. Ateliê é comprado pela V3.
    catalog.products=catalog.products.filter(p=>!p.code.startsWith('atelie_'));
    return json({
      ok: true,
      catalog: restrictPublicMomentsCatalog(catalog),
      storeWhatsapp: await publicStoreWhatsapp(env.DB),
      storefront: await loadPublicStorefront(env.DB),
      storeContact: await publicStoreContact(env.DB),
    });
  }

  /* ==================================================
     BRIEFING PREVIEW (SEM PEDIDOS / SEM PAGAMENTO)
  ================================================== */
  if (method === 'POST' && path === '/api/v2/briefing-simulation') {
    try {
      // A schema-only preview. Never call any order, payment or storage API.
      const size = Number(request.headers.get('content-length') || 0);
      if (size > 16000) return fail('Dados da simulação muito grandes.', 413);
      const body = await readJson(request);
      if (JSON.stringify(body).length > 16000) {
        return fail('Dados da simulação muito grandes.', 413);
      }
      const catalog = await loadV2Catalog(env.DB);
      const product = catalog.products.find(item => item.code === body.productCode && !item.code.startsWith('atelie_'));
      if (!product) return fail('Formato não encontrado.', 404);
      const requested = Array.isArray(body.addonCodes) ? body.addonCodes : [];
      if (requested.length > 25) return fail('Seleção de adicionais inválida.', 422);
      const addons = requested.map(code => catalog.addons.find(item => item.code === code));
      if (addons.some(item => !item)) return fail('Adicional não encontrado.', 422);
      const schema = buildV2BriefingSimulationSchema({
        product,
        eventType: body.eventType,
        addons,
        data: body.data || {},
      });
      return json({ ok: true, simulation: true, schema });
    } catch (error) {
      return fail(error?.message || 'Não foi possível visualizar o briefing.', 422);
    }
  }

  /* ==================================================
     TERMOS V2
  ================================================== */

  if (
    method === 'GET'
    && path
      === '/api/v2/terms/current'
  ) {
    const terms =
      await readActiveV2Terms(
        env.DB,
      );

    if (!terms) {
      return fail(
        'Termos V2 ainda não configurados.',
        503,
      );
    }

    return json({
      ok: true,
      terms: {
        version:
          terms.version,

        body:
          terms.body,

        contentHash:
          terms.content_hash,

        publishedAt:
          terms.published_at,
      },
    });
  }

  /* ==================================================
     COTAÇÃO V2
  ================================================== */

  if (
    method === 'POST'
    && path
      === '/api/v2/quote'
  ) {
    try {
      const body =
        await readJson(
          request,
        );

      if (containsPrivateMomentsAddon(body.selection)) return fail(PRIVATE_MOMENTS_MESSAGE,422);
      const quote =
        await calculateCommercialV2Quote(
          env.DB,
          body.selection
          || {},
          {
            eventType:
              body.eventType
              || null,
          },
        );

      const issue=publicSelectionIssue([{productCode:quote.product.code,addonCodes:body.selection?.addonCodes}],body.eventType,body.eventSubtype);if(issue)return fail(issue,422);
      if(quote.product.code===REMINDER_PRODUCT)quote.product.name='Lembrete Animado';
      return json({
        ok: true,
        quote,
      });
    } catch (
      error
    ) {
      return requestError(
        error,
      );
    }
  }

  /* ==================================================
     JANELAS DE ENTREGA V2
  ================================================== */

  if (
    method === 'POST'
    && path
      === '/api/v2/delivery-options'
  ) {
    try {
      const body =
        await readJson(
          request,
        );

      if (containsPrivateMomentsAddon(body.selection)) return fail(PRIVATE_MOMENTS_MESSAGE,422);
      const quote =
        await calculateCommercialV2Quote(
          env.DB,
          body.selection
          || {},
          {
            eventType:
              body.eventType
              || null,
          },
        );

      const issue=publicSelectionIssue([{productCode:quote.product.code,addonCodes:body.selection?.addonCodes}],body.eventType,body.eventSubtype);if(issue)return fail(issue,422);
      const delivery =
        await findV2DeliveryOptions(
          env.DB,
          {
            eventDate:
              body.eventDate,

            pointsUnits:
              quote.pointsUnits,
            productionDays: productionDaysForQuote(quote),

            limit:
              body.limit
              || 5,
          },
        );

      return json({
        ok: true,

        delivery,

        summary: {
          productCode:
            quote.product
              .code,

          variantCode:
            quote.variant
              .code,

          totalCents:
            quote.totalCents,
        },
      });
    } catch (
      error
    ) {
      return requestError(
        error,
      );
    }
  }

  /* ==================================================
     SOLICITAR ANÁLISE DE URGÊNCIA V2
  ================================================== */

  if (
    method === 'POST'
    && path
      === '/api/v2/urgency/request'
  ) {
    try {
      const body =
        await readJson(
          request,
        );

      const result =
        await requestV2UrgencyReview(
          request,
          env,
          body,
        );

      return json(
        result,
        201,
      );
    } catch (
      error
    ) {
      return requestError(
        error,
      );
    }
  }

  /* ==================================================
     PAGAR URGÊNCIA APROVADA V2
  ================================================== */

  const urgencyCheckoutMatch =
    path.match(
      /^\/api\/v2\/urgency\/(ord_[a-f0-9]{36})\/checkout$/,
    );

  if (
    method === 'POST'
    && urgencyCheckoutMatch
  ) {
    try {
      const body =
        await readJson(
          request,
        );

      const result =
        await resumeV2Payment(
          request,
          env,
          urgencyCheckoutMatch[1],
          body,
        );

      return json(
        result,
        201,
      );
    } catch (
      error
    ) {
      return requestError(
        error,
      );
    }
  }

  /* ==================================================
     INICIAR CHECKOUT V2
  ================================================== */

  if (
    method === 'POST'
    && path
      === '/api/v2/checkout/start'
  ) {
    try {
      const body =
        await readJson(
          request,
        );

      if (containsPrivateMomentsAddon(body.selection)) return fail(PRIVATE_MOMENTS_MESSAGE,422);
      const result =
        await startV2Checkout(
          request,
          env,
          body,
        );

      if(body.storeJourneyId&&result.order?.publicToken){try{const row=await env.DB.prepare('SELECT id FROM v2_orders WHERE public_token=?').bind(result.order.publicToken).first();if(row)await safeLinkStoreOrder(env.DB,body.storeJourneyId,row.id);}catch{}}
      return json(
        result,
        201,
      );
    } catch (
      error
    ) {
      return requestError(
        error,
      );
    }
  }

  // Tratamento isolado para os erros conhecidos da promoção.
  const blackLibriError = error => {
    const expected=[409,422,503].includes(Number(error?.status));
    return fail(expected ? error.message : 'Não foi possível acessar a Black Libri agora.',
      expected ? Number(error.status) : 503,
      {code:expected ? (error.code||'black_libri_error') : 'black_libri_unavailable'});
  };
  // BLACK LIBRI: não ativar sem campanha aprovada.
  if (method === 'GET' && path === '/api/v2/black-libri/info') {
    return json({ ok:true, enabled:await blackLibriOperational(env) });
  }
  if (method === 'POST' && path === '/api/v2/black-libri/status') {
    try {
      const body = await readJson(request);
      return json(await blackLibriStatus(env, body.customer));
    } catch (error) { return blackLibriError(error); }
  }
  if (method === 'POST' && path === '/api/v2/black-libri/reveal') {
    try {
      const body = await readJson(request);
      return json(await revealBlackLibri(env, body.customer, body.clientRequestId));
    } catch (error) { return blackLibriError(error); }
  }
  if (method === 'POST' && path === '/api/v2/black-libri/preview') {
    try {
      const body = await readJson(request);
      if (!(await blackLibriOperational(env))) return fail('Campanha indisponível.',409);
      const whatsapp = normalizeWhatsapp(body.customer?.whatsapp);
      const customer = await env.DB.prepare('SELECT id FROM v2_customers WHERE whatsapp=? LIMIT 1')
        .bind(whatsapp).first();
      const standard = await calculateCommercialV2Quote(env.DB,body.selection||{},{
        customerId:customer?.id||null,eventType:body.event?.type||null,urgencyApproved:false
      });
      const claim = await reservedBlackLibriForCheckout(env,body.customer,body.clientRequestId);
      return json({ok:true,quote:applyBlackLibriToQuote(standard,claim)});
    } catch(error) { return blackLibriError(error); }
  }
  return null;
}

