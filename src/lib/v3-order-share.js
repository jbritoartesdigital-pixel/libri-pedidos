import {typeface,wordmark} from './v3-order-share-art.js';
import {contextV3Briefing} from './v3-modular-briefing.js';
import {customerReferral} from './v3-referrals.js';
const origin='https://pedidos.libriconvites.com.br';
const esc=v=>String(v).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
export async function orderShareInfo(db,token,deliveryPreview=false){
 const neutral={delivered:false,coupon:null};
 if(!deliveryPreview||!/^ord_[a-f0-9]{36}$/.test(token))return neutral;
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
 const title=info.delivered?'Sua criação está pronta! 💕':'Sua área exclusiva | Libri Convites';
 const description=info.delivered?'Acesse sua área exclusiva para conferir sua entrega, baixar seus arquivos e aproveitar seus benefícios.':'Acompanhe seu pedido e preencha os dados da sua criação com segurança.';
 const image=origin+'/meu-pedido/'+token+'/preview.png'+(info.delivered?'?entrega=2':'?area=2');
 return [['og:type','website'],['og:title',title],['og:description',description],['og:image',image],['og:image:width','1200'],['og:image:height','630'],['og:image:type','image/png']].map(([k,v])=>'<meta property="'+k+'" content="'+esc(v)+'">').join('\n');
}
// Anti-aliased outlines of the existing brand font.
const W=1200,H=630;
function makeCanvas(){
 const pixels=new Uint8Array(W*H*3);
 function blend(x,y,color,a=1){if(x<0||x>=W||y<0||y>=H||a<=0)return;const p=(y*W+x)*3;for(let k=0;k<3;k++)pixels[p+k]=Math.round(pixels[p+k]*(1-a)+color[k]*a);}
 function rect(x,y,w,h,color){for(let j=Math.max(0,Math.floor(y));j<Math.min(H,y+h);j++)for(let i=Math.max(0,Math.floor(x));i<Math.min(W,x+w);i++)blend(i,j,color);}
 function rounded(x,y,w,h,r,color){for(let j=Math.max(0,y);j<Math.min(H,y+h);j++)for(let i=Math.max(0,x);i<Math.min(W,x+w);i++){const dx=Math.max(x+r-i-.5,0,i+.5-(x+w-r)),dy=Math.max(y+r-j-.5,0,j+.5-(y+h-r));blend(i,j,color,Math.max(0,Math.min(1,r+.5-Math.hypot(dx,dy))));}}
 function outline(contours,offsetX,baseline,scale,color){
  const edges=[];let lo=H,hi=0;
  for(const c of contours){for(let i=0;i<c.length;i+=2){const n=(i+2)%c.length,x1=offsetX+c[i]*scale,y1=baseline-c[i+1]*scale,x2=offsetX+c[n]*scale,y2=baseline-c[n+1]*scale;if(y1===y2)continue;edges.push([x1,y1,x2,y2]);lo=Math.min(lo,y1,y2);hi=Math.max(hi,y1,y2);}}
  for(let y=Math.max(0,Math.floor(lo));y<Math.min(H,Math.ceil(hi));y++){
   const spans=new Map();
   for(const sy of [.125,.375,.625,.875]){const row=y+sy,cross=[];for(const [a,b,c,d] of edges){if(row>=Math.min(b,d)&&row<Math.max(b,d))cross.push([a+(row-b)*(c-a)/(d-b),d>b?1:-1]);}cross.sort((a,b)=>a[0]-b[0]);let winding=0,start=0;
    for(const [x,sign] of cross){const prev=winding;winding+=sign;if(prev===0&&winding!==0)start=x;else if(prev!==0&&winding===0){for(let i=Math.floor(start);i<Math.ceil(x);i++){const coverage=Math.max(0,Math.min(x,i+1)-Math.max(start,i));spans.set(i,(spans.get(i)||0)+coverage/4);}}}
   }for(const [x,a] of spans)blend(x,y,color,Math.min(1,a));
  }
 }
 function text(value,baseline,size,color,max=1040,tracking=0){const glyphs=Array.from(String(value),c=>typeface[c]||typeface[' ']);const measure=glyphs.reduce((n,g)=>n+g[0],0)/1000;const s=Math.min(size,(max-tracking*Math.max(0,glyphs.length-1))/Math.max(measure,1));const width=measure*s+Math.max(0,glyphs.length-1)*tracking;let x=(W-width)/2;for(const [advance,contours] of glyphs){outline(contours,x,baseline,s/1000,color);x+=advance*s/1000+tracking;}}
 return {pixels,blend,rect,rounded,text};
}
async function drawWordmark(canvas){
 const data=Uint8Array.from(atob(wordmark),x=>x.charCodeAt(0)),dv=new DataView(data.buffer),w=dv.getUint32(16),h=dv.getUint32(20),depth=data[24];if(data[25]!==3||![4,8].includes(depth))throw new Error('wordmark format');
 let palette,alpha;const chunks=[];for(let p=8;p+12<=data.length;){const n=dv.getUint32(p),type=String.fromCharCode(...data.subarray(p+4,p+8)),part=data.subarray(p+8,p+8+n);if(type==='PLTE')palette=part;if(type==='tRNS')alpha=part;if(type==='IDAT')chunks.push(part);p+=12+n;}
 const raw=new Uint8Array(await new Response(new Blob(chunks).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());const stride=Math.ceil(w*depth/8),decoded=new Uint8Array(stride*h);
 const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
 for(let y=0;y<h;y++){const filter=raw[y*(stride+1)];for(let x=0;x<stride;x++){const p=y*stride+x,a=x?decoded[p-1]:0,b=y?decoded[p-stride]:0,c=x&&y?decoded[p-stride-1]:0;decoded[p]=(raw[y*(stride+1)+1+x]+(filter===1?a:filter===2?b:filter===3?Math.floor((a+b)/2):filter===4?paeth(a,b,c):0))&255;}}
 const tw=300,th=Math.round(h*tw/w),left=(W-tw)/2,top=53;
 for(let y=0;y<th;y++)for(let x=0;x<tw;x++){const sx=Math.min(w-1,Math.floor(x*w/tw)),sy=Math.min(h-1,Math.floor(y*h/th)),byte=decoded[sy*stride+Math.floor(sx*depth/8)],index=depth===8?byte:sx%2?byte&15:byte>>4;canvas.blend(left+x,top+y,[palette[index*3],palette[index*3+1],palette[index*3+2]],(alpha?.[index]??255)/255);}
}
export async function renderOrderSharePng(info){
 const c=info.delivered&&validCoupon(info.coupon)?info.coupon:null;
 const canvas=makeCanvas(),{pixels,rect,rounded,text}=canvas;
 const paper=[255,249,247],rose=[242,222,228],ink=[108,61,78],muted=[133,91,105],line=[209,172,183],pale=[252,239,241];
 rect(0,0,W,H,rose);rounded(27,27,1146,576,25,paper);
 rounded(40,40,1120,550,19,line);rounded(42,42,1116,546,17,paper);
 try{await drawWordmark(canvas);}catch{text('Libri Convites',112,39,ink);}
 if(c){
  text('Um carinho especial para você',172,37,muted);
  text(benefit(c)+' de desconto',263,88,ink,1000);
  text('COMPARTILHE COM SUAS AMIGAS',315,27,muted,1010,2.5);
  rounded(180,342,840,142,24,line);rounded(182,344,836,138,22,pale);
  text('CUPOM EXCLUSIVO',381,21,muted,760,2);
  text(c.code,457,75,ink,760,3);
  if(expiry(c))text('Válido até '+expiry(c),548,29,muted);
 }else{
  text(info.delivered?'Sua criação está pronta!':'Sua área exclusiva',276,74,ink,1030);
  text(info.delivered?'Obrigada por celebrar com a Libri.':'Acompanhe seu pedido',354,40,muted);
  rect(450,408,300,2,line);
  text(info.delivered?'Suas memórias, feitas com carinho.':'Tudo sobre a sua criação, em um só lugar.',485,31,muted);
 }
 const raw=new Uint8Array((W*3+1)*H);for(let y=0;y<H;y++)raw.set(pixels.subarray(y*W*3,(y+1)*W*3),y*(W*3+1)+1);
 const compressed=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer());
 const u32=n=>new Uint8Array([(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255]);
 const concat=parts=>{const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let i=0;for(const p of parts){out.set(p,i);i+=p.length;}return out;};
 const chunk=(name,data)=>{const bytes=concat([new TextEncoder().encode(name),data]);let crc=0xffffffff;for(const b of bytes){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return concat([u32(data.length),bytes,u32((crc^0xffffffff)>>>0)]);};
 return concat([new Uint8Array([137,80,78,71,13,10,26,10]),chunk('IHDR',concat([u32(W),u32(H),new Uint8Array([8,2,0,0,0])])),chunk('IDAT',compressed),chunk('IEND',new Uint8Array())]);
}
