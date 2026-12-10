// Browser-only simulation. No requests to order, payment, upload or WhatsApp APIs.
import {buildV3ModuleSchema} from './briefing-schema-v3.v119.js?v=129';
import {startV3CustomerArea} from './client-v2-area-v3.js?v=151';
export const SIM_TOKEN='ord_'+'0'.repeat(36);
export const SIM_KEY='libriCustomerSimulationV1';
export function beginCustomerSimulation({quote,eventType,eventSubtype,form,window}){
 const ctx={order:{event_type:eventType,event_subtype:eventSubtype,honoree_display_name:form.honoreeName,event_date:form.eventDate},services:quote.items.map(s=>({family:s.family,product_code:s.productCode,snapshot:s.briefingPreview}))};
 if(ctx.services.some(s=>!s.snapshot))throw Error('Não foi possível preparar os dados de teste deste modelo.');
 const area={orderCode:'LIBRI-TESTE',customerFirstName:form.name.trim().split(/\s+/)[0],locked:false,orderStatus:'briefing_pending',event:{type:eventType,honoreeName:form.honoreeName,date:form.eventDate},payment:{totalCents:quote.totalCents,receivedCents:quote.totalCents,fullyPaid:true,depositPercent:100,remainingCents:0},deliveryWindow:{start:window.start,end:window.end,provisional:true},services:quote.items.map(s=>({family:s.family,productCode:s.productCode,productName:s.productName,variantName:s.variantName,briefingStatus:'available',productionStatus:'pending',totalCents:s.totalCents,extras:(s.extras||[]).map(x=>({name:x.name,quantity:x.quantity})),deliveryWindow:{start:window.start,end:window.end}})),modules:['shared',...ctx.services.map(s=>s.family)].map(module=>({module,editable:true,revision:0,data:{},uploads:[]})),schemaContext:ctx,supplements:[]};
 sessionStorage.setItem(SIM_KEY,JSON.stringify(area));
 location.assign('/meu-pedido/'+SIM_TOKEN+'?simular=1');
}
export async function startCustomerSimulation(root){
 const raw=sessionStorage.getItem(SIM_KEY);
 if(!raw)throw Error('Inicie uma simulação pela loja.');
 let area=JSON.parse(raw);
 if(area.orderCode!=='LIBRI-TESTE'||!area.schemaContext||!Array.isArray(area.modules))throw Error('Simulação inválida.');
 document.body.dataset.simulation='true';
 const base='/api/v2/customer-area/'+SIM_TOKEN+'/v3/briefing',previewUrls=new Map();
 function snapshot(){
  const drafts=Object.fromEntries(area.modules.map(m=>[m.module,m.data]));
  for(const m of area.modules)m.schema=buildV3ModuleSchema(area.schemaContext.order,area.schemaContext.services,m.module,drafts);
  sessionStorage.setItem(SIM_KEY,JSON.stringify(area));const result=JSON.parse(JSON.stringify(area));for(const m of result.modules)for(const x of m.uploads)x.previewPath=previewUrls.get(String(x.id))||'';return result;
 }
 async function api(path,opts={}){
  if(path==='/api/v2/customer-area/'+SIM_TOKEN+'/v3/contracts')return {result:{contracts:[],order:{customerName:area.customerFirstName}}};
  if(path===base)return {briefing:snapshot()};
  if(!path.startsWith(base+'/'))throw Error('Esta operação não está disponível na simulação.');
  const [module,action,id]=path.slice(base.length+1).split('/'),m=area.modules.find(x=>x.module===module);
  if(!m||!m.editable)throw Error('Dados de teste bloqueados.');
  if(opts.method==='PATCH'&&!action){const body=JSON.parse(opts.body);if(body.revision!==m.revision)throw Error('Recarregue a simulação.');m.data=body.data;m.revision++;const s=area.services.find(x=>x.family===module);if(s)s.briefingStatus='in_progress';}
  else if(opts.method==='POST'&&action==='submit'&&module!=='shared'){m.editable=false;area.modules.find(x=>x.module==='shared').editable=false;const s=area.services.find(x=>x.family===module);s.briefingStatus='completed';if(area.services.every(x=>x.briefingStatus==='completed'))area.orderStatus='production_pending';}
  else if(opts.method==='DELETE'&&action==='uploads'){if(previewUrls.has(id))URL.revokeObjectURL(previewUrls.get(id));previewUrls.delete(id);m.uploads=m.uploads.filter(x=>String(x.id)!==id);}
  else throw Error('Esta operação não está disponível na simulação.');
  return {briefing:snapshot()};
 }
 async function upload(path,body,onProgress){
  const module=path.slice(base.length+1).split('/')[0],m=area.modules.find(x=>x.module===module),fieldKey=body.get('fieldKey'),file=body.get('file');
  if(!m?.editable||!file)throw Error('Arquivo de teste inválido.');
  const rule=m.schema.uploadRules.find(x=>x.fieldKey===fieldKey);
  const replaceId=body.get('replaceId'),old=replaceId?m.uploads.find(x=>String(x.id)===String(replaceId)&&x.fieldKey===fieldKey):null;
  if(!rule||replaceId&&!old||!old&&m.uploads.filter(x=>x.fieldKey===fieldKey).length>=rule.max)throw Error('Limite de arquivos atingido.');
  if(rule.requiresUploadAuthorization)m.data.private_photo_authorization='sim';
  const id=String(Date.now())+String(Math.random()).slice(2,8);
  // Retain only filename/count, not image bytes. No network transfer.
  const previewId=String(old?.id||id);if(previewUrls.has(previewId))URL.revokeObjectURL(previewUrls.get(previewId));previewUrls.set(previewId,URL.createObjectURL(file));
  if(old)old.originalFilename=file.name;else m.uploads.push({id,fieldKey,originalFilename:file.name,contentPath:'#'});
  snapshot();onProgress(1);return {ok:true,result:{id:old?.id||id}};
 }
 const banner=document.createElement('div');banner.className='private-simulation-banner';banner.innerHTML='<strong>MODO DE TESTE</strong> · Pagamento simulado. Nenhum pedido ou arquivo real foi enviado. <a href="/loja?simular=1">Nova simulação</a> · <a href="/loja">Sair do teste</a>';
 document.body.insertBefore(banner,document.body.firstChild);
 banner.addEventListener('click',e=>{if(e.target.closest('a'))sessionStorage.removeItem(SIM_KEY);});
 await startV3CustomerArea(root,{token:SIM_TOKEN,initial:snapshot(),api,upload,simulation:true});
}
