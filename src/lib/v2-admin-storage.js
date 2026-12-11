// Legacy manual review plus automatic, bounded retention of original images.
import { nowIso } from './http.js';

function dayInSaoPaulo() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const fields = Object.fromEntries(parts.map(item => [item.type, item.value]));
  return `${fields.year}-${fields.month}-${fields.day}`;
}

function daysAgo(day, number) {
  const date = new Date(day + 'T12:00:00Z');
  date.setUTCDate(date.getUTCDate() - number);
  return date.toISOString().slice(0, 10);
}

async function retentionDays(db) {
  const row = await db.prepare(
    "SELECT value FROM v2_settings WHERE key = 'upload_retention_days'",
  ).first();
  const days = Number(row?.value || 0);
  return Number.isInteger(days) && days >= 30 && days <= 3650 ? days : 0;
}

export async function previewV2PhotoRetention(db) {
  const days = await retentionDays(db);
  if (!days) return {
    enabled: false, days: 0, automaticDeletion: true, automaticDays: 30, orders: [],
    message: 'Revisão manual sem prazo configurado. As imagens legadas são excluídas automaticamente 30 dias após a finalização.',
  };
  const cutoff = daysAgo(dayInSaoPaulo(), days);
  const rows = await db.prepare(`
    SELECT o.order_code, o.honoree_display_name, o.finalized_at,
      COUNT(u.id) AS photo_count
    FROM v2_orders o
    JOIN v2_briefing_uploads u ON u.order_id = o.id
    WHERE o.status = 'finalized'
      AND o.finalized_at IS NOT NULL AND substr(o.finalized_at, 1, 10) <= ?
    GROUP BY o.id
    ORDER BY o.finalized_at ASC LIMIT 100
  `).bind(cutoff).all();
  return {
    enabled: true, days, automaticDeletion: true, automaticDays: 30, cutoff,
    orders: (rows.results || []).map(row => ({
      code: row.order_code, honoreeName: row.honoree_display_name,
      finalizedAt: row.finalized_at, photoCount: Number(row.photo_count || 0),
    })),
    message: 'As imagens legadas são excluídas automaticamente 30 dias após a finalização. A revisão manual permanece disponível mediante confirmação de backup.',
  };
}

export async function purgeV2FinishedOrderPhotos(env, orderCode, body = {}) {
  if (!/^LIBRI-\d+$/.test(orderCode || '') ||
    body.confirmCode !== orderCode || body.backupConfirmed !== true) {
    throw new Error('Confirme o código exato e que já guardou o backup do pedido.');
  }
  const retention = await previewV2PhotoRetention(env.DB);
  if (!retention.enabled || !retention.orders.some(row => row.code === orderCode)) {
    throw new Error('Fotos fora do prazo de revisão ou pedido não finalizado.');
  }
  if (!env.FILES) throw new Error('Armazenamento indisponível.');
  const row = await env.DB.prepare(
    'SELECT id FROM v2_orders WHERE order_code = ? AND status = ?',
  ).bind(orderCode, 'finalized').first();
  if (!row) throw new Error('Pedido não encontrado.');
  const uploads = await env.DB.prepare(
    'SELECT id, r2_key FROM v2_briefing_uploads WHERE order_id = ? ORDER BY id',
  ).bind(row.id).all();
  const items = uploads.results || [];
  const base = 'orders/' + row.id + '/briefing/';
  if (items.some(item => !String(item.r2_key || '').startsWith(base))) {
    throw new Error('Chaves de arquivo inesperadas. Nenhuma foto foi excluída.');
  }
  // Delete each R2 file before dropping its database reference. A failed
  // storage call leaves the remaining references visible and retryable.
  let removed = 0;
  for (const item of items) {
    await env.FILES.delete(item.r2_key);
    await env.DB.prepare(
      'DELETE FROM v2_briefing_uploads WHERE id = ? AND order_id = ?',
    ).bind(item.id, row.id).run();
    removed++;
  }
  await env.DB.prepare(`
    INSERT INTO v2_order_history(order_id, action_code, description, metadata_json, created_at)
    VALUES (?, 'photos_deleted_manually', 'Fotos antigas excluídas após confirmação de backup.', ?, ?)
  `).bind(row.id, JSON.stringify({ removed, retentionDays: retention.days }), nowIso()).run();
  return { ok: true, code: orderCode, removed };
}


// Only original image uploads from finalized legacy orders, never modular V3,
// payment records, contracts, final deliveries or external storage.
export async function runLegacyPhotoRetention(env,{now=new Date(),limit=20}={}) {
  const result={removed:0,failed:0};
  if(!env.FILES || typeof env.FILES.delete!=='function') return result;
  const db=env.DB, cutoff=new Date(now.getTime()-30*86400000).toISOString();
  const batchSize=Math.max(1,Math.min(20,Number.isSafeInteger(limit)?limit:20));
  for(const [table,folder] of [['v2_briefing_uploads','briefing'],['v3_atelie_uploads','atelie']]){
    // Only fixed, internal table names are interpolated. Enforce object ownership
    // and keep recently uploaded images even if the historical order is old.
    const eligibility=`o.status='finalized' AND julianday(o.finalized_at)<=julianday(?)
      AND julianday(u.created_at)<=julianday(?)
      AND lower(u.mime_type) LIKE 'image/%'
      AND substr(u.r2_key,1,length('orders/'||o.id||'/${folder}/'))='orders/'||o.id||'/${folder}/'
      AND NOT EXISTS(SELECT 1 FROM v3_order_checkout_snapshots v WHERE v.order_id=o.id)
      AND NOT EXISTS(SELECT 1 FROM v3_order_services v WHERE v.order_id=o.id)`;
    const query=`SELECT u.id,u.order_id,u.r2_key FROM ${table} u JOIN v2_orders o ON o.id=u.order_id WHERE ${eligibility}`;
    const rows=(await db.prepare(query+' ORDER BY o.finalized_at,u.id LIMIT ?').bind(cutoff,cutoff,batchSize).all()).results||[];
    for(const row of rows){
      try{
        const current=await db.prepare(query+' AND u.id=? AND u.order_id=? AND u.r2_key=?').bind(cutoff,cutoff,row.id,row.order_id,row.r2_key).first();
        if(!current)continue;
        await env.FILES.delete(row.r2_key);
        await db.batch([
          db.prepare(`DELETE FROM ${table} WHERE id=? AND order_id=? AND r2_key=?`).bind(row.id,row.order_id,row.r2_key),
          db.prepare("INSERT INTO v2_order_history(order_id,action_code,description,metadata_json,created_at) VALUES (?,'photos_deleted_automatically','Imagem original excluída após 30 dias da finalização.',?,?)").bind(row.order_id,JSON.stringify({removed:1,retentionDays:30,source:table}),now.toISOString())
        ]);
        result.removed++;
      }catch(error){result.failed++;console.error('Legacy photo retention failed',row.id,error.message);}
    }
  }
  return result;
}
