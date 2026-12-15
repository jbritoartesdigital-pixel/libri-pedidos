const safeLink=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}};
export function buildDeliveryMessage(brief){
 if(brief.cancellation||brief.lifecycle?.archived||brief.orderStatus==='cancelled')return '';
 const done=(brief.services||[]).filter(s=>s.delivery?.delivered);if(!done.length)return '';
 const first=String(brief.customer?.name||'').trim().split(/\s+/)[0],honoree=String(brief.event?.honoreeName||'').trim();
 const all=done.length===brief.services.length;
 let area='';
 for(const s of done){try{const u=new URL(s.whatsappActions?.find(x=>x.kind==='delivery')?.url||'');if(u.origin!=='https://wa.me')continue;const found=(u.searchParams.get('text')||'').match(/https:\/\/pedidos\.libriconvites\.com\.br\/meu-pedido\/ord_[a-f0-9]{36}\b/);if(found){area=found[0];break;}}catch{}}
 const single=done.length===1?done[0].family:null;
 const greeting=single==='convite'?'Seu convite está prontinho!':single==='retrospectiva'?'Sua retrospectiva está prontinha!':single==='identidade_visual'?'Sua identidade visual está prontinha!':'Seu pedido está prontinho!';
 const lines=[(first?'Oi, '+first+'! ':'Olá! ')+(all?greeting+' 💛✨':'Já temos uma parte do seu pedido prontinha! 💛'),'','Cada detalhe foi criado especialmente para '+(honoree?'a comemoração de '+honoree:'essa comemoração')+'. Espero que você ame!'];
 const deliveries=done.map(s=>({s,d:s.delivery,invite:!!safeLink(s.delivery.interactiveUrl),interactive:s.family==='convite'&&(s.delivery.interactiveRequired===true||!!safeLink(s.delivery.interactiveUrl)),download:!!s.delivery.downloadAvailable&&(!!safeLink(s.delivery.externalUrl)||(s.delivery.files||[]).some(f=>f.available))}));
 const portalDelivery=deliveries.some(x=>x.invite||x.download||x.d.externalChannel!=='whatsapp');
 const rsvpManager=(brief.customerAccessLinks||[]).find(x=>x.key==='rsvpManager'&&safeLink(x.url));
 const hasRsvp=!!rsvpManager&&done.some(s=>s.family==='convite');
 const needsArea=portalDelivery||!all||hasRsvp;
 if(needsArea&&area){
  lines.push('','*Acesse a área do seu pedido:*',area+(all?'?entrega=2':''));
  if(deliveries.some(x=>x.invite)){
   lines.push('','📲 *Como compartilhar seu convite interativo:*','Toque em “Abrir meu convite interativo” para visualizar ou em “Copiar link”. Cole o link na conversa do WhatsApp, aguarde a prévia do convite carregar e só então envie aos convidados. Compartilhe apenas o link do convite, nunca o link da área do pedido.','O convite interativo fica no ar até um dia após a festa.');
  }
  if(deliveries.some(x=>x.download&&x.s.family==='convite'&&x.d.videoRequired)){
   lines.push('','🎬 *Seu vídeo:*',deliveries.some(x=>x.download&&x.interactive&&x.d.videoRequired)?'Toque em “Baixar meu vídeo” para salvar o vídeo do Google Drive como recordação. Para convidar, compartilhe somente o link do convite interativo, não o vídeo.':'Toque em “Baixar meu vídeo” para salvar o vídeo no celular.');
  }
  if(deliveries.some(x=>x.download&&!(x.s.family==='convite'&&x.d.videoRequired)))lines.push('Baixe seus arquivos pelo portal.');
  if(hasRsvp)lines.push('','💌 *Confirmação de presença:*','Na área do pedido, toque em “Abrir painel de confirmações” para acompanhar as respostas dos seus convidados. Esse acesso é particular; compartilhe apenas o convite.');
 }else if(needsArea){lines.push('','Acesse a área do seu pedido para conferir a entrega.');}
 for(const {s,d,invite,interactive,download} of deliveries){
  if(d.externalChannel==='whatsapp'&&!download&&!invite)lines.push('','Confira o material enviado por aqui no WhatsApp.');
  if(s.family==='convite'&&!interactive&&(download||d.externalChannel==='whatsapp'))lines.push('','Salve o vídeo e compartilhe pelo WhatsApp em HD, sem encaminhar da nossa conversa.');
  if(download){const day=String(d.downloadUntil||'').slice(0,10);if(/^\d{4}-\d{2}-\d{2}$/.test(day))lines.push('','Guarde seus arquivos até '+day.split('-').reverse().join('/')+'.');}
 }
 if(all){
  const r=brief.deliveryReferral;
  if(r&&/^(?:IND-[A-Z0-9]+|[A-Z]{1,8}[0-9]{3})$/.test(r.code||'')&&Number.isSafeInteger(r.discountValue)&&r.discountValue>0&&['percent','fixed'].includes(r.discountType)){
   const benefit=r.discountType==='percent'?r.discountValue+'%':new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(r.discountValue/100);
   lines.push('','🎁 *Um carinho especial:* compartilhe o cupom *'+r.code+'* com suas amigas: '+benefit+' de desconto.'+(r.validUntil&&Number.isFinite(Date.parse(r.validUntil))?' Válido até '+new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo'}).format(new Date(r.validUntil))+'.':''));
  }
  lines.push('','💬 *Me conta o que achou?*','Seu feedback é muito importante!','https://www.instagram.com/p/DdLyjkMOS17/?stkn=MXU4YTh6d2l2ZGE1dA==','','Obrigada por permitir que a Libri faça parte dessa celebração! 💕');
 }else lines.push('','Assim que os outros serviços estiverem prontos, te aviso por aqui.');
 return lines.join('\n');
}

// Copy the exact editable message, not a regenerated or hidden duplicate.
export async function copyDeliveryMessage(field,clipboard=globalThis.navigator?.clipboard,doc=globalThis.document){
 const message=field?.value||'';
 if(!message.trim())return 'empty';
 if(clipboard?.writeText){
  try{await clipboard.writeText(message);return 'copied';}catch{}
 }
 // Use the visible field inside the drawer, so the mobile selection remains available.
 try{field.focus();field.select();field.setSelectionRange(0,message.length);}catch{}
 try{if(doc?.execCommand?.('copy'))return 'copied';}catch{}
 return 'selected';
}
