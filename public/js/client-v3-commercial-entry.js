// Shared commercial entry validation; no prices or booking authority in the URL.
const codes = new Set(['cinematic_video','cinematic_interactive','interactive_essential','interactive_gif','interactive_animated','book','infinite']);
const events = new Set(['birthday','15_years','wedding','celebration','other']);
export function commercialEntryCode(value,products){
  return codes.has(value)&&Array.isArray(products)&&products.some(p=>p.code===value&&Array.isArray(p.variants)&&p.variants.length)?value:'';
}
export function commercialEventAllowed(code,event){
  if(!codes.has(code)||!events.has(event))return false;
  if(code==='book')return event==='wedding';
  if(code==='infinite')return ['wedding','15_years','other'].includes(event);
  return true;
}
