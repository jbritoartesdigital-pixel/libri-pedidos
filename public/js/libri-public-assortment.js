// Reforma 03. Single reversible commercial gate; never use for admin/history.
export const CHILD_CINEMA_PRIORITY = true;
export const REMINDER_PRODUCT = 'interactive_gif';
export const REMINDER_ADDON = 'reminder_animated';
export const REMINDER_VERSION = 'animated_reminder_v1';
const hidden = new Set(['interactive_essential','interactive_animated']);
export function isChildEvent(type, subtype='') {
 const normalized=String(subtype).normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
 return type==='birthday' && normalized!=='aniversario adulto' && normalized!=='adulto';
}
export function publicProductAllowed(code,type,subtype='') {
 if(code===REMINDER_PRODUCT)return false;
 return !(CHILD_CINEMA_PRIORITY && hidden.has(code) && (!type || type==='unspecified' || isChildEvent(type,subtype)));
}
export function publicSelectionIssue(items,type,subtype='') {
 for(const item of Array.isArray(items)?items:[]){
  if(!item||typeof item!=='object')continue;
  if(item.productCode===REMINDER_PRODUCT)return 'O Lembrete Animado é um adicional do convite.';
  if(!publicProductAllowed(item.productCode,type,subtype))return 'Este formato não faz parte da coleção infantil pública. Escolha um cinematográfico ou fale com a Libri.';
  if(item.productCode===REMINDER_PRODUCT && Array.isArray(item.addonCodes) && item.addonCodes.includes(REMINDER_ADDON))return 'O lembrete já está selecionado como produto. Retire o adicional duplicado.';
 }
 return '';
}
