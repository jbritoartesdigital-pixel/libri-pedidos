import {adminSessionActor} from '../lib/v2-admin-passkey.js';
import {listV3Production} from '../lib/v3-order-overview.js';
import {
  fail,
  json,
  readJson,
} from '../lib/http.js';

import {
  addV2InternalNote,
  applyV2AdminAction,
  cancelV2Order,
  deleteUnpaidV2Order,
  getV2AdminOrderDetail,
  getV2Central,
  listV2ArchivedOrders,
  listV2Production,
  markV2CongratulationsSent,
  reviewPaidV2Capacity,
} from '../lib/v2-admin-core.js';

import { lookupReturningV2Customer, searchV2AdminOrders } from '../lib/v2-admin-search.js';
import { previewV2PhotoRetention, purgeV2FinishedOrderPhotos } from '../lib/v2-admin-storage.js';

export async function handleAdminV2CoreApi(
  request,
  env,
  url,
) {
  const method =
    request.method
      .toUpperCase();

  const path =
    url.pathname;

  if(method==='GET'&&path==='/api/admin/v2/security/audit'){
    const rows=(await env.DB.prepare('SELECT route,method,device_label AS deviceLabel,occurred_at AS occurredAt,response_status AS responseStatus FROM v2_admin_sensitive_audit ORDER BY id DESC LIMIT 50').all()).results||[];
    const total=await env.DB.prepare('SELECT COUNT(*) AS n FROM v2_admin_sensitive_audit').first();return json({ok:true,events:rows,total:Number(total?.n||0)});
  }
  if(method==='POST'&&path==='/api/admin/v2/store/recovery/contacted'){
    try{
      const body=await readJson(request),id=String(body?.recoveryId||'');
      if(!/^[a-f0-9]{32}$/.test(id))return fail('Identificador inválido.',422);
      const row=await env.DB.prepare('UPDATE v3_store_recovery_contacts SET contacted_at=? WHERE recovery_id=? AND active=1 AND contacted_at IS NULL RETURNING recovery_id').bind(new Date().toISOString(),id).first();
      if(!row)return fail('Oportunidade não encontrada ou já encerrada.',404);
      return json({ok:true});
    }catch{return fail('Não foi possível registrar o contato.',422);}
  }
  // Record only explicitly confirmed contacts; never infer sending from WhatsApp clicks.
  if(method==='GET'&&path==='/api/admin/v2/followups'){
    const rows=(await env.DB.prepare(`SELECT o.order_code AS code,o.honoree_display_name AS honoreeName,c.name AS customerName,o.status,f.last_contact_at AS lastContactAt,f.next_contact_day AS nextContactDay,f.purpose
      FROM v2_admin_followups f JOIN v2_orders o ON o.id=f.order_id JOIN v2_customers c ON c.id=o.customer_id
      WHERE o.archived_at IS NULL AND o.status NOT IN ('cancelled','finalized') ORDER BY f.next_contact_day,o.id`).all()).results||[];
    return json({ok:true,followups:rows});
  }
  const followupMatch=path.match(/^\/api\/admin\/v2\/orders\/(LIBRI-\d+)\/followup$/);
  if(followupMatch&&method==='POST'){
    try{
      const body=await readJson(request),action=String(body.action||''),purpose=String(body.purpose||'').trim().slice(0,120),day=String(body.nextContactDay||'');
      if(!['contacted','schedule','clear'].includes(action))throw Error('Ação de retorno inválida.');
      if(day&&(!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||new Date(day+'T12:00:00Z').toISOString().slice(0,10)!==day))throw Error('Data de retorno inválida.');
      const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      if(day&&day<today)throw Error('Selecione hoje ou uma data futura.');
      if(action==='schedule'&&!day)throw Error('Selecione a data de retorno.');
      const order=await env.DB.prepare("SELECT id FROM v2_orders WHERE order_code=? AND archived_at IS NULL AND status NOT IN ('cancelled','finalized')").bind(followupMatch[1]).first();
      if(!order)return fail('Pedido ativo não encontrado.',404);
      const actor=await adminSessionActor(request,env),stamp=new Date().toISOString();
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO v2_admin_followups(order_id,last_contact_at,next_contact_day,purpose,updated_at) VALUES(?,?,?,?,?)
         ON CONFLICT(order_id) DO UPDATE SET last_contact_at=COALESCE(excluded.last_contact_at,v2_admin_followups.last_contact_at),next_contact_day=excluded.next_contact_day,purpose=excluded.purpose,updated_at=excluded.updated_at`).bind(order.id,action==='contacted'?stamp:null,action==='clear'?null:day||null,purpose,stamp),
        env.DB.prepare('INSERT INTO v2_admin_followup_events(order_id,action,purpose,next_contact_day,created_at,session_id,device_label) VALUES(?,?,?,?,?,?,?)').bind(order.id,action,purpose,action==='clear'?null:day||null,stamp,actor?.sessionId??null,actor?.deviceLabel??null)
      ]);
      return json({ok:true});
    }catch(error){return fail(error.message||'Não foi possível registrar retorno.',422);}
  }
  if (method === 'GET' && path === '/api/admin/v2/storage/retention') {
    return json({ ok: true, retention: await previewV2PhotoRetention(env.DB) });
  }

  const purgeMatch = path.match(/^\/api\/admin\/v2\/storage\/retention\/(LIBRI-\d+)\/purge$/);
  if (method === 'POST' && purgeMatch) {
    try {
      return json({ ok: true, result: await purgeV2FinishedOrderPhotos(
        env, purgeMatch[1], await readJson(request),
      ) });
    } catch (error) {
      return fail(error.message || 'Não foi possível remover as fotos.', 422);
    }
  }

  if (method === 'GET' && path === '/api/admin/v2/customers/lookup') {
    try {
      return json({
        ok: true,
        customer: await lookupReturningV2Customer(env.DB, url.searchParams.get('whatsapp')),
      });
    } catch { return fail('Não foi possível consultar a cliente.', 422); }
  }

  if (method === 'GET' && path === '/api/admin/v2/orders/search') {
    try {
      return json({ok:true,...await searchV2AdminOrders(env.DB,Object.fromEntries(url.searchParams.entries()),{withTotal:true})});
    } catch (error) { return fail(error.message || 'Busca inválida.', 422); }
  }

  if (
    method
    === 'GET'
    && path
    === '/api/admin/v2/central'
  ) {
    return json({
      ok: true,
      central:
        await getV2Central(
          env.DB,
        ),
    });
  }

  if (
    method
    === 'GET'
    && path
    === '/api/admin/v2/archived'
  ) {
    return json({
      ok: true,
      orders:
        await listV2ArchivedOrders(
          env.DB,
          {
            q:
              url.searchParams
                .get(
                  'q',
                )
              || '',
            limit:
              url.searchParams
                .get(
                  'limit',
                )
              || 80,
          },
        ),
    });
  }

  if (
    method
    === 'GET'
    && path
    === '/api/admin/v2/production'
  ) {
    return json({
      ok: true,
      v3Orders:await listV3Production(env.DB,Object.fromEntries(url.searchParams)),
      orders:
        await listV2Production(
          env.DB,
          {
            status:
              url.searchParams
                .get(
                  'status',
                )
              || '',
            q:
              url.searchParams
                .get(
                  'q',
                )
              || '',
            when:
              url.searchParams
                .get(
                  'when',
                )
              || '',
            service:
              url.searchParams.get('service') || '',
            artStage:
              url.searchParams.get('artStage') || '',
          },
        ),
    });
  }

  // Admin-only file preview. The global /api/admin/v2/* auth gate runs
  // before this handler, so customer uploads never become public assets.
  const uploadMatch = path.match(
    /^\/api\/admin\/v2\/orders\/(LIBRI-\d+)\/uploads\/(\d+)\/content$/,
  );
  if (uploadMatch && method === 'GET') {
    if (!env.FILES) return fail('Armazenamento de imagens indisponível.', 503);
    const row = await env.DB.prepare(`
      SELECT u.r2_key, u.mime_type, u.original_filename
      FROM v2_briefing_uploads u
      JOIN v2_orders o ON o.id = u.order_id
      WHERE o.order_code = ? AND u.id = ?
      LIMIT 1
    `).bind(uploadMatch[1], Number(uploadMatch[2])).first();
    if (!row) return fail('Imagem não encontrada neste pedido.', 404);
    const file = await env.FILES.get(row.r2_key);
    if (!file) return fail('Imagem não encontrada no armazenamento.', 404);
    const supportedImages = new Set([
      'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
    ]);
    const isImage = supportedImages.has(row.mime_type);
    const download = url.searchParams.get('download') === '1' || !isImage;
    const safeName = String(row.original_filename || 'imagem')
      .replace(/[\r\n"\\]/g, '_').slice(0, 160);
    return new Response(file.body, {
      headers: {
        'content-type': isImage ? row.mime_type : 'application/octet-stream',
        'content-disposition': `${download ? 'attachment' : 'inline'}; filename="${safeName}"`,
        'cache-control': 'private, no-store, max-age=0',
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'same-origin',
      },
    });
  }

  const detailMatch =
    path
      .match(
        /^\/api\/admin\/v2\/orders\/(LIBRI-\d+)$/,
      );

  if (
    detailMatch
    && method
    === 'GET'
  ) {
    const detail =
      await getV2AdminOrderDetail(
        env.DB,
        detailMatch[1],
      );

    if (!detail) {
      return fail(
        'Pedido não encontrado.',
        404,
      );
    }

    return json({
      ok: true,
      detail,
    });
  }

  if (
    detailMatch
    && method
    === 'DELETE'
  ) {
    try {
      const result =
        await deleteUnpaidV2Order(
          env,
          detailMatch[1],
        );

      if (!result) {
        return fail(
          'Pedido não encontrado.',
          404,
        );
      }

      return json({
        ok: true,
        result,
      });
    } catch (
      error
    ) {
      return fail(
        error?.message
        || 'Não foi possível excluir este pedido.',
        409,
      );
    }
  }

  const cancelMatch =
    path
      .match(
        /^\/api\/admin\/v2\/orders\/(LIBRI-\d+)\/cancel$/,
      );

  if (
    cancelMatch
    && method === 'POST'
  ) {
    try {
      const body =
        await readJson(
          request,
        );

      const result =
        await cancelV2Order(
          env,
          cancelMatch[1],
          {
            reason:
              body.reason,
            note:
              body.note,
          },
        );

      if (!result) {
        return fail(
          'Pedido não encontrado.',
          404,
        );
      }

      return json({
        ok: true,
        result,
      });
    } catch (
      error
    ) {
      return fail(
        error?.message
        || 'Não foi possível cancelar este pedido.',
        409,
      );
    }
  }

  const capacityReviewMatch = path.match(
    /^\/api\/admin\/v2\/orders\/(LIBRI-\d+)\/capacity-review$/,
  );
  if (capacityReviewMatch && method === 'POST') {
    try {
      const body = await readJson(request);
      const result = await reviewPaidV2Capacity(
        env.DB, capacityReviewMatch[1], String(body.action || ''),
      );
      if (!result) return fail('Pedido não encontrado.', 404);
      return json({ ok: true, result });
    } catch (error) {
      return fail(error?.message || 'Não foi possível revisar a agenda.', error?.status || 409);
    }
  }

  const actionMatch =
    path
      .match(
        /^\/api\/admin\/v2\/orders\/(LIBRI-\d+)\/action$/,
      );

  if (
    actionMatch
    && method
    === 'POST'
  ) {
    const body =
      await readJson(
        request,
      );

    try {
      const result =
        await applyV2AdminAction(
          env.DB,
          actionMatch[1],
          String(
            body.action
            || '',
          )
            .trim(),
          body,
        );

      if (!result) {
        return fail(
          'Pedido não encontrado.',
          404,
        );
      }

      return json({
        ok: true,
        result,
      });
    } catch (
      error
    ) {
      return fail(
        error
          ?.message
        || 'Não foi possível executar esta ação.',
        409,
      );
    }
  }

  const noteMatch =
    path
      .match(
        /^\/api\/admin\/v2\/orders\/(LIBRI-\d+)\/notes$/,
      );

  if (
    noteMatch
    && method
    === 'POST'
  ) {
    const body =
      await readJson(
        request,
      );

    try {
      const note =
        await addV2InternalNote(
          env.DB,
          noteMatch[1],
          body.note,
        );

      if (!note) {
        return fail(
          'Pedido não encontrado.',
          404,
        );
      }

      return json(
        {
          ok: true,
          note,
        },
        201,
      );
    } catch (
      error
    ) {
      return fail(
        error
          ?.message
        || 'Confira a observação.',
        422,
      );
    }
  }

  const congratulationsMatch =
    path
      .match(
        /^\/api\/admin\/v2\/orders\/(LIBRI-\d+)\/congratulations-sent$/,
      );

  if (
    congratulationsMatch
    && method
    === 'POST'
  ) {
    const result =
      await markV2CongratulationsSent(
        env.DB,
        congratulationsMatch[1],
      );

    if (!result) {
      return fail(
        'Pedido não encontrado.',
        404,
      );
    }

    return json(
      result,
    );
  }

  return null;
}
