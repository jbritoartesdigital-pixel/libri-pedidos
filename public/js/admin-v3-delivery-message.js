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
 const lines=[first?'Oi, '+first+'! 💛':'Olá! 💛','',all?greeting+' 💛✨':'Já temos uma parte do seu pedido prontinha!','', 'Cada detalhe foi criado especialmente para '+(honoree?'a comemoração de '+honoree:'essa comemoração')+'. Espero que você goste do resultado!'];
 for(const s of done){
  const d=s.delivery,invite=safeLink(d.interactiveUrl),external=d.downloadAvailable?safeLink(d.externalUrl):'',available=(d.files||[]).some(f=>f.available);
  lines.push('');if(done.length>1)lines.push('*'+s.productName+'*');
  if(invite)lines.push(invite,'Para compartilhar o convite, copie o link e envie aos convidados. Aguarde a prévia carregar antes de enviar.');
  if(external)lines.push('Arquivos: '+external);
  if(d.externalChannel==='whatsapp')lines.push('O arquivo foi entregue aqui pelo WhatsApp.');
  if(s.family==='convite'&&!invite&&(available||external||d.externalChannel==='whatsapp'))lines.push('Para compartilhar com os convidados, salve o convite no seu celular e envie pelo WhatsApp, selecionando a opção HD, quando disponível, para preservar a qualidade.','', 'Evite encaminhar diretamente da nossa conversa. Assim, o convite chegará aos convidados sem a indicação de “Encaminhado”.');
  if(d.downloadAvailable&&(available||external)){const day=String(d.downloadUntil||'').slice(0,10);if(/^\d{4}-\d{2}-\d{2}$/.test(day))lines.push('Baixe e guarde seus arquivos até '+day.split('-').reverse().join('/')+'.');}
 }
 if(area)lines.push('','*Área do seu pedido*',area);
 if(all){
  const r=brief.deliveryReferral;
  if(r&&/^(?:IND-[A-Z0-9]+|[A-Z]{1,8}[0-9]{3})$/.test(r.code||'')&&Number.isSafeInteger(r.discountValue)&&r.discountValue>0&&['percent','fixed'].includes(r.discountType)){
   const benefit=r.discountType==='percent'?r.discountValue+'%':new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(r.discountValue/100);
   lines.push('','*Indique a Libri*','Compartilhe seu cupom '+r.code+' com suas amigas. Elas recebem '+benefit+' de desconto, conforme as condições e disponibilidade do cupom.'+(r.validUntil&&Number.isFinite(Date.parse(r.validUntil))?' Válido até '+new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo'}).format(new Date(r.validUntil))+'.':''));
  }
  lines.push('','Muito obrigada por confiar na Libri para fazer parte de um momento tão especial! 💛','','Quero muito saber o que você achou do resultado e como foi sua experiência comigo.','','Se puder deixar seu feedback no Instagram, vai me ajudar muito a apresentar meu trabalho para outras famílias:','','https://www.instagram.com/p/DdLyjkMOS17/?stkn=MXU4YTh6d2l2ZGE1dA==','','Obrigada pelo carinho e pela confiança!');
 }else lines.push('','Assim que os outros serviços estiverem prontos, te aviso por aqui.');
 return lines.join('\n');
}