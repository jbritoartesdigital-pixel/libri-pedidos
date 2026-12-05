// Private marketing projection. No writes, no raw briefings, no public URLs.
const code=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(v)?v:null;
const catalogCode=v=>typeof v==='string'&&/^[A-Za-z0-9_:-]{1,80}$/.test(v)?v:null;
const norm=v=>typeof v==='string'?v.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim():'';
const isoDay=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))?v:null;
const shift=(d,n)=>new Date(Date.parse(d+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
const integer=v=>Number.isSafeInteger(v)?v:null;
const timestamp=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&!Number.isNaN(Date.parse(v))?v:null;
const age=v=>typeof v==='number'||(typeof v==='string'&&/^\d{1,3}$/.test(v.trim()))?Number(v):null;
const eventTime=v=>typeof v==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(v.trim())?v.trim().slice(0,5):null;
function field(sources,parse){
 const values=sources.filter(x=>x.value!==null&&x.value!==undefined&&String(x.value).trim()!=='');
 if(!values.length)return {value:null,status:'missing',sources:[]};
 const valid=values.map(x=>({...x,parsed:parse(x.value)}));
 if(valid.some(x=>x.parsed===null))return {value:null,status:'withheld_or_invalid',sources:values.map(x=>x.source)};
 const distinct=new Set(valid.map(x=>typeof x.parsed==='string'?norm(x.parsed):x.parsed));
 return distinct.size===1?{value:valid[0].parsed,status:'recorded',sources:valid.map(x=>x.source)}:{value:null,status:'conflict',sources:valid.map(x=>x.source)};
}
// A short dedicated theme field is not a licence to copy a briefing.
// Block known names, contact/address patterns, free-form instructions and long text.
// No raw name is ever exported. Unclassified labels remain internal, not publication-ready.
export function safeThemeLabel(value,privateNames=[]){
 if(typeof value!=='string')return null;
 const s=value.normalize('NFC').trim();
 if(s.length<2||s.length>70||! /^[\p{L}\p{M}\p{N} '&’()+-]+$/u.test(s)||/\d{4,}/.test(s))return null;
 const n=norm(s);
 if(!n||n.split(' ').length>10||/\b(nome|cliente|aniversariante|endereco|telefone|whatsapp|cpf|rg|email|rua|avenida|quadra|lote|escola|residencia|hotel|enviar|colocar|gostaria|queremos|favor|incluir|referencia|foto|fotos|link|https|www|senha)\b/.test(n))return null;
 const tokens=new Set(n.split(' '));
 const privateTokens=privateNames.flatMap(x=>norm(x).split(' ')).filter(x=>x.length>=3&&!['das','dos','del','the'].includes(x));
 if(privateTokens.some(x=>tokens.has(x)))return null;
 return s;
}
const sources=(o,key)=>[
 {source:'v3_shared',value:o['shared_'+key]},
 {source:'v3_convite',value:o['invite_'+key]},
 {source:'v2_briefing',value:o['legacy_'+key]}
];
const allowedFormat=v=>typeof v==='string'&&/^[\p{L}\p{M}\p{N}_ -]{1,45}$/u.test(v)&&/^(video|vídeo|imagem|gif|interativo|animado|estatico|estático|pdf|html|digital|mp4|png|jpg|cinematografico|cinematográfico|livro|infinito|tradicional|essencial|premium)([ _-](video|vídeo|imagem|interativo|animado|digital|cinematografico|cinematográfico|essencial|premium|vertical|horizontal))*$/iu.test(v.trim())?v.trim():null;
function delivery(o){
 if(o.cancelled||o.order_status==='cancelled')return 'cancelled';
 if(o.version==='V3'){
  const active=o.services.filter(s=>s.production_status!=='cancelled');
  if(!active.length)return o.services.length?'cancelled':'unknown';
  const delivered=active.filter(s=>s.production_status==='delivered'&&s.delivered_at);
  if(delivered.length===active.length)return 'delivered';
  if(delivered.length)return 'partially_delivered';
  if(active.some(s=>s.production_status==='delivered'||s.delivered_at))return 'review_inconsistent';
  return 'not_delivered';
 }
 // Legacy finalization is not the same evidence as explicit service delivery.
 return o.order_status==='finalized'||o.legacy_finalized_at?'legacy_finalized':'not_delivered';
}
export function parseMarketingEvidence(payload){
 if(payload==null)return {status:'not_connected',rows:new Map()};
 if(payload.schema!=='libri-marketing-evidence-v1'||!Array.isArray(payload.orders)||payload.orders.length>500)throw Error('Invalid marketing evidence schema');
 const rows=new Map();
 for(const r of payload.orders){
  const k=code(r.order_code);
  if(!k||rows.has(k))throw Error('Invalid or duplicate evidence order');
  // Only explicit structured evidence by order code; theme/name matching is forbidden.
  const p=r.permission;
  const scopes=Array.isArray(p?.scopes)?[...new Set(p.scopes.filter(s=>['instagram_feed','instagram_stories','website_portfolio','paid_ads','testimonial'].includes(s)))]:[];
  const ref=code(p?.evidence_ref);
  const status=p?.status==='denied'&&ref&&timestamp(p.recorded_at)?'denied':p?.status==='granted'&&ref&&timestamp(p.recorded_at)&&scopes.length&&p.scopes.every(s=>scopes.includes(s))?'documented_grant_pending_verification':'unverified';
  // A sidecar claim does not itself verify consent, and does not enable publication.
  const permission={status,scopes:status==='documented_grant_pending_verification'?scopes:[],evidence_ref:status!=='unverified'?ref:null,recorded_at:status!=='unverified'?timestamp(p.recorded_at):null,publication_eligible:false};
  const posts=Array.isArray(r.publications)?r.publications.slice(0,100).flatMap(x=>{
   const id=code(x.post_id),at=timestamp(x.published_at);
   return x.status==='published'&&id&&at&&x.platform==='instagram'&&['reel','carousel','feed','story'].includes(x.format)?[{platform:'instagram',post_id:id,published_at:at,format:x.format,source:'muse_explicit_order_code'}]:[];
  }):[];
  const uniquePosts=[...new Map(posts.map(x=>[x.post_id,x])).values()];
  // Folder IDs are included only after private ownership was independently checked by Drive.
  rows.set(k,{permission,publications:uniquePosts,folder_candidate:code(r.final_material_folder_id),source_evidence:code(r.evidence_ref)});
 }
 return {status:'structured_evidence_connected',rows};
}
// Decode the existing official report only, never reconstruct revenue from incomplete order rows.
export function productIndicators(report){
 if(typeof report!=='string')return {status:'unavailable',products:[]};
 const lines=report.split('\n'),start=lines.indexOf('PRODUTOS CONTRATADOS (primeiro pagamento no período)'),end=lines.findIndex((l,i)=>i>start&&l==='ADICIONAIS E COMPLEMENTOS');
 if(start<0||end<=start)return {status:'unavailable',products:[]};
 const rows=lines.slice(start+1,end).filter(l=>l.includes('contratação(ões) |'));
 const products=[];
 for(const line of rows){
  const m=line.match(/^(.{1,150}): (\d+) contratação\(ões\) \| (-?)R\$\s*([\d.]+),(\d{2})$/);
  if(!m)return {status:'unavailable',products:[]};
  const count=Number(m[2]),cents=(Number(m[4].replace(/\./g,''))*100+Number(m[5]))*(m[3]?-1:1);
  if(!Number.isSafeInteger(count)||!Number.isSafeInteger(cents))return {status:'unavailable',products:[]};
  products.push({product_name:m[1],contracts:count,contracted_cents:cents,average_contract_cents:count?Math.round(cents/count):null});
 }
 if(!rows.length&&!lines.slice(start+1,end).includes('Sem contratações registradas.'))return {status:'unavailable',products:[]};
 return {status:'official_report',products,notice:'Pedidos combinados podem contar em mais de um produto; valores seguem a alocação oficial.'};
}
export function buildMarketingLayer({orders,rawOrders,rawItems,capacity,finance,today,classifyTheme,evidence=parseMarketingEvidence(null),privateFolderIds=new Set()}){
 const rawByCode=new Map(rawOrders.map(x=>[x.order_code,x]));
 const marketingOrders=orders.map(o=>{
  const raw=rawByCode.get(o.order_code)||{};
  const theme=field(sources(raw,'theme'),v=>safeThemeLabel(v,[raw.private_honoree,raw.private_customer]));
  const ageField=field(sources(raw,'age'),v=>{const n=age(v);return Number.isInteger(n)&&n>=1&&n<=120?n:null;});
  const timeField=field(sources(raw,'time'),eventTime);
  const linked=evidence.rows.get(o.order_code);
  const category=theme.value?classifyTheme(theme.value).theme:o.theme;
  return {order_code:o.order_code,event_type:o.event_type,event_subtype:code(raw.event_subtype),event_date:isoDay(o.event_date),
   theme_exact:theme.value,theme_category:category||null,theme_status:theme.status,theme_sources:theme.sources,
   celebrated_age:ageField.value,age_status:ageField.status,age_sources:ageField.sources,
   event_time:timeField.value,event_time_status:timeField.status,event_time_sources:timeField.sources,timezone:'America/Sao_Paulo',
   contracted_items:rawItems.filter(x=>x.order_id===raw.id).map(x=>({type:code(x.item_type),code:catalogCode(x.item_code),product:code(x.product_code),variant:code(x.variant_code),format:allowedFormat(x.format)||(x.item_type==='product'?allowedFormat(raw.legacy_format):null),scene_count:integer(x.scene_count),quantity:integer(x.quantity),service_family:code(x.service_family)})),
   services:o.services.map(s=>({family:s.family,product:s.product,variant:s.variant,production_status:s.production_status,delivered_at:s.delivered_at})),
   delivery_status:delivery({...o,cancelled:!!raw.cancellation}),operational_briefing_status:o.operational_briefing_status,paid_awaiting_briefing:o.paid_awaiting_briefing,
   sales_origin:{registration_source:['store','manual_whatsapp'].includes(raw.source)?raw.source:null,marketing_channel:null,campaign:null,attribution_status:'not_identified'},
   materials:{private_folder_id:linked?.folder_candidate&&privateFolderIds.has(linked.folder_candidate)?linked.folder_candidate:null,status:linked?.folder_candidate&&privateFolderIds.has(linked.folder_candidate)?'owner_only_verified':'unverified'},
   authorization:linked?.permission||{status:'unverified',scopes:[],evidence_ref:null,recorded_at:null,publication_eligible:false},
   publication_history:{status:linked?.publications.length?'recorded':'unknown',items:linked?.publications||[]}
  };
 });
 const upcomingEnd=shift(today,29),recentStart=shift(today,-30);
 const eligible=marketingOrders.filter(o=>o.event_date&&o.delivery_status!=='cancelled');
 const calendar=(start,end)=>eligible.filter(o=>o.event_date>=start&&o.event_date<=end).sort((a,b)=>a.event_date.localeCompare(b.event_date)||(a.event_time||'99:99').localeCompare(b.event_time||'99:99')||a.order_code.localeCompare(b.order_code)).map(o=>({order_code:o.order_code,event_date:o.event_date,event_time:o.event_time,theme_exact:o.theme_exact,theme_category:o.theme_category,celebrated_age:o.celebrated_age,event_type:o.event_type,delivery_status:o.delivery_status,publication_eligible:false}));
 return {schema:'libri-marketing-v1',orders:marketingOrders,coverage:{evidence_source:evidence.status,theme_exact:marketingOrders.filter(o=>o.theme_exact!==null).length,theme_category:marketingOrders.filter(o=>o.theme_category!==null).length,ages:marketingOrders.filter(o=>o.celebrated_age!==null).length,event_times:marketingOrders.filter(o=>o.event_time!==null).length,confirmed_private_folders:marketingOrders.filter(o=>o.materials.private_folder_id).length,publication_history:marketingOrders.filter(o=>o.publication_history.items.length).length,verified_publication_permissions:0},
  event_calendar:{upcoming:{from:today,to:upcomingEnd,events:calendar(today,upcomingEnd)},recent:{from:recentStart,to:shift(today,-1),events:calendar(recentStart,shift(today,-1))},notice:'Datas cadastradas, não comprovação de realização; cancelados excluídos.'},
  capacity,commercial_indicators:{basis:'official_commercial_report',current_month:productIndicators(finance.current_month),last_30_days:productIndicators(finance.last_30_days)},notice:'Uso interno exclusivo. Aprovação, entrega e publicação anterior não comprovam consentimento. Nenhum conteúdo pode ser publicado automaticamente.'};
}
