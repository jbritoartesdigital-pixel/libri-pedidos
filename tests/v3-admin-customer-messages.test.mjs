import test from 'node:test';
import assert from 'node:assert/strict';
import {customerMessageSuggestions} from '../public/js/admin-v3-customer-messages.js';
const b={customer:{name:'Ana Silva',whatsapp:'5511999999999'},services:[],orderStatus:'awaiting_payment',paymentAttempts:[],locked:true};
test('mensagem de recuperação não solicita novo pagamento',()=>{const [m]=customerMessageSuggestions(b);assert.equal(m.kind,'recovery');assert.match(m.url,/^https:\/\/wa.me\//);assert.doesNotMatch(m.message,/pague|pix/i);});
test('pagamento em análise não gera recuperação',()=>assert.equal(customerMessageSuggestions({...b,paymentAttempts:[{status:'pending'}]})[0].kind,'payment'));
test('pós venda apenas após entrega real, sem autorização de divulgação',()=>{const [m]=customerMessageSuggestions({...b,locked:false,services:[{productionStatus:'delivered',delivery:{delivered:true}}]});assert.equal(m.kind,'feedback');assert.doesNotMatch(m.message,/autoriza|publica|divulga/i);assert.equal(customerMessageSuggestions({...b,cancellation:{status:'review'}}).length,0);});

test('briefing uses the exact authorized order link and does not request completed or locked briefings',()=>{
 const portal='https://pedidos.libriconvites.com.br/meu-pedido/ord_'+'a'.repeat(36);
 const message='Oi, Ana! 💕\n'+portal;
 const action={kind:'briefing',label:'Solicitar preenchimento do briefing',url:'https://wa.me/5511999999999?text='+encodeURIComponent(message)};
 const pending={...b,locked:false,services:[{briefingStatus:'available',productionStatus:'pending'}],briefingWhatsappAction:action};
 const result=customerMessageSuggestions(pending).find(m=>m.kind==='briefing');
 assert.equal(result.label,action.label);assert.equal(result.message,message);assert.equal(new URL(result.url).searchParams.get('text'),message);
 assert.ok(!customerMessageSuggestions({...pending,locked:true}).some(m=>m.kind==='briefing'));
 assert.ok(!customerMessageSuggestions({...pending,services:[{briefingStatus:'completed',productionStatus:'pending'}]}).some(m=>m.kind==='briefing'));
 assert.ok(!customerMessageSuggestions({...pending,briefingWhatsappAction:{...action,url:action.url.replace('5511999999999','5511888888888')}}).some(m=>m.kind==='briefing'));
 assert.ok(!customerMessageSuggestions({...pending,briefingWhatsappAction:undefined}).some(m=>m.kind==='briefing'));
});
