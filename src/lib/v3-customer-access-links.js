// Customer portal links are separate from delivery status and financial records.
const defs=[
 {key:'rsvpPublic',label:'RSVP · confirmação dos convidados',group:'rsvp',description:'Compartilhe com os convidados'},
 {key:'rsvpManager',label:'Painel de confirmações',group:'rsvp',description:'Acompanhe as respostas dos seus convidados'},
 {key:'momentsPublic',label:'Libri Moments · álbum da festa',group:'moments',description:'Compartilhe os registros da celebração'},
 {key:'momentsManager',label:'Libri Moments · gerenciamento',group:'moments',description:'Gerencie seu álbum'},
 {key:'giftList',label:'Lista de presentes personalizada',group:'gifts',description:'Abra e compartilhe sua lista de presentes'},
 {key:'filter',label:'Filtro personalizado',group:'filter',description:'Abra a câmera personalizada'}
];
const fail=(message,status=422)=>{const e=new Error(message);e.status=status;throw e;};
export function v3AccessDefinitions(services){
 const codes=new Set(services.filter(s=>s.family==='convite'&&s.production_status!=='cancelled').flatMap(s=>(s.snapshot?.addons||[]).map(a=>a.code)));
 const giftList=services.some(s=>s.family==='convite'&&s.production_status!=='cancelled'&&(s.snapshot?.v3Extras||[]).some(x=>x.code==='invite_gift_list'&&x.quantity>0));
 const moments=['moments_festa','moments_premium','moments_exclusive'].some(c=>codes.has(c));
 return defs.filter(d=>d.group==='rsvp'?codes.has('confirmation_libri'):d.group==='moments'?moments:d.group==='gifts'?giftList:moments||codes.has('custom_filter'));
}
export function normalizeV3AccessUrl(value,key){
 if(value===''||value==null)return '';
 if(typeof value!=='string'||value.length>2048)fail('Link inválido.');
 try{
  const u=new URL(value.trim());
  const domain=u.hostname==='libriconvites.com.br'||u.hostname.endsWith('.libriconvites.com.br');
  const instagram=key==='filter'&&['instagram.com','www.instagram.com'].includes(u.hostname);
  if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&(domain||instagram))return u.href;
 }catch{}
 fail('Use um link HTTPS da Libri'+(key==='filter'?' ou do Instagram':'')+'.');
}
export async function readV3AccessLinks(db,ctx,{admin=false}={}){
 if(!admin&&(ctx.locked||ctx.cancellation||ctx.order.archived_at||ctx.order.status==='cancelled'))return [];
 const definitions=v3AccessDefinitions(ctx.services);
 if(!definitions.length)return [];
 const row=await db.prepare('SELECT links_json FROM v3_customer_access_links WHERE order_id=?').bind(ctx.order.id).first();
 const stored=JSON.parse(row?.links_json||'{}');
 return definitions.filter(d=>d.key!=='rsvpPublic').flatMap(d=>{
  let url='';try{url=normalizeV3AccessUrl(stored[d.key],d.key);}catch{}
  return admin||url?[{...d,url}]:[];
 });
}
export async function saveV3AccessLinks(db,ctx,input){
 if(ctx.cancellation||ctx.order.archived_at||ctx.order.status==='cancelled')fail('Pedido indisponível para editar acessos.',409);
 if(!input||typeof input!=='object'||Array.isArray(input)||input.confirmed!==true||!input.links||typeof input.links!=='object'||Array.isArray(input.links))fail('Confira os links.');
 const definitions=v3AccessDefinitions(ctx.services);
 const keys=new Set(definitions.map(d=>d.key));
 if(Object.keys(input.links).some(k=>!keys.has(k)))fail('Acesso não contratado.');
 const current=await readV3AccessLinks(db,ctx,{admin:true});
 const links=Object.fromEntries(current.map(d=>[d.key,d.url]));
 // Legacy public RSVP data is preserved but not exposed or required in the portal.
 const previous=await db.prepare('SELECT links_json FROM v3_customer_access_links WHERE order_id=?').bind(ctx.order.id).first();
 const prior=JSON.parse(previous?.links_json||'{}');
 if(keys.has('rsvpPublic')&&prior.rsvpPublic)links.rsvpPublic=prior.rsvpPublic;
 for(const [key,value] of Object.entries(input.links))links[key]=normalizeV3AccessUrl(value,key);
 const at=new Date().toISOString();
 await db.batch([
  db.prepare("INSERT INTO v3_customer_access_links(order_id,links_json,updated_at) VALUES(?,?,?) ON CONFLICT(order_id) DO UPDATE SET links_json=excluded.links_json,updated_at=excluded.updated_at").bind(ctx.order.id,JSON.stringify(links),at),
  db.prepare("INSERT INTO v2_order_history(order_id,action_code,description,metadata_json,created_at) VALUES(?,'customer_access_links','Acessos da cliente atualizados pela administração.',?,?)").bind(ctx.order.id,JSON.stringify({keys:Object.keys(input.links)}),at)
 ]);
 return readV3AccessLinks(db,ctx,{admin:true});
}
