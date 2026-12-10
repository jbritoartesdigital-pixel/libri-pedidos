// Approved short clips listed in Muse's INDICE_GALERIA (09/12/2026).
// Do not link private originals. Entries are only shown after local media verification.
export const museClipRegistry=Object.freeze([
  {
    "id": "01-levi-ursinho-pooh-abertura",
    "title": "Ursinho Pooh baby",
    "event": "birthday",
    "format": null,
    "family": "invitation"
  },
  {
    "id": "02-nicole-minnie-abertura",
    "title": "Minnie vermelha",
    "event": "birthday",
    "format": null,
    "family": "invitation"
  },
  {
    "id": "03-sophya-15-anos-borboletas-abertura",
    "title": "15 anos · Borboletas",
    "event": "15_years",
    "format": null,
    "family": "invitation"
  },
  {
    "id": "04-arthur-bolas-esportivas-abertura",
    "title": "Bolas esportivas",
    "event": "birthday",
    "format": null,
    "family": "invitation"
  },
  {
    "id": "05-antonella-jardim-minnie-abertura",
    "title": "Jardim da Minnie",
    "event": "birthday",
    "format": null,
    "family": "invitation"
  },
  {
    "id": "06-manuella-boiadeira-abertura",
    "title": "Boiadeira",
    "event": "birthday",
    "format": null,
    "family": "invitation"
  },
  {
    "id": "07-mateus-fundo-do-mar-abertura",
    "title": "Fundo do Mar",
    "event": "birthday",
    "format": null,
    "family": "invitation"
  },
  {
    "id": "08-tardezinha-da-vivi-abertura",
    "title": "Tardezinha",
    "event": "birthday_adult",
    "format": null,
    "family": "invitation"
  },
  {
    "id": "09-clara-e-henrique-casamento-demo",
    "title": "Casamento · Demonstração",
    "event": "wedding",
    "format": "infinite",
    "family": "invitation"
  },
  {
    "id": "10-casamento-modelo-envelope",
    "title": "Casamento · Envelope",
    "event": "wedding",
    "format": null,
    "family": "invitation"
  },
  {
    "id": "11-helena-bosque-encantado-modelo",
    "title": "Bosque Encantado",
    "event": "birthday",
    "format": null,
    "family": "invitation"
  },
  {
    "id": "12-circo-do-leo-modelo",
    "title": "Circo",
    "event": "birthday",
    "format": null,
    "family": "invitation"
  },
  {
    "id": "13-julia-15-anos-fundo-do-mar-abertura",
    "title": "15 anos · Fundo do Mar",
    "event": "15_years",
    "format": null,
    "family": "invitation"
  },
  {
    "id": "14-alice-emilly-vicky-abertura",
    "title": "Emilly Vicky",
    "event": "birthday",
    "format": null,
    "family": "invitation"
  },
  {
    "id": "15-tasio-50-carnavais-abertura",
    "title": "50 Carnavais",
    "event": "birthday_adult",
    "format": null,
    "family": "invitation"
  },
  {
    "id": "16-casa-nova-barbara-e-luiz-abertura",
    "title": "Casa Nova",
    "event": "celebration",
    "format": null,
    "family": "invitation"
  },
  {
    "id": "17-geovana-marcos-casamento-real-livro",
    "title": "Casamento · Livro",
    "event": "wedding",
    "format": "book",
    "family": "invitation"
  },
  {
    "id": "18-liz-essencial-jardim-morangos",
    "title": "Jardim de Morangos · Essencial",
    "event": "birthday",
    "format": "interactive_essential",
    "family": "invitation"
  },
  {
    "id": "19-cha-casa-nova-infinito",
    "title": "Chá de Casa Nova · Infinito",
    "event": "celebration",
    "format": "infinite",
    "family": "invitation"
  },
  {
    "id": "20-infinito-minnie-modelo",
    "title": "Minnie · Infinito",
    "event": "birthday",
    "format": "infinite",
    "family": "invitation"
  },
  {
    "id": "21-thayla-retrospectiva-trecho",
    "title": "Retrospectiva · Fadas",
    "event": "birthday",
    "format": null,
    "family": "retrospective"
  }
].map(Object.freeze));
export async function loadMuseClips(fetcher=fetch){
 for(let attempt=0;attempt<2;attempt++){try{
  const response=await fetcher('/images/store-gallery/manifest.json');
  if(!response.ok)continue;
  const manifest=await response.json();
  if(!Array.isArray(manifest.ids))continue;
  const approved=new Set(manifest.ids);
  return museClipRegistry.filter(x=>approved.has(x.id)).map(x=>{const base='/images/store-gallery/'+x.id;const d=manifest.dimensions?.[x.id],ratio=d&&Number.isFinite(d.width)&&Number.isFinite(d.height)&&d.width>0&&d.height>0?d.width/d.height:9/16;const isDemo=/-demo$|-casamento-demo$|-modelo(?:-|$)/.test(x.id),real=x.id.includes('-real-')||!isDemo;return {...x,ratio,preview:'',url:base+'.mp4',video:base+'.mp4',type:'clip',real};});
 }catch{} if(attempt===0&&fetcher===fetch)await new Promise(resolve=>setTimeout(resolve,350));}return [];
}

// Public storefront curation only; original clips remain available for review.
const excludedGalleryIds=new Set(['06-manuella-boiadeira-abertura','09-clara-e-henrique-casamento-demo','16-casa-nova-barbara-e-luiz-abertura','19-cha-casa-nova-infinito','20-infinito-minnie-modelo']);
export function museGalleryClips(entries){return entries.filter(x=>!excludedGalleryIds.has(x.id)&&!/(chá de panela|ana(?: paula)?\s*(?:e|&)\s*(?:carlos )?roberto)/i.test(x.title||''));}
