const schemas={"variant":{"table":"v2_product_variants","key":"code","fields":["price_cents"]},"addon":{"table":"v2_addons","key":"code","fields":["price_cents"]},"coupon":{"table":"v2_coupons","key":"code","fields":["discount_type","discount_value","min_order_cents","max_uses","max_uses_per_customer","valid_from","valid_until","active","restrictions_json"]},"setting":{"table":"v2_settings","key":"key","fields":["value"]}};
const allowedSettings=new Set(["default_sellable_points_per_day_units","default_internal_buffer_points_per_day_units","recommended_delivery_days_before_event","urgency_percent","pix_deposit_percent","preview_expiry_hours","checkout_hold_minutes","mercado_pago_max_installments","gallery_max_upload_mb","monthly_revenue_goal_cents","production_costs_json","upload_retention_days"]);
export async function listStoreChangeHistory(db,{offset=0,limit=30}={}){
 offset=Number(offset);limit=Number(limit);if(!Number.isSafeInteger(offset)||offset<0||offset>1000000||!Number.isSafeInteger(limit)||limit<1||limit>100)throw Error('Página inválida.');
 const count=await db.prepare('SELECT COUNT(*) AS total FROM v2_admin_store_history').first();
 const rows=(await db.prepare('SELECT * FROM v2_admin_store_history ORDER BY id DESC LIMIT ? OFFSET ?').bind(limit,offset).all()).results||[];
 return {total:Number(count?.total||0),items:rows.map(x=>({id:x.id,kind:x.kind,key:x.entity_key,before:x.before_json?JSON.parse(x.before_json):null,after:JSON.parse(x.after_json),changedAt:x.changed_at}))};
}
export async function undoStoreChange(db,id,confirmed){
 if(confirmed!==true)throw Error('Confirme a restauração da configuração.');
 if(!Number.isSafeInteger(Number(id))||Number(id)<1)throw Error('Alteração inválida.');
 const entry=await db.prepare('SELECT * FROM v2_admin_store_history WHERE id=?').bind(Number(id)).first();
 if(!entry)throw Error('Alteração não encontrada.');
 const schema=schemas[entry.kind];if(!schema||!entry.before_json||entry.kind==='setting'&&!allowedSettings.has(entry.entity_key))throw Error('Esta alteração não permite restauração automática.');
 const previous=JSON.parse(entry.before_json),expected=JSON.parse(entry.after_json);
 // Restore only if no later edit changed any of these fields. Never modify orders or coupon usage.
 const predicates=schema.fields.map(f=>f+' IS ?').join(' AND ');
 const result=await db.prepare('UPDATE '+schema.table+' SET '+schema.fields.map(f=>f+'=?').join(',')+', updated_at=? WHERE '+schema.key+'=? AND '+predicates).bind(...schema.fields.map(f=>previous[f]),new Date().toISOString(),entry.entity_key,...schema.fields.map(f=>expected[f])).run();
 if(!result.meta?.changes)throw Error('A configuração mudou desde então. Confira o histórico mais recente.');
 return {restored:true,kind:entry.kind,key:entry.entity_key};
}
