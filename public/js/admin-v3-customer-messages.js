// Local suggestions only: no automatic dispatch, no invented confirmations.
export function customerMessageSuggestions(brief){
 const phone=String(brief.customer?.whatsapp||'').replace(/\D/g,'');
 if(!/^\d{10,15}$/.test(phone)||brief.cancellation||brief.lifecycle?.archived||brief.orderStatus==='cancelled')return [];
 const first=String(brief.customer?.name||'').trim().split(/\s+/)[0];
 const hello=first?'Oi, '+first+'!':'Olá!';
 const services=brief.services||[], paid=brief.payment||{}, allDone=services.length>0&&services.every(s=>s.productionStatus==='delivered'&&s.delivery?.delivered);
 const attempts=brief.paymentAttempts||[];
 const out=[];
 const add=(kind,label,message)=>out.push({kind,label,message:hello+' '+message,url:'https://wa.me/'+phone+'?text='+encodeURIComponent(hello+' '+message)});
 if(brief.locked){
  const uncertain=attempts.some(p=>['pending','approved','refunded','creating','review'].includes(p.status))||brief.capacityReview;
  if(uncertain)add('payment','Responder sobre pagamento','Estou conferindo a situação do seu pagamento. Se tiver alguma dúvida, me chama por aqui.');
  else if(['configuring','awaiting_payment'].includes(brief.orderStatus)&&!brief.revision)add('recovery','Retomar contratação','Vi que seu pedido ainda não foi concluído. Ficou alguma dúvida ou posso te ajudar a finalizar?');
  return out;
 }
 if(allDone){add('feedback','Pedir avaliação','Queria saber como foi sua experiência com a Libri. Se puder me contar o que achou ou deixar um depoimento, vou adorar receber seu feedback!');return out;}
 if(paid.remainingCents>0)add('balance','Responder sobre saldo','Seu pedido ainda tem um saldo pendente. Se precisar de ajuda com o pagamento, estou por aqui.');
 if(services.some(s=>['available','in_progress'].includes(s.briefingStatus)&&s.productionStatus==='pending')){
  const action=brief.briefingWhatsappAction;
  try{
   const url=new URL(action?.url||''),message=url.searchParams.get('text')||'';
   if(url.origin==='https://wa.me'&&url.pathname==='/'+phone&&!url.username&&!url.password&&/https:\/\/pedidos\.libriconvites\.com\.br\/meu-pedido\/ord_[a-f0-9]{36}(?:\s|$)/.test(message)){
    out.push({kind:'briefing',label:'Solicitar preenchimento do briefing',message,url:url.href});
   }
  }catch{/* No valid private link: never invent one. */}
 }
 if(services.some(s=>['in_production','waiting_customer','adjustments','approved'].includes(s.productionStatus)))add('production','Responder sobre produção','Seu pedido está em andamento. Se tiver alguma dúvida sobre os detalhes, pode me chamar por aqui.');
 if(!out.length)add('general','Responder à cliente','Estou acompanhando seu pedido e fico à disposição para te ajudar.');
 return out;
}
