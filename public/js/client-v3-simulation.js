// Isolated browser-only preview. Never calls customer, payment, or upload endpoints.
import {startV3CustomerArea} from './client-v2-area-v3.js?v=147';
import {buildV3ModuleSchema} from './briefing-schema-v3.v119.js?v=127';
export async function mountSimulatedCustomerArea({preview,form,cart}){
 const services=preview.services.map(s=>({family:s.family,productCode:s.product_code,productName:s.productName,variantName:s.variantName,totalCents:s.totalCents,extras:s.extras,briefingStatus:'available',productionStatus:'pending',deliveryWindow:form.deliveryWindow,delivery:{delivered:false}}));
 const schemaContext={order:{event_type:cart.eventType,honoree_display_name:form.honoreeName,event_date:form.eventDate},services:preview.services};
 let uploadId=0;
 const area={orderCode:'LIBRI-TESTE',customerFirstName:String(form.name||'Cliente').trim().split(/\s+/)[0],locked:false,orderStatus:'briefing_pending',event:{type:cart.eventType,honoreeName:form.honoreeName,date:form.eventDate},payment:{fullyPaid:true,receivedCents:preview.totalCents,totalCents:preview.totalCents,depositPercent:100,depositCents:preview.totalCents,remainingCents:0},deliveryWindow:{...(form.deliveryWindow||{start:form.eventDate,end:form.eventDate}),provisional:true},services,modules:['shared',...services.map(s=>s.family)].map(module=>({module,editable:true,revision:0,data:{},uploads:[]})),schemaContext,simulation:true,supplements:[]};
 function rebuild(){
  const drafts=Object.fromEntries(area.modules.map(m=>[m.module,m.data]));
  for(const m of area.modules)m.schema=buildV3ModuleSchema(schemaContext.order,schemaContext.services,m.module,drafts);
  return {briefing:structuredClone(area)};
 }
 const endpoint='/api/v2/customer-area/simulation-local/v3/briefing';
 const localApi=async(path,opts={})=>{
  if(path==='/api/v2/customer-area/simulation-local/v3/contracts')return {result:{contracts:[],order:{customerName:form.name}}};
  if(path===endpoint&&!opts.method)return rebuild();
  if(!path.startsWith(endpoint+'/'))throw Error('Operação real bloqueada no modo de teste.');
  const [module,action,id]=path.slice(endpoint.length+1).split('/'),m=area.modules.find(x=>x.module===module);
  if(!m)throw Error('Seção inválida.');
  const payload=opts.body?JSON.parse(opts.body):{};
  if(opts.method==='PATCH'&&!action&&m.editable){m.data=payload.data;m.revision++;const service=services.find(s=>s.family===module);if(service)service.briefingStatus='in_progress';}
  else if(opts.method==='POST'&&action==='submit'&&m.editable&&module!=='shared'){m.editable=false;area.modules.find(x=>x.module==='shared').editable=false;const service=services.find(s=>s.family===module);service.briefingStatus='completed';}
  else if(opts.method==='DELETE'&&action==='uploads'&&m.editable){m.uploads=m.uploads.filter(x=>String(x.id)!==id);}
  else throw Error('Operação indisponível no modo de teste.');
  return rebuild();
 };
 const upload=async(path,body,onProgress)=>{
  const module=path.slice(endpoint.length+1).split('/')[0],m=area.modules.find(x=>x.module===module);
  if(!m?.editable)throw Error('Seção indisponível.');
  const fieldKey=body.get('fieldKey'),file=body.get('file');
  // Keep only the filename; no bytes are persisted or sent.
  if(body.get('authorizationAccepted')==='true')m.data.private_photo_authorization='sim';
  m.uploads.push({id:++uploadId,fieldKey,originalFilename:file.name,contentPath:'#'});
  onProgress(1);
  return {ok:true,result:{id:uploadId}};
 };
 const initial=rebuild().briefing;
 const css=document.createElement('link');css.rel='stylesheet';css.href='/css/client-v2.css?v=20261124-v119-v135';
 await new Promise((resolve,reject)=>{css.onload=resolve;css.onerror=()=>reject(Error('Não foi possível carregar a área de teste.'));document.head.append(css);});
 for(const el of [...document.querySelectorAll('link[rel="stylesheet"]')])if(el!==css)el.remove();
 document.documentElement.removeAttribute('data-libri-shop');document.documentElement.removeAttribute('data-v3-theme');
 document.body.className='libri-v3-area-body';document.body.dataset.simulation='true';
 document.body.innerHTML='<aside class="private-simulation-banner" role="status"><strong>MODO DE TESTE</strong> · Pagamento simulado. Nenhum dado será enviado. <a href="/loja?simular=1">Reiniciar teste</a> · <a href="/loja">Sair do teste</a></aside><header class="site-header"><a class="brand" href="/loja?simular=1" aria-label="Libri Convites"><span class="brand-copy"><img class="private-wordmark" src="/images/1c109090-7567-4c22-8cf3-bacf95b8521e.png" alt="Libri Convites"></span></a></header><main id="app" class="app-shell" aria-live="polite"></main>';
 window.scrollTo(0,0);
 return startV3CustomerArea(document.getElementById('app'),{token:'simulation-local',initial,api:localApi,upload});
}
