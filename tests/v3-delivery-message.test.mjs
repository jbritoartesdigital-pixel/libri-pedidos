import test from 'node:test';import assert from 'node:assert/strict';import {buildDeliveryMessage} from '../public/js/admin-v3-delivery-message.js';
test('delivery message includes actual links and instructions without premature delivery',()=>{
 const token='ord_'+'a'.repeat(36),area='https://pedidos.libriconvites.com.br/meu-pedido/'+token;
 const brief={customer:{name:'Ana Maria'},event:{honoreeName:'Clara'},services:[{family:'convite',productName:'Convite digital',delivery:{delivered:true,interactiveUrl:'https://example.com/convite'},whatsappActions:[{kind:'delivery',url:'https://wa.me/5561999999999?text='+encodeURIComponent(area)}]},{family:'retrospectiva',productName:'Retrospectiva',delivery:{delivered:false,externalUrl:'https://example.com/privado'}}]};
 const m=buildDeliveryMessage(brief);assert.match(m,/Oi, Ana/);assert.match(m,/parte do seu pedido/);assert.ok(m.includes(area));assert.doesNotMatch(m,/\?entrega=2/);assert.ok(!m.includes('https://example.com/convite'));assert.doesNotMatch(m,/privado|Retrospectiva|pedido está prontinho/);
});
test('mensagem final de convite inclui instruções, feedback e somente cupom elegível',()=>{
 const area='https://pedidos.libriconvites.com.br/meu-pedido/ord_'+'b'.repeat(36);
 const brief={customer:{name:'Cliente Teste'},event:{honoreeName:'Festa teste'},services:[{family:'convite',productName:'Convite digital',delivery:{delivered:true,downloadAvailable:true,downloadUntil:'2027-03-10T00:00:00.000Z',files:[{available:true}]},whatsappActions:[{kind:'delivery',url:'https://wa.me/5561999999999?text='+encodeURIComponent(area)}]}],deliveryReferral:{code:'ANA527',discountType:'percent',discountValue:5}};
 const message=buildDeliveryMessage(brief);
 assert.match(message,/Seu convite está prontinho!/);assert.match(message,/WhatsApp em HD/);assert.match(message,/sem encaminhar/);assert.match(message,/10\/03\/2027/);assert.match(message,/ANA527/);assert.match(message,/5% de desconto/);assert.match(message,/instagram\.com\/p\/DdLyjkMOS17/);assert.match(message,/Obrigada por permitir/);assert.equal((message.match(/Obrigada/g)||[]).length,1);assert.ok(message.includes(area+'?entrega=2'));
 assert.doesNotMatch(buildDeliveryMessage({...brief,deliveryReferral:null}),/ANA527|Indique a Libri/);
 assert.equal(buildDeliveryMessage({...brief,cancellation:{}}),'');
 const partial=buildDeliveryMessage({...brief,services:[...brief.services,{family:'retrospectiva',delivery:{delivered:false}}]});assert.doesNotMatch(partial,/instagram\.com|ANA527/);
});
test('convite interativo usa compartilhamento por link; retrospectiva não recebe instruções de convite',()=>{
 const service={family:'convite',delivery:{delivered:true,interactiveUrl:'https://example.com/convite'}};
 assert.match(buildDeliveryMessage({services:[service]}),/área do seu pedido/i);
 assert.doesNotMatch(buildDeliveryMessage({services:[service]}),/WhatsApp em HD/);
 const retro=buildDeliveryMessage({services:[{family:'retrospectiva',delivery:{delivered:true,externalChannel:'whatsapp'}}]});assert.match(retro,/Sua retrospectiva está prontinha/);assert.doesNotMatch(retro,/WhatsApp em HD/);
});

test('entrega externa e interna apontam para o portal sem expor o Drive',()=>{
 const area='https://pedidos.libriconvites.com.br/meu-pedido/ord_'+'c'.repeat(36);
 const service={family:'convite',delivery:{delivered:true,downloadAvailable:true,downloadUntil:'2027-03-10',externalUrl:'https://example.com/video'},whatsappActions:[{kind:'delivery',url:'https://wa.me/5561999999999?text='+encodeURIComponent(area)}]};
 const brief={customer:{name:'Fábia'},event:{honoreeName:'Sofia'},services:[service],deliveryReferral:{code:'FABIA891',discountType:'percent',discountValue:5,validUntil:'2027-12-10T13:00:00Z'}};
 const m=buildDeliveryMessage(brief);assert.match(m,/Oi, Fábia! Seu convite está prontinho!/);assert.ok(!m.includes('https://example.com/video'));assert.ok(m.includes(area));assert.match(m,/FABIA891/);assert.match(m,/10\/12\/2027/);assert.ok(m.length<800);
 const internal=buildDeliveryMessage({...brief,services:[{...service,delivery:{delivered:true,downloadAvailable:true,files:[{available:true}]}}]});assert.ok(internal.includes(area));
});

test('cinematográfico interativo com vídeo e convite envia somente o portal',()=>{
 const area='https://pedidos.libriconvites.com.br/meu-pedido/ord_'+'d'.repeat(36);
 const message=buildDeliveryMessage({services:[{family:'convite',delivery:{delivered:true,videoRequired:true,downloadAvailable:true,downloadUntil:'2027-03-11',interactiveUrl:'https://libriconvites.com.br/exemplo',externalUrl:'https://drive.google.com/file/d/test/view',externalDownloadUrl:'https://drive.google.com/uc?export=download&id=test'},whatsappActions:[{kind:'delivery',url:'https://wa.me/5561999999999?text='+encodeURIComponent(area)}]}]});
 assert.ok(message.includes(area));assert.match(message,/Baixar meu vídeo/);assert.match(message,/Abrir meu convite interativo/);assert.doesNotMatch(message,/drive\.google\.com|libriconvites\.com\.br\/exemplo/);
});

test('mensagem do interativo com vídeo disponível não inclui links diretos nem rótulos antigos',()=>{
 const area='https://pedidos.libriconvites.com.br/meu-pedido/ord_'+'e'.repeat(36);
 const m=buildDeliveryMessage({customer:{name:'Cliente teste'},event:{honoreeName:'Aniversariante teste'},services:[{family:'convite',delivery:{delivered:true,videoRequired:true,downloadAvailable:true,downloadUntil:'2027-03-11',interactiveUrl:'https://libriconvites.com.br/exemplo/',externalUrl:'https://drive.google.com/file/d/test/view',externalDownloadUrl:'https://drive.usercontent.google.com/download?export=download&id=test'},whatsappActions:[{kind:'delivery',url:'https://wa.me/5561999999999?text='+encodeURIComponent(area)}]}],deliveryReferral:{code:'TESTE123',discountType:'percent',discountValue:5}});
 assert.ok(m.includes(area));assert.match(m,/Copiar link/);assert.match(m,/Compartilhe apenas o link do convite/);assert.match(m,/aguarde a prévia do convite carregar/);assert.match(m,/até um dia após a festa/);assert.match(m,/como recordação/);assert.doesNotMatch(m,/WhatsApp em HD|sem encaminhar/);assert.match(m,/11\/03\/2027/);assert.match(m,/TESTE123/);assert.doesNotMatch(m,/drive\.usercontent|drive\.google|libriconvites\.com\.br\/exemplo|\*Seu convite:\*|\*Baixar seu vídeo:\*/);
});

test('vídeo sem interatividade mantém instruções em HD; interativo sem URL não instrui compartilhar o vídeo',()=>{
 const area='https://pedidos.libriconvites.com.br/meu-pedido/ord_'+'f'.repeat(36);
 const service={family:'convite',delivery:{delivered:true,videoRequired:true,downloadAvailable:true,externalUrl:'https://drive.google.com/file/d/test/view'},whatsappActions:[{kind:'delivery',url:'https://wa.me/5561999999999?text='+encodeURIComponent(area)}]};
 const m=buildDeliveryMessage({services:[service]});assert.match(m,/WhatsApp em HD/);assert.doesNotMatch(m,/Copiar link|até um dia após a festa|recordação/);
 const interactive=buildDeliveryMessage({services:[{...service,delivery:{...service.delivery,interactiveRequired:true}}]});assert.match(interactive,/recordação/);assert.doesNotMatch(interactive,/WhatsApp em HD|Copiar link/);
});

test('mensagem orienta painel privado somente com acesso disponível, nunca envia URL de gerenciamento',()=>{
 const area='https://pedidos.libriconvites.com.br/meu-pedido/ord_'+'a'.repeat(36);
 const brief={services:[{family:'convite',delivery:{delivered:true,externalChannel:'whatsapp'},whatsappActions:[{kind:'delivery',url:'https://wa.me/5561999999999?text='+encodeURIComponent(area)}]}]};
 const manager='https://confirmacao.libriconvites.com.br/gerenciar/teste';
 const message=buildDeliveryMessage({...brief,customerAccessLinks:[{key:'rsvpManager',url:manager}]});
 assert.match(message,/Abrir painel de confirmações/);assert.ok(message.includes(area));assert.ok(!message.includes(manager));
 assert.doesNotMatch(buildDeliveryMessage({...brief,customerAccessLinks:[{key:'rsvpManager',url:''}]}),/Abrir painel de confirmações/);
});

test('copy delivery uses exact edited text and selects visible textarea if clipboard denied',async()=>{
 const {copyDeliveryMessage}=await import('../public/js/admin-v3-delivery-message.js');
 let copied,selected=false,range,focused=false;
 const field={value:' Mensagem editada 💛\n',focus(){focused=true;},select(){selected=true;},setSelectionRange(a,b){range=[a,b];}};
 assert.equal(await copyDeliveryMessage(field,{writeText:async v=>{copied=v;}},{}),'copied');
 assert.equal(copied,field.value);
 const denied={writeText:async()=>{throw Error('denied');}};
 assert.equal(await copyDeliveryMessage(field,denied,{execCommand:()=>true}),'copied');
 assert.ok(focused&&selected);assert.deepEqual(range,[0,field.value.length]);
 assert.equal(await copyDeliveryMessage(field,denied,{execCommand:()=>false}),'selected');
 assert.equal(await copyDeliveryMessage({value:'   '},denied,{}),'empty');
});
