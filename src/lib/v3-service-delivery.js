import {externalV3RetroMedia} from './v3-retro-external-media.js';
import {contextV3Briefing} from './v3-modular-briefing.js';
import {withV2PaymentLock} from './v2-payment-lock.js';
import {randomToken,fail as httpFail} from './http.js';
const MAX=80*1024*1024, DAY=86400000;
const mimeExt={'video/mp4':'.mp4','video/webm':'.webm','image/jpeg':'.jpg','image/png':'.png','image/webp':'.webp','application/pdf':'.pdf','application/zip':'.zip','application/x-zip-compressed':'.zip'};
const fail=(message,status=409)=>{const e=new Error(message);e.status=status;throw e;};
async function access(db,token,family){
 const ctx=await contextV3Briefing(db,token);if(!ctx)return null;
 if(ctx.locked||ctx.order.status==='cancelled'||ctx.order.archived_at)fail('Serviço indisponível.',403);
 const s=ctx.services.find(x=>x.family===family);if(!s)fail('Serviço não contratado.',404);
 return {ctx,s};
}
function check(s,version){
 if(!['in_production','approved'].includes(s.production_status))fail('Inicie a produção ou conclua a prévia já publicada antes de entregar.');
 if(!Number.isSafeInteger(version)||version!==s.production_version)fail('Atualize a ficha antes de continuar.');
}
function interactive(s){return s.family==='convite'&&(/^interactive_/.test(s.product_code)||s.product_code==='cinematic_interactive');}
function cinematic(s){return s.family==='convite'&&['cinematic_video','cinematic_interactive'].includes(s.product_code);}
// Direct file download, preserving the optional Drive resource key. Google may still require confirmation or sign-in.
export function driveFileDownload(value){try{const u=new URL(value);if(u.protocol!=='https:'||u.hostname!=='drive.google.com'||u.username||u.password||u.port)return null;const parts=u.pathname.split('/').filter(Boolean);const id=parts[0]==='file'&&parts[1]==='d'?parts[2]:u.pathname==='/open'?u.searchParams.get('id'):'';if(!id||!(/^[A-Za-z0-9_-]+$/).test(id))return null;const result=new URL('https://drive.usercontent.google.com/download');result.searchParams.set('export','download');result.searchParams.set('id',id);if(u.searchParams.get('resourcekey'))result.searchParams.set('resourcekey',u.searchParams.get('resourcekey'));return result.href;}catch{return null;}}
function link(value){
 try{const u=new URL(value);if(u.protocol==='https:'&&!u.username&&!u.password&&u.port===''&&(u.hostname==='libriconvites.com.br'||u.hostname.endsWith('.libriconvites.com.br')))return u.href;}catch{}
 fail('Informe o link HTTPS publicado no domínio da Libri.',422);
}
export async function getV3Delivery(db,s,{admin=false}={}){
 const delivered=s.production_status==='delivered'&&!!s.delivered_at;
 const available=delivered&&Date.now()<Date.parse(s.download_until);
 const rows=(await db.prepare('SELECT id,filename,mime_type,size_bytes,purged_at FROM v3_service_final_files WHERE service_id=? ORDER BY id').bind(s.id).all()).results||[];
 return {delivered,deliveredAt:s.delivered_at,downloadUntil:s.download_until,originalsUntil:s.originals_until,downloadAvailable:available,
 interactiveRequired:interactive(s),videoRequired:cinematic(s),interactiveUrl:delivered?s.interactive_url:null,
 externalDownloadUrl:available&&cinematic(s)&&s.external_delivery_channel==='drive'?driveFileDownload(s.external_delivery_url):null,
 externalChannel:delivered?s.external_delivery_channel:null,externalUrl:available?s.external_delivery_url:null,
 files:(admin||delivered?rows:[]).map(r=>({id:r.id,filename:r.filename,mimeType:r.mime_type,sizeBytes:r.size_bytes,available:!r.purged_at&&(available||admin&&!delivered)})),
 warning:available&&Date.parse(s.download_until)-Date.now()<=7*DAY?'Baixe seus arquivos antes do vencimento.':null};
}
export async function stageV3FinalFile(request,env,token,family){
 if(family==='retrospectiva')fail('Entregue a retrospectiva pelo WhatsApp ou Google Drive.',422);
 if(!env.FILES)fail('Armazenamento indisponível.',503);
 const initial=await access(env.DB,token,family);if(!initial)return null;
 if(Number(request.headers.get('content-length')||0)>MAX+100000)fail('Arquivo acima de 80 MB.',413);
 const form=await request.formData(),file=form.get('file'),version=Number(form.get('version'));
 if(file?.type?.startsWith('video/'))fail('Entregue o vídeo por link do Google Drive, sem upload ao portal.',422);
 if(!file||typeof file.stream!=='function'||!Object.hasOwn(mimeExt,file.type)||file.size<=0||file.size>MAX)fail('Envie MP4, WebM, JPG, PNG, WebP, PDF ou ZIP de até 80 MB.',422);
 return withV2PaymentLock(env.DB,initial.ctx.order.id,async()=>{
 const {s}=await access(env.DB,token,family);check(s,version);
 const count=await env.DB.prepare('SELECT COUNT(*) AS n FROM v3_service_final_files WHERE service_id=? AND purged_at IS NULL').bind(s.id).first();
 if(count.n>=30)fail('Limite de 30 arquivos por serviço.');
 const filename=(String(file.name||'arquivo').replace(/[\x00-\x1f\x7f/\\]/g,'_').slice(0,160)||'arquivo') ;
 const key='orders/'+s.order_id+'/v3/'+family+'/final/'+randomToken('final_')+mimeExt[file.type];
 await env.FILES.put(key,file.stream(),{httpMetadata:{contentType:file.type,cacheControl:'private, no-store'}});
 try{await env.DB.batch([
 env.DB.prepare('INSERT INTO v3_service_final_files(service_id,filename,mime_type,size_bytes,r2_key) VALUES(?,?,?,?,?)').bind(s.id,filename,file.type,file.size,key),
 env.DB.prepare('UPDATE v3_order_services SET production_version=production_version+1 WHERE id=?').bind(s.id)
 ]);}catch(e){await env.FILES.delete(key).catch(()=>{});throw e;}
 return getV3Delivery(env.DB,s,{admin:true});
 });
}
export async function removeV3FinalFile(env,token,family,id,version){
 const initial=await access(env.DB,token,family);if(!initial)return null;
 if(!env.FILES)fail('Armazenamento indisponível.',503);
 return withV2PaymentLock(env.DB,initial.ctx.order.id,async()=>{
 const {s}=await access(env.DB,token,family);check(s,version);
 const row=await env.DB.prepare('SELECT r2_key FROM v3_service_final_files WHERE service_id=? AND id=? AND purged_at IS NULL').bind(s.id,id).first();
 if(!row)fail('Arquivo não encontrado.',404);
 await env.FILES.delete(row.r2_key);
 await env.DB.batch([env.DB.prepare('DELETE FROM v3_service_final_files WHERE service_id=? AND id=?').bind(s.id,id),env.DB.prepare('UPDATE v3_order_services SET production_version=production_version+1 WHERE id=?').bind(s.id)]);
 return true;
 });
}
export async function deliverV3Service(env,token,family,input={}){
 const initial=await access(env.DB,token,family);if(!initial)return null;
 return withV2PaymentLock(env.DB,initial.ctx.order.id,async()=>{
 const {s,ctx}=await access(env.DB,token,family);const externalDone=input.deliveredViaWhatsapp===true;
 if(externalDone){if(!['pending','ready','in_production','waiting_customer','adjustments','approved'].includes(s.production_status)||input.version!==s.production_version)fail('Atualize a ficha antes de finalizar.');}else check(s,input.version);
 if(!ctx.finance?.fullyPaid)fail('Registre o saldo integral do pedido antes de liberar a entrega.');
 if(await env.DB.prepare("SELECT 1 FROM v3_service_supplements a JOIN v3_order_services z ON z.id=a.service_id WHERE z.order_id=? AND (z.family=? OR json_extract(a.offer_json,'$.targetFamily')=?) AND a.status IN ('accepted','payment_pending','review')").bind(s.order_id,family,family).first())fail('Concilie os adicionais contratados antes de liberar a entrega.');
 if(input.confirmed!==true)fail('Confirme a entrega completa.',422);
 const approved=await env.DB.prepare("SELECT id,status FROM v3_service_previews WHERE service_id=? ORDER BY version DESC LIMIT 1").bind(s.id).first();
 if(s.production_status==='approved'&&approved?.status!=='approved')fail('A última prévia precisa estar aprovada.');
 const files=(await env.DB.prepare('SELECT r2_key FROM v3_service_final_files WHERE service_id=? AND purged_at IS NULL').bind(s.id).all()).results||[];
 const url=interactive(s)&&(!externalDone||input.interactiveUrl)?link(input.interactiveUrl):null;
 const external=family==='convite'&&input.externalUrl?externalV3RetroMedia({channel:'drive',url:input.externalUrl}):externalDone?{channel:'whatsapp',url:null}:family==='retrospectiva'?externalV3RetroMedia({channel:input.externalChannel,url:input.externalUrl}):(input.externalUrl?externalV3RetroMedia({channel:'drive',url:input.externalUrl}):null);
 if(cinematic(s)&&((!externalDone&&!external?.url)||(external?.url&&!driveFileDownload(external.url))))fail('Informe o link do arquivo de vídeo no Google Drive (não uma pasta).',422);
 if(!external&&!url&&!files.length)fail('Informe o link do Google Drive para entregar os arquivos finais.',422);
 if(!externalDone&&files.length&&!env.FILES)fail('Armazenamento indisponível.',503);
 for(const f of externalDone?[]:files){if(!await env.FILES.head(f.r2_key))fail('Um arquivo final está indisponível. Confira antes de entregar.');}
 const now=new Date(),stamp=now.toISOString(),until=n=>new Date(now.getTime()+n*DAY).toISOString();
 await env.DB.batch([
 env.DB.prepare("UPDATE v3_order_services SET production_status='delivered',delivered_at=?,download_until=?,originals_until=?,interactive_url=?,external_delivery_channel=?,external_delivery_url=?,production_version=production_version+1,updated_at=datetime('now') WHERE id=?").bind(stamp,until(90),until(30),url,external?.channel||null,external?.url||null,s.id),
 ...(externalDone?[env.DB.prepare("UPDATE v3_service_previews SET status='replaced' WHERE service_id=? AND status IN ('active','adjustments')").bind(s.id)]:[]),
 env.DB.prepare("INSERT INTO v3_service_production_events(service_id,actor,action,note,preview_id) VALUES(?,'admin','delivered',?,?)").bind(s.id,externalDone?'Entrega final confirmada pela administração via WhatsApp, sem inventar respostas ou aprovação da prévia.':'',approved?.status==='approved'?approved.id:null)
 ]);
 return getV3Delivery(env.DB,{...s,production_status:'delivered',delivered_at:stamp,download_until:until(90),originals_until:until(30),interactive_url:url,external_delivery_channel:external?.channel||null,external_delivery_url:external?.url||null},{admin:true});
 });
}
export async function editV3DeliveryLinks(env,token,family,input={}){
 const initial=await access(env.DB,token,family);if(!initial)return null;
 return withV2PaymentLock(env.DB,initial.ctx.order.id,async()=>{
  const {s,ctx}=await access(env.DB,token,family);
  if(s.production_status!=='delivered'||!s.delivered_at)fail('A entrega ainda não foi concluída.');
  if(!ctx.finance?.fullyPaid)fail('Registre o saldo integral do pedido.');
  if(!Number.isSafeInteger(input.version)||input.version!==s.production_version)fail('Atualize a ficha antes de continuar.');
  if(input.confirmed!==true)fail('Confirme a alteração dos endereços.',422);
  const hasVideo=Object.hasOwn(input,'externalUrl'),hasInvite=Object.hasOwn(input,'interactiveUrl');
  if(!hasVideo&&!hasInvite)fail('Informe o que deseja atualizar.',422);
  let video=s.external_delivery_url,channel=s.external_delivery_channel,invite=s.interactive_url;
  if(hasVideo){
   if(input.externalUrl){
    if(!s.download_until||Date.now()>=Date.parse(s.download_until))fail('O prazo de download já terminou. Não é possível reativá-lo pela edição.');
    video=externalV3RetroMedia({channel:'drive',url:input.externalUrl}).url;
    if(cinematic(s)&&!driveFileDownload(video))fail('Informe o arquivo do vídeo no Google Drive (não uma pasta).',422);
    channel='drive';
   }else{video=null;if(channel==='drive')channel=null;}
  }
  if(hasInvite){if(!interactive(s))fail('Este modelo não possui convite interativo.',422);invite=input.interactiveUrl?link(input.interactiveUrl):null;}
  await env.DB.batch([
   env.DB.prepare("UPDATE v3_order_services SET interactive_url=?,external_delivery_channel=?,external_delivery_url=?,production_version=production_version+1,updated_at=datetime('now') WHERE id=?").bind(invite,channel,video,s.id),
   env.DB.prepare("INSERT INTO v3_service_production_events(service_id,actor,action,note) VALUES(?,'admin','delivery_links_updated','Endereços de entrega atualizados, sem alterar a data ou os prazos.')").bind(s.id)
  ]);
  return getV3Delivery(env.DB,{...s,interactive_url:invite,external_delivery_channel:channel,external_delivery_url:video},{admin:true});
 });
}
// Only resolve metadata on the published Libri invitation itself. No cookies, redirects,
// private order token, third-party thumbnail service or persistent image cache.
export async function resolveV3InvitePreview(value,request=fetch){
 try{
  const page=new URL(value);
  if(page.protocol!=='https:'||page.username||page.password||page.port||!((page.hostname==='libriconvites.com.br'||page.hostname.endsWith('.libriconvites.com.br'))&&page.hostname!=='pedidos.libriconvites.com.br'))return null;
  const response=await request(page.href,{redirect:'error',headers:{accept:'text/html'},signal:AbortSignal.timeout(3500)});
  if(!response.ok||!/^text\/html\b/i.test(response.headers.get('content-type')||'')||!response.body)return null;
  const reader=response.body.getReader(),decoder=new TextDecoder();let html='',bytes=0;
  try{
   while(bytes<131072){
    const part=await reader.read();if(part.done)break;
    const chunk=part.value.subarray(0,131072-bytes);bytes+=chunk.byteLength;html+=decoder.decode(chunk,{stream:true});
    if(/<\/head\s*>/i.test(html))break;
   }
  }finally{await reader.cancel().catch(()=>{});}
  const head=html.split(/<\/head\s*>/i)[0].replace(/<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script\s*>/gi,'');
  for(const tag of head.matchAll(/<meta\b[^>]*>/gi)){
   const attrs=Object.create(null);for(const a of tag[0].matchAll(/([a-z][\w:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+))/gi))attrs[a[1].toLowerCase()]=a[2]??a[3]??a[4];
   if(!['og:image','og:image:secure_url','twitter:image'].includes((attrs.property||attrs.name||'').toLowerCase())||!attrs.content)continue;
   const img=new URL(attrs.content.replace(/&amp;/g,'&'),page);
   if(img.origin===page.origin&&!img.username&&!img.password&&!img.port&&!/\/(?:api|admin|meu-pedido)(?:\/|$)/i.test(img.pathname))return img.href;
  }
 }catch{}
 return null;
}
export async function getV3InvitePreview(env,token){
 const c=await access(env.DB,token,'convite');
 if(!c||!c.ctx.finance?.fullyPaid||c.s.production_status!=='delivered'||!c.s.interactive_url)return null;
 return resolveV3InvitePreview(c.s.interactive_url);
}
export async function downloadV3FinalFile(env,token,family,id,{admin=false}={}){
 const c=await access(env.DB,token,family);if(!c)return httpFail('Pedido não encontrado.',404);
 if(!admin&&!c.ctx.finance?.fullyPaid)return httpFail('Saldo do pedido em aberto.',403);
 const s=c.s,delivered=s.production_status==='delivered';
 if(!delivered&&!(admin&&['in_production','approved'].includes(s.production_status)))return httpFail('Arquivo ainda não entregue.',403);
 if(delivered&&(!s.download_until||Date.now()>=Date.parse(s.download_until)))return httpFail('Prazo de download encerrado.',410);
 const row=await env.DB.prepare('SELECT * FROM v3_service_final_files WHERE service_id=? AND id=? AND purged_at IS NULL').bind(s.id,id).first();
 if(!row)return httpFail('Arquivo não encontrado.',404);
 if(!env.FILES)return httpFail('Armazenamento indisponível.',503);
 const o=await env.FILES.get(row.r2_key);if(!o)return httpFail('Arquivo não encontrado.',404);
 return new Response(o.body,{headers:{'content-type':'application/octet-stream','content-disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(row.filename),'content-length':String(row.size_bytes),'cache-control':'private, no-store','x-content-type-options':'nosniff','x-robots-tag':'noindex, nofollow','referrer-policy':'no-referrer'}});
}
