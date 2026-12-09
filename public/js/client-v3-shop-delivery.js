// Non-binding consultation using the same server capacity rules as checkout.
import {shopEscape as esc} from './client-v3-shop.js?v=13';
export function shopDeliveryHtml(date='',context='home',events=[]){
 return '<section class="shop-delivery-check" aria-label="Consultar prazo"><h2>'+ (context==='home'?'Quando é sua festa?':'Previsão de entrega')+'</h2><label for="shop-event-date">Data da celebração</label><input class="shop-select" id="shop-event-date" type="date" value="'+esc(date)+'">'+(context==='home'?'<div class="shop-delivery-fields"><label>Tipo de celebração<select class="shop-select" id="shop-delivery-event"><option value="">Escolha a celebração</option>'+events.map(([key,label])=>'<option value="'+esc(key)+'">'+esc(label)+'</option>').join('')+'</select></label><label>Criação e configuração<select class="shop-select" id="shop-delivery-model" disabled><option value="">Escolha primeiro a celebração</option></select></label></div>':'')+'<div class="shop-delivery-result" role="status" aria-live="polite">'+(context==='home'?'Informe a data, celebração e criação para consultar a agenda.':'Informe a data para conferir a disponibilidade.')+'</div><small>Consulta sem compromisso. A reserva só ocorre na contratação.</small></section>';
}
const dateBr=s=>String(s||'').split('-').reverse().join('/');
export function bindShopDelivery(root,{date,eventType,items,request,onDate,context,modelsForEvent,eventBase=x=>x,homeSelection={},onHomeSelection=()=>{}}){
 const input=root.querySelector('#shop-event-date'),result=root.querySelector('.shop-delivery-result');if(!input||!result)return;
 let version=0;
 const eventSelect=root.querySelector('#shop-delivery-event'),modelSelect=root.querySelector('#shop-delivery-model');let homeModels=[];
 const modelKey=x=>x?x.item.productCode+':'+x.item.variantCode:'';
 function fillModels(){if(!eventSelect||!modelSelect)return;homeModels=eventSelect.value?(modelsForEvent?.(eventSelect.value)||[]):[];modelSelect.innerHTML='<option value="">Escolha a criação</option>'+homeModels.map((x,i)=>'<option value="'+i+'">'+esc(x.label)+'</option>').join('');modelSelect.disabled=!homeModels.length;}
 if(eventSelect){eventSelect.value=Array.from(eventSelect.options).some(o=>o.value===homeSelection.event)?homeSelection.event:'';fillModels();const savedIndex=homeModels.findIndex(x=>modelKey(x)===homeSelection.model);if(savedIndex>=0)modelSelect.value=String(savedIndex);eventSelect.addEventListener('change',()=>{fillModels();onHomeSelection({event:eventSelect.value,model:''});void check();});modelSelect.addEventListener('change',()=>{onHomeSelection({event:eventSelect.value,model:modelSelect.value===''?'':modelKey(homeModels[Number(modelSelect.value)])});void check();});}
 async function check(){
  const token=++version,d=input.value;
  if(!d){result.textContent='Informe a data da celebração.';return;}
  const selectedEvent=eventSelect?eventSelect.value:eventType;
  const selectedItems=modelSelect?(modelSelect.value===''?[]:[homeModels[Number(modelSelect.value)]?.item].filter(Boolean)):items;
  if(!selectedItems.length||!selectedEvent){result.textContent=context==='home'?'Data informada. Escolha a celebração e a criação para consultar.':'Escolha as opções do modelo para consultar o prazo.';return;}
  result.textContent='Consultando a agenda da Libri…';
  try{
   const data=await request('/api/v3/cart/delivery-options',{eventDate:d,eventType:eventBase(selectedEvent),items:selectedItems,paymentMethod:'pix'});
   if(token!==version||!result.isConnected||input.value!==d)return;
   const delivery=data.delivery,options=delivery.options||[];
   if(options.length){
    const first=options.find(o=>o.recommended)||options[0];
    result.innerHTML='<strong>Há previsão disponível.</strong><p>Entrega prevista entre '+esc(dateBr(first.start))+' a '+esc(dateBr(first.end))+(selectedItems.length>1?' para todos os serviços selecionados.':'.')+'</p>'+'<small>A entrega está prevista dentro desse intervalo. Você poderá escolher outra janela disponível na contratação.</small>'+(delivery.provisionalUntilBriefing?'<p>Prazo mínimo de '+Number(delivery.minimumProductionDays)+' dias corridos após pagamento, briefing e materiais necessários completos.</p>':'<p>Depende de pagamento e briefing completo.</p>')+'<small>A disponibilidade pode mudar até a contratação.</small>';
   }else if(data.urgencyQuote){result.innerHTML='<strong>Sem janela normal para essa data.</strong><p>É possível solicitar análise de encaixe urgente, com acréscimo de '+Number(data.urgencyQuote.urgencyPercent)+'%. A aprovação não é garantida.</p>';}
   else result.innerHTML='<strong>Sem previsão disponível para essa data.</strong><p>Confira outra data ou fale com nosso ateliê.</p>';
  }catch(e){if(token===version&&result.isConnected)result.textContent='Não foi possível consultar o prazo. Confira a data ou tente novamente.';}
 }
 input.addEventListener('change',()=>{onDate(input.value);void check();});if(date)void check();
}
