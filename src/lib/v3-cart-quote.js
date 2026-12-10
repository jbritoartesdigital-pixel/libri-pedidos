// Cotação da V3 por produtos principais. Nenhuma operação financeira é criada.
// A V2 continua responsável pelo checkout efetivo até a validação integral
// de pagamento único, reserva de capacidade e briefings de múltiplos serviços.
import { calculateCommercialV2Quote } from './v2-commercial-pricing.js';
import { productionDaysForQuote } from './v3-production-policy.js';
import {quoteV3Retrospective} from './v3-retrospective-catalog.js';
import {suggestV3Upgrade} from './v3-upgrade-suggestion.js';
import {activeV3CombinedCampaign,quoteV3Coupon,normalizeV3Coupon} from './v3-promotions.js';
import {getV3BlackClaim,v3BlackCandidate} from './v3-black-libri.js';
import {calculateV3CombinedDiscount} from './v3-combined-discount.js';
import {normalizeV3ExtraSelection,quoteV3Extras} from './v3-extras-catalog.js';
import { priceWithCardProcessingFee } from './v2-payment-pricing.js';

export class V3CartValidationError extends Error {
  constructor(message, code='invalid_cart') {
    super(message);
    this.code=code;
    this.status=422;
  }
}
const FAMILY_BY_CODE = code => {
  if (code.startsWith('atelie_')) return 'identidade_visual';
  if (code==='retrospectiva'||code.startsWith('retrospectiva_')) return 'retrospectiva';
  return 'convite';
};
const MONEY = Number.isSafeInteger;
const str = (value,max=100) => typeof value==='string' ? value.trim().slice(0,max+1) : '';
function validateItems(items) {
  if(!Array.isArray(items)||!items.length||items.length>3)
    throw new V3CartValidationError('Escolha de 1 a 3 produtos principais.','cart_items_invalid');
  const codes=new Set(), families=new Set();
  return items.map((item,index)=>{
    if(!item||typeof item!=='object'||Array.isArray(item))
      throw new V3CartValidationError('Item do carrinho inválido.','cart_item_invalid');
    const code=str(item.productCode);
    const variant=str(item.variantCode);
    if(!/^[a-z0-9_]{3,80}$/.test(code)||!/^([a-z0-9_]{3,80})?$/.test(variant))
      throw new V3CartValidationError('Produto ou configuração inválida.','cart_product_invalid');
    const family=FAMILY_BY_CODE(code);
    if(codes.has(code)||families.has(family))
      throw new V3CartValidationError('Escolha no máximo um produto principal de cada linha.','cart_duplicate_family');
    codes.add(code);families.add(family);
    const addonCodes=item.addonCodes??[];
    if(!Array.isArray(addonCodes)||addonCodes.length>30||addonCodes.some(x=>typeof x!=='string'||x.length>80))
      throw new V3CartValidationError('Adicionais inválidos.','cart_addons_invalid');
    // Nenhum adicional é inferido ou colocado no pedido pelo servidor.
    // Apenas um combo explícito na linha de convite pode usar as regras V2.
    // Cupons e combos globais continuam bloqueados.
    if(item.couponCode || (item.comboCode && family!=='convite'))
      throw new V3CartValidationError('Descontos combinados ainda não estão disponíveis para carrinhos com vários serviços.','cart_promotion_pending');
    const comboCode=str(item.comboCode,80);
    if(item.comboCode && !/^[a-z0-9_]{1,80}$/.test(comboCode))
      throw new V3CartValidationError('Combo inválido.','cart_combo_invalid');
    return {index, family, productCode:code, variantCode:variant, addonCodes:[...new Set(addonCodes)],extras:normalizeV3ExtraSelection(item.extras),comboCode};
  });
}

export async function quoteV3Cart(db, cart={}, {includeSnapshots=false,requireSale=false,customerId=null,attachedBlackClaim=null,excludeCouponOrderId=null,manualDiscountCents=0,allowZeroPreview=false}={}) {
  if(!cart||typeof cart!=='object'||Array.isArray(cart))
    throw new V3CartValidationError('Carrinho inválido.');
  if(!Number.isSafeInteger(manualDiscountCents)||manualDiscountCents<0)throw new V3CartValidationError('Desconto manual inválido.');
  const items=validateItems(cart.items);
  const couponCode=normalizeV3Coupon(cart.couponCode);
  if(cart.comboCode)
    throw new V3CartValidationError('Descontos combinados ainda não estão disponíveis para carrinhos com vários serviços.','cart_promotion_pending');
  // Não cobrar a mesma retrospectiva como produto principal e adicional de convite.
  if(items.some(item=>item.family==='retrospectiva') &&
    items.some(item=>item.addonCodes.some(code=>/^retro_(050|070|100|150|200|250)$/.test(code))))
    throw new V3CartValidationError('Retrospectiva já selecionada como produto principal. Retire o adicional duplicado.','cart_duplicate_retrospective');
  if(cart.paymentMethod && !['pix','card'].includes(cart.paymentMethod))
    throw new V3CartValidationError('Método de pagamento inválido.');
  const eventType=str(cart.eventType,80),eventSubtype=str(cart.eventSubtype,120);
  if(eventType.length>80||eventSubtype.length>120)
    throw new V3CartValidationError('Evento inválido.');
  const paymentMethod=cart.paymentMethod||'pix';
  const quotes=[];
  for(const item of items) {
    // Cada linha passa pelas MESMAS validações oficiais do catálogo V2.
    // Proíbe tabela/precificação client-side e produtos ainda não ativados.
    const quote=item.family==='retrospectiva'?await quoteV3Retrospective(db,item,{requireSale}):await calculateCommercialV2Quote(db,{
      productCode:item.productCode,
      variantCode:item.variantCode,
      addonCodes:item.addonCodes,
      couponCode:'',
      comboCode:item.comboCode,
      paymentMethod:'pix'
    },{eventType});
    if(quote.product.code!==item.productCode)
      throw new V3CartValidationError('Produto do carrinho mudou. Atualize a seleção.','cart_product_changed');
    if(!MONEY(quote.totalCents)||quote.totalCents<0||!MONEY(quote.pointsUnits)||quote.pointsUnits<0)
      throw new V3CartValidationError('Cotação inválida.','cart_invalid_quote');
    const extras=quoteV3Extras(item.family,item.productCode,item.extras,eventType,eventSubtype);
    const extrasCents=extras.reduce((n,x)=>n+x.totalCents,0);
    const extrasPointsUnits=extras.reduce((n,x)=>n+x.totalPointsUnits,0);
    const snapshot={...quote,...(item.family==='convite'&&eventType==='birthday'?{honoreeCountContracted:1+extras.filter(x=>x.code==='invite_extra_honoree').reduce((n,x)=>n+x.quantity,0)}:{}),v3Extras:extras,extrasCents,extrasPointsUnits,pointsUnits:quote.pointsUnits+extrasPointsUnits,totalCents:quote.totalCents+extrasCents,baseTotalCents:quote.baseTotalCents+extrasCents,subtotalCents:quote.subtotalCents+extrasCents,payment:{...quote.payment,depositCents:quote.totalCents+extrasCents,balanceCents:0}};
    const upgradeSuggestion=await suggestV3Upgrade(db,{family:item.family,productCode:item.productCode,variantCode:quote.variant.code,quote,extras});
    quotes.push({
      lineId:'product_'+item.index,
      family:item.family,
      productCode:quote.product.code,
      variantCode:quote.variant.code,
      productName:quote.product.name,
      variantName:quote.variant.label,
      addonCodes:quote.addons.map(x=>x.code),
      productCents:quote.productCents,
      extras,extrasCents,upgradeSuggestion,
      grossCents:quote.productCents+quote.addonsCents+extrasCents,
      comboCode:quote.combo?.code||'',
      comboName:quote.combo?.name||'',
      discountCents:quote.comboDiscountCents,
      subtotalCents:snapshot.subtotalCents,
      totalCents:snapshot.totalCents,
      pointsUnits:snapshot.pointsUnits,
      productionDays:productionDaysForQuote(quote),
      commercialSnapshot:snapshot
    });
  }
  const invite=quotes.find(l=>l.family==='convite');
  const claim=attachedBlackClaim||await getV3BlackClaim(db,cart);
  const black=await v3BlackCandidate(db,claim,invite);
  const campaign=await activeV3CombinedCampaign(db);
  const discount=calculateV3CombinedDiscount(quotes,campaign||undefined);
  const coupon=await quoteV3Coupon(db,couponCode,quotes,eventType,new Date(),customerId,excludeCouponOrderId,{allowZeroPreview});
  const bestExisting=discount.selectedDiscount==='combined'?discount.combinedDiscountCents:quotes.reduce((n,l)=>n+l.discountCents,0);
  const gross=quotes.reduce((n,l)=>n+l.grossCents,0);
  if(manualDiscountCents>0&&manualDiscountCents>=gross)throw new V3CartValidationError('O desconto manual precisa ser menor que o valor do pedido.');
  const useManual=manualDiscountCents>0&&manualDiscountCents>=Math.max(bestExisting,coupon?.discountCents||0,black?.availableDiscountCents||0);
  const useBlack=!useManual&&!!black&&black.availableDiscountCents>Math.max(bestExisting,coupon?.discountCents||0);
  const useCoupon=!useManual&&!useBlack&&!!coupon&&coupon.discountCents>bestExisting;
  if(useManual){discount.selectedDiscount='manual';discount.percent=0;discount.combinedDiscountCents=0;discount.allocations={};}
  let manualRemaining=manualDiscountCents, grossRemaining=gross;
  if(useBlack){discount.selectedDiscount='black_libri';discount.percent=0;discount.combinedDiscountCents=0;discount.allocations={};}
  if(useCoupon){discount.selectedDiscount='coupon';discount.percent=0;discount.combinedDiscountCents=0;discount.allocations={};}
  for(const line of quotes){
    const originalCombo=line.discountCents;
    const combined=discount.allocations[line.family]||0;
    line.combinedDiscountCents=combined;
    if(useManual||useBlack||useCoupon||discount.selectedDiscount==='combined'){
      line.availableComboCode=line.comboCode;
      line.comboCode='';line.comboName='';
      line.couponDiscountCents=useCoupon?(coupon.allocations[line.family]||0):0;
      line.blackLibriDiscountCents=useBlack&&line===invite?black.availableDiscountCents:0;
      const manualAllocation=useManual&&grossRemaining>0?Math.floor(manualRemaining*line.grossCents/grossRemaining):0;
      if(useManual){manualRemaining-=manualAllocation;grossRemaining-=line.grossCents;}
      line.discountCents=useManual?manualAllocation:useBlack?line.blackLibriDiscountCents:useCoupon?line.couponDiscountCents:combined;
      if(useManual)line.manualDiscountCents=manualAllocation;
      line.subtotalCents=line.grossCents-line.discountCents;
      line.totalCents=line.subtotalCents;
      if(line.commercialSnapshot){
        const snapshot=line.commercialSnapshot;
        snapshot.originalComboDiscountCents=originalCombo;
        snapshot.combo=null;snapshot.comboDiscountCents=0;
        snapshot.combinedDiscountCents=combined;
        snapshot.coupon=useCoupon?{id:coupon.id,code:coupon.code}:null;snapshot.couponDiscountCents=line.couponDiscountCents;snapshot.blackLibriDiscountCents=line.blackLibriDiscountCents;
        if(useManual)snapshot.manualDiscountCents=manualAllocation;
        snapshot.subtotalCents=line.subtotalCents;
        snapshot.baseTotalCents=line.totalCents;snapshot.totalCents=line.totalCents;
        snapshot.payment={...snapshot.payment,depositCents:line.totalCents,balanceCents:0};
      }
    }
  }
  if(black){
    black.creditCents=useBlack?black.availableDiscountCents:0;
    black.applied=!!black.gift||useBlack;
    const s=invite.commercialSnapshot;
    if(black.gift){
      // A complimentary service remains a real production item, not a monetary discount.
      if(!s.addons.some(a=>a.code===black.gift.code)){
        s.addons=[...s.addons,black.gift];invite.addonCodes=[...invite.addonCodes,black.gift.code];
        invite.pointsUnits+=black.gift.pointsUnits;s.pointsUnits=invite.pointsUnits;
      }else{black.gift=null;black.applied=false;black.alreadyIncluded=true;}
    }
    s.blackLibri=black;s.blackLibriDiscountCents=black.creditCents;
  }
  const sum=key=>quotes.reduce((n,x)=>n+x[key],0);
  const baseTotalCents=sum('totalCents');
  if(!includeSnapshots)for(const line of quotes){
    const snap=line.commercialSnapshot,at=snap.variant?.config?.atelie,rt=snap.variant?.config?.retrospective;
    // Only the public fields used by the local simulation schema; never return private snapshots.
    line.briefingPreview={honoreeCountContracted:snap.honoreeCountContracted,product:{code:snap.product.code,name:snap.product.name},addons:snap.addons.map(a=>({code:a.code,name:a.name})),variant:{config:{...(at?{atelie:{contractedApplications:at.contractedApplications||[],includedMascotPoses:at.includedMascotPoses}}:{}),...(rt?{retrospective:{maxPhotos:rt.maxPhotos,maxVideos:rt.maxVideos,maxVideoSeconds:rt.maxVideoSeconds,maxTotalVideoSeconds:rt.maxTotalVideoSeconds,captionsIncluded:rt.captionsIncluded}}:{})}},v3Extras:(snap.v3Extras||[]).map(x=>({code:x.code,quantity:x.quantity}))};
    delete line.commercialSnapshot;
  }
  const pricing=priceWithCardProcessingFee(baseTotalCents,paymentMethod);
  // A cotação é informativa: nunca vira ordem de pagamento com base nesse total.
  return {
    status:'preview_only',
    canCheckout:false,
    reason:'A compra conjunta exige checkout atômico, reserva de agenda e briefings por serviço. Os pagamentos V2 continuam inalterados.',
    paymentMethod,
    items:quotes,
    subtotalCents:sum('subtotalCents'),
    grossCents:sum('grossCents'),
    baseTotalCents,
    totalCents:pricing.totalCents,
    cardFeeCents:pricing.cardFeeCents,
    pointsUnits:sum('pointsUnits'),
    productionDays:Math.max(...quotes.map(x=>x.productionDays)),
    discountCents:sum('discountCents'),
    ...(manualDiscountCents?{manualDiscountCents,manualDiscountAppliedCents:useManual?manualDiscountCents:0}:{}),
    combinedDiscountCents:discount.combinedDiscountCents,
    combinedDiscountPercent:discount.percent,
    selectedDiscount:discount.selectedDiscount,
    campaign:campaign?{id:campaign.id,name:campaign.name,endsAt:campaign.endsAt}:null,
    blackLibri:black,
    blackLibriDiscountCents:black?.creditCents||0,
    coupon:useCoupon?{id:coupon.id,code:coupon.code}:null,
    couponDiscountCents:useCoupon?coupon.discountCents:0,
    couponComparison:coupon?{code:coupon.code,applied:useCoupon,availableDiscountCents:coupon.discountCents}:null,
    pricedOnServer:true
  };
}
