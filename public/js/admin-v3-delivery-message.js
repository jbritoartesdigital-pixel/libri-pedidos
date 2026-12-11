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
 let needsArea=!all;
 for(const s of done){
  const d=s.delivery,invite=safeLink(d.interactiveUrl),external=d.downloadAvailable?safeLink(d.externalUrl):'',available=(d.files||[]).some(f=>f.available);
  lines.push('');if(done.length>1)lines.push('*'+s.productName+'*');
  if(invite)lines.push('📲 *Seu convite:*',invite,'Copie o link e envie aos convidados.');
  if(external)lines.push(d.videoRequired?'🎬 *Baixar seu vídeo:*':s.family==='convite'&&!invite?'📲 *Seu convite:*':'📁 *Seus arquivos:*',safeLink(d.externalDownloadUrl)||external);
  if(d.externalChannel==='whatsapp'&&!external&&!invite)lines.push('📎 Seu arquivo foi entregue aqui pelo WhatsApp.');
  if((available&&!external)||(d.downloadAvailable&&!external&&!invite&&d.externalChannel!=='whatsapp')||(!invite&&!external&&d.externalChannel!=='whatsapp'))needsArea=true;
  if(s.family==='convite'&&!invite&&(available||external||d.externalChannel==='whatsapp'))lines.push('','Salve o vídeo no celular e compartilhe pelo WhatsApp em HD, quando disponível, sem encaminhar diretamente da nossa conversa.');
  if(d.downloadAvailable&&(available||external)){const day=String(d.downloadUntil||'').slice(0,10);if(/^\d{4}-\d{2}-\d{2}$/.test(day))lines.push('','Lembre-se de guardar seus arquivos até '+day.split('-').reverse().join('/')+'.');}
 }
 if(area&&needsArea)lines.push('','*Área do seu pedido*',area);
 if(all){
  const r=brief.deliveryReferral;
  if(r&&/^(?:IND-[A-Z0-9]+|[A-Z]{1,8}[0-9]{3})$/.test(r.code||'')&&Number.isSafeInteger(r.discountValue)&&r.discountValue>0&&['percent','fixed'].includes(r.discountType)){
   const benefit=r.discountType==='percent'?r.discountValue+'%':new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(r.discountValue/100);
   lines.push('','🎁 *Um carinho especial:* compartilhe o cupom *'+r.code+'* com suas amigas para presenteá-las com '+benefit+' de desconto.'+(r.validUntil&&Number.isFinite(Date.parse(r.validUntil))?' Válido até '+new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo'}).format(new Date(r.validUntil))+'.':''));
  }
  lines.push('','💬 *Me conta o que achou?*','Seu feedback é muito importante para mim!','https://www.instagram.com/p/DdLyjkMOS17/?stkn=MXU4YTh6d2l2ZGE1dA==','','Obrigada por permitir que a Libri faça parte dessa celebração! 💕');
 }else lines.push('','Assim que os outros serviços estiverem prontos, te aviso por aqui.');
 return lines.join('\n');
}