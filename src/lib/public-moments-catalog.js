// The public checkout sells the base album only. Private/admin catalogues stay intact.
export const isPrivateMomentsAddon = code => ['moments_premium','moments_exclusive','moments_extra_100'].includes(code);
export function restrictPublicMomentsCatalog(catalog) {
  return {...catalog,addons:catalog.addons.filter(a=>!isPrivateMomentsAddon(a.code))};
}
export const containsPrivateMomentsAddon = selection => Array.isArray(selection?.addonCodes) && selection.addonCodes.some(isPrivateMomentsAddon);
export const PRIVATE_MOMENTS_MESSAGE = 'No checkout, escolha o Álbum da Festa. Os planos superiores e ampliações são exclusivos da área da cliente. Atualize sua seleção.';
