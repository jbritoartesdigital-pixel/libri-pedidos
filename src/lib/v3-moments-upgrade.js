import {contextV3Briefing} from './v3-modular-briefing.js';
import {loadV2Catalog} from './v2-catalog.js';
import {momentsUpgradeOptions} from './moments-upgrade-quote.js';
import {priceWithCardProcessingFee} from './v2-payment-pricing.js';
import {withV2PaymentLock} from './v2-payment-lock.js';
const fail=(message,status=409)=>{throw Object.assign(new Error(message),{status});};
const planOf=code=>String(code||'').replace(/^moments_/,'');
export const momentsEnabled=env=>env.LIBRI_MOMENTS_UPGRADES_ENABLED==='true'&&!!env.MOMENTS_ALBUMS;
async function context(db,token){
 const ctx=await contextV3Briefing(db,token);
 if(!ctx||ctx.locked||ctx.order.archived_at||ctx.cancellation||ctx.finance?.fullyPaid!==true)fail('Pedido indisponível para ampliação.');
 const service=ctx.services.find(s=>s.family==='convite'&&s.production_status!=='cancelled');
 const albums=(service?.snapshot.addons||[]).filter(a=>/^moments_(festa|premium|exclusive)$/.test(a.code));
 if(!service||albums.length!==1||albums[0].config?.giftOnly)fail('Álbum contratado precisa de conferência.');
 return {ctx,service,album:albums[0]};
}
export async function linkV3MomentsAlbum(env,token,input){
 if(!momentsEnabled(env))fail('Integração de álbuns indisponível.',503);
 const {ctx,album}=await context(env.DB,token);
 if(input.confirmed!==true)fail('Confirme a identidade do evento antes de vincular.',422);
 const result=await env.MOMENTS_ALBUMS.linkAlbum({orderCode:ctx.order.order_code,eventId:input.eventId,eventDate:ctx.order.event_date,plan:planOf(album.code),confirmed:true});
 if(!result?.ok)fail('O evento não corresponde ao pedido ou já está vinculado. Confira o ID, a data e o plano.');
 return result;
}
export async function linkedV3MomentsOptions(env,token){
 if(!momentsEnabled(env))return [];
 const {ctx,service,album}=await context(env.DB,token);
 const remote=await env.MOMENTS_ALBUMS.getLinkedAlbum(ctx.order.order_code);
 if(!remote?.ok||remote.eventDate!==ctx.order.event_date||remote.plan!==planOf(album.code))return [];
 const {addons}=await loadV2Catalog(env.DB);
 const open=await env.DB.prepare("SELECT 1 FROM v3_service_supplements WHERE service_id=? AND status IN ('offered','accepted','payment_pending','review')").bind(service.id).first();
 if(open)return [];
 return momentsUpgradeOptions(service.snapshot.addons,addons).map(o=>({...o,cardTotalCents:priceWithCardProcessingFee(o.differenceCents,'card').totalCents}));
}
export async function createV3MomentsUpgrade(env,token,input={}){
 if(!momentsEnabled(env)||env.LIBRI_V3_SUPPLEMENT_PAYMENT_ENABLED!=='true')fail('Ampliação automática indisponível.',503);
 if(input.confirmed!==true||!['pix','card'].includes(input.paymentMethod)||!['moments_premium','moments_exclusive'].includes(input.code)||!/^[a-f0-9]{36}$/.test(input.requestKey||''))fail('Confirme o plano, o valor e a forma de pagamento.',422);
 const first=await context(env.DB,token);
 return withV2PaymentLock(env.DB,first.ctx.order.id,async()=>{
  const {ctx,service,album}=await context(env.DB,token);
  const canonical=JSON.stringify({kind:'moments_upgrade',code:input.code,paymentMethod:input.paymentMethod,expectedTotalCents:input.expectedTotalCents});
  const prior=await env.DB.prepare('SELECT id,service_id,selection_json FROM v3_service_supplements WHERE request_key=?').bind(input.requestKey).first();
  if(prior){if(prior.service_id!==service.id||prior.selection_json!==canonical)fail('Identificador já utilizado.');return {id:prior.id};}
  const options=await linkedV3MomentsOptions(env,token),option=options.find(o=>o.code===input.code);
  if(!option)fail('Ampliação indisponível ou já existe uma cobrança aberta.');
  const pricing=priceWithCardProcessingFee(option.differenceCents,input.paymentMethod);
  if(input.expectedTotalCents!==pricing.totalCents)fail('O valor mudou. Atualize sua área antes de confirmar.');
  const {addons}=await loadV2Catalog(env.DB),target=addons.find(a=>a.code===option.code);
  if(!target||target.priceCents!==option.priceCents)fail('O valor mudou. Atualize sua área.');
  const quote={kind:'moments_upgrade',targetFamily:'convite',fromPlan:planOf(album.code),targetPlan:planOf(target.code),targetAddon:target,
    items:[{code:target.code,name:'Ampliação do álbum · '+option.photoLimit+' fotos · '+option.availabilityDays+' dias',quantity:1,priceCents:option.differenceCents,totalCents:option.differenceCents,pointsUnits:0,totalPointsUnits:0}],
    subtotalCents:option.differenceCents,pointsUnits:0,paymentMethod:input.paymentMethod,cardFeeCents:pricing.cardFeeCents,totalCents:pricing.totalCents};
  const at=new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO v3_service_supplements(service_id,request_key,selection_json,offer_json,base_production_version,base_snapshot_json,subtotal_cents,card_fee_cents,total_cents,points_units,payment_method,status,note,created_at,decided_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,0,?,'accepted','',?,?,?)").bind(service.id,input.requestKey,canonical,JSON.stringify(quote),service.production_version,service.effective_snapshot_json||service.commercial_snapshot_json,quote.subtotalCents,quote.cardFeeCents,quote.totalCents,input.paymentMethod,at,at,at),
    env.DB.prepare("INSERT INTO v2_order_history(order_id,action_code,description,metadata_json,created_at) VALUES(?,'v3_moments_upgrade_accepted','Ampliação de álbum confirmada pela cliente; aguardando pagamento.',?,?)").bind(ctx.order.id,JSON.stringify({from:quote.fromPlan,to:quote.targetPlan,totalCents:quote.totalCents}),at)
  ]);
  const row=await env.DB.prepare('SELECT id FROM v3_service_supplements WHERE request_key=?').bind(input.requestKey).first();
  return {id:row.id};
 });
}
export async function verifyLinkedAlbumForCharge(env,ctx,q){
 if(!momentsEnabled(env))fail('Ampliação automática indisponível.',503);
 const album=await env.MOMENTS_ALBUMS.getLinkedAlbum(ctx.order.order_code);
 if(!album?.ok||album.eventDate!==ctx.order.event_date||album.plan!==q.fromPlan)fail('O álbum vinculado precisa de conferência antes da cobrança.');
}
export async function applyPaidMomentsUpgrade(env,ctx,q,receiptId){
 if(!env.MOMENTS_ALBUMS)throw new Error('Integração Moments indisponível');
 return env.MOMENTS_ALBUMS.applyAlbumUpgrade({orderCode:ctx.order.order_code,receiptId,fromPlan:q.fromPlan,targetPlan:q.targetPlan});
}
export function applyMomentsSnapshot(snapshot,q){
 const oldCode='moments_'+q.fromPlan;
 if((snapshot.addons||[]).filter(a=>a.code===oldCode).length!==1)fail('Escopo original do álbum divergente.');
 return {...snapshot,addons:snapshot.addons.map(a=>a.code===oldCode?q.targetAddon:a),
   addonsCents:Number(snapshot.addonsCents||0)+q.subtotalCents,
   totalCents:Number(snapshot.totalCents)+q.subtotalCents,baseTotalCents:Number(snapshot.baseTotalCents)+q.subtotalCents};
}
