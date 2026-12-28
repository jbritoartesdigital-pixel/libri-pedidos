import {publicProductAllowed} from './libri-public-assortment.js?v=1';
// Shared commercial entry validation; no prices or booking authority in the URL.
const codes = new Set(['cinematic_video','cinematic_interactive','interactive_essential','interactive_gif','interactive_animated','book','infinite','premium']);
const events = new Set(['birthday','15_years','wedding','celebration','other']);
export function commercialEntryCode(value,products){
  return codes.has(value)&&Array.isArray(products)&&products.some(p=>p.code===value&&Array.isArray(p.variants)&&p.variants.length)?value:'';
}
export function commercialEventAllowed(code,event,subtype=''){
  if(!codes.has(code)||!events.has(event)||!publicProductAllowed(code,event,subtype))return false;
  if(code==='book'||code==='premium')return event==='wedding';
  if(code==='infinite')return ['wedding','15_years','other'].includes(event);
  return true;
}

// Storefront-specific assortment; the existing guided flow remains unchanged.
const storeInfantil=['cinematic_video','cinematic_interactive','interactive_essential','interactive_gif','interactive_animated'];
const storeFifteen=['cinematic_video','cinematic_interactive','interactive_essential','interactive_animated','infinite'];
const storeWedding=['premium','book','infinite','interactive_essential'];
const storeOther=['cinematic_video','cinematic_interactive','interactive_essential','interactive_gif','interactive_animated','book','infinite'];
export function storeEventAllowed(code,event){
 if(event==='birthday')return storeInfantil.includes(code)&&publicProductAllowed(code,event);
 if(event==='15_years')return storeFifteen.includes(code);
 if(event==='wedding')return storeWedding.includes(code);
 if(['birthday_adult','celebration','baptism','graduation','corporate','other'].includes(event))return storeOther.includes(code);
 return false;
}
