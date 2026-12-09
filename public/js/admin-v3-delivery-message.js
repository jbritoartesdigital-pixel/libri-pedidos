const safeLink=value=>{try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';}catch{return '';}};
export function buildDeliveryMessage(brief){
 const done=(brief.services||[]).filter(s=>s.delivery?.delivered);if(!done.length)return '';
 const first=String(brief.customer?.name||'').trim().split(/\s+/)[0],honoree=String(brief.event?.honoreeName||'').trim();
 const all=done.length===brief.services.length;
 let area='';
 for(const s of done){try{const u=new URL(s.whatsappActions?.find(x=>x.kind==='delivery')?.url||'');if(u.origin!=='https://wa.me')continue;const found=(u.searchParams.get('text')||'').match(/https:\/\/pedidos\.libriconvites\.com\.br\/meu-pedido\/ord_[a-f0-9]{36}\b/);if(found){area=found[0];break;}}catch{}}
 const lines=[first?'Oi, '+first+'! Tudo bem? 💕':'Olá! Tudo bem? 💕','',all?'Seu pedido'+(honoree?' para '+honoree:'')+' está prontinho! Preparei tudo com muito carinho e espero que vocês gostem.':'Já temos uma parte do seu pedido prontinha! Confira o que está disponível:'];
 for(const s of done){
  const d=s.delivery,invite=safeLink(d.interactiveUrl),external=d.downloadAvailable?safeLink(d.externalUrl):'',available=(d.files||[]).some(f=>f.available);
  lines.push('','*'+s.productName+'*');
  if(invite)lines.push(invite,'Para compartilhar o convite, copie o link e envie aos convidados. Aguarde a prévia carregar antes de enviar.');
  if(external)lines.push('Arquivos: '+external);
  if(d.externalChannel==='whatsapp')lines.push('O arquivo foi entregue aqui pelo WhatsApp.');
  if(s.family==='convite'&&!invite&&(available||external||d.externalChannel==='whatsapp'))lines.push('Salve o vídeo no celular e, ao compartilhar pelo WhatsApp, escolha a opção HD, quando disponível. Evite encaminhar a mensagem.');
  if(d.downloadAvailable&&(available||external)){const day=String(d.downloadUntil||'').slice(0,10);if(/^\d{4}-\d{2}-\d{2}$/.test(day))lines.push('Baixe e guarde seus arquivos até '+day.split('-').reverse().join('/')+'.');}
 }
 if(area)lines.push('','*Área do seu pedido*',area);
 lines.push('',all?'Muito obrigada por escolher a Libri para fazer parte desse momento tão especial! Espero que a comemoração seja linda.':'Assim que os outros serviços estiverem prontos, te aviso por aqui.','', 'Um beijo,','Libri Convites ✨');
 return lines.join('\n');
}