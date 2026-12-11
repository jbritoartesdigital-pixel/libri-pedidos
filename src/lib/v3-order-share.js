import {contextV3Briefing} from './v3-modular-briefing.js';
import {customerReferral} from './v3-referrals.js';
const origin='https://pedidos.libriconvites.com.br';
const esc=v=>String(v).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
export async function orderShareInfo(db,token){
 const neutral={delivered:false,coupon:null};
 if(!/^ord_[a-f0-9]{36}$/.test(token))return neutral;
 try{
  const ctx=await contextV3Briefing(db,token);
  if(!ctx||ctx.locked||ctx.cancellation||ctx.order.archived_at||!ctx.finance?.fullyPaid||!ctx.services.length||!ctx.services.every(s=>s.production_status==='delivered'&&s.delivered_at))return neutral;
  const coupon=await customerReferral(db,token);
  return {delivered:true,coupon:validCoupon(coupon)?coupon:null};
 }catch{return neutral;}
}
function validCoupon(c){return !!c&&/^(?:IND-[A-Z0-9]{1,24}|[A-Z]{1,8}[0-9]{3})$/.test(c.code||'')&&Number.isSafeInteger(c.discountValue)&&c.discountValue>0&&['percent','fixed'].includes(c.discountType)&&(!c.validUntil||Number.isFinite(Date.parse(c.validUntil))&&Date.parse(c.validUntil)>Date.now());}
const benefit=c=>c.discountType==='percent'?c.discountValue+'%':new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(c.discountValue/100).replace(/\s/g,' ');
const expiry=c=>c.validUntil?new Intl.DateTimeFormat('pt-BR',{timeZone:'America/Sao_Paulo'}).format(new Date(c.validUntil)):'';
export function orderShareMeta(info,token){
 const c=validCoupon(info.coupon)&&info.delivered?info.coupon:null;
 const title=c?'Cupom '+c.code+' | '+benefit(c)+' de desconto':info.delivered?'Sua criação está pronta!':'Libri Convites | Seu pedido';
 const description=c?'Um presente para suas amigas.'+(expiry(c)?' Válido até '+expiry(c)+'.':''):'Acesse a área do seu pedido com segurança.';
 const image=origin+'/meu-pedido/'+token+'/preview.png';
 return [['og:type','website'],['og:title',title],['og:description',description],['og:image',image],['og:image:width','1200'],['og:image:height','630'],['og:image:type','image/png']].map(([k,v])=>'<meta property="'+k+'" content="'+esc(v)+'">').join('\n');
}
// A compact, self-contained vector-letter rasterizer. No external image service,
// customer photos, third-party requests, or dependency on unavailable fonts.
const glyphs={
 A:'06 30 66|15 55',B:'06 00 40 51 52 42 02|42 53 55 46 06',C:'60 20 01 05 26 66',D:'06 00 30 51 55 36 06',E:'60 00 06 66|02 42',F:'60 00 06|03 43',G:'60 20 01 05 26 66 63 33',H:'00 06|60 66|03 63',I:'10 50|30 36|16 56',J:'60 65 46 16 05',K:'00 06|60 03 66',L:'00 06 66',M:'06 00 33 60 66',N:'06 00 66 60',O:'20 40 61 65 46 26 05 01 20',P:'06 00 40 61 62 43 03',Q:'20 40 61 65 46 26 05 01 20|44 67',R:'06 00 40 61 62 43 03|33 66',S:'60 20 01 02 23 43 64 65 46 06',T:'00 60|30 36',U:'00 05 26 46 65 60',V:'00 36 60',W:'00 16 33 56 60',X:'00 66|60 06',Y:'00 33 60|33 36',Z:'00 60 06 66',
 '0':'20 40 61 65 46 26 05 01 20','1':'11 30 36|16 56','2':'01 20 40 61 62 06 66','3':'00 50 61 52 23|52 64 65 46 06','4':'40 04 64|40 46','5':'60 00 03 43 64 65 46 06','6':'60 20 01 05 26 46 65 64 43 03','7':'00 60 26','8':'20 40 61 52 23 02 01 20|23 43 64 65 46 26 05 04 23','9':'63 23 02 01 20 40 61 65 46 06',
 '%':'06 60|00 10 11 01 00|55 65 66 56 55','/':'06 60','-':'03 63','.':'36 36',',':'35 26','$':'50 10 01 02 23 43 54 55 36 06|30 36',' ':''
};
const W=1200,H=630;
export async function renderOrderSharePng(info){
 const c=info.delivered&&validCoupon(info.coupon)?info.coupon:null;
 const pixels=new Uint8Array(W*H*3);
 const bg=[248,235,239],ink=[119,62,83],soft=[176,118,139],white=[255,250,251];
 function rect(x,y,w,h,color){for(let j=Math.max(0,y|0);j<Math.min(H,y+h);j++)for(let i=Math.max(0,x|0);i<Math.min(W,x+w);i++){const p=(j*W+i)*3;pixels[p]=color[0];pixels[p+1]=color[1];pixels[p+2]=color[2];}}
 function dot(x,y,r,color){for(let j=Math.max(0,Math.floor(y-r));j<=Math.min(H-1,Math.ceil(y+r));j++)for(let i=Math.max(0,Math.floor(x-r));i<=Math.min(W-1,Math.ceil(x+r));i++)if((i-x)**2+(j-y)**2<=r*r){const p=(j*W+i)*3;pixels[p]=color[0];pixels[p+1]=color[1];pixels[p+2]=color[2];}}
 function line(x,y,a,b,r,color){const n=Math.max(1,Math.ceil(Math.hypot(a-x,b-y)/Math.max(1,r)));for(let i=0;i<=n;i++)dot(x+(a-x)*i/n,y+(b-y)*i/n,r,color);}
 function text(value,y,size,color,max=1060){let str=String(value).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');const s=Math.min(size,max/Math.max(1,str.length*8));const x=(W-(str.length*8-2)*s)/2;
  for(let i=0;i<str.length;i++){const g=glyphs[str[i]]||'';for(const path of g.split('|')){const p=path.split(' ').filter(Boolean).map(v=>[x+i*8*s+Number(v[0])*s,y+Number(v[1])*s]);for(let j=1;j<p.length;j++)line(...p[j-1],...p[j],Math.max(1,s*.48),color);}}
 }
 rect(0,0,W,H,bg);rect(35,35,1130,560,white);
 rect(48,48,1104,2,soft);rect(48,580,1104,2,soft);
 text('LIBRI CONVITES',82,5,soft);
 if(c){
  text('UM PRESENTE PARA SUAS AMIGAS',150,4,ink);
  text(benefit(c)+' DE DESCONTO',218,10,ink);
  for(let x=150;x<1050;x+=24){rect(x,320,14,3,soft);rect(x,470,14,3,soft);}for(let y=320;y<470;y+=24){rect(150,y,3,14,soft);rect(1047,y,3,14,soft);}
  text(c.code,351,15,ink,830);
  if(expiry(c))text('VALIDO ATE '+expiry(c),518,5,soft);
 }else{
  text(info.delivered?'SUA CRIACAO':'SEU PEDIDO',235,12,ink);
  text(info.delivered?'ESTA PRONTA':'LIBRI CONVITES',340,11,ink);
  text('ACESSE A AREA DO SEU PEDIDO',518,4,soft);
 }
 const raw=new Uint8Array((W*3+1)*H);for(let y=0;y<H;y++)raw.set(pixels.subarray(y*W*3,(y+1)*W*3),y*(W*3+1)+1);
 const compressed=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
 const u32=n=>new Uint8Array([(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255]);
 const concat=parts=>{const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let i=0;for(const p of parts){out.set(p,i);i+=p.length;}return out;};
 const chunk=(name,data)=>{const bytes=concat([new TextEncoder().encode(name),data]);let crc=0xffffffff;for(const b of bytes){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return concat([u32(data.length),bytes,u32((crc^0xffffffff)>>>0)]);};
 return concat([new Uint8Array([137,80,78,71,13,10,26,10]),chunk('IHDR',concat([u32(W),u32(H),new Uint8Array([8,2,0,0,0])])),chunk('IDAT',compressed),chunk('IEND',new Uint8Array())]);
}
