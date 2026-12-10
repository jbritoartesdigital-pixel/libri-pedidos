// Editorial store: one commercial opportunity, in the approved order.
export const SHOP_UPSELL_COPY=Object.freeze({
 upgrade:['Seu convite pode ficar ainda mais incrível!','Transforme seu vídeo em uma experiência interativa, com botões de localização, confirmação de presença e muito mais.','Quero meu convite interativo'],
 confirmation:['Que tal organizar sua festa sem dor de cabeça?','Tenha todas as confirmações de presença em um painel exclusivo, sem precisar procurar mensagens no WhatsApp.','Quero essa praticidade'],
 filter:['Já imaginou seus convidados usando um filtro exclusivo da sua festa?','Leve o tema da sua celebração para as selfies e deixe os registros ainda mais divertidos.','Quero meu filtro personalizado'],
 save_the_date:['Uma data tão especial merece ser reservada desde já!','Antecipe a surpresa com um Save the Date personalizado e ajude seus convidados a reservarem a data da sua grande celebração.','Quero reservar essa data'],
 reminder:['Não deixe ninguém esquecer o seu grande dia!','Reacenda a expectativa dos seus convidados com um lembrete personalizado, combinando com seu convite e tornando a chegada da festa ainda mais especial.','Quero meu lembrete exclusivo'],
 moments:['E se você pudesse reviver sua festa pelos olhos dos seus convidados?','Tenha um álbum exclusivo com os registros compartilhados durante a celebração, incluindo seu filtro personalizado.','Quero guardar essas memórias'],
 retrospective:['Que tal transformar suas melhores memórias em um filme emocionante?','Surpreenda seus convidados com uma retrospectiva personalizada e descubra as vantagens de contratar seus serviços juntos.','Quero conhecer as retrospectivas'],
 identity:['Já imaginou toda a sua festa combinando perfeitamente com seu convite?','Tenha uma identidade visual exclusiva, com mascote, brasão, estampas e detalhes personalizados para sua celebração.','Quero conhecer as identidades']
});
const priority=['confirmation','filter','save_the_date','reminder','moments'];
export function rankShopUpsells({items,products,addons,interactive,allowed,retro,identity}){
 const choices=[];const lookup=new Map(addons.map(a=>[a.code,a]));
 const index=items.findIndex(x=>products.some(p=>p.code===x.productCode)&&!/^atelie_|^retrospectiva_/.test(x.productCode));
 if(index<0)return choices;
 const item=items[index],groups=new Set((item.addonCodes||[]).map(c=>lookup.get(c)?.group)),product=products.find(p=>p.code===item.productCode);
 if(item.productCode==='cinematic_video'&&allowed('cinematic_interactive')){
  const scene=product.variants.find(v=>v.code===item.variantCode)?.sceneCount;
  const variant=products.find(p=>p.code==='cinematic_interactive')?.variants.find(v=>scene!=null&&Number(v.sceneCount)===Number(scene));
  if(variant)choices.push({kind:'upgrade',key:'upgrade',index,productCode:'cinematic_interactive',variantCode:variant.code,name:'Cinematográfico Interativo'});
 }
 for(const group of priority){
  if(groups.has(group)||group==='confirmation'&&!interactive(item.productCode)||group==='filter'&&groups.has('moments'))continue;
  const available=addons.filter(a=>a.group===group).sort((a,b)=>a.priceCents-b.priceCents);
  for(const addon of available)choices.push({kind:'addon',key:group,index,code:addon.code,name:addon.name,replacesFilter:group==='moments'&&groups.has('filter')});
 }
 if(!items.some(x=>x.productCode.startsWith('retrospectiva_')||(x.addonCodes||[]).some(c=>lookup.get(c)?.group==='retrospectiva'))){
  for(const p of retro.filter(p=>p.purchaseAvailable&&p.productCode&&p.variantCode).sort((a,b)=>a.previewPriceCents-b.previewPriceCents))
   choices.push({kind:'family',key:'retrospective',family:'retrospective',productCode:p.productCode,variantCode:p.variantCode,name:p.name});
 }
 if(!items.some(x=>x.productCode.startsWith('atelie_'))){
  for(const p of identity.filter(p=>p.purchaseAvailable&&p.variantCode).sort((a,b)=>a.priceCents-b.priceCents))
   choices.push({kind:'family',key:'identity',family:'identity',productCode:'atelie_'+p.code,variantCode:p.variantCode,name:p.name});
 }
 return choices;
}
export function applyShopUpsell(items,choice,addons,comboFor=()=> ''){
 if(choice.kind==='family')return [...items,{productCode:choice.productCode,variantCode:choice.variantCode,addonCodes:[]}];
 const groups=new Map(addons.map(a=>[a.code,a.group]));
 return items.map((item,i)=>{
  if(i!==choice.index)return item;
  const next=choice.kind==='upgrade'?{...item,productCode:choice.productCode,variantCode:choice.variantCode}:{...item,addonCodes:[...(item.addonCodes||[]).filter(c=>!(choice.replacesFilter&&groups.get(c)==='filter')),choice.code]};
  return {...next,comboCode:comboFor(next)||''};
 });
}
export function shopUpsellPrice(before,after){
 const delta=after.totalCents-before.totalCents;
 const discountGain=Math.max(0,Number(after.discountCents||0)-Number(before.discountCents||0));
 return {delta,discountGain,regularDelta:delta+discountGain,total:after.totalCents};
}
export async function firstShopUpsell(choices,items,addons,comboFor,quote){
 for(const choice of choices){try{const proposed=applyShopUpsell(items,choice,addons,comboFor);const result=await quote(proposed);if(Number.isSafeInteger(result?.totalCents)&&result.totalCents>=0)return {choice,proposed,quote:result};}catch{/* Skip ineligible options; never block checkout. */}}
 return null;
}
