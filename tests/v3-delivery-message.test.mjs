import test from 'node:test';import assert from 'node:assert/strict';import {buildDeliveryMessage} from '../public/js/admin-v3-delivery-message.js';
test('delivery message includes actual links and instructions without premature delivery',()=>{
 const token='ord_'+'a'.repeat(36),area='https://pedidos.libriconvites.com.br/meu-pedido/'+token;
 const brief={customer:{name:'Ana Maria'},event:{honoreeName:'Clara'},services:[{family:'convite',productName:'Convite digital',delivery:{delivered:true,interactiveUrl:'https://example.com/convite'},whatsappActions:[{kind:'delivery',url:'https://wa.me/5561999999999?text='+encodeURIComponent(area)}]},{family:'retrospectiva',productName:'Retrospectiva',delivery:{delivered:false,externalUrl:'https://example.com/privado'}}]};
 const m=buildDeliveryMessage(brief);assert.match(m,/Oi, Ana/);assert.match(m,/parte do seu pedido/);assert.ok(m.includes(area));assert.ok(m.includes('https://example.com/convite'));assert.doesNotMatch(m,/privado|Retrospectiva|pedido está prontinho/);
});
test('mensagem final de convite inclui instruções, feedback e somente cupom elegível',()=>{
 const area='https://pedidos.libriconvites.com.br/meu-pedido/ord_'+'b'.repeat(36);
 const brief={customer:{name:'Cliente Teste'},event:{honoreeName:'Festa teste'},services:[{family:'convite',productName:'Convite digital',delivery:{delivered:true,downloadAvailable:true,downloadUntil:'2027-03-10T00:00:00.000Z',files:[{available:true}]},whatsappActions:[{kind:'delivery',url:'https://wa.me/5561999999999?text='+encodeURIComponent(area)}]}],deliveryReferral:{code:'IND-TESTE123',discountType:'percent',discountValue:5}};
 const message=buildDeliveryMessage(brief);
 assert.match(message,/Seu convite está prontinho!/);assert.match(message,/opção HD/);assert.match(message,/Encaminhado/);assert.match(message,/10\/03\/2027/);assert.match(message,/IND-TESTE123/);assert.match(message,/5% de desconto/);assert.match(message,/instagram\.com\/p\/DdLyjkMOS17/);assert.match(message,/Muito obrigada/);assert.ok(message.includes(area));
 assert.doesNotMatch(buildDeliveryMessage({...brief,deliveryReferral:null}),/IND-TESTE123|Indique a Libri/);
 assert.equal(buildDeliveryMessage({...brief,cancellation:{}}),'');
 const partial=buildDeliveryMessage({...brief,services:[...brief.services,{family:'retrospectiva',delivery:{delivered:false}}]});assert.doesNotMatch(partial,/instagram\.com|IND-TESTE123/);
});
test('convite interativo usa compartilhamento por link; retrospectiva não recebe instruções de convite',()=>{
 const service={family:'convite',delivery:{delivered:true,interactiveUrl:'https://example.com/convite'}};
 assert.match(buildDeliveryMessage({services:[service]}),/copie o link/);
 assert.doesNotMatch(buildDeliveryMessage({services:[service]}),/opção HD/);
 const retro=buildDeliveryMessage({services:[{family:'retrospectiva',delivery:{delivered:true,externalChannel:'whatsapp'}}]});assert.match(retro,/Sua retrospectiva está prontinha/);assert.doesNotMatch(retro,/opção HD/);
});
