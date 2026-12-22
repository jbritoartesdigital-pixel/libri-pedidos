import {
  fail,
  json,
  readJson,
} from '../lib/http.js';
import { decideV2Urgency } from '../lib/v2-urgency-admin.js';
import { setV2LegacyNegotiatedTotal } from '../lib/v2-legacy-negotiated-pricing.js';
import { reconcileV2LegacyPixStatus } from '../lib/v2-legacy-payment-reconcile.js';
import { getV2OrderEditOptions, previewV2AdminOrderEdit, saveV2AdminOrderEdit } from '../lib/v2-admin-order-edit.js';
import { releaseV2PendingCheckoutForAdminDeposit } from '../lib/v2-admin-deposit-checkout.js';
import {getV2ManualServiceOptions,addV2ManualService,updateV2ManualService} from '../lib/v2-admin-manual-services.js';

import {
  createV2ManualOrder,
  listV2Orders,
  previewV2ManualOrder,
  reuseV2CustomerFromOrder,
  searchV2Customers,
} from '../lib/v2-orders-manual.js';

function routeError(
  error,
  status = 422,
) {
  return fail(
    error
      ?.message
    || 'Confira os dados do pedido.',
    status,
    {
      ...(
        error
          ?.code
          ? {
            code:
              error.code,
          }
          : {}
      ),

      ...(
        error
          ?.details
          ? {
            details:
              error.details,
          }
          : {}
      ),
    },
  );
}

export async function handleAdminOrdersV2Api(
  request,
  env,
  url,
) {
  const method =
    request.method
      .toUpperCase();

  const path =
    url.pathname;

  const editMatch = path.match(/^\/api\/admin\/v2\/orders\/(LIBRI-\d+)\/edit$/);
  if (editMatch && ['GET','POST','PATCH'].includes(method)) {
    try {
      const code=editMatch[1];
      if (method==='GET') return json({ok:true,result:await getV2OrderEditOptions(env.DB,code)});
      const data=await readJson(request);
      return json({ok:true,result:method==='POST'
        ? await previewV2AdminOrderEdit(env.DB,code,data)
        : await saveV2AdminOrderEdit(env.DB,code,data)});
    } catch (error) {
      return routeError(error,Number(error?.status)||422);
    }
  }

  const manualServiceMatch=path.match(/^\/api\/admin\/v2\/orders\/(LIBRI-\d+)\/manual-services$/);
  if(manualServiceMatch && ['GET','POST'].includes(method)){
    try {
      const code=manualServiceMatch[1];
      const result=method==='GET'
        ? await getV2ManualServiceOptions(env.DB,code)
        : await addV2ManualService(env.DB,code,await readJson(request));
      return json({ok:true,result},method==='POST'?201:200);
    }catch(error){return routeError(error,Number(error?.status)||422);}
  }

  const manualServiceItemMatch=path.match(/^\/api\/admin\/v2\/orders\/(LIBRI-\d+)\/manual-services\/(\d+)$/);
  if(manualServiceItemMatch && method==='PATCH'){
    try{
      return json({ok:true,result:await updateV2ManualService(env.DB,manualServiceItemMatch[1],manualServiceItemMatch[2],await readJson(request))});
    }catch(error){return routeError(error,Number(error?.status)||422);}
  }

  const releaseDepositMatch = path.match(
    /^\/api\/admin\/v2\/orders\/(LIBRI-\d+)\/edit\/release-checkout$/,
  );
  if (releaseDepositMatch && method === 'POST') {
    try {
      const body = await readJson(request);
      if (body.confirmCancellation !== true) {
        return fail('Confirme o encerramento da cobrança anterior para prosseguir.', 422);
      }
      const result = await releaseV2PendingCheckoutForAdminDeposit(env, releaseDepositMatch[1]);
      return json({ ok:true, result });
    } catch (error) { return routeError(error, Number(error?.status) || 409); }
  }

  const reconcileMatch = path.match(
    /^\/api\/admin\/v2\/orders\/(LIBRI-\d+)\/reconcile-payment$/,
  );
  if (reconcileMatch && method === 'POST') {
    try {
      return json({
        ok: true,
        result: await reconcileV2LegacyPixStatus(env.DB, reconcileMatch[1]),
      });
    } catch (error) {
      return routeError(error, Number(error?.status) || 422);
    }
  }

  const legacyPriceMatch = path.match(
    /^\/api\/admin\/v2\/orders\/(LIBRI-\d+)\/legacy-price$/,
  );
  if (legacyPriceMatch && method === 'PATCH') {
    try {
      const result = await setV2LegacyNegotiatedTotal(
        env.DB, legacyPriceMatch[1], await readJson(request),
      );
      return json({ ok: true, result });
    } catch (error) {
      return routeError(error, Number(error?.status) || 422);
    }
  }

  const urgencyMatch = path.match(/^\/api\/admin\/v2\/orders\/(LIBRI-\d+)\/urgency$/);
  if (method === 'POST' && urgencyMatch) {
    try {
      return json({ ok: true, result: await decideV2Urgency(env.DB, urgencyMatch[1], await readJson(request)) });
    } catch (error) { return routeError(error, Number(error.status) || 422); }
  }

  if (
    method
    === 'GET'
    && path
    === '/api/admin/v2/orders'
  ) {
    const orders =
      await listV2Orders(
        env.DB,
        {
          q:
            url.searchParams
              .get(
                'q',
              )
            || '',

          status:
            url.searchParams
              .get(
                'status',
              )
            || '',

          source:
            url.searchParams
              .get(
                'source',
              )
            || '',

          paymentMethod:
            url.searchParams
              .get(
                'paymentMethod',
              )
            || '',

          eventDateFrom:
            url.searchParams
              .get(
                'eventDateFrom',
              )
            || '',

          eventDateTo:
            url.searchParams
              .get(
                'eventDateTo',
              )
            || '',

          limit:
            url.searchParams
              .get(
                'limit',
              )
            || 50,

          offset:
            url.searchParams
              .get(
                'offset',
              )
            || 0,
        },
      );

    return json({
      ok:
        true,

      orders,
    });
  }

  if (
    method
    === 'GET'
    && path
    === '/api/admin/v2/customers/search'
  ) {
    return json({
      ok:
        true,

      customers:
        await searchV2Customers(
          env.DB,
          url.searchParams
            .get(
              'q',
            )
          || '',
        ),
    });
  }

  if (
    method
    === 'POST'
    && path
    === '/api/admin/v2/orders/manual/quote'
  ) {
    try {
      const body =
        await readJson(
          request,
        );

      return json({
        ok:
          true,

        result:
          await previewV2ManualOrder(
            env.DB,
            body,
          ),
      });
    } catch (
      error
    ) {
      return routeError(
        error,
      );
    }
  }

  if (
    method
    === 'POST'
    && path
    === '/api/admin/v2/orders/manual'
  ) {
    try {
      const body =
        await readJson(
          request,
        );

      const result =
        await createV2ManualOrder(
          request,
          env,
          body,
        );

      return json(
        {
          ok:
            true,

          result,
        },
        201,
      );
    } catch (
      error
    ) {
      return routeError(
        error,
        error
          ?.code
        === 'manual_window_unavailable'
          ? 409
          : 422,
      );
    }
  }

  const reuseMatch =
    path
      .match(
        /^\/api\/admin\/v2\/orders\/(LIBRI-\d+)\/reuse-customer$/,
      );

  if (
    reuseMatch
    && method
    === 'GET'
  ) {
    const result =
      await reuseV2CustomerFromOrder(
        env.DB,
        reuseMatch[1],
      );

    if (!result) {
      return fail(
        'Pedido não encontrado.',
        404,
      );
    }

    return json({
      ok:
        true,

      result,
    });
  }

  return null;
}

