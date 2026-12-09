// Non-binding consultation using the same server capacity rules as checkout.
import {shopEscape as esc} from './client-v3-shop.js?v=8';
export function shopDeliveryHtml(date='',context='home'){
 return '<section class="shop-delivery-check" aria-label="Consultar prazo"><h2>'+ (context==='home'?'Quando é sua festa?':'Previsão de entrega')+'</h2><label for="shop-event-date">Data da celebração</label><input class="shop-select" id="shop-event-date" type="date" value="'+esc(date)+'"><div class="shop-delivery-result" role="status" aria-live="polite">'+(context==='home'?'Informe a data e escolha uma criação para consultar a agenda.':'Informe a data para conferir a disponibilidade.')+'</div><small>Consulta sem compromisso. A reserva só ocorre na contratação.</small></section>';
}
const dateBr=s=>String(s||'').split('-').reverse().join('/');
export function bindShopDelivery(root,{date,eventType,items,request,onDate,context}){
 const input=root.querySelector('#shop-event-date'),result=root.querySelector('.shop-delivery-result');if(!input||!result)return;
 let version=0;
 async function check(){
  const token=++version,d=input.value;
  if(!d){result.textContent='Informe a data da celebração.';return;}
  if(!items.length||!eventType){result.textContent=context==='home'?'Data informada. Escolha sua criação para conferir a agenda.':'Escolha as opções do modelo para consultar o prazo.';return;}
  result.textContent='Consultando a agenda da Libri…';
  try{
   const data=await request('/api/v3/cart/delivery-options',{eventDate:d,eventType,items,paymentMethod:'pix'});
   if(token!==version||!result.isConnected||input.value!==d)return;
   const delivery=data.delivery,options=delivery.options||[];
   if(options.length){
    const first=options.find(o=>o.recommended)||options[0];
    result.innerHTML='<strong>Há previsão disponível.</strong><p>'+esc(dateBr(first.start))+' a '+esc(dateBr(first.end))+(items.length>1?' para todos os serviços selecionados.':'.')+'</p>'+(delivery.provisionalUntilBriefing?'<p>Prazo mínimo de '+Number(delivery.minimumProductionDays)+' dias corridos após pagamento, briefing e materiais necessários completos.</p>':'<p>Depende de pagamento e briefing completo.</p>')+'<small>A disponibilidade pode mudar até a contratação.</small>';
   }else if(data.urgencyQuote){result.innerHTML='<strong>Sem janela normal para essa data.</strong><p>É possível solicitar análise de encaixe urgente, com acréscimo de '+Number(data.urgencyQuote.urgencyPercent)+'%. A aprovação não é garantida.</p>';}
   else result.innerHTML='<strong>Sem previsão disponível para essa data.</strong><p>Confira outra data ou fale com nosso ateliê.</p>';
  }catch(e){if(token===version&&result.isConnected)result.textContent='Não foi possível consultar o prazo. Confira a data ou tente novamente.';}
 }
 input.addEventListener('change',()=>{onDate(input.value);void check();});if(date)void check();
}
