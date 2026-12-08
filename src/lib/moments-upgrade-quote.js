// Commercial preview only: never creates a payment or modifies an album.
const tiers=['moments_festa','moments_premium','moments_exclusive'];
export function momentsUpgradeOptions(addons=[],catalog=[]){
  const contracted=addons.filter(a=>tiers.includes(a.code));
  // Ambiguous legacy scopes, gifts and missing prices must be reviewed before sale.
  if(contracted.length!==1||contracted[0].config?.giftOnly)return [];
  const current=contracted[0],rank=tiers.indexOf(current.code);
  const credit=current.priceCents;
  if(!Number.isSafeInteger(credit)||credit<=0)return [];
  const currentLimit=Number(current.config?.photoLimit);
  const currentDays=Number(current.config?.availabilityDays);
  if(!Number.isSafeInteger(currentLimit)||currentLimit<1||!Number.isSafeInteger(currentDays)||currentDays<1)return [];
  // Additional photos already purchased cannot disappear on a plan change.
  if(addons.some(a=>a.code==='moments_extra_100'))return [];
  return tiers.slice(rank+1).flatMap(code=>{
    const target=catalog.find(a=>a.code===code);
    const photoLimit=Number(target?.config?.photoLimit),availabilityDays=Number(target?.config?.availabilityDays);
    const differenceCents=Number(target?.priceCents)-credit;
    if(!target||!Number.isSafeInteger(target.priceCents)||!Number.isSafeInteger(differenceCents)||differenceCents<=0||
       !Number.isSafeInteger(photoLimit)||photoLimit<currentLimit||!Number.isSafeInteger(availabilityDays)||availabilityDays<currentDays)return [];
    return [{code,name:target.name,fromCode:current.code,creditCents:credit,priceCents:target.priceCents,differenceCents,photoLimit,availabilityDays}];
  });
}
