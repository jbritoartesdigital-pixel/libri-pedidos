import {saveV3AccessLinks} from '../lib/v3-customer-access-links.js';
import {customerReferral} from '../lib/v3-referrals.js';
import {momentsEnabled,linkedV3MomentsOptions,linkV3MomentsAlbum,createV3MomentsUpgrade} from '../lib/v3-moments-upgrade.js';
import {changeV3AdminLifecycle} from '../lib/v3-admin-lifecycle.js';
import {contextV3Briefing} from '../lib/v3-modular-briefing.js';
import {handleAdminContractsV2Api} from './admin-contracts-v2.js';
import {handleCustomerContractsV2Api} from './customer-contracts-v2.js';
import {withV2PaymentLock} from '../lib/v2-payment-lock.js';
import {openV3PaidCancellation,refreshV3Cancellation,refundV3CancellationCharge,finalizeV3PaidCancellation} from '../lib/v3-paid-cancellation.js';
import {getV3RevisionEditor,previewV3Revision,createV3Revision,acceptV3Revision,withdrawV3Revision,previewV3ManualOrder,createV3ManualOrder,getV3ManualUpsell,getV3ManualCheckout} from '../lib/v3-order-revisions.js';
import {changeV3AdminDeposit,recordV3AdminBalance,recordV3AdminPix,recoverV3AdminPix,cancelV3UnpaidOrder} from '../lib/v3-admin-payment-policy.js';
import {previewV3SupplementCapacity,startV3SupplementPayment,verifyV3SupplementPayment} from '../lib/v3-supplement-payment.js';
import {previewV3Supplement,createV3Supplement,decideV3Supplement} from '../lib/v3-service-supplements.js';
import {registerV3ManualService,receiveV3ManualServicePayment} from '../lib/v3-manual-service.js';
import {stageV3FinalFile,removeV3FinalFile,deliverV3Service,editV3DeliveryLinks,downloadV3FinalFile,getV3InvitePreview} from '../lib/v3-service-delivery.js';
import {changeV3Production,publishV3ServicePreview,publishV3ExternalPreview,streamV3ServicePreview} from '../lib/v3-service-production.js';
import {uploadV3ServiceImage,getV3ServiceImage,deleteV3ServiceImage} from '../lib/v3-service-uploads.js';
import {previewV3ServiceAgenda,scheduleV3Service,releaseV3ServiceCapacity,startV3ServiceFromBriefing} from '../lib/v3-service-agenda.js';
import {recoverV3PaidCapacity,getV3AdminBriefing,reviewV3ServiceBriefing} from '../lib/v3-admin-briefing.js';
import {json,fail,readJson} from '../lib/http.js';
import {decideV2Urgency} from '../lib/v2-urgency-admin.js';
import {getV3ModularBriefing,saveV3ModuleDraft,recordV3RetroMaterialReceipt,submitV3ServiceBriefing} from '../lib/v3-modular-briefing.js';
import {recoverV3Checkout} from '../lib/v3-checkout.js';
const customerBrief=async(env,token)=>{const b=await getV3ModularBriefing(env.DB,token);if(b&&!b.locked){b.automaticMomentsUpgrades=await linkedV3MomentsOptions(env,token).catch(()=>[]);b.referral=await customerReferral(env.DB,token).catch(()=>null);}return b?{...b,manualUpsell:b.revision?.kind==='manual'?await getV3ManualUpsell(env.DB,token).catch(()=>null):null,supplementPaymentsEnabled:env.LIBRI_V3_SUPPLEMENT_PAYMENT_ENABLED==='true'}:null;};
const errorResponse=e=>fail(e?.status?e.message:'Não foi possível atualizar o briefing.',Number(e?.status)||422,e?.details);
async function boundedJson(request){
  const size=Number(request.headers.get('content-length')||0);
  if(size>100000){const e=new Error('Dados muito grandes.');e.status=413;throw e;}
  const body=await readJson(request);
  if(!body||typeof body!=='object'||Array.isArray(body)||JSON.stringify(body).length>100000){const e=new Error('Dados inválidos ou muito grandes.');e.status=422;throw e;}
  return body;
}
export async function handleCustomerBriefingV3Api(request,env,url){
 const albumUpgrade=url.pathname.match(/^\/api\/v2\/customer-area\/(ord_[a-f0-9]{36})\/v3\/moments-upgrade$/);
 if(albumUpgrade){if(request.method!=='POST')return fail('Método não permitido.',405);try{const result=await createV3MomentsUpgrade(env,albumUpgrade[1],await boundedJson(request));return json({ok:true,result,briefing:await customerBrief(env,albumUpgrade[1])});}catch(e){return errorResponse(e);}}
 const contracts=url.pathname.match(/^\/api\/v2\/customer-area\/(ord_[a-f0-9]{36})\/v3\/contracts(?:\/(\d+)\/(sign|pdf))?$/);
 if(contracts){
  const ctx=await contextV3Briefing(env.DB,contracts[1]);if(!ctx)return fail('Pedido não encontrado.',404);
  if(contracts[3]==='sign'&&(ctx.locked||ctx.order.archived_at))return fail('Contrato indisponível para assinatura.',409);
  const mapped=new URL(url);mapped.pathname=url.pathname.replace('/v3/contracts','/contracts');
  if(contracts[3]==='sign'&&request.method==='POST'){try{return await withV2PaymentLock(env.DB,ctx.order.id,async()=>{const fresh=await contextV3Briefing(env.DB,contracts[1]);if(fresh.locked||fresh.order.archived_at)return fail('Contrato indisponível para assinatura.',409);return await handleCustomerContractsV2Api(request,env,mapped);});}catch(e){return errorResponse(e);}}
  return await handleCustomerContractsV2Api(request,env,mapped)||fail('Método não permitido.',405);
 }
 const manualCheckout=url.pathname.match(/^\/api\/v2\/customer-area\/(ord_[a-f0-9]{36})\/v3\/manual-checkout\/(catalog|quote|status|reveal|preview|finish)$/);
 if(manualCheckout){
  const [,token,action]=manualCheckout;
  if(request.method!==(action==='catalog'?'GET':'POST'))return fail('Método não permitido.',405);
  try{
   if(action==='finish'){
    const input=await boundedJson(request);
    if(input.termsAccepted!==true||input.confirmed!==true)return fail('Leia e aceite os termos da contratação.',422);
    const result=await acceptV3Revision(env.DB,token,{...input,manualCheckout:true});
    if(!result)return fail('Pedido não encontrado.',404);
    const payment=await recoverV3Checkout(request,env,{publicToken:token},{renew:true});
    return json({ok:true,payment});
   }
   const result=await getV3ManualCheckout(env,token,action,action==='catalog'?{}:await boundedJson(request));
   return json({ok:true,...result});
  }catch(e){return errorResponse(e);}
 }

 const revision=url.pathname.match(/^\/api\/v2\/customer-area\/(ord_[a-f0-9]{36})\/v3\/revision\/accept$/);
 if(revision){
  if(request.method!=='POST')return fail('Método não permitido.',405);
  try{const result=await acceptV3Revision(env.DB,revision[1],await boundedJson(request));return result?json({ok:true,result,briefing:await customerBrief(env,revision[1])}):fail('Pedido não encontrado.',404);}catch(e){return errorResponse(e);}
 }
  const supplementalPayment=url.pathname.match(/^\/api\/v2\/customer-area\/(ord_[a-f0-9]{36})\/v3\/supplements\/(convite|identidade_visual|retrospectiva)\/(\d+)\/(pay|verify|renew)$/);
  if(supplementalPayment){
    if(request.method!=='POST')return fail('Método não permitido.',405);
    try{
      const [,token,family,id,action]=supplementalPayment;
      const input=await boundedJson(request);
      if(action!=='verify'&&input.confirmed!==true)return fail('Confirme o pagamento complementar.',422);
      const result=action==='verify'?await verifyV3SupplementPayment(env,token,family,Number(id)):await startV3SupplementPayment(request,env,token,family,Number(id),{renew:action==='renew'});
      return result?json({ok:true,result,briefing:await customerBrief(env,token)}):fail('Pedido não encontrado.',404);
    }catch(e){return errorResponse(e);}
  }
  const supplement=url.pathname.match(/^\/api\/v2\/customer-area\/(ord_[a-f0-9]{36})\/v3\/supplements\/(convite|identidade_visual|retrospectiva)\/(\d+)\/decision$/);
  if(supplement){
    if(request.method!=='POST')return fail('Método não permitido.',405);
    try{
      const [,token,family,id]=supplement;
      const result=await decideV3Supplement(env.DB,token,family,Number(id),await boundedJson(request),'customer');
      return result?json({ok:true,result,briefing:await customerBrief(env,token)}):fail('Pedido não encontrado.',404);
    }catch(e){return errorResponse(e);}
  }
  const invitePreview=url.pathname.match(/^\/api\/v2\/customer-area\/(ord_[a-f0-9]{36})\/v3\/delivery\/convite\/artwork$/);
  if(invitePreview){if(request.method!=='GET')return fail('Método não permitido.',405);try{return json({ok:true,imageUrl:await getV3InvitePreview(env,invitePreview[1])});}catch(e){return errorResponse(e);}}
  const final=url.pathname.match(/^\/api\/v2\/customer-area\/(ord_[a-f0-9]{36})\/v3\/delivery\/(convite|identidade_visual|retrospectiva)\/files\/(\d+)$/);
  if(final){if(request.method!=='GET')return fail('Método não permitido.',405);try{return await downloadV3FinalFile(env,final[1],final[2],Number(final[3]));}catch(e){return errorResponse(e);}}
  const production=url.pathname.match(/^\/api\/v2\/customer-area\/(ord_[a-f0-9]{36})\/v3\/production\/(convite|identidade_visual|retrospectiva)(?:\/preview\/(\d+))?$/);
  if(production){
    const [,token,family,id]=production;
    try{
      if(request.method==='GET'&&id)return await streamV3ServicePreview(env,token,family,Number(id),request);
      if(request.method==='POST'&&!id){const result=await changeV3Production(env.DB,token,family,await boundedJson(request),'customer');return result?json({ok:true,result,briefing:await customerBrief(env,token)}):fail('Pedido não encontrado.',404);}
      return fail('Método não permitido.',405);
    }catch(e){return errorResponse(e);}
  }
  const upload=url.pathname.match(/^\/api\/v2\/customer-area\/(ord_[a-f0-9]{36})\/v3\/briefing\/(convite|identidade_visual)\/uploads(?:\/(\d+)(\/content)?)?$/);
  if(upload){
    const [,token,family,id,content]=upload;
    try{
      if(request.method==='POST'&&!id){const result=await uploadV3ServiceImage(request,env,token,family);return result?json({ok:true,result},201):fail('Pedido não encontrado.',404);}
      if(request.method==='GET'&&id&&content)return await getV3ServiceImage(env,token,family,Number(id));
      if(request.method==='DELETE'&&id&&!content){const result=await deleteV3ServiceImage(env,token,family,Number(id));return result?json({ok:true}):fail('Arquivo não encontrado.',404);}
      return fail('Método não permitido.',405);
    }catch(e){return errorResponse(e);}
  }
  const submit=url.pathname.match(/^\/api\/v2\/customer-area\/(ord_[a-f0-9]{36})\/v3\/briefing\/(convite|identidade_visual|retrospectiva)\/submit$/);
  if(submit){
    if(request.method!=='POST')return fail('Método não permitido.',405);
    try{const result=await submitV3ServiceBriefing(env.DB,submit[1],submit[2],await boundedJson(request));return result?json({ok:true,briefing:{...result,supplementPaymentsEnabled:env.LIBRI_V3_SUPPLEMENT_PAYMENT_ENABLED==='true'}}):fail('Pedido não encontrado.',404);}catch(e){return errorResponse(e);}
  }
  const match=url.pathname.match(/^\/api\/v2\/customer-area\/(ord_[a-f0-9]{36})\/v3\/briefing(?:\/(shared|convite|identidade_visual|retrospectiva))?$/);
  if(!match)return null;
  try{
    const [,token,module]=match;
    const result=request.method==='GET'&&!module
      ?await customerBrief(env,token)
      :request.method==='PATCH'&&module
        ?await saveV3ModuleDraft(env.DB,token,module,await boundedJson(request))
        :undefined;
    if(result===undefined)return fail('Método não permitido.',405);
    return result?json({ok:true,briefing:result}):fail('Pedido não encontrado.',404);
  }catch(e){return errorResponse(e);}
}
// This handler must remain exclusively inside the existing authenticated
// Admin dispatcher. No customer token or public API can confirm receipt.
export async function handleAdminBriefingV3Api(request,env,url){
 const albumLink=url.pathname.match(/^\/api\/admin\/v2\/orders\/(LIBRI-\d{1,12})\/v3\/moments-link$/);
 if(albumLink){if(request.method!=='POST')return fail('Método não permitido.',405);try{const row=await env.DB.prepare('SELECT public_token FROM v2_orders WHERE order_code=?').bind(albumLink[1]).first();if(!row)return fail('Pedido não encontrado.',404);const result=await linkV3MomentsAlbum(env,row.public_token,await boundedJson(request));return json({ok:true,result,briefing:await getV3AdminBriefing(env.DB,row.public_token)});}catch(e){return errorResponse(e);}}
 const ops=url.pathname.match(/^\/api\/admin\/v2\/orders\/(LIBRI-\d{1,12})\/v3\/(customer-area|customer-access-links|lifecycle|contracts(?:\/\d+\/(?:sign-libri|cancel|pdf))?|briefing-edit\/(?:shared|convite|identidade_visual|retrospectiva)(?:\/submit)?)$/);
 if(ops){
  try{
   const [,code,op]=ops;
   const row=await env.DB.prepare('SELECT o.id,o.public_token FROM v2_orders o JOIN v3_order_checkout_snapshots s ON s.order_id=o.id WHERE o.order_code=?').bind(code).first();
   if(!row)return fail('Pedido V3 não encontrado.',404);
   const token=row.public_token,ctx=await contextV3Briefing(env.DB,token);
   if(op==='customer-area'&&request.method==='GET')return new Response(null,{status:302,headers:{location:'/meu-pedido/'+token,'cache-control':'private, no-store','referrer-policy':'no-referrer'}});
   if(op==='customer-access-links'&&request.method==='PATCH'){
    const body=await boundedJson(request);
    const result=await withV2PaymentLock(env.DB,row.id,async()=>saveV3AccessLinks(env.DB,await contextV3Briefing(env.DB,token),body));
    return json({ok:true,result,briefing:await getV3AdminBriefing(env.DB,token)});
   }
   if(op==='lifecycle'&&request.method==='POST'){const result=await changeV3AdminLifecycle(env,token,await boundedJson(request));return json({ok:true,result,...(result.deleted?{}:{briefing:await getV3AdminBriefing(env.DB,token)})});}
   if(op.startsWith('briefing-edit/')){
    const [,module,submit]=op.split('/');
    const body=await boundedJson(request);
    if(body.confirmed!==true)return fail('Confirme que os dados foram fornecidos pela cliente.',422);
    if(submit&&request.method==='POST')await submitV3ServiceBriefing(env.DB,token,module,body,{actor:'admin'});
    else if(!submit&&request.method==='PATCH')await saveV3ModuleDraft(env.DB,token,module,body,{actor:'admin'});
    else return fail('Método não permitido.',405);
    return json({ok:true,briefing:await getV3AdminBriefing(env.DB,token)});
   }
   if(op.startsWith('contracts')){
    const [,id,action]=op.split('/');
    if(id&&!await env.DB.prepare('SELECT 1 FROM v2_contracts WHERE order_id=? AND id=?').bind(row.id,Number(id)).first())return fail('Contrato não encontrado neste pedido.',404);
    if(request.method!=='GET'&&(ctx.locked||ctx.order.archived_at))return fail('Contrato indisponível para alteração.',409);
    const mapped=new URL(url);mapped.pathname=id?'/api/admin/v2/contracts/'+id+'/'+action:'/api/admin/v2/orders/'+code+'/contracts';
    if(!id&&request.method==='POST')return await withV2PaymentLock(env.DB,row.id,async()=>{
     const fresh=await contextV3Briefing(env.DB,token);
     if(fresh.locked||fresh.order.archived_at||await env.DB.prepare("SELECT 1 FROM v3_service_supplements a JOIN v3_order_services s ON s.id=a.service_id WHERE s.order_id=? AND a.status NOT IN ('cancelled','declined','expired')").bind(row.id).first())return fail('Contratos com alterações complementares exigem revisão contratual. Preserve as condições já aceitas.',409);
     return await handleAdminContractsV2Api(request,env,mapped);
    });
    if(id&&request.method==='POST')return await withV2PaymentLock(env.DB,row.id,async()=>{const fresh=await contextV3Briefing(env.DB,token);const c=await env.DB.prepare('SELECT status FROM v2_contracts WHERE order_id=? AND id=?').bind(row.id,Number(id)).first();if(fresh.locked||fresh.order.archived_at||!c||c.status==='signed'||(action==='sign-libri'&&c.status!=='waiting_libri'))return fail('Contrato indisponível para alteração.',409);return await handleAdminContractsV2Api(request,env,mapped)||fail('Método não permitido.',405);});
    return await handleAdminContractsV2Api(request,env,mapped)||fail('Método não permitido.',405);
   }
   return fail('Método não permitido.',405);
  }catch(e){return errorResponse(e);}
 }
 const capacity=url.pathname.match(/^\/api\/admin\/v2\/orders\/(LIBRI-\d{1,12})\/v3\/paid-capacity$/);
 if(capacity){if(request.method!=='POST')return fail('Método não permitido.',405);if(env.LIBRI_V3_ADMIN_PAYMENT_ENABLED!=='true')return fail('Operação administrativa V3 indisponível.',503);try{const row=await env.DB.prepare('SELECT public_token FROM v2_orders WHERE order_code=?').bind(capacity[1]).first();if(!row)return fail('Pedido não encontrado.',404);const result=await recoverV3PaidCapacity(env.DB,row.public_token,await boundedJson(request));return result?json({ok:true,result,briefing:await getV3AdminBriefing(env.DB,row.public_token)}):fail('Pedido V3 não encontrado.',404);}catch(e){return errorResponse(e);}}

 const urgency=url.pathname.match(/^\/api\/admin\/v2\/orders\/(LIBRI-\d{1,12})\/v3\/urgency$/);
 if(urgency){
  if(request.method!=='POST')return fail('Método não permitido.',405);
  if(env.LIBRI_V3_ADMIN_PAYMENT_ENABLED!=='true')return fail('Operação administrativa V3 ainda indisponível.',503);
  try{const row=await env.DB.prepare('SELECT o.public_token FROM v2_orders o JOIN v3_order_checkout_snapshots s ON s.order_id=o.id WHERE o.order_code=?').bind(urgency[1]).first();if(!row)return fail('Pedido V3 não encontrado.',404);const result=await decideV2Urgency(env.DB,urgency[1],await boundedJson(request));return json({ok:true,result,briefing:await getV3AdminBriefing(env.DB,row.public_token)});}catch(e){return errorResponse(e);}
 }

 const manual=url.pathname.match(/^\/api\/admin\/v2\/orders\/v3\/manual\/(catalog|preview|create)$/);
 if(manual){
  if(env.LIBRI_V3_ADMIN_PAYMENT_ENABLED!=='true')return fail('Pedido manual V3 ainda indisponível.',503);
  try{
   const action=manual[1];if(action==='catalog'&&request.method==='GET')return json({ok:true,result:await getV3RevisionEditor(env.DB)});
   if(request.method!=='POST'||action==='catalog')return fail('Método não permitido.',405);
   const body=await boundedJson(request);
   return json({ok:true,result:action==='preview'?await previewV3ManualOrder(env.DB,body):await createV3ManualOrder(env,body)});
  }catch(e){return errorResponse(e);}
 }
 const revision=url.pathname.match(/^\/api\/admin\/v2\/orders\/(LIBRI-\d{1,12})\/v3\/revision\/(editor|preview|create|withdraw)$/);
 if(revision){
  if(env.LIBRI_V3_ADMIN_PAYMENT_ENABLED!=='true')return fail('Editor V3 ainda indisponível.',503);
  try{
   const [,code,action]=revision;
   if(action==='editor'&&request.method==='GET')return json({ok:true,result:await getV3RevisionEditor(env.DB,code)});
   if(request.method!=='POST')return fail('Método não permitido.',405);
   const body=await boundedJson(request);
   const result=action==='preview'?await previewV3Revision(env.DB,code,body):action==='create'?await createV3Revision(env,code,body):await withdrawV3Revision(env.DB,code,body);
   const row=await env.DB.prepare('SELECT public_token FROM v2_orders WHERE order_code=?').bind(code).first();
   return json({ok:true,result,briefing:await getV3AdminBriefing(env.DB,row.public_token)});
  }catch(e){return errorResponse(e);}
 }
  const cancellation=url.pathname.match(/^\/api\/admin\/v2\/orders\/(LIBRI-\d{1,12})\/v3\/cancellation\/(open|refresh|refund|finalize)$/);
  if(cancellation){
    if(request.method!=='POST')return fail('Método não permitido.',405);
    if(env.LIBRI_V3_ADMIN_PAYMENT_ENABLED!=='true')return fail('Operação administrativa V3 ainda indisponível.',503);
    try{
      const [,code,action]=cancellation,body=await boundedJson(request);
      const result=await ({open:openV3PaidCancellation,refresh:refreshV3Cancellation,refund:refundV3CancellationCharge,finalize:finalizeV3PaidCancellation}[action])(env,code,body);
      const row=await env.DB.prepare('SELECT public_token FROM v2_orders WHERE order_code=?').bind(code).first();
      return json({ok:true,result,briefing:await getV3AdminBriefing(env.DB,row.public_token)});
    }catch(e){return errorResponse(e);}
  }
  const finance=url.pathname.match(/^\/api\/admin\/v2\/orders\/(LIBRI-\d{1,12})\/v3\/finance\/(deposit|balance|pix|recover-pix|cancel-unpaid)$/);
  if(finance){
    if(request.method!=='POST')return fail('Método não permitido.',405);
    if(env.LIBRI_V3_ADMIN_PAYMENT_ENABLED!=='true')return fail('Operação administrativa V3 ainda indisponível.',503);
    try{
      const [,code,action]=finance;
      const body=await boundedJson(request);
      const result=await ({deposit:changeV3AdminDeposit,balance:recordV3AdminBalance,pix:recordV3AdminPix,'recover-pix':recoverV3AdminPix,'cancel-unpaid':cancelV3UnpaidOrder}[action])(env,code,body);
      const row=await env.DB.prepare('SELECT public_token FROM v2_orders WHERE order_code=?').bind(code).first();
      return json({ok:true,result,briefing:await getV3AdminBriefing(env.DB,row.public_token)});
    }catch(e){return errorResponse(e);}
  }
  // Existing V3 order: manual registration does not initiate checkout.
  const manualService=url.pathname.match(/^\/api\/admin\/v2\/orders\/(LIBRI-\d{1,12})\/v3\/manual-service\/(create|\d+\/paid)$/);
  if(manualService){
    if(request.method!=='POST')return fail('Método não permitido.',405);
    if(env.LIBRI_V3_ADMIN_PAYMENT_ENABLED!=='true')return fail('Registro administrativo ainda indisponível.',503);
    try{
      const [,code,action]=manualService;
      const row=await env.DB.prepare('SELECT o.public_token FROM v2_orders o JOIN v3_order_checkout_snapshots s ON s.order_id=o.id WHERE o.order_code=?').bind(code).first();
      if(!row)return fail('Pedido V3 não encontrado.',404);
      const body=await boundedJson(request);
      const result=action==='create'?await registerV3ManualService(env.DB,row.public_token,body):await receiveV3ManualServicePayment(env.DB,row.public_token,Number(action.split('/')[0]),body);
      return json({ok:true,result,briefing:await getV3AdminBriefing(env.DB,row.public_token)});
    }catch(e){return errorResponse(e);}
  }
  const supplement=url.pathname.match(/^\/api\/admin\/v2\/orders\/(LIBRI-\d{1,12})\/v3\/supplements\/(convite|identidade_visual|retrospectiva)\/(preview|create|\d+\/(?:cancel|capacity|verify))$/);
  if(supplement){
    if(request.method!=='POST')return fail('Método não permitido.',405);
    try{
      const [,code,family,action]=supplement;
      const row=await env.DB.prepare('SELECT o.public_token FROM v2_orders o JOIN v3_order_checkout_snapshots s ON s.order_id=o.id WHERE o.order_code=?').bind(code).first();
      if(!row)return fail('Pedido V3 não encontrado.',404);
      const body=await boundedJson(request);
      const id=Number(action.split('/')[0]);
      const result=action==='preview'?await previewV3Supplement(env.DB,row.public_token,family,body):action==='create'?await createV3Supplement(env.DB,row.public_token,family,body):action.endsWith('/capacity')?await previewV3SupplementCapacity(env.DB,row.public_token,family,id):action.endsWith('/verify')?await verifyV3SupplementPayment(env,row.public_token,family,id):await decideV3Supplement(env.DB,row.public_token,family,id,{action:'cancel'},'admin');
      return json({ok:true,result,briefing:await getV3AdminBriefing(env.DB,row.public_token)});
    }catch(e){return errorResponse(e);}
  }
  const final=url.pathname.match(/^\/api\/admin\/v2\/orders\/(LIBRI-\d{1,12})\/v3\/delivery\/(convite|identidade_visual|retrospectiva)\/(publish|files|links)(?:\/(\d+))?$/);
  if(final){
    const [,code,family,action,id]=final;
    try{
      const row=await env.DB.prepare('SELECT o.public_token FROM v2_orders o JOIN v3_order_checkout_snapshots s ON s.order_id=o.id WHERE o.order_code=?').bind(code).first();
      if(!row)return fail('Pedido V3 não encontrado.',404);
      if(action==='files'&&id&&request.method==='GET')return await downloadV3FinalFile(env,row.public_token,family,Number(id),{admin:true});
      let result;
      if(action==='publish'&&!id&&request.method==='POST')result=await deliverV3Service(env,row.public_token,family,await boundedJson(request));
      else if(action==='links'&&!id&&request.method==='POST')result=await editV3DeliveryLinks(env,row.public_token,family,await boundedJson(request));
      else if(action==='files'&&!id&&request.method==='POST')result=await stageV3FinalFile(request,env,row.public_token,family);
      else if(action==='files'&&id&&request.method==='DELETE')result=await removeV3FinalFile(env,row.public_token,family,Number(id),(await boundedJson(request)).version);
      else return fail('Método não permitido.',405);
      return json({ok:true,result,briefing:await getV3AdminBriefing(env.DB,row.public_token)});
    }catch(e){return errorResponse(e);}
  }
  const production=url.pathname.match(/^\/api\/admin\/v2\/orders\/(LIBRI-\d{1,12})\/v3\/production\/(convite|identidade_visual|retrospectiva)(?:\/preview(?:\/(\d+))?)?$/);
  if(production){
    const [,code,family,id]=production;
    try{
      const row=await env.DB.prepare('SELECT o.public_token FROM v2_orders o JOIN v3_order_checkout_snapshots s ON s.order_id=o.id WHERE o.order_code=?').bind(code).first();
      if(!row)return fail('Pedido V3 não encontrado.',404);
      if(request.method==='GET'&&id)return await streamV3ServicePreview(env,row.public_token,family,Number(id),request);
      if(request.method==='POST'&&!id){
        const result=url.pathname.endsWith('/preview')?(family==='retrospectiva'?await publishV3ExternalPreview(env,row.public_token,family,await boundedJson(request)):await publishV3ServicePreview(request,env,row.public_token,family)):await changeV3Production(env.DB,row.public_token,family,await boundedJson(request),'admin');
        return json({ok:true,result,briefing:await getV3AdminBriefing(env.DB,row.public_token)});
      }
      return fail('Método não permitido.',405);
    }catch(e){return errorResponse(e);}
  }
  const agenda=url.pathname.match(/^\/api\/admin\/v2\/orders\/(LIBRI-\d{1,12})\/v3\/agenda\/(convite|identidade_visual|retrospectiva)\/(preview|schedule|release|start)$/);
  if(agenda){
    if(request.method!=='POST')return fail('Método não permitido.',405);
    try{
      const row=await env.DB.prepare('SELECT o.public_token FROM v2_orders o JOIN v3_order_checkout_snapshots s ON s.order_id=o.id WHERE o.order_code=?').bind(agenda[1]).first();
      if(!row)return fail('Pedido V3 não encontrado.',404);
      const body=await boundedJson(request);
      const result=agenda[3]==='start'?await startV3ServiceFromBriefing(env.DB,row.public_token,agenda[2],body):agenda[3]==='preview'?await previewV3ServiceAgenda(env.DB,row.public_token,agenda[2],body):agenda[3]==='release'?await releaseV3ServiceCapacity(env.DB,row.public_token,agenda[2],body):await scheduleV3Service(env.DB,row.public_token,agenda[2],body);
      return json({ok:true,result,briefing:await getV3AdminBriefing(env.DB,row.public_token)});
    }catch(e){return errorResponse(e);}
  }
  const match=url.pathname.match(/^\/api\/admin\/v2\/orders\/(LIBRI-\d{1,12})\/v3\/briefing(?:\/(retro-materials)|(\/(?:convite|identidade_visual|retrospectiva)\/review)|(\/(?:convite|identidade_visual)\/uploads\/\d+\/content))?$/);
  if(!match)return null;
  try{
    const row=await env.DB.prepare(`SELECT o.id,o.public_token FROM v2_orders o JOIN v3_order_checkout_snapshots s ON s.order_id=o.id WHERE o.order_code=?`).bind(match[1]).first();
    if(!row)return fail('Pedido V3 não encontrado.',404);
    if(request.method==='GET'&&!match[2]&&!match[3]&&!match[4])return json({ok:true,briefing:{...await getV3AdminBriefing(env.DB,row.public_token),momentsLinkEnabled:momentsEnabled(env)}});
    if(request.method==='POST'&&match[2]){
      const receipt=await recordV3RetroMaterialReceipt(env.DB,row.id,await boundedJson(request));
      return json({ok:true,receipt,briefing:await getV3AdminBriefing(env.DB,row.public_token)});
    }
    if(request.method==='POST'&&match[3]){
      const family=match[3].split('/')[1];
      return json({ok:true,briefing:await reviewV3ServiceBriefing(env.DB,row.public_token,family,await boundedJson(request))});
    }
    if(request.method==='GET'&&match[4]){
      const [,family,,id]=match[4].split('/');
      const response=await getV3ServiceImage(env,row.public_token,family,Number(id));
      if(response.ok&&url.searchParams.get('download')==='1'){
        const upload=await env.DB.prepare('SELECT original_filename FROM v3_service_uploads WHERE order_id=? AND family=? AND id=?').bind(row.id,family,Number(id)).first();
        const headers=new Headers(response.headers);headers.set('content-disposition',"attachment; filename*=UTF-8''"+encodeURIComponent(upload?.original_filename||'imagem'));
        return new Response(response.body,{status:response.status,headers});
      }
      return response;
    }
    return fail('Método não permitido.',405);
  }catch(e){return errorResponse(e);}
}
