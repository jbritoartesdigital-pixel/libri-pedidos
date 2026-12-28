import {buildDeliveryMessage,copyDeliveryMessage} from './admin-v3-delivery-message.js?v=20261215-copy';
import {customerMessageSuggestions} from './admin-v3-customer-messages.js?v=20261213-briefing-link';
import {v3FieldHtml} from './client-v2-area-v3.js?v=151';
import {buildV3ModuleSchema} from './briefing-schema-v3.v119.js?v=20261228-briefing-v3';
import {orderGalleryHtml,bindOrderGallery} from './admin-order-gallery.v124.js';
import {openOrderDrawer} from './admin-order-drawer.v123.js';
import {api,esc,money,modal,showToast,dateTimeBr} from './admin-v2-core.js';
const names={shared:'Dados da comemoração',convite:'Convite digital',identidade_visual:'Libri Ateliê',retrospectiva:'Retrospectiva'};
const value=(f,v)=>{const opts=f.options||[];const label=x=>opts.find(o=>typeof o==='object'&&o.value===x)?.label||x;return Array.isArray(v)?v.map(label).join(', '):label(v);};
export async function openV3AdminOrder(code,initial,onChanged,initialView={}){
 const base='/api/admin/v2/orders/'+encodeURIComponent(code)+'/v3/briefing';
 const close=openOrderDrawer(code+' · '+initial.event.honoreeName,'<div id="v3AdminOrder"></div>');
 const host=document.getElementById('v3AdminOrder');let brief=initial,busy=false,error='',agenda={},supplementDrafts={},supplementCapacity={},revisionEditor=null,revisionPreview=null;
 function materials(m){
  const r=m.receipt||{},s=m.schema.materials;
  if(!s)return '';
  const ds=JSON.parse(r.videoDurationsJson||'[]');
  return '<section class="card"><h4>Materiais pelo WhatsApp</h4><p>Contratado: '+esc(s.maxPhotos)+' fotos, '+esc(s.maxVideos)+' vídeos. '+esc(s.maxVideoSeconds||60)+'s por vídeo.</p>'+
  '<label>Fotos recebidas <input type="number" min="0" max="'+esc(s.maxPhotos)+'" data-retro="photoCount" value="'+esc(r.photoCount||0)+'"></label>'+
  '<label>Vídeos recebidos <input type="number" min="0" max="'+esc(s.maxVideos)+'" data-retro="videoCount" value="'+esc(r.videoCount||0)+'"></label>'+
  '<label>Duração de cada vídeo em segundos (separada por vírgula) <input data-retro="durations" value="'+esc(ds.join(', '))+'"></label>'+
  (s.rawVideoSeconds?'<label>Material bruto em segundos <input type="number" min="0" max="'+esc(s.rawVideoSeconds)+'" data-retro="rawVideoSeconds" value="'+esc(r.rawVideoSeconds||0)+'"></label>':'')+
  '<label><input type="checkbox" data-retro="complete" '+(r.completeAt?'checked':'')+'> Todos os materiais necessários foram recebidos e conferidos</label>'+
  '<p>'+ (r.completeAt?'Recebimento completo confirmado.':'Recebimento ainda não confirmado como completo.')+'</p><button class="btn btn-secondary" data-v3-admin="receipt">Registrar recebimento</button></section>';
 }
 function agendaHtml(s){
 if(s.deliveryWindow&&s.productionStatus!=='pending')return '<p>Entrega confirmada: '+esc(s.deliveryWindow.start)+' a '+esc(s.deliveryWindow.end)+'</p><p>Serviço programado para produção.</p>';
 if(!s.reviewedAt||s.productionStatus!=='pending')return '';
 const a=agenda[s.family],dependent=s.family==='convite'&&brief.services.some(x=>x.family==='identidade_visual');
 return '<details class="notice"><summary>Opções de agenda</summary>'+(brief.orderMeta?.source==='manual_whatsapp'?'<p>Data definida por você. A agenda será reconciliada sem alterar a entrega.</p>':'')+
 (dependent?'<label>O convite depende da identidade do Ateliê? <select data-dependency="'+esc(s.family)+'"><option value="">Selecione</option><option value="yes" '+(a?.depends===true?'selected':'')+'>Sim</option><option value="no" '+(a?.depends===false?'selected':'')+'>Não</option></select></label>':'')+
 '<button class="btn btn-secondary" data-v3-admin="agenda" data-family="'+esc(s.family)+'">'+(brief.orderMeta?.source==='manual_whatsapp'?'Usar data definida':'Consultar agenda')+'</button>'+
 (a?.options?.length?'<label>Janela de entrega <select data-window="'+esc(s.family)+'">'+a.options.map((o,i)=>'<option value="'+i+'">'+esc(o.start)+' a '+esc(o.end)+'</option>').join('')+'</select></label><button class="btn btn-primary" data-v3-admin="schedule" data-family="'+esc(s.family)+'">Confirmar e liberar serviço</button>':a?'<p>Não há janela disponível. Revise a agenda antes de prometer uma data.</p>':'')+'</details>';
 }
 function externalFields(family,kind){
 const key=kind+'-'+family;
 return '<label>Canal de envio <select data-external-channel="'+key+'"><option value="whatsapp">WhatsApp</option><option value="drive">Google Drive</option></select></label><label>Link do Google Drive (somente se escolher Drive)<input type="url" data-external-url="'+key+'" placeholder="https://drive.google.com/file/d/.../view"></label><small>Compartilhe o arquivo com a cliente; confira as permissões do Drive e mantenha o link final acessível por 90 dias. Nenhum vídeo será armazenado no aplicativo.</small>';
 }
 function readExternal(family,kind){
 const key=kind+'-'+family,channel=host.querySelector('[data-external-channel="'+key+'"]')?.value;
 return {channel,url:channel==='drive'?host.querySelector('[data-external-url="'+key+'"]')?.value.trim():''};
 }
 function whatsappActions(s,kinds){
 const actions=(s.whatsappActions||[]).filter(a=>kinds.includes(a.kind)&&typeof a.url==='string'&&a.url.startsWith('https://wa.me/'));
 return actions.length?'<div class="notice"><p>Mensagens prontas para envio manual:</p>'+actions.map(a=>'<a class="btn btn-secondary" href="'+esc(a.url)+'" target="_blank" rel="noopener noreferrer">'+esc(a.label)+' pelo WhatsApp</a>').join('')+'<small>Confira a conversa e toque em enviar no WhatsApp. Abrir o link não confirma o envio.</small></div>':'';
 }
 function referralHtml(){
 if(brief.cancellation||brief.lifecycle?.archived||brief.locked||!brief.payment.fullyPaid)return '';
 const r=brief.referral,phone=String(brief.customer?.whatsapp||'').replace(/\D/g,'');
 if(r){const label=r.discountType==='percent'?r.discountValue+'%':money(r.discountValue);return '<details class="card"><summary>Indicação · '+esc(r.code)+'</summary><p>'+esc(label)+' · '+esc(r.confirmedSales)+' compras com pagamento confirmado (sem reembolso registrado)</p>'+(r.active&&/^\d{10,15}$/.test(phone)?'<a class="btn btn-secondary" href="https://wa.me/'+esc(phone)+'?text='+esc(encodeURIComponent('Seu cupom de indicação Libri é '+r.code+'! Compartilhe com suas amigas. Desconto: '+label+'. Sujeito às condições e disponibilidade do cupom.'))+'" target="_blank" rel="noopener noreferrer">Preparar envio do cupom</a>':'<p>Cupom inativo ou sem contato disponível.</p>')+'</details>';}
 return '<details class="card"><summary>Criar cupom de indicação</summary><p>Defina o benefício para novas clientes. Nenhuma recompensa automática será gerada.</p><label>Tipo <select data-referral-type><option value="percent">Percentual (%)</option><option value="fixed">Valor fixo em centavos</option></select></label><label>Desconto <input type="number" min="1" step="1" data-referral-value></label><label>Limite total de usos <input type="number" min="1" step="1" data-referral-uses></label><button class="btn btn-secondary" data-v3-admin="create-referral">Criar cupom</button></details>';
 }
 function customerSuggestionsHtml(){
 const suggestions=customerMessageSuggestions(brief).filter(m=>m.kind!=='feedback');
 return suggestions.length?'<details class="card"><summary>Respostas sugeridas</summary>'+suggestions.map(m=>'<p>'+esc(m.message).replace(/\n/g,'<br>')+'</p><a class="btn btn-secondary" href="'+esc(m.url)+'" target="_blank" rel="noopener noreferrer">'+esc(m.label)+'</a>').join('')+'</details>':'';
 }
 function customerAccessHtml(){
 const links=(brief.customerAccessLinks||[]).filter(x=>x.key!=='rsvpPublic');if(!links.length||brief.lifecycle?.archived||brief.cancellation)return '';
 const rsvp=links.find(x=>x.key==='rsvpManager'),others=links.filter(x=>x.key!=='rsvpManager');
 const field=x=>'<label>'+esc(x.key==='rsvpManager'?'Link do painel de confirmações (privado)':x.label)+'<input type="url" maxlength="2048" data-customer-access="'+esc(x.key)+'" value="'+esc(x.url||'')+'" placeholder="https://…"></label>';
 return '<div data-customer-access-panel>'+ (rsvp?field(rsvp):'')+(others.length?'<details><summary>Outros acessos contratados</summary>'+others.map(field).join('')+'</details>':'')+'<button class="btn btn-secondary" type="button" data-v3-admin="save-customer-access">Salvar acessos</button></div>';
 }
 function deliveredLinksHtml(s){
 const d=s.delivery;if(!d?.delivered||brief.lifecycle?.archived||brief.cancellation)return '';
 const family=esc(s.family);
 const links=s.family==='convite'?(brief.customerAccessLinks||[]).filter(x=>x.key!=='rsvpPublic'):[];
 const field=(key,label,url)=>'<label>'+esc(label)+'<input type="url" maxlength="2048" data-delivered-link="'+esc(key)+'" value="'+esc(url||'')+'" placeholder="https://…"></label>';
 const video=d.downloadAvailable?field('externalUrl',d.videoRequired?'Vídeo no Google Drive':'Arquivo no Google Drive',d.externalUrl):'';
 const invite=d.interactiveRequired?field('interactiveUrl','Link do convite interativo',d.interactiveUrl):'';
 const rsvp=links.find(x=>x.key==='rsvpManager'),others=links.filter(x=>x.key!=='rsvpManager');
 const access=(rsvp?field(rsvp.key,'Link do painel privado de confirmações',rsvp.url):'')+(others.length?'<details><summary>Outros acessos contratados</summary>'+others.map(x=>field(x.key,x.label,x.url)).join('')+'</details>':'');
 if(!video&&!invite&&!access)return '';
 return '<section class="card" data-delivered-editor="'+family+'"><h3>Links de entrega'+(brief.services.length>1?' · '+esc(s.productName):'')+'</h3>'+invite+video+access+'<button type="button" class="btn btn-primary" data-v3-admin="save-delivered-links" data-family="'+family+'">Salvar links</button><p role="status" aria-live="polite" data-delivered-status hidden></p></section>';
 }
 function unifiedDeliveryHtml(){
 const message=buildDeliveryMessage(brief);if(!message)return '';
 const phone=String(brief.customer?.whatsapp||'').replace(/\D/g,'');
 return '<details class="libri-message-panel" open><summary><strong>Mensagem de entrega</strong><small> · pronta para personalizar</small></summary><textarea class="input" aria-label="Mensagem de entrega" data-delivery-message rows="10">'+esc(message)+'</textarea><div class="libri-message-actions"><button type="button" class="btn btn-secondary" data-v3-admin="copy-delivery-message">Copiar mensagem</button>'+(/^\d{10,15}$/.test(phone)?'<button type="button" class="btn btn-primary" data-v3-admin="send-delivery-message">Enviar mensagem de entrega</button>':'')+'</div><small data-delivery-copy-status role="status" aria-live="polite" hidden></small><small>Revise o texto e os arquivos antes de enviar.</small></details>';
 }
 function deliveryHtml(s){
 const d=s.delivery;if(!d||!['in_production','approved','delivered'].includes(s.productionStatus))return '';
 const family=esc(s.family),base='/api/admin/v2/orders/'+encodeURIComponent(code)+'/v3/delivery/'+family;
 const files=d.files.map(f=>'<p>'+esc(f.filename)+' · '+esc(Math.ceil(f.sizeBytes/1024))+' KB '+(f.available?'<a href="'+esc(base+'/files/'+f.id)+'">Baixar</a>':'Expirado')+
 (!d.delivered?'<button class="btn btn-secondary" data-v3-admin="remove-final" data-family="'+family+'" data-file-id="'+esc(f.id)+'">Remover</button>':'')+'</p>').join('');
 const checks=[['Pagamento integral',brief.payment.fullyPaid],['Entrega por arquivo, convite ou WhatsApp',d.delivered||d.files.length>0||Boolean(d.externalUrl||d.interactiveUrl)],['Entrega registrada',d.delivered]];
 const editLinks=d.delivered&&(d.downloadAvailable||d.interactiveRequired||s.family==='convite'&&(brief.customerAccessLinks||[]).some(x=>x.key!=='rsvpPublic'))?'<button type="button" class="btn btn-secondary" data-v3-admin-tab="summary">Editar links no resumo</button>':'';
 const checklist='<div class="delivery-readiness" aria-label="Conferência da entrega">'+checks.map(([label,ok])=>'<p><span aria-hidden="true">'+(ok?'✓':'○')+'</span> '+esc(label)+' <small>'+ (ok?'Registrado':'A conferir')+'</small></p>').join('')+'<small>Para entrega direta pelo WhatsApp, confirme o envio na ação correspondente. Não é exigido upload nem briefing artificial.</small></div>';
 return '<div class="notice"><h4>Entrega final</h4>'+(s.family==='convite'&&!d.delivered?customerAccessHtml():'')+checklist+files+(d.delivered?
 '<p>Entregue em '+esc(d.deliveredAt.slice(0,10))+' · Download até '+esc(d.downloadUntil.slice(0,10))+'</p><p>Originais disponíveis até '+esc(d.originalsUntil.slice(0,10))+'</p>'+(d.warning?'<p>'+esc(d.warning)+'</p>':'')+'<div class="v3-delivery-message-shortcut"><button type="button" class="btn btn-primary" data-v3-admin-tab="summary">Mensagem de entrega</button></div>'+((s.whatsappActions||[]).some(a=>a.kind==='download')?'<details><summary>Lembrete de prazo de download</summary>'+whatsappActions(s,['download'])+'</details>':'')+(s.capacityRelease?.releasedUnits?'<p>Capacidade já liberada: '+(s.capacityRelease.releasedUnits/100).toFixed(2)+' pt</p>':'')+(s.capacityRelease?.availableUnits?'<p>Há '+(s.capacityRelease.availableUnits/100).toFixed(2)+' pt reservados em dias futuros.</p><button type="button" class="btn btn-secondary" data-v3-admin="capacity-release" data-family="'+family+'">Liberar pontos futuros deste serviço</button>':'')+(d.externalChannel==='whatsapp'?'<p>Entrega registrada pelo WhatsApp.</p>':d.externalChannel==='drive'?'<p>Entrega pelo Google Drive.</p>'+(d.externalUrl?'<a href="'+esc(d.externalUrl)+'" target="_blank" rel="noopener noreferrer">Abrir arquivo no Drive</a>':'<p>Link expirado no aplicativo.</p>'):'')+(d.interactiveUrl?'<a href="'+esc(d.interactiveUrl)+'" target="_blank" rel="noopener noreferrer">Abrir convite interativo</a>':'')+editLinks:
 (s.family==='retrospectiva'?externalFields(family,'final'):'<label>'+(d.videoRequired?'Arquivo do vídeo no Google Drive (opcional)':d.interactiveRequired?'Google Drive (opcional)':'Link do Google Drive')+'<input type="url" data-external-url="final-'+family+'" placeholder="https://drive.google.com/file/d/.../view"></label>')+
 (d.interactiveRequired?'<label>Endereço do convite interativo (opcional)<input type="url" data-interactive-url="'+family+'" placeholder="https://...libriconvites.com.br/..."></label>'+(d.videoRequired?'<p>Cada endereço preenchido cria um botão na área da cliente. Se não preencher, confirme que o restante foi entregue pelo WhatsApp.</p>':''):'')+
 '<button class="btn btn-primary" data-v3-admin="deliver" data-family="'+family+'">Confirmar entrega definitiva</button>')+'</div>';
 }
 function productionHtml(s){
 const p=s.progress;if(!p)return '';
 const family=esc(s.family),preview=p.preview;
 const statuses={ready:'Pronto para produção',in_production:'Em produção',waiting_customer:'Aguardando aprovação',adjustments:'Ajustes solicitados',approved:'Aprovado',delivered:'Entregue'};
 const button=(action,label)=>'<button class="btn btn-secondary" data-v3-admin="'+action+'" data-family="'+family+'">'+label+'</button>';
 const url='/api/admin/v2/orders/'+encodeURIComponent(code)+'/v3/production/'+family+'/preview/'+preview?.id;
 return '<div class="notice"><h4>Produção · '+esc(statuses[s.productionStatus]||'Aguardando produção')+'</h4><p>Combine eventuais ajustes pelo WhatsApp.</p>'+
 (preview&&preview.available!==false?'<details><summary>Prévia anterior (histórico)</summary><p>'+(preview.externalChannel==='whatsapp'?'Prévia '+esc(preview.version)+' enviada pelo WhatsApp':preview.externalChannel==='drive'?(preview.externalUrl?'<a href="'+esc(preview.externalUrl)+'" target="_blank" rel="noopener noreferrer">Ver prévia no Drive</a>':'Prévia no Drive'):'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">Ver prévia '+esc(preview.version)+'</a>')+' · Ajustes até '+esc(preview.adjustmentDeadline.slice(0,10))+'</p></details>':'')+
 '<div class="v3-mini-actions">'+(quickStart(s)||'')+quickFinish(s)+(['waiting_customer','adjustments','approved'].includes(s.productionStatus)?button('continue_whatsapp','Continuar produção pelo WhatsApp'):'')+'</div>'+
 (s.productionStatus==='in_production'?'<p>Quando terminar, registre a entrega pelo WhatsApp ou disponibilize o arquivo final abaixo.</p>':'')+
 (s.productionStatus==='adjustments'?'<details><summary>Registro de ajustes anteriores</summary><p>Solicitação: '+esc(p.events.find(e=>e.action==='adjustments_requested')?.note||'')+'</p><label>Observação da conferência<textarea maxlength="2000" data-production-note="'+family+'"></textarea></label>'+
 (p.revisionsIncluded!==null&&p.revisionsUsed<p.revisionsIncluded?button('included_revision','Usar rodada incluída'):'')+button('libri_correction','Corrigir erro da Libri sem consumir rodada')+button('extra_quote','Registrar necessidade de orçamento')+'</details>':'')+
 '<details><summary>Histórico de produção</summary>'+p.events.map(e=>'<p>'+esc(e.created_at)+' · '+esc(({started:'Produção iniciada',preview_published:'Prévia publicada',approved:'Aprovada pela cliente',adjustments_requested:'Ajustes solicitados',included_revision:'Rodada utilizada',libri_correction:'Correção da Libri',extra_quote:'Orçamento necessário',return_preview:'Retorno à aprovação',continue_whatsapp:'Produção retomada pelo WhatsApp'})[e.action]||e.action)+(e.note?' · '+esc(e.note):'')+'</p>').join('')+'</details></div>';
 }
 function albumLinkHtml(s){
  const albums=brief.schemaContext?.services?.find(x=>x.family==='convite')?.snapshot?.addons||[];
  if(!brief.momentsLinkEnabled||brief.locked||brief.cancellation||!brief.payment?.fullyPaid||s.family!=='convite'||!albums.some(a=>/^moments_(festa|premium|exclusive)$/.test(a.code)))return '';
  return '<details class="notice"><summary>Vincular álbum da festa</summary><p>Confira o evento no Moments e copie o ID exato. O pedido, a data e o plano devem corresponder.</p><label>ID do evento <input data-moments-event-id maxlength="36" placeholder="ID do evento"></label><button type="button" class="btn btn-secondary" data-v3-admin="moments-link">Vincular álbum</button></details>';
 }
 function manualServiceCatalog(){
  return [...new Map(brief.services.flatMap(s=>s.changeCatalog||[]).filter(x=>x.kind==='new_service').map(x=>[x.productCode+'|'+x.variantCode,x])).values()];
 }
 function manualServiceHtml(){
  const rows=(brief.supplements||[]).filter(x=>x.manualService),catalog=manualServiceCatalog();
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
  const records=rows.map(x=>'<div class="notice"><p><strong>'+esc(names[x.targetFamily]||x.targetFamily)+'</strong> · '+money(x.totalCents)+' · '+(x.status==='paid'?'Pago (registro manual)':'A receber')+'</p>'+(x.manualPaidAt?'<p>Recebido em '+esc(dateBr(x.manualPaidAt.slice(0,10)))+'</p>':'')+(x.note?'<p>Acordo: '+esc(x.note)+'</p>':'')+
    (x.canRecordManual?'<label>Data do recebimento <input type="date" data-manual-pay-date="'+x.id+'" value="'+today+'"></label><label>Comprovante ou referência <input class="input" data-manual-pay-note="'+x.id+'" maxlength="500"></label><button class="btn btn-primary" data-v3-admin="manual-service-paid" data-supplement-id="'+x.id+'">Registrar pagamento recebido</button>':'')+'</div>').join('');
  if(brief.locked||brief.cancellation||brief.lifecycle?.archived)return records?'<section class="card"><h3>Serviços registrados manualmente</h3>'+records+'</section>':'';
  const form=catalog.length?'<details class="notice" open><summary><strong>Adicionar serviço já negociado</strong></summary><p>Não gera checkout nem altera o pagamento original. Confira valor, acordo e agenda.</p>'+
    '<label>Serviço e pacote <select class="select" data-manual-service-package>'+catalog.map((x,i)=>'<option value="'+i+'">'+esc(names[x.family]||x.family)+' · '+esc(x.name)+' · '+esc(x.variantName)+'</option>').join('')+'</select></label>'+
    '<label>Valor negociado (R$) <input class="input" type="number" min="0.01" step="0.01" inputmode="decimal" data-manual-service-amount placeholder="Ex.: 120.00"></label>'+
    '<label>Forma <select class="select" data-manual-service-method><option value="pix">Pix</option><option value="card">Cartão</option></select></label>'+
    '<label>Pagamento <select class="select" data-manual-service-payment><option value="paid">Já recebido</option><option value="pending">Ainda a receber</option></select></label>'+
    '<label>Data do pagamento recebido <input type="date" data-manual-service-paid-date value="'+today+'"></label>'+
    '<label>Produção <select class="select" data-manual-service-delivery><option value="pending">A produzir (reservar agenda)</option><option value="delivered">Retrospectiva já entregue</option></select></label>'+
    '<div class="form-grid"><label>Início da entrega acordada <input type="date" data-manual-service-start></label><label>Fim da entrega acordada <input type="date" data-manual-service-end></label></div>'+
    '<label>Link da retrospectiva no Google Drive <input class="input" type="url" data-manual-service-url placeholder="https://drive.google.com/file/d/.../view"></label>'+
    '<label>Referência do acordo e pagamento <textarea class="input" data-manual-service-note maxlength="500" placeholder="Quando e como a cliente contratou, referência do comprovante..."></textarea></label>'+
    '<p><small>Para serviço ainda em produção, informe datas futuras com capacidade disponível. Para retrospectiva já entregue, confirme pagamento e link.</small></p>'+
    '<button class="btn btn-primary" data-v3-admin="manual-service-add">Registrar no mesmo pedido</button></details>':'<p>Não há outra linha de serviço disponível para inclusão.</p>';
  return '<section class="card"><h3>Contratação complementar manual</h3>'+records+form+'</section>';
 }
 function supplementHtml(s){
 const family=esc(s.family),offers=(brief.supplements||[]).filter(x=>x.family===s.family&&!x.manualService),draft=supplementDrafts[s.family];
 const status={offered:'Aguardando cliente',accepted:'Aceita · aguardando pagamento',declined:'Recusada',cancelled:'Cancelada',payment_pending:'Pagamento pendente',paid:'Pago',review:'Em revisão'};
 const open=offers.some(x=>['offered','accepted','payment_pending','review'].includes(x.status));
 return '<details class="notice" data-v3-panel="supplement-'+family+'"'+((draft||offers.some(x=>x.status==='review'))?' open':'')+'><summary>Adicionais, upgrades e novos serviços'+(offers.length?' ('+offers.length+')':'')+'</summary>'+offers.map(x=>'<p><strong>'+money(x.totalCents)+'</strong> · '+esc(status[x.status])+'</p>'+x.items.map(i=>'<p>'+esc(i.quantity)+' × '+esc(i.name)+'</p>').join('')+(x.note?'<p>'+esc(x.note)+'</p>':'')+(x.payment?.paidAt?'<p>Confirmação registrada: '+esc(x.payment.paidAt.slice(0,10))+'</p>':'')+
 (x.status==='accepted'?'<button class="btn btn-secondary" data-v3-admin="supplement-capacity" data-family="'+family+'" data-supplement-id="'+x.id+'">Conferir capacidade</button>':'')+
 (x.canVerify?'<button class="btn btn-secondary" data-v3-admin="supplement-verify" data-family="'+family+'" data-supplement-id="'+x.id+'">Verificar cobrança</button>':'')+
 (supplementCapacity[x.id]?'<p>Capacidade disponível até '+esc(supplementCapacity[x.id].deliveryEnd)+' · '+esc(supplementCapacity[x.id].pointsUnits/100)+' pontos (consulta sem reserva).</p>':'')+
 (x.status==='review'?'<p>Conciliação necessária. Não cobrar novamente.</p>':'')+(['offered','accepted'].includes(x.status)?'<button class="btn btn-secondary" data-v3-admin="supplement-cancel" data-family="'+family+'" data-supplement-id="'+x.id+'">Cancelar proposta</button>':'')).join('')+
 (!open&&(s.supplementCatalog?.length||s.changeCatalog?.length)?'<p>Escolha adicionais, um pacote superior ou outra linha de serviço.</p><label>Tipo de complemento <select data-change-kind="'+family+'"><option value="">Adicionais</option>'+ (s.changeCatalog||[]).map((x,i)=>'<option value="'+i+'" '+(draft?.input.productCode===x.productCode&&draft?.input.variantCode===x.variantCode&&draft?.input.kind===x.kind?'selected':'')+'>'+esc((x.kind==='upgrade'?'Upgrade · ':'Novo serviço · ')+x.name+' · '+x.variantName)+'</option>').join('')+'</select></label>'+ (draft?.quote.requiresWindow?'<label>Previsão de entrega <select data-change-window="'+family+'"><option value="">Escolha uma janela</option>'+draft.quote.options.map((w,i)=>'<option value="'+i+'">'+esc(w.start+' a '+w.end)+'</option>').join('')+'</select></label>':'')+(draft?.input.deliveryWindow?'<p>Previsão: '+esc(draft.input.deliveryWindow.start+' a '+draft.input.deliveryWindow.end)+' (sujeita à confirmação após briefing)</p>':'')+(s.supplementCatalog||[]).map(x=>'<label class="field">'+esc(x.name)+' · '+money(x.priceCents)+'<input type="number" min="0" max="'+esc(x.maxQuantity)+'" value="'+esc(draft?.input.items?.find(i=>i.code===x.code)?.quantity||0)+'" data-supplement-family="'+family+'" data-extra-code="'+esc(x.code)+'"></label>').join('')+
 '<label>Pagamento <select data-supplement-method="'+family+'"><option value="pix">Pix integral</option><option value="card" '+(draft?.input.paymentMethod==='card'?'selected':'')+'>Cartão integral</option></select></label><label>Observação para cliente <textarea maxlength="500" data-supplement-note="'+family+'">'+esc(draft?.input.note||'')+'</textarea></label>'+
 '<button class="btn btn-secondary" data-v3-admin="supplement-preview" data-family="'+family+'">Calcular proposta</button>'+
 (draft&&!draft.quote.requiresWindow?'<p>Total complementar: <strong>'+money(draft.quote.totalCents)+'</strong> · '+(draft.quote.pointsUnits/100)+' pontos adicionais</p>'+(draft.quote.absorbed?.length?'<p>Já contratado e incorporado ao novo pacote: '+draft.quote.absorbed.map(i=>esc(i.quantity+' × '+i.name)).join(', ')+'</p>':'')+'<button class="btn btn-primary" data-v3-admin="supplement-create" data-family="'+family+'">Enviar proposta para aceite</button>':''):'')+'</details>';
 }
 function revisionHtml(){
  if(brief.revision&&brief.revision.kind!=='manual')return '<section class="card"><h3>Alteração aguardando aceite</h3><p>Novo total: '+money(brief.revision.totalCents)+'</p><p>'+esc(brief.revision.reason)+'</p><button class="btn btn-secondary" data-v3-admin="revision-withdraw">Retirar proposta</button></section>';
  if(!brief.adminPayment?.canCancelUnpaid||brief.revision?.kind==='manual'&&!brief.adminPayment?.canEditManual)return '';
  if(!revisionEditor)return '<button class="btn btn-secondary" data-v3-admin="revision-editor">Editar pedido</button>';
  return '<section class="card"><h3>Editar contratação</h3><p>Confira serviços, cenas e adicionais. O valor será recalculado antes de salvar.</p>'+['convite','identidade_visual','retrospectiva'].map(f=>{
   const current=revisionEditor.items.find(i=>i.family===f),variants=revisionEditor.variants.filter(v=>v.family===f),chosen=variants.find(v=>v.variantCode===current?.variantCode);
   return '<details open><summary>'+esc(names[f])+'</summary><label>Pacote <select data-revision-family="'+f+'"><option value="">Não contratar</option>'+variants.map(v=>'<option value="'+esc(v.variantCode)+'" '+(v.variantCode===current?.variantCode?'selected':'')+'>'+esc(v.name+' · '+v.variantName)+' · '+money(v.priceCents)+'</option>').join('')+'</select></label>'+
    (f==='convite'?'<details><summary>Adicionais do convite</summary>'+revisionEditor.addons.map(a=>'<label><input type="checkbox" data-revision-addon="'+esc(a.code)+'" '+(current?.addonCodes.includes(a.code)?'checked':'')+'>'+esc(a.name)+' · '+money(a.priceCents)+'</label>').join('')+'</details>':(chosen?.extras||[]).map(a=>'<label>'+esc(a.name)+' · '+money(a.priceCents)+'<input type="number" min="0" max="'+a.maxQuantity+'" data-revision-extra="'+esc(a.code)+'" data-extra-family="'+f+'" value="'+(current?.extras.find(x=>x.code===a.code)?.quantity||0)+'"></label>').join(''))+'</details>';
  }).join('')+'<label>Desconto negociado (R$) <input type="number" min="0" step="0.01" inputmode="decimal" data-revision-discount value="'+((revisionEditor.manualDiscountCents||0)/100).toFixed(2)+'"><small>Vale a melhor condição; não acumula com cupom ou promoção.</small></label><label>Cupom <input data-revision-coupon value="'+esc(revisionEditor.couponCode)+'"></label><label>Motivo <input data-revision-reason maxlength="500" value="'+esc(revisionPreview?.input.reason||'')+'"></label>'+(revisionEditor.direct?'<label>Início da entrega <input type="date" data-revision-start value="'+esc(revisionEditor.deliveryWindow?.start||'')+'"></label><label>Fim da entrega <input type="date" data-revision-end value="'+esc(revisionEditor.deliveryWindow?.end||'')+'"></label><label>Entrada <select data-revision-deposit><option value="100" '+(revisionEditor.depositPercent===100?'selected':'')+'>100%</option>'+(revisionEditor.paymentMethod==='pix'?'<option value="50" '+(revisionEditor.depositPercent===50?'selected':'')+'>50% excepcional</option>':'')+'</select></label>':'')+'<button class="btn btn-secondary" data-v3-admin="revision-preview">Recalcular valor</button>'+(revisionPreview?'<p>Desconto aplicado: '+money(revisionPreview.result.discountCents||0)+'</p><p><strong>'+money(revisionPreview.result.totalCents)+'</strong> · '+(revisionPreview.result.pointsUnits/100)+' pontos</p>'+(revisionEditor.direct?'<p>Entrega conferida no servidor.</p>':'<label>Nova janela <select data-revision-window><option value="">Selecione</option>'+revisionPreview.result.options.map((w,i)=>'<option value="'+i+'">'+esc(w.start+' a '+w.end)+'</option>').join('')+'</select></label>')+'<button class="btn btn-primary" data-v3-admin="revision-create">'+(revisionEditor.direct?'Salvar pedido':'Enviar para aceite')+'</button>':'')+'</section>';
 }
 function readRevision(){
  const items=Array.from(host.querySelectorAll('[data-revision-family]')).flatMap(el=>{
   const v=revisionEditor.variants.find(x=>x.variantCode===el.value&&x.family===el.dataset.revisionFamily);if(!v)return [];
   const old=revisionEditor.items.find(x=>x.family===v.family);
   return [{family:v.family,productCode:v.productCode,variantCode:v.variantCode,addonCodes:v.family==='convite'?Array.from(host.querySelectorAll('[data-revision-addon]:checked')).map(x=>x.dataset.revisionAddon):[],extras:Array.from(host.querySelectorAll('[data-extra-family="'+v.family+'"]')).map(x=>({code:x.dataset.revisionExtra,quantity:Number(x.value)})).filter(x=>x.quantity>0),comboCode:old?.variantCode===v.variantCode?old.comboCode||'':''}];
  });
  return {items,couponCode:host.querySelector('[data-revision-coupon]').value,reason:host.querySelector('[data-revision-reason]').value.trim(),manualDiscountCents:Math.round(Number(host.querySelector('[data-revision-discount]').value||0)*100),...(revisionEditor.direct?{deliveryWindow:{start:host.querySelector('[data-revision-start]').value,end:host.querySelector('[data-revision-end]').value},depositPercent:Number(host.querySelector('[data-revision-deposit]').value),expectedRevisionId:revisionEditor.revisionId,expectedRevisionVersion:revisionEditor.revisionVersion,expectedOriginalTotalCents:revisionEditor.originalTotalCents}:{})};
 }
 function cancellationHtml(){
  const c=brief.cancellation;
  if(!c)return brief.adminPayment?.canCancelPaid?'<section class="card"><h3>Cancelar pedido pago</h3><p>Suspende a produção e novas cobranças, preservando o histórico.</p><label>Motivo <input data-paid-cancel-reason maxlength="500"></label><button class="btn btn-secondary" data-v3-admin="cancellation-open">Iniciar conferência de cancelamento</button></section>':'';
  const status={review:'Em conferência',paid:'Pago · devolução disponível',pending:'Pendente',terminal:'Encerrado sem pagamento',refund_requested:'Devolução solicitada · confirmar',refunded:'Devolução confirmada'};
  return '<section class="card"><h3>'+ (c.status==='completed'?'Cancelamento concluído':'Cancelamento em conferência')+'</h3><p>'+esc(c.reason)+'</p><p><strong>Devoluções confirmadas: '+money(c.refundCents)+'</strong></p>'+
   (c.charges||[]).map(x=>'<div class="row-card"><strong>'+money(x.amountCents)+' · '+esc(x.provider==='direct_pix'?'Pix direto':'Mercado Pago')+'</strong><p>'+esc(status[x.status]||x.status)+'</p>'+
    (c.status==='review'&&['paid','refund_requested'].includes(x.status)?(x.provider==='direct_pix'?'<label>Referência do Pix já devolvido <input data-refund-proof="'+esc(x.key)+'" maxlength="500"></label>':'')+'<button class="btn btn-secondary" data-v3-admin="cancellation-refund" data-charge="'+esc(x.key)+'">'+(x.provider==='direct_pix'?'Registrar devolução Pix':'Solicitar devolução integral')+'</button>':'')+'</div>').join('')+
   (c.status==='review'?'<p>Reembolsos parciais, contestações e tentativas desconhecidas exigem conferência. A agenda futura permanece reservada até a conclusão.</p><button class="btn btn-secondary" data-v3-admin="cancellation-refresh">Conferir cobranças no provedor</button><button class="btn btn-primary" data-v3-admin="cancellation-finalize">Concluir cancelamento</button>':'')+'</section>';
 }
 function financeActions(){
  const p=brief.payment,a=brief.adminPayment||{};
  return '<section class="card"><h3>Pagamento do pedido original</h3><p>Entrada: '+p.depositPercent+'% · '+money(p.depositCents)+'</p><p>Recebido: '+money(p.receivedCents)+'</p><p>Saldo: <strong>'+money(p.remainingCents)+'</strong></p>'+
   (a.canChangeDeposit?'<details><summary>Alterar condição de entrada</summary><label>Condição autorizada <select data-admin-deposit><option value="100" '+(p.depositPercent===100?'selected':'')+'>100% integral</option><option value="50" '+(p.depositPercent===50?'selected':'')+'>50% excepcional</option></select></label><label>Motivo <input data-finance-reason maxlength="500"></label><button class="btn btn-secondary" data-v3-admin="finance-deposit">Alterar entrada e encerrar cobrança anterior</button></details>':'')+
   (a.canRecoverPix?'<button class="btn btn-primary" data-v3-admin="finance-recover-pix">Liberar briefing do Pix já registrado</button>':'')+
   (a.canRecordPix?'<label>Tipo de Pix recebido <select data-admin-pix-type><option value="full_payment">Pagamento integral · '+money(p.totalCents)+'</option>'+(p.depositPercent===50?'<option value="deposit">Entrada de 50% · '+money(p.depositCents)+'</option>':'')+'</select></label><label>Data do Pix <input type="date" data-admin-pix-date value="'+new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())+'"></label><label>Comprovante / observação (opcional) <input data-admin-pix-note maxlength="500"></label><button class="btn btn-primary" data-v3-admin="finance-pix">Registrar Pix recebido</button>':'')+
   (a.canRecordBalance?'<label>Data do Pix recebido <input type="date" data-admin-paid-date></label><label>Referência do comprovante <input data-admin-paid-note maxlength="500"></label><button class="btn btn-primary" data-v3-admin="finance-balance">Registrar Pix recebido · '+money(p.remainingCents)+'</button>':'')+
   (a.canCancelUnpaid?'<details><summary>Cancelar pedido não pago</summary><label>Motivo do cancelamento <input data-cancel-reason maxlength="500"></label><button class="btn btn-secondary" data-v3-admin="finance-cancel-unpaid">Cancelar pedido não pago</button></details>':'')+'</section>';
 }
 const openPanels=new Map();
 let activeTab=initialView.tab==='production'?'production':initialView.tab==='finance'?'finance':'summary',editingModule=null,editData=null;
 const nextStep=s=>s.briefingStatus==='locked'?['finance','Conferir pagamento']:s.productionStatus==='pending'?['production','Iniciar produção']:({ready:['production','Iniciar produção'],in_production:['production','Entregar pedido'],waiting_customer:['production','Acompanhar produção'],adjustments:['production','Acompanhar produção'],approved:['production','Entregar pedido'],delivered:['history','Consultar histórico']})[s.productionStatus]||['production','Consultar serviço'];
 const tabs=[['summary','Resumo'],['briefing','Briefing'],['production','Produção e entrega'],['finance','Financeiro'],['changes','Alterações'],['contracts','Contratos'],['history','Histórico']];
 const mainTabs=new Set(['summary','briefing','finance','history']);
 const mainTab=key=>['production','changes'].includes(key)?'summary':key==='contracts'?'history':key;
 function selectTab(key){if(!tabs.some(t=>t[0]===key))return;activeTab=key;for(const el of host.querySelectorAll('[data-v3-admin-page]'))el.hidden=el.dataset.v3AdminPage!==key;for(const el of host.querySelectorAll('[data-v3-admin-tab]'))el.setAttribute('aria-pressed',String(el.dataset.v3AdminTab===(el.closest('.v3-admin-tabs')?mainTab(key):key)));}
 function dateBr(v){return /^\d{4}-\d{2}-\d{2}$/.test(v||'')?v.split('-').reverse().join('/'):'A definir';}
 function prizeHtml(s){
 const a=s.blackLibri;if(!a)return '';
 const description=a.gift?'Brinde a produzir · sem custo adicional':a.convertedToDiscount&&a.creditCents>0?'Brinde convertido em crédito de '+money(a.creditCents)+' · não produzir em duplicidade':a.applied&&a.creditCents>0?'Desconto aplicado: '+money(a.creditCents):a.alreadyIncluded||a.convertedToDiscount?'Benefício já contemplado; não produzir em duplicidade':'Melhor condição comercial mantida; sem desconto adicional';
 return '<div class="notice" aria-label="Premiação Black Libri"><strong>BLACK LIBRI · '+esc(a.label)+'</strong><p>'+esc(description)+'</p>'+(a.gift&&brief.locked?'<small>Aguardar confirmação de pagamento para produzir.</small>':'')+'</div>';
 }
 function contactHtml(){
 const c=brief.customer||{},m=brief.orderMeta||{},phone=String(c.whatsapp||'').replace(/\D/g,'');
 return '<div class="order-meta"><p><strong>Cliente:</strong> '+esc(c.name||'Não informado')+'</p><p>WhatsApp: '+esc(c.whatsapp||'Não informado')+'</p>'+'<p>Evento: '+esc(({birthday:'Aniversário',wedding:'Casamento','15_years':'15 anos',celebration:'Chá ou celebração',other:'Outra celebração'})[brief.event.type]||brief.event.type||'Não informado')+(m.eventSubtype?' · '+esc(m.eventSubtype):'')+'</p><p>Festa: '+dateBr(brief.event.date)+'</p><p>Entrega: '+dateBr(brief.deliveryWindow?.start)+(brief.deliveryWindow?.end&&brief.deliveryWindow.end!==brief.deliveryWindow.start?' a '+dateBr(brief.deliveryWindow.end):'')+'</p><p>Origem: '+esc(m.source==='manual_whatsapp'?'Pedido manual':m.source==='store'?'Loja':m.source||'Não informada')+'</p>'+(m.createdAt?'<p>Criado em: '+esc(dateTimeBr(m.createdAt))+'</p>':'')+(m.nextAction?'<p>Próximo: '+esc(m.nextAction)+'</p>':'')+(/^\d{10,15}$/.test(phone)?'<a class="btn btn-secondary" href="https://wa.me/'+phone+'" target="_blank" rel="noopener noreferrer">WhatsApp da cliente</a>':'')+'</div>';
 }
 function briefingText(full=false,forProduction=false){
 const out=forProduction?[
   'INÍCIO DE NOVO PROJETO | LIBRI CONVITES',
   'Consultar e validar primeiro o Mapa de Fontes oficial ativo deste Projeto e os documentos vigentes por ele indicados, incluindo Correções Ativas, Instruções, Sistema, Master e módulo aplicável. Não fixar versões pelo texto copiado.',
   'Respeitar a hierarquia das fontes e decisões atuais. Não importar informações de outros clientes. Criar a ficha viva somente com os dados deste pedido, sem inventar extras.',
   'Não gerar nem editar imagens, vídeos ou áudio sem autorização explícita. OK e próximo aprovam etapas e autorizam apenas a continuidade textual.',
   'Identificar produto contratado, recursos, informações de evento, preferências, materiais e pendências. Iniciar pela primeira etapa criativa aplicável conforme as fontes ativas.',
   '',
   'BRIEFING DO PEDIDO'
 ]:[];
 out.push(code+' · '+brief.event.honoreeName,'Festa: '+dateBr(brief.event.date),'Entrega: '+dateBr(brief.deliveryWindow?.start)+' a '+dateBr(brief.deliveryWindow?.end),'');
 for(const s of brief.services){out.push(s.productName+' · '+s.variantName);for(const a of s.addons||[])out.push('Adicional: '+a.name);for(const x of s.extras||[])out.push(x.quantity+' × '+x.name);}
 for(const m of brief.modules){
   out.push('',names[m.module]);
   const keys=new Set();
   for(const sec of m.schema.sections)for(const f of sec.fields){
     keys.add(f.key);
     const v=m.data[f.key];
     if(v!=null&&(Array.isArray(v)?v.length:String(v).trim())&&!['info','upload'].includes(f.type))out.push(f.label+': '+value(f,v));
   }
   // Respostas antigas continuam disponíveis quando um formulário histórico é consultado.
   if(m.module==='convite'){
     const legacy={visual_style:'Representação (histórico)',desired_colors:'Cores desejadas (histórico)',avoid_colors:'Cores a evitar (histórico)',must_have:'Elementos indispensáveis (histórico)',must_avoid:'Elementos a evitar (histórico)',creative_freedom:'Liberdade criativa (histórico)',creative_idea:'Ideia criativa (histórico)'};
     for(const [key,label] of Object.entries(legacy)){
       const v=m.data[key];
       if(!keys.has(key)&&v!=null&&String(v).trim())out.push(label+': '+(Array.isArray(v)?v.join(', '):String(v)));
     }
   }
   if((m.uploads||[]).length){
     out.push('Imagens vinculadas a '+names[m.module]+':');
     for(const u of m.uploads){
       const uploadLabel=m.schema.uploadRules?.find(r=>r.fieldKey===u.fieldKey)?.label||u.fieldKey;
       out.push('• '+uploadLabel+' · '+u.originalFilename+' (consultar o arquivo privado no painel do pedido)');
     }
   }
 }
 if(full){out.push('','Cliente: '+(brief.customer?.name||''),'WhatsApp: '+(brief.customer?.whatsapp||''),'Total: '+money(brief.payment.totalCents),'Recebido: '+money(brief.payment.receivedCents),'Saldo: '+money(brief.payment.remainingCents));}
 return out.join('\n');
 }
 async function copyText(text){
 if(navigator.clipboard?.writeText){try{await navigator.clipboard.writeText(text);return;}catch{}}
 const el=document.createElement('textarea');el.value=text;el.style.position='fixed';el.style.opacity='0';host.append(el);el.select();const ok=document.execCommand('copy');el.remove();if(!ok)throw new Error('Não foi possível copiar.');
 }
 function galleryFiles(){return brief.modules.flatMap(m=>(m.uploads||[]).map(u=>({...u,fieldLabel:(names[m.module]||m.module)+' · '+(m.schema.uploadRules?.find(r=>r.fieldKey===u.fieldKey)?.label||'Imagem enviada')})));}
 function customerLink(){return '<a class="btn btn-secondary" href="'+esc(base.replace('/briefing','/customer-area'))+'" target="_blank" rel="noopener noreferrer">Área da cliente</a>';}
 function lifecycleHtml(){const l=brief.lifecycle||{};return '<section class="card"><h3>Organização do pedido</h3>'+(l.canArchive?'<button data-v3-admin="archive" class="btn btn-secondary">Arquivar pedido</button>':l.canRestore?'<button data-v3-admin="restore" class="btn btn-secondary">Restaurar pedido</button>':'')+(l.canDelete?'<button data-v3-admin="delete" class="btn btn-danger">Excluir pedido</button>':'')+(!l.canArchive&&!l.canRestore&&!l.canDelete?'<p>Nenhuma ação de arquivamento ou exclusão disponível neste estado.</p>':'')+'</section>';}
 function contractsHtml(){const rows=brief.contracts||[];return '<section class="card"><h3>Contratos do pedido</h3>'+(!brief.locked&&!brief.lifecycle?.archived?'<button data-v3-admin="contract-generate" class="btn btn-primary">Gerar contrato</button>':'')+(rows.length?rows.map(c=>'<article class="row-card"><strong>Versão '+esc(c.version)+' · '+esc(c.status)+'</strong>'+(c.signedAt?'<p>'+esc(dateTimeBr(c.signedAt))+'</p>':'')+(!brief.locked&&!brief.lifecycle?.archived&&c.status==='waiting_libri'?'<button data-v3-admin="contract-sign" data-contract-id="'+esc(c.id)+'" class="btn btn-primary">Assinar e enviar</button>':'')+(!brief.locked&&!brief.lifecycle?.archived&&['waiting_libri','waiting_customer','draft'].includes(c.status)?'<button data-v3-admin="contract-cancel" data-contract-id="'+esc(c.id)+'" class="btn btn-secondary">Cancelar contrato</button>':'')+(c.hasPdf?'<a class="btn btn-secondary" href="'+esc(base.replace('/briefing','/contracts/')+c.id+'/pdf')+'">Baixar PDF</a>':'')+'</article>').join(''):'<p>Nenhum contrato.</p>')+'</section>';}
 function adminEditor(m){if(editingModule!==m.module)return m.adminEditable?'<button class="btn btn-secondary" data-v3-admin="brief-edit" data-family="'+esc(m.module)+'">Preencher / editar briefing</button>':'';const drafts=Object.fromEntries(brief.modules.map(x=>[x.module,x.module===m.module?editData:x.data]));const ctx=brief.schemaContext;const schema=ctx?buildV3ModuleSchema(ctx.order,ctx.services,m.module,drafts):m.schema;return '<div data-admin-brief-editor><p>Use somente respostas e autorizações fornecidas pela cliente.</p>'+schema.sections.map(s=>'<h4>'+esc(s.title)+'</h4>'+s.fields.filter(f=>!['info','upload'].includes(f.type)).map(f=>v3FieldHtml(f,editData[f.key])).join('')).join('')+'<button class="btn btn-primary" data-v3-admin="brief-save" data-family="'+esc(m.module)+'">Salvar respostas</button><button class="btn btn-secondary" data-v3-admin="brief-edit-cancel">Cancelar edição</button></div>';}
 function briefingActions(){return !brief.locked?folderButton()+' <button class="btn btn-secondary" data-v3-admin="copy-data">Copiar para produção</button> <button class="btn btn-secondary" data-v3-admin="copy-full">Copiar ficha completa</button>':'';}
 function notesHtml(){return '<section class="card"><h3>Observações internas</h3><label>Somente a administração vê estas anotações<textarea maxlength="4000" data-v3-internal-note></textarea></label><button class="btn btn-secondary" data-v3-admin="save-note">Salvar observação</button>'+((brief.notes||[]).map(n=>'<p>'+esc(n.note)+' <small>'+esc(dateTimeBr(n.createdAt))+'</small></p>').join(''))+'</section>';}
 function folderButton(){return !brief.locked&&!brief.cancellation?'<a class="btn btn-primary" data-v3-download-folder href="/api/admin/v2/orders/'+encodeURIComponent(code)+'/download-folder" download>Baixar pasta ZIP</a>':'';}
 function quickStart(s){
 if(brief.locked||brief.cancellation||!['pending','ready'].includes(s.productionStatus)||brief.lifecycle?.archived)return '';
 return '<button type="button" class="btn btn-primary" data-v3-admin="quick-start" data-family="'+esc(s.family)+'">Iniciar produção</button>';
 }
 function quickFinish(s){
 if(brief.locked||!brief.payment.fullyPaid||brief.cancellation||brief.lifecycle?.archived||['delivered','cancelled'].includes(s.productionStatus))return '';
 return '<button type="button" class="btn btn-secondary" data-v3-admin="finish-whatsapp" data-family="'+esc(s.family)+'">Finalizar · entregue pelo WhatsApp</button>';
 }
 function purchasedHtml(s){
 return '<div class="v3-admin-mini-service"><div><strong>'+esc(s.productName)+'</strong><small>'+esc(s.variantName)+(s.sceneCount?' · '+Number(s.sceneCount)+' cena(s)':'')+'</small><small>'+money(s.totalCents)+'</small>'+(s.addons||[]).map(a=>'<small>+ '+esc(a.name)+' · '+money(a.priceCents)+'</small>').join('')+(s.extras||[]).map(a=>'<small>+ '+esc(a.quantity)+' × '+esc(a.name)+' · '+money(a.totalCents)+'</small>').join('')+'</div><div class="v3-mini-actions">'+(quickStart(s)||(s.productionStatus==='ready'&&!brief.locked&&!brief.cancellation?'<button type="button" class="btn btn-primary" data-v3-admin="start" data-family="'+esc(s.family)+'">Iniciar produção</button>':'<button type="button" data-v3-admin-tab="'+nextStep(s)[0]+'">'+esc(nextStep(s)[1])+'</button>'))+' '+quickFinish(s)+'</div></div>'+prizeHtml(s);
 }
 function financeReadout(){
 const b=brief.priceBreakdown||{},labels={approved:'Aprovado',pending:'Pendente',cancelled:'Cancelado',expired:'Expirado',rejected:'Recusado',refunded:'Reembolsado'};
 return '<section class="card"><h3>Composição e movimentações</h3>'+(Number.isFinite(b.grossCents)?'<p>Itens: '+money(b.grossCents)+'</p>':'')+(b.discountCents?'<p>Descontos: − '+money(b.discountCents)+'</p>':'')+(b.couponCode?'<p>Cupom: '+esc(b.couponCode)+'</p>':'')+(b.cardFeeCents?'<p>Taxa do cartão: '+money(b.cardFeeCents)+'</p>':'')+'<p>Forma de pagamento: '+(brief.payment.method==='pix'?'Pix':'Cartão')+'</p><h4>Tentativas de pagamento</h4>'+((brief.paymentAttempts||[]).length?brief.paymentAttempts.map(p=>'<p>'+esc(labels[p.status]||p.status)+' · '+money(p.amountCents)+' · '+esc(p.provider==='direct_pix'?'Pix registrado':p.provider==='mercado_pago'?'Mercado Pago':p.provider)+(p.paidAt?' · '+esc(dateTimeBr(p.paidAt)):'')+'</p>').join(''):'<p>Nenhuma tentativa registrada.</p>')+'<h4>Termos da contratação</h4>'+((brief.termsAcceptances||[]).length?brief.termsAcceptances.map(t=>'<p>Versão '+esc(t.terms_version)+' · '+esc(dateTimeBr(t.accepted_at))+'</p>').join(''):'<p>Ainda não aceitos pela cliente.</p>')+'</section>';
 }
 function organizeTabs(){
  const summary=host.querySelector('.v3-admin-summary');if(!summary)return;
  const sections=[...host.children],pages=new Map();
  const nav=document.createElement('nav');nav.className='v3-admin-tabs';nav.setAttribute('aria-label','Seções do pedido');nav.innerHTML=tabs.filter(t=>mainTabs.has(t[0])).map(t=>'<button type="button" data-v3-admin-tab="'+t[0]+'" aria-pressed="false">'+t[1]+'</button>').join('');
  summary.after(nav);
  for(const t of tabs){const page=document.createElement('section');page.dataset.v3AdminPage=t[0];page.className='v3-admin-tab-page';page.setAttribute('aria-label',t[1]);host.append(page);pages.set(t[0],page);}
  const statuses={pending:'Aguardando programação',ready:'Pronto para produzir',in_production:'Em produção',waiting_customer:'Aguardando aprovação',adjustments:'Ajustes solicitados',approved:'Aprovado',delivered:'Entregue'};
  pages.get('summary').innerHTML=(brief.adminPayment?.canRecoverPix?'<button class="btn btn-primary" data-v3-admin="finance-recover-pix">Liberar briefing do Pix já registrado</button>':brief.adminPayment?.canRecordPix||brief.adminPayment?.canRecordBalance?'<button class="btn btn-primary" data-v3-admin-tab="finance">Registrar Pix recebido</button>':'')+(brief.adminPayment?.canEditManual?'<button class="btn btn-primary" data-v3-admin="revision-editor">Editar pedido</button>':!brief.locked&&!brief.cancellation&&!brief.lifecycle?.archived?'<button class="btn btn-primary" data-v3-admin-tab="changes">Editar pedido</button>':'')+folderButton()+customerLink()+brief.services.map(deliveredLinksHtml).join('')+unifiedDeliveryHtml()+customerSuggestionsHtml()+referralHtml()+'<h3>Serviços contratados</h3>'+brief.services.map(purchasedHtml).join('')+'<div class="order-support-actions"><button class="btn btn-secondary" data-v3-admin-tab="production">Produção e entrega</button><button class="btn btn-secondary" data-v3-admin-tab="changes">Editar contratação / Adicionar serviço</button></div>';
  pages.get('finance').innerHTML='<details class="card" data-v3-finance-readout><summary>Composição, pagamentos e termos</summary>'+financeReadout()+'</details>';
  if(!brief.locked)pages.get('briefing').innerHTML=briefingActions()+orderGalleryHtml(galleryFiles(),file=>file.contentPath);
  pages.get('history').innerHTML='<button class="btn btn-secondary" data-v3-admin-tab="contracts">Contratos do pedido</button>'+notesHtml()+lifecycleHtml();
  pages.get('contracts').innerHTML='<button class="btn btn-ghost" data-v3-admin-tab="history">Voltar ao histórico</button>'+contractsHtml();
  pages.get('production').innerHTML='<button class="btn btn-ghost" data-v3-admin-tab="summary">Voltar ao resumo</button>';
  pages.get('changes').innerHTML='<button class="btn btn-ghost" data-v3-admin-tab="summary">Voltar ao resumo</button>';
  for(const el of sections){if(el===summary)continue;const k=el.dataset.v3Panel||'';if(el.matches('[role="alert"]'))pages.get(activeTab).prepend(el);else if(k.startsWith('briefing-'))pages.get('briefing').append(el);else if(k==='finance'||k==='cancel')pages.get('finance').append(el);else if(k==='revision')pages.get('changes').append(el);else if(el.classList.contains('v3-admin-service'))pages.get('production').append(el);else if(el.tagName==='DETAILS'&&!k)pages.get('history').append(el);else if(el.matches('p.muted'))pages.get('production').append(el);else if(el.querySelector('[data-v3-admin^="paid-capacity-"],[data-v3-admin^="urgency-"]'))pages.get('production').prepend(el);}
  // Keep complementary service actions accessible from the contracting tab.
  for(const panel of host.querySelectorAll('details[data-v3-panel^="supplement-"]')){
    const family=panel.dataset.v3Panel.slice('supplement-'.length);
    const wrapper=document.createElement('section');
    wrapper.className='card';
    const heading=document.createElement('h3');
    heading.textContent=names[family]||family;
    wrapper.append(heading,panel);
    pages.get('changes').append(wrapper);
  }
  pages.get('changes').insertAdjacentHTML('beforeend',manualServiceHtml());
  const financePanel=pages.get('finance').querySelector('[data-v3-panel="finance"]');if(financePanel){pages.get('finance').prepend(financePanel);if(brief.adminPayment?.canRecordPix||brief.adminPayment?.canRecordBalance||brief.adminPayment?.canRecoverPix)financePanel.open=true;}
  for(const [key,page] of pages)if(!page.childElementCount)page.innerHTML='<p class="muted">Nenhuma informação nesta seção.</p>';
  selectTab(activeTab);
  if(initialView.family&&activeTab==='production'){const target=[...host.querySelectorAll('[data-service-family]')].find(el=>el.dataset.serviceFamily===initialView.family);initialView={...initialView,family:''};target?.scrollIntoView({block:'start'});}
 }
 function render(){
 if(!host.isConnected)return;
 for(const el of host.querySelectorAll('details[data-v3-panel]'))openPanels.set(el.dataset.v3Panel,el.open);
 const opened=(key,fallback=false)=>((openPanels.has(key)?openPanels.get(key):fallback)?' open':'');
 const panel=(key,title,body,fallback=false)=>body?'<details class="card v3-admin-panel" data-v3-panel="'+esc(key)+'"'+(fallback&&(key==='revision'&&revisionEditor||key==='cancel'&&brief.cancellation)?' open':opened(key,fallback))+'><summary>'+esc(title)+'</summary><div class="v3-admin-panel-content">'+body+'</div></details>':'';
 host.innerHTML='<section class="card v3-admin-summary"><span class="eyebrow">Pedido integrado</span><h3>'+esc(brief.event.honoreeName)+'</h3>'+(brief.aggregate?'<p><strong>'+esc(brief.aggregate.label)+'</strong> · '+esc(brief.aggregate.deliveredServices)+' de '+esc(brief.aggregate.totalServices)+' serviços entregues</p>':'')+contactHtml()+(brief.instagram?'<p>Instagram informado: <a href="https://www.instagram.com/'+encodeURIComponent(brief.instagram)+'/" target="_blank" rel="noopener noreferrer">@'+esc(brief.instagram)+'</a></p>':'')+'<div class="order-payment-snapshot" aria-label="Resumo financeiro"><div><small>Valor do pedido</small><strong>'+money(brief.payment.totalCents)+'</strong></div><div><small>Recebido</small><strong>'+money(brief.payment.receivedCents)+'</strong></div><div><small>A receber</small><strong>'+money(brief.payment.remainingCents)+'</strong></div></div>'+(brief.financial?'<p>Adicionais confirmados: '+money(brief.financial.paidSupplementCents)+'</p><p><strong>Total confirmado: '+money(brief.financial.confirmedTotalCents)+'</strong></p><p>Adicionais a receber: '+money(brief.financial.pendingSupplementCents)+'</p>'+(brief.financial.reviewSupplementCents?'<p>Valores em conferência: '+money(brief.financial.reviewSupplementCents)+'</p>':''):'')+'<p>'+ (brief.cancellation?(brief.cancellation.status==='completed'?'Pedido cancelado':'Cancelamento em conferência'):brief.locked?'Aguardando confirmação de pagamento':'Pagamento confirmado')+'</p><button class="btn btn-secondary" data-v3-admin="refresh">Atualizar</button></section>'+
 (error?'<p role="alert" class="notice">'+esc(error)+'</p>':'')+(brief.capacityReview?'<section class="card"><h3>Alerta de capacidade</h3><p>Pagamento recebido. A janela original precisa de conferência para evitar excesso de reservas. Nenhuma nova cobrança será gerada.</p><button class="btn btn-primary" data-v3-admin="paid-capacity-retry">Conferir a janela original</button>'+(!brief.urgency?'<label>Nova previsão acordada · início <input type="date" data-capacity-start></label><label>Fim <input type="date" data-capacity-end></label><label>Registro do acordo com a cliente <textarea data-capacity-note maxlength="500"></textarea></label><button class="btn btn-secondary" data-v3-admin="paid-capacity-replace">Confirmar nova previsão</button>':'')+'</section>':'')+(brief.urgency?.status==='pending'?'<section class="card"><h3>Solicitação de encaixe urgente</h3><p>Adicional de '+esc(brief.urgency.percent)+'%. Valor integral já conferido no pedido. Nenhuma cobrança criada.</p><label>Início da entrega <input type="date" data-urgency-start></label><label>Fim da entrega <input type="date" data-urgency-end></label><label>Observação / motivo <textarea data-urgency-note></textarea></label><button class="btn btn-primary" data-v3-admin="urgency-approve">Aprovar encaixe</button><button class="btn btn-danger" data-v3-admin="urgency-reject">Rejeitar</button></section>':'')+panel('finance','Financeiro · '+money(brief.payment.remainingCents)+' de saldo',financeActions(),brief.locked||brief.payment.remainingCents>0)+panel('revision','Alterar contratação',revisionHtml(),!!brief.revision||!!revisionEditor)+panel('cancel','Cancelamento e devoluções',cancellationHtml(),!!brief.cancellation)+
 brief.services.map(s=>'<section class="card v3-admin-service" data-service-family="'+esc(s.family)+'"><div class="v3-service-header"><span class="eyebrow">'+esc(names[s.family])+'</span><h3>'+esc(s.productName)+'</h3><strong>'+money(s.totalCents)+'</strong></div><p>'+esc(s.briefingStatus==='completed'?'Briefing enviado':s.briefingStatus==='locked'?'Aguardando pagamento':'Aguardando respostas')+''+'</p>'+
 (s.complementNote?'<p>Complemento solicitado: '+esc(s.complementNote)+'</p>':'')+agendaHtml(s)+productionHtml(s)+deliveryHtml(s)+albumLinkHtml(s)+supplementHtml(s)+'</section>').join('')+
 brief.modules.map(m=>{const s=brief.services.find(x=>x.family===m.module);return '<details class="card v3-admin-panel" data-v3-panel="briefing-'+esc(m.module)+'"'+opened('briefing-'+m.module,!!s&&s.briefingStatus==='completed'&&!s.reviewedAt)+'><summary><strong>'+esc(names[m.module])+'</strong>'+ (s?' · '+esc(s.reviewedAt?'Conferido':s.briefingStatus==='completed'?'Enviado':'Aguardando respostas'):'')+'</summary>'+
 adminEditor(m)+(m.adminEditable&&m.module!=='shared'&&s?.briefingStatus!=='completed'&&editingModule!==m.module?'<button class="btn btn-primary" data-v3-admin="brief-submit" data-family="'+esc(m.module)+'">Enviar dados pela cliente</button>':'')+
 (editingModule===m.module?'':m.schema.sections.map(sec=>'<h4>'+esc(sec.title)+'</h4>'+sec.fields.filter(f=>m.data[f.key]!=null&&String(m.data[f.key]).trim()).map(f=>'<div class="order-answer-item"><strong>'+esc(f.label)+'</strong><p>'+esc(value(f,m.data[f.key]))+'</p></div>').join('')).join(''))+
 materials(m)+(m.schema.sections.some(sec=>sec.fields.some(f=>f.key==='black_gift_media_sent'))?'<label><input type="checkbox" data-gift-media="'+esc(m.module)+'"> Conferi as fotos, a autorização e o escopo do presente Black Libri</label>':'')+(s?.briefingStatus==='completed'&&s.productionStatus==='pending'?'<details><summary>Conferência opcional ou complemento dos dados</summary><button class="btn btn-secondary" data-v3-admin="confirm" data-family="'+esc(m.module)+'">Confirmar briefing conferido</button><label>Complemento necessário <textarea maxlength="500" data-note="'+esc(m.module)+'"></textarea></label><button class="btn btn-secondary" data-v3-admin="reopen" data-family="'+esc(m.module)+'">Solicitar complemento</button></details>':'')+'</details>';}).join('')+
 ('<details class="card history-timeline"><summary>Histórico geral do pedido</summary><div class="history-track">'+((brief.history||[]).length?brief.history.map(e=>'<article class="history-event"><time>'+esc(dateTimeBr(e.created_at))+'</time><strong>'+esc(e.description||e.action)+'</strong>'+(e.family?'<small>'+esc(names[e.family]||e.family)+'</small>':'')+(e.note?'<p>'+esc(e.note)+'</p>':'')+'</article>').join(''):'<p>Nenhuma movimentação registrada.</p>')+'</div></details>')+
 '<p class="muted">Iniciar produção não exige conferência prévia. Dados pendentes continuam disponíveis no briefing.</p>';
 for(const el of host.querySelectorAll('details[data-v3-panel]'))if(openPanels.has(el.dataset.v3Panel)&&!el.dataset.v3Panel.startsWith('finance')&&!el.dataset.v3Panel.startsWith('revision')&&!el.dataset.v3Panel.startsWith('cancel'))el.open=openPanels.get(el.dataset.v3Panel);
 organizeTabs();if(!brief.locked)bindOrderGallery(host,galleryFiles(),file=>file.contentPath);host.querySelectorAll('button').forEach(b=>b.disabled=busy);
 }
 host.addEventListener('input',e=>{const el=e.target;if(!editingModule||!el.matches('[data-v3-field]')||['radio','checkbox'].includes(el.type))return;editData[el.dataset.v3Field]=el.value;});
 host.addEventListener('change',e=>{const el=e.target;if(editingModule&&el.matches('[data-v3-field]')){const k=el.dataset.v3Field;if(el.type==='checkbox')editData[k]=[...host.querySelectorAll('[data-admin-brief-editor] [data-v3-field]')].filter(x=>x.dataset.v3Field===k&&x.checked).map(x=>x.value);else if(el.type==='radio'){if(el.checked)editData[k]=el.value;}else editData[k]=el.value;if(['radio','checkbox'].includes(el.type))render();return;}if(!e.target.matches('[data-revision-family]')||!revisionEditor)return;const draft=readRevision();revisionEditor.items=draft.items;revisionEditor.couponCode=draft.couponCode;revisionEditor.manualDiscountCents=draft.manualDiscountCents;if(revisionEditor.direct){revisionEditor.deliveryWindow=draft.deliveryWindow;revisionEditor.depositPercent=draft.depositPercent;}revisionPreview=null;render();});
 host.addEventListener('click',async e=>{
 const tab=e.target.closest('[data-v3-admin-tab]');if(tab&&!busy){selectTab(tab.dataset.v3AdminTab);return;}const b=e.target.closest('[data-v3-admin]');if(!b||busy)return;
 const action=b.dataset.v3Admin,family=b.dataset.family;
 if(action==='save-delivered-links'){
 const panel=b.closest('[data-delivered-editor]'),status=panel?.querySelector('[data-delivered-status]'),s=brief.services.find(x=>x.family===family);
 if(!panel||!status||!s?.delivery?.delivered)return;
 const inputs=[...panel.querySelectorAll('[data-delivered-link]')];
 const values=Object.fromEntries(inputs.map(el=>[el.dataset.deliveredLink,el.value.trim()]));
 const delivery={},access={};
 for(const [key,value] of Object.entries(values)){
  const old=key==='externalUrl'||key==='interactiveUrl'?s.delivery[key]:(brief.customerAccessLinks||[]).find(x=>x.key===key)?.url;
  if(value===String(old||''))continue;
  if(key==='externalUrl'||key==='interactiveUrl')delivery[key]=value;else access[key]=value;
 }
 status.hidden=false;status.textContent='Salvando…';status.style.color='';
 if(!Object.keys(delivery).length&&!Object.keys(access).length){status.textContent='Os links já estão salvos.';return;}
 for(const input of inputs){if(input.value.trim()&&!input.checkValidity()){status.textContent='Confira se o endereço começa com https:// e está completo.';input.focus();return;}}
 const previousMessage=buildDeliveryMessage(brief),draft=host.querySelector('[data-delivery-message]')?.value;
 let savedDelivery=false;
 busy=true;b.disabled=true;inputs.forEach(el=>el.disabled=true);
 try{
  if(Object.keys(delivery).length){
   if(!Number.isSafeInteger(s.progress?.version))throw new Error('Atualize a ficha antes de editar os links.');
   const res=await api('/api/admin/v2/orders/'+encodeURIComponent(code)+'/v3/delivery/'+family+'/links',{method:'POST',body:JSON.stringify({version:s.progress.version,confirmed:true,...delivery})});
   if(!res.briefing)throw new Error('Não foi possível confirmar o salvamento dos endereços.');
   brief=res.briefing;savedDelivery=true;
  }
  if(Object.keys(access).length){
   const res=await api(base.replace('/briefing','/customer-access-links'),{method:'PATCH',body:JSON.stringify({confirmed:true,links:access})});
   if(!res.briefing)throw new Error('Não foi possível confirmar o salvamento dos acessos.');
   brief=res.briefing;
  }
  render();
  const field=host.querySelector('[data-delivered-editor="'+family+'"] [data-delivered-status]');if(field){field.hidden=false;field.textContent='Links salvos ✓';}
  const message=host.querySelector('[data-delivery-message]');if(message&&draft!==undefined&&draft!==previousMessage)message.value=draft;
  showToast('Links salvos ✓');
 }catch(err){
  status.textContent=(savedDelivery?'Endereços de entrega salvos. Acesso não salvo: ':'Não foi possível salvar: ')+err.message;status.style.color='var(--danger, #a52727)';
  const message=host.querySelector('[data-delivery-message]');if(message&&draft===previousMessage)message.value=buildDeliveryMessage(brief);
 }finally{busy=false;b.disabled=false;inputs.forEach(el=>el.disabled=false);}
 return;
 }

 if(action==='copy-delivery-message'||action==='send-delivery-message'){
 const field=host.querySelector('[data-delivery-message]'),message=field?.value||'';if(!message.trim()){showToast('Escreva a mensagem antes de continuar.');return;}
 if(action==='copy-delivery-message'){
 const status=host.querySelector('[data-delivery-copy-status]');
 const result=await copyDeliveryMessage(field);
 const copied=result==='copied',notice=copied?'Mensagem copiada!':'Texto selecionado. Toque em Copiar no menu do celular (ou Ctrl+C).';
 if(status){status.hidden=false;status.textContent=notice;}
 b.textContent=copied?'Copiado ✓':'Copiar mensagem';showToast(notice);
 return;
 }
 const phone=String(brief.customer?.whatsapp||'').replace(/\D/g,'');if(/^\d{10,15}$/.test(phone))window.open('https://wa.me/'+phone+'?text='+encodeURIComponent(message),'_blank','noopener,noreferrer');return;
 }

 if(action==='manual-service-add'){
  const choice=manualServiceCatalog()[Number(host.querySelector('[data-manual-service-package]')?.value)];
  const raw=host.querySelector('[data-manual-service-amount]')?.value||'',amountCents=Math.round(Number(raw)*100);
  const paymentMethod=host.querySelector('[data-manual-service-method]')?.value,paymentStatus=host.querySelector('[data-manual-service-payment]')?.value,deliveryStatus=host.querySelector('[data-manual-service-delivery]')?.value;
  const paidDate=host.querySelector('[data-manual-service-paid-date]')?.value||'',start=host.querySelector('[data-manual-service-start]')?.value||'',end=host.querySelector('[data-manual-service-end]')?.value||'';
  const externalUrl=host.querySelector('[data-manual-service-url]')?.value.trim()||'',note=host.querySelector('[data-manual-service-note]')?.value.trim()||'';
  if(!choice||!raw||!Number.isSafeInteger(amountCents)||amountCents<1||note.length<5){showToast('Confira pacote, valor e referência do acordo.');return;}
  if(deliveryStatus==='pending'&&(!start||!end)){showToast('Informe as datas da entrega acordada.');return;}
  if(deliveryStatus==='delivered'&&(paymentStatus!=='paid'||choice.family!=='retrospectiva'||!externalUrl)){showToast('A entrega exige retrospectiva, link do Drive e pagamento recebido.');return;}
  if(!confirm('Adicionar '+choice.name+' por '+money(amountCents)+' ao pedido '+code+'? '+(paymentStatus==='paid'?'Você confirma que esse valor já foi recebido.':'Esse valor ficará a receber.')+' Nenhuma cobrança será gerada.'))return;
  const requestKey=Array.from(crypto.getRandomValues(new Uint8Array(18)),x=>x.toString(16).padStart(2,'0')).join('');
  const payload={confirmed:true,requestKey,productCode:choice.productCode,variantCode:choice.variantCode,amountCents,paymentMethod,paymentStatus,paidDate,note,deliveryStatus,deliveryWindow:deliveryStatus==='pending'?{start,end}:null,externalUrl};
  busy=true;b.disabled=true;
  try{const res=await api('/api/admin/v2/orders/'+encodeURIComponent(code)+'/v3/manual-service/create',{method:'POST',body:JSON.stringify(payload)});brief=res.briefing;activeTab='changes';showToast('Serviço vinculado ao pedido ✓');if(onChanged)await onChanged();}
  catch(err){showToast(err.message);}
  finally{busy=false;render();}
  return;
 }
 if(action==='manual-service-paid'){
  const id=Number(b.dataset.supplementId),paidDate=host.querySelector('[data-manual-pay-date="'+id+'"]')?.value,note=host.querySelector('[data-manual-pay-note="'+id+'"]')?.value.trim()||'';
  const item=(brief.supplements||[]).find(x=>x.manualService&&x.id===id);
  if(!item||!paidDate||note.length<5){showToast('Informe data e referência do pagamento recebido.');return;}
  if(!confirm('Confirma recebimento de '+money(item.totalCents)+' desse serviço? Nenhuma cobrança será criada.'))return;
  busy=true;b.disabled=true;
  try{const res=await api('/api/admin/v2/orders/'+encodeURIComponent(code)+'/v3/manual-service/'+id+'/paid',{method:'POST',body:JSON.stringify({confirmed:true,paidDate,note})});brief=res.briefing;activeTab='changes';showToast('Pagamento registrado ✓');if(onChanged)await onChanged();}
  catch(err){showToast(err.message);}
  finally{busy=false;render();}
  return;
 }
 if(action==='create-referral'){
 const discountType=host.querySelector('[data-referral-type]')?.value,discountValue=Number(host.querySelector('[data-referral-value]')?.value),maxUses=Number(host.querySelector('[data-referral-uses]')?.value);
 if(!Number.isSafeInteger(discountValue)||discountValue<1||!Number.isSafeInteger(maxUses)||maxUses<1){showToast('Informe o desconto e o limite de usos.');return;}
 if(!confirm('Criar cupom de indicação com '+(discountType==='percent'?discountValue+'%':money(discountValue))+' e '+maxUses+' usos?'))return;
 busy=true;b.disabled=true;try{const res=await api('/api/admin/v2/store-config/v3/referrals/'+encodeURIComponent(code),{method:'POST',body:JSON.stringify({discountType,discountValue,maxUses,confirmed:true})});brief.referral=res.result;showToast('Cupom criado.');}catch(err){showToast(err.message);}finally{busy=false;render();}return;
 }
 if(action==='save-customer-access'){
 const links=Object.fromEntries([...host.querySelectorAll('[data-customer-access]')].map(el=>[el.dataset.customerAccess,el.value.trim()]));
 const previousMessage=buildDeliveryMessage(brief);busy=true;b.disabled=true;try{const res=await api(base.replace('/briefing','/customer-access-links'),{method:'PATCH',body:JSON.stringify({links,confirmed:true})});brief=res.briefing;const draft=host.querySelector('[data-delivery-message]');if(draft&&draft.value===previousMessage)draft.value=buildDeliveryMessage(brief);showToast('Acessos salvos ✓');}catch(err){showToast(err.message);}finally{busy=false;b.disabled=false;}return;
 }
 if(action==='moments-link'){const eventId=host.querySelector('[data-moments-event-id]')?.value.trim();if(!eventId||!confirm('Confirma que este ID corresponde exatamente ao álbum do pedido '+code+'? O vínculo não cria uma cobrança.'))return;busy=true;b.disabled=true;try{await api('/api/admin/v2/orders/'+encodeURIComponent(code)+'/v3/moments-link',{method:'POST',body:JSON.stringify({eventId,confirmed:true})});brief=(await api(base)).briefing;showToast('Álbum vinculado ✓');}catch(err){showToast(err.message);}finally{busy=false;render();}return;}
 if(action==='brief-edit'){const m=brief.modules.find(x=>x.module===family);if(!m?.adminEditable)return;editingModule=family;editData={...m.data};const panel=host.querySelector('[data-v3-panel="briefing-'+family+'"]');if(panel)panel.open=true;render();return;}
 if(action==='brief-edit-cancel'){editingModule=null;editData=null;render();return;}
 if(['archive','restore','delete','brief-save','brief-submit','contract-generate','contract-sign','contract-cancel'].includes(action)){
  let path=base.replace('/briefing','/'),method='POST',payload={};
  if(['archive','restore','delete'].includes(action)){if(!confirm(action==='delete'?'Excluir definitivamente este pedido sem pagamento?':action==='archive'?'Arquivar este pedido?':'Restaurar este pedido?'))return;const typed=action==='delete'?prompt('Digite '+code+' para confirmar'):null;if(action==='delete'&&typed!==code)return;path+='lifecycle';payload={action,confirmed:true,orderCode:typed};}
  else if(action==='brief-save'||action==='brief-submit'){const m=brief.modules.find(x=>x.module===family);if(!m?.adminEditable)return;if(!confirm('Confirma que as informações e autorizações foram fornecidas pela cliente?'))return;path+='briefing-edit/'+family+(action==='brief-submit'?'/submit':'');method=action==='brief-save'?'PATCH':'POST';payload=action==='brief-save'?{data:editData,revision:m.revision,confirmed:true}:{confirmed:true,revision:m.revision,sharedRevision:brief.modules.find(x=>x.module==='shared')?.revision||0};}
  else{path+='contracts';if(action!=='contract-generate'){if(!confirm(action==='contract-sign'?'Assinar este contrato em nome da Libri?':'Cancelar este contrato?'))return;path+='/'+b.dataset.contractId+'/'+(action==='contract-sign'?'sign-libri':'cancel');}}
  busy=true;b.disabled=true;try{const res=await api(path,{method,body:JSON.stringify(payload)});if(res.result?.deleted){close();if(onChanged)await onChanged();showToast('Pedido excluído.');return;}if(action==='contract-sign'&&res.result?.customer?.whatsappUrl){const url=new URL(res.result.customer.whatsappUrl);if(url.protocol==='https:'&&url.hostname==='wa.me')window.open(url.href,'_blank','noopener');}brief=res.briefing||(await api(base)).briefing;editingModule=null;editData=null;showToast('Atualizado ✓');if(onChanged)await onChanged();}catch(err){showToast(err.message);}finally{busy=false;if(host.isConnected)render();}return;
 }
 if(action==='copy-data'||action==='copy-full'){try{await copyText(briefingText(action==='copy-full',action==='copy-data'));showToast('Dados copiados ✓');}catch(err){showToast(err.message);}return;}
 if(action==='save-note'){const input=host.querySelector('[data-v3-internal-note]'),note=input?.value.trim();if(!note){showToast('Escreva a observação.');return;}busy=true;b.disabled=true;try{const r=await api('/api/admin/v2/orders/'+encodeURIComponent(code)+'/notes',{method:'POST',body:JSON.stringify({note})});brief=(await api(base)).briefing;showToast('Observação salva ✓');render();}catch(err){showToast(err.message);}finally{busy=false;host.querySelectorAll('button').forEach(x=>x.disabled=false);}return;}
 let path=base,payload=null,method='POST';
 if(action==='quick-start'||action==='start'){
   const s=brief.services.find(x=>x.family===family);
   if(!s?.progress)return;
   path='/api/admin/v2/orders/'+encodeURIComponent(code)+'/v3/agenda/'+family+'/start';
   payload={version:s.progress.version};
 }
 else if(action.startsWith('paid-capacity-')){const replace=action==='paid-capacity-replace';if(!confirm(replace?'Confirma que a cliente aceitou a nova previsão? Nenhuma cobrança será criada.':'Conferir a capacidade da janela original?'))return;path='/api/admin/v2/orders/'+encodeURIComponent(code)+'/v3/paid-capacity';payload={confirmed:true,...(replace?{deliveryWindow:{start:host.querySelector('[data-capacity-start]').value,end:host.querySelector('[data-capacity-end]').value},note:host.querySelector('[data-capacity-note]').value}:{})};}
 else if(action.startsWith('urgency-')){const decision=action.slice(8);if(!confirm(decision==='approve'?'Aprovar o encaixe e liberar a contratação pelo valor informado? Nenhuma cobrança será criada agora.':'Rejeitar este encaixe?'))return;path='/api/admin/v2/orders/'+encodeURIComponent(code)+'/v3/urgency';payload={decision,deliveryStart:host.querySelector('[data-urgency-start]').value,deliveryEnd:host.querySelector('[data-urgency-end]').value,note:host.querySelector('[data-urgency-note]').value};}
 else if(action.startsWith('revision-')){
   const mode=action.slice(9);path='/api/admin/v2/orders/'+encodeURIComponent(code)+'/v3/revision/'+mode;
   if(mode==='editor'){method='GET';}
   else if(mode==='withdraw'){if(!confirm('Retirar a proposta e manter as condições anteriores?'))return;payload={confirmed:true};}
   else{
    const input=readRevision();
    if(mode==='preview'){payload=input;}
    else{
      const index=host.querySelector('[data-revision-window]')?.value,w=revisionEditor.direct?input.deliveryWindow:index===''?null:revisionPreview?.result.options[Number(index)];
      if(!w||JSON.stringify(input)!==JSON.stringify(revisionPreview?.input)||input.reason.length<5){showToast('Confira o motivo, recalcule e escolha a previsão.');return;}
      if(!confirm(revisionEditor.direct?'Salvar o pedido de '+money(revisionPreview.result.totalCents)+' mantendo o mesmo link?':'Encerrar cobrança anterior e enviar alteração de '+money(revisionPreview.result.totalCents)+' para aceite?'))return;
      payload={...input,deliveryWindow:w,expectedTotalCents:revisionPreview.result.totalCents,confirmed:true,requestKey:Array.from(crypto.getRandomValues(new Uint8Array(18)),b=>b.toString(16).padStart(2,'0')).join('')};
    }
   }
 }else if(action.startsWith('cancellation-')){
   const mode=action.slice(13);path='/api/admin/v2/orders/'+encodeURIComponent(code)+'/v3/cancellation/'+mode;
   if(mode==='open'){const reason=host.querySelector('[data-paid-cancel-reason]').value.trim();if(reason.length<5){showToast('Informe o motivo.');return;}if(!confirm('Suspender este pedido para conferir o cancelamento?'))return;payload={reason,confirmed:true};}
   else if(mode==='refund'){const charge=brief.cancellation.charges.find(x=>x.key===b.dataset.charge);if(!charge)return;const proof=host.querySelector('[data-refund-proof="'+charge.key+'"]')?.value.trim();if(!confirm((charge.provider==='direct_pix'?'Confirma que já devolveu ':'Confirma solicitar a devolução integral de ')+money(charge.amountCents)+'?'))return;payload={chargeKey:charge.key,amountCents:charge.amountCents,proof,confirmed:true};}
   else if(mode==='finalize'){if(!confirm('Encerrar definitivamente após verificar todas as cobranças?'))return;payload={confirmed:true};}
   else payload={};
 }else if(action.startsWith('finance-')){
   path='/api/admin/v2/orders/'+encodeURIComponent(code)+'/v3/finance/'+action.slice(8);
   if(action==='finance-recover-pix'){payload={confirmed:true};}
   else if(action==='finance-deposit'){
     const depositPercent=Number(host.querySelector('[data-admin-deposit]').value),reason=host.querySelector('[data-finance-reason]').value.trim();
     if(reason.length<5){showToast('Informe o motivo.');return;}
     if(!confirm('Encerrar a cobrança anterior após conciliação e autorizar '+depositPercent+'% neste mesmo pedido?'))return;
     payload={depositPercent,reason,confirmed:true};
   }else if(action==='finance-pix'){
     const paymentType=host.querySelector('[data-admin-pix-type]').value,paidDate=host.querySelector('[data-admin-pix-date]').value,note=host.querySelector('[data-admin-pix-note]').value.trim();
     const amountCents=paymentType==='deposit'?brief.payment.depositCents:brief.payment.totalCents;
     if(!paidDate){showToast('Informe a data do Pix.');return;}
     if(!confirm('Confirma que recebeu '+money(amountCents)+' por Pix?'))return;
     payload={paymentType,paidDate,note,amountCents,confirmed:true,requestKey:Array.from(crypto.getRandomValues(new Uint8Array(18)),b=>b.toString(16).padStart(2,'0')).join('')};
   }else if(action==='finance-balance'){
     const paidDate=host.querySelector('[data-admin-paid-date]').value,note=host.querySelector('[data-admin-paid-note]').value.trim();
     if(!paidDate||note.length<5){showToast('Informe data e referência do Pix efetivamente recebido.');return;}
     if(!confirm('Confirma que recebeu '+money(brief.payment.remainingCents)+' por Pix?'))return;
     payload={paidDate,note,amountCents:brief.payment.remainingCents,confirmed:true,requestKey:Array.from(crypto.getRandomValues(new Uint8Array(18)),b=>b.toString(16).padStart(2,'0')).join('')};
   }else{
     const reason=host.querySelector('[data-cancel-reason]').value.trim();
     if(reason.length<5){showToast('Informe o motivo.');return;}
     if(!confirm('Cancelar definitivamente este pedido se nenhuma cobrança tiver sido paga?'))return;
     payload={reason,confirmed:true};
   }
 }else if(action.startsWith('supplement-')){
   path='/api/admin/v2/orders/'+encodeURIComponent(code)+'/v3/supplements/'+family;
   if(['supplement-capacity','supplement-verify'].includes(action)){
     path+='/'+encodeURIComponent(b.dataset.supplementId)+'/'+(action==='supplement-capacity'?'capacity':'verify');payload={};
   }else if(action==='supplement-cancel'){
     if(!confirm('Cancelar esta proposta complementar?'))return;
     path+='/'+encodeURIComponent(b.dataset.supplementId)+'/cancel';payload={};
   }else{
     const items=Array.from(host.querySelectorAll('[data-supplement-family="'+family+'"]')).map(el=>({code:el.dataset.extraCode,quantity:Number(el.value)})).filter(i=>i.quantity>0);
     const input={items,paymentMethod:host.querySelector('[data-supplement-method="'+family+'"]').value,note:host.querySelector('[data-supplement-note="'+family+'"]').value};
     const selected=host.querySelector('[data-change-kind="'+family+'"]')?.value;
     const option=selected!==''&&selected!=null?brief.services.find(s=>s.family===family)?.changeCatalog?.[Number(selected)]:null;
     const prior=supplementDrafts[family];
     if(option){
       input.kind=option.kind;input.productCode=option.productCode;input.variantCode=option.variantCode;input.items=[];
       if(option.kind==='new_service'){
         const windowIndex=host.querySelector('[data-change-window="'+family+'"]')?.value;
         const same=prior?.input.productCode===option.productCode&&prior?.input.variantCode===option.variantCode;
         if(same&&windowIndex!=null&&windowIndex!=='')input.deliveryWindow=prior.quote.options[Number(windowIndex)];
         else if(same&&prior.input.deliveryWindow)input.deliveryWindow=prior.input.deliveryWindow;
       }
     }else if(!items.length){showToast('Selecione pelo menos um adicional.');return;}
     if(action==='supplement-preview'){path+='/preview';payload=input;}
     else{
       const draft=supplementDrafts[family];
       if(!draft||JSON.stringify(draft.input)!==JSON.stringify(input)){showToast('Calcule novamente após alterar os itens.');return;}
       if(!confirm('Enviar proposta de '+money(draft.quote.totalCents)+' para aceite da cliente?'))return;
       path+='/create';payload={...input,expectedTotalCents:draft.quote.totalCents,requestKey:draft.key};
     }
   }
 }else if(['stage-final','remove-final','deliver','finish-whatsapp','edit-delivery-links'].includes(action)){
   const s=brief.services.find(x=>x.family===family);if(!s?.progress)return;
   path='/api/admin/v2/orders/'+encodeURIComponent(code)+'/v3/delivery/'+family;
   payload={version:s.progress.version};
   if(action==='edit-delivery-links'){
     if(!confirm('Salvar os endereços atualizados, sem alterar o prazo de entrega?'))return;
     const video=host.querySelector('[data-edit-external-url="'+family+'"]'),invite=host.querySelector('[data-edit-interactive-url="'+family+'"]');
     path+='/links';payload={...payload,confirmed:true,...(video?{externalUrl:video.value.trim()}:{}),...(invite?{interactiveUrl:invite.value.trim()}:{})};
   }else if(action==='finish-whatsapp'){
     if(!confirm('Confirma que este serviço foi entregue integralmente à cliente pelo WhatsApp? Não é necessário preencher o briefing no sistema.'))return;
     path+='/publish';payload={...payload,confirmed:true,deliveredViaWhatsapp:true};
   }else if(action==='stage-final'){
     const file=host.querySelector('[data-final-file="'+family+'"]')?.files?.[0];if(!file){showToast('Selecione um arquivo final.');return;}
     const form=new FormData();form.append('file',file);form.append('version',String(s.progress.version));payload=form;path+='/files';
   }else if(action==='remove-final'){
     if(!confirm('Remover este arquivo da preparação da entrega?'))return;
     method='DELETE';path+='/files/'+encodeURIComponent(b.dataset.fileId);
   }else{
     if(!confirm(family==='retrospectiva'?'Confirma que enviou o vídeo final pelo WhatsApp ou disponibilizou o link do Drive para a cliente?':'Confirma que a entrega está completa, incluindo o que foi enviado pelo WhatsApp? A entrega iniciará os prazos de retenção.'))return;
     path+='/publish';payload={...payload,confirmed:true,interactiveUrl:host.querySelector('[data-interactive-url="'+family+'"]')?.value.trim()||''};
     if(family==='retrospectiva'){const external=readExternal(family,'final');if(external.channel==='drive'&&!external.url){showToast('Informe o link do Google Drive.');return;}payload.externalChannel=external.channel;payload.externalUrl=external.url;}else{payload.externalUrl=host.querySelector('[data-external-url="final-'+family+'"]')?.value.trim()||'';if(family==='convite'&&((s.delivery?.interactiveRequired&&!payload.interactiveUrl)||(s.delivery?.videoRequired&&!payload.externalUrl)||(!payload.externalUrl&&!payload.interactiveUrl&&!s.delivery?.files?.length)))payload.deliveredViaWhatsapp=true;else if(!payload.externalUrl&&!payload.interactiveUrl&&!s.delivery?.files?.length){showToast('Informe o link do Google Drive.');return;}}
   }
 }else if(['start','publish','included_revision','libri_correction','extra_quote','return_preview','continue_whatsapp'].includes(action)){
   const s=brief.services.find(x=>x.family===family);if(!s?.progress)return;
   path='/api/admin/v2/orders/'+encodeURIComponent(code)+'/v3/production/'+family;
   payload={action,version:s.progress.version,note:host.querySelector('[data-production-note="'+family+'"]')?.value||''};
   if(action==='continue_whatsapp'){if(!confirm('Continuar este serviço pelo WhatsApp, preservando os ajustes e a aprovação anterior sem criar nova aprovação?'))return;payload.confirmed=true;}
   if(action==='publish'&&family==='retrospectiva'){
     const external=readExternal(family,'preview');
     if(!host.querySelector('[data-watermark="'+family+'"]')?.checked||external.channel==='drive'&&!external.url){showToast('Confira o canal, o link e a marca d’água.');return;}
     if(!confirm('Confirma que a prévia com marca d’água foi disponibilizada à cliente pelo canal selecionado?'))return;
     payload={...external,version:s.progress.version,confirmed:true,watermarkConfirmed:true};path+='/preview';
   }else if(action==='publish'){
     const file=host.querySelector('[data-preview-file="'+family+'"]')?.files?.[0];
     if(!file||!host.querySelector('[data-watermark="'+family+'"]')?.checked){showToast('Selecione a prévia e confirme a marca d’água.');return;}
     const form=new FormData();form.append('file',file);form.append('version',String(s.progress.version));form.append('watermarkConfirmed','true');payload=form;path+='/preview';
   }
 }else if(action==='capacity-release'){
   const units=brief.services.find(s=>s.family===family)?.capacityRelease?.availableUnits;
   if(!units||!confirm('Liberar '+(units/100).toFixed(2)+' pontos futuros deste serviço para novas contratações? Os outros serviços e os dias já passados serão preservados.'))return;
   path='/api/admin/v2/orders/'+encodeURIComponent(code)+'/v3/agenda/'+family+'/release';payload={expectedUnits:units,confirmed:true};
 }else if(action==='agenda'||action==='schedule'){
   const dep=host.querySelector('[data-dependency="'+family+'"]');
   if(dep&&!dep.value){showToast('Informe a dependência da identidade visual.');return;}
   const depends=dep?dep.value==='yes':undefined;
   path='/api/admin/v2/orders/'+encodeURIComponent(code)+'/v3/agenda/'+family+'/'+(action==='agenda'?'preview':'schedule');
   payload={dependsOnIdentity:depends};
   if(action==='schedule'){
     const a=agenda[family],o=a?.options[Number(host.querySelector('[data-window="'+family+'"]')?.value)];
     if(!o||a.depends!==depends){showToast('Consulte novamente a agenda.');return;}
     if(!confirm('Confirmar esta janela para o serviço? Confira a previsão com a cliente se houve alteração.'))return;
     payload={...payload,start:o.start,end:o.end,confirmed:true};
   }
 }else if(action==='receipt'){
   const get=k=>host.querySelector('[data-retro="'+k+'"]');
   const raw=get('durations').value.trim();
   payload={photoCount:Number(get('photoCount').value),videoCount:Number(get('videoCount').value),videoDurations:raw?raw.split(',').map(x=>Number(x.trim())):[],rawVideoSeconds:Number(get('rawVideoSeconds')?.value||0),complete:get('complete').checked};path+='/retro-materials';
 }else if(['confirm','reopen'].includes(action)){
   const m=brief.modules.find(x=>x.module===family);if(!m)return;
   payload={action,giftMediaConfirmed:!!host.querySelector('[data-gift-media="'+family+'"]')?.checked,revision:m.revision,sharedRevision:brief.modules.find(x=>x.module==='shared')?.revision||0,note:host.querySelector('[data-note="'+family+'"]')?.value||''};path+='/'+family+'/review';
 }
 busy=true;error='';host.querySelectorAll('button').forEach(x=>x.disabled=true);
 try{const res=await api(path,payload?{method,body:payload instanceof FormData?payload:JSON.stringify(payload)}:{});if(res.briefing)brief=res.briefing;if(action==='revision-editor'){revisionEditor=res.result;revisionPreview=null;activeTab='changes';}else if(action==='revision-preview'){revisionEditor.items=payload.items;revisionEditor.couponCode=payload.couponCode;revisionEditor.manualDiscountCents=payload.manualDiscountCents;if(revisionEditor.direct){revisionEditor.deliveryWindow=payload.deliveryWindow;revisionEditor.depositPercent=payload.depositPercent;}revisionPreview={input:payload,result:res.result};}else if(action==='revision-create'||action==='revision-withdraw'){revisionEditor=null;revisionPreview=null;if(onChanged)await onChanged();}else if(action==='supplement-capacity'){supplementCapacity[b.dataset.supplementId]=res.result;}else if(action==='supplement-preview'){supplementDrafts[family]={input:payload,quote:res.result,key:Array.from(crypto.getRandomValues(new Uint8Array(18)),b=>b.toString(16).padStart(2,'0')).join('')};}else if(action==='agenda'){agenda[family]={options:res.result.options,depends:payload.dependsOnIdentity};}else if(payload){if(action==='quick-start'||action==='start'||action==='confirm'||action==='schedule')activeTab='production';else if(['finance-pix','finance-recover-pix','finance-balance','finish-whatsapp'].includes(action))activeTab='summary';agenda={};supplementDrafts={};supplementCapacity={};showToast('Atualizado.');if(onChanged)await onChanged();}}
 catch(err){error=err.message;}
 finally{busy=false;render();}
 });
 render();return close;
}
