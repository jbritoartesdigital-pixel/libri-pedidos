// Independent editorial settings. No prices, order state, or payment settings.
const DRAFT='v3_storefront_draft',LIVE='v3_storefront_live';
const codes=['cinematic_video','cinematic_interactive','interactive_essential','interactive_gif','interactive_animated','book','infinite'];
const base={headline:'Toda celebração começa com uma história.',subtitle:'Encontre a criação perfeita para o seu momento.',heroGalleryId:null,featured:['cinematic_video','cinematic_interactive'],proofNumber:'+90',proofTitle:'Trabalhos finalizados desde junho de 2026',proofSubtitle:'Histórias únicas, criadas com carinho.',reelUrl:'https://www.instagram.com/reel/DgqmdHKuCq3/',reelTitle:'Uma aventura no Bosque dos Cem Acres',testimonials:[]};
const strictText=(v,max)=>{if(typeof v!=='string'||v.length>max)throw Error('Texto inválido ou muito longo.');return v.trim();};
export function normalizeStorefront(input){
 if(!input||typeof input!=='object'||Array.isArray(input))throw Error('Configuração inválida.');
 const d={...base,...input};
 const featured=Array.isArray(d.featured)?[...new Set(d.featured)]:[];
 if(featured.length>4||featured.some(x=>!codes.includes(x)))throw Error('Escolha até quatro formatos válidos.');
 const id=d.heroGalleryId==null||d.heroGalleryId===''?null:Number(d.heroGalleryId);
 if(id!==null&&(!Number.isSafeInteger(id)||id<1))throw Error('Capa inválida.');
 const reelUrl=strictText(d.reelUrl,240);if(reelUrl&&!/^https:\/\/www\.instagram\.com\/(?:reel|p)\/[A-Za-z0-9_-]+\/?$/.test(reelUrl))throw Error('Use um link público do Instagram sem parâmetros.');
 if(!Array.isArray(d.testimonials)||d.testimonials.length>12)throw Error('Até 12 depoimentos.');
 const testimonials=d.testimonials.map(t=>{if(!t||typeof t!=='object')throw Error('Depoimento inválido.');const row={name:strictText(t.name,60),quote:strictText(t.quote,1600),service:strictText(t.service,100),source:strictText(t.source,300),authorized:t.authorized===true,visible:t.visible===true};if(!row.name||!row.quote)throw Error('Informe o nome e o texto de cada depoimento.');if(row.visible&&(!row.authorized||!row.source))throw Error('Para exibir um depoimento, registre a autorização e a referência da fonte.');return row;});
 const result={headline:strictText(d.headline,140),subtitle:strictText(d.subtitle,200),heroGalleryId:id,featured,proofNumber:strictText(d.proofNumber,16),proofTitle:strictText(d.proofTitle,120),proofSubtitle:strictText(d.proofSubtitle,160),reelUrl,reelTitle:strictText(d.reelTitle,120),testimonials};
 if(!result.headline)throw Error('O título do banner é obrigatório.');
 return result;
}
async function read(db,key){const row=await db.prepare('SELECT value,updated_at FROM v2_settings WHERE key=?').bind(key).first();if(!row)return {data:null,revision:null};return {data:normalizeStorefront(JSON.parse(row.value)),revision:row.updated_at};}
export function storefrontPublic(data){const {testimonials,...rest}=normalizeStorefront(data||base);return {...rest,testimonials:testimonials.filter(t=>t.visible&&t.authorized&&t.source).map(({name,quote,service})=>({name,quote,service}))};}
export async function loadPublicStorefront(db){try{const r=await read(db,LIVE);return storefrontPublic(r.data);}catch{return storefrontPublic(base);}}
export async function loadAdminStorefront(db){const [draft,live]=await Promise.all([read(db,DRAFT),read(db,LIVE)]);const data=draft.data||live.data||normalizeStorefront(base);return {draft:data,revision:draft.revision,publishedAt:live.revision,preview:storefrontPublic(data)};}
async function verifyHero(db,data){if(data.heroGalleryId===null)return;const r=await db.prepare("SELECT id FROM v2_gallery_items WHERE id=? AND active=1 AND authorization_confirmed_at IS NOT NULL AND event_type='birthday' AND (preview_r2_key IS NOT NULL OR (media_type='image' AND media_r2_key IS NOT NULL))").bind(data.heroGalleryId).first();if(!r)throw Error('Escolha uma capa infantil ativa, com mídia e autorização registrada.');}
async function save(db,key,data,expected){const now=new Date(Math.max(Date.now(),(Date.parse(expected)||0)+1)).toISOString();const r=await db.prepare('INSERT INTO v2_settings(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at WHERE v2_settings.updated_at=?').bind(key,JSON.stringify(data),now,expected).run();if(r.meta?.changes===0)throw Error('A vitrine mudou em outra sessão. Recarregue antes de salvar.');}
export async function saveStorefrontDraft(db,input){const current=await loadAdminStorefront(db);if((input.revision??null)!==current.revision)throw Error('Rascunho desatualizado. Recarregue a página.');const data=normalizeStorefront(input.data);await verifyHero(db,data);await save(db,DRAFT,data,current.revision);return loadAdminStorefront(db);}
export async function publishStorefront(db,input){const current=await loadAdminStorefront(db);if(input.confirmed!==true||!current.revision||input.revision!==current.revision)throw Error('Salve e confirme o rascunho atual antes de publicar.');await verifyHero(db,current.draft);await save(db,LIVE,current.draft,current.publishedAt);return loadAdminStorefront(db);}
