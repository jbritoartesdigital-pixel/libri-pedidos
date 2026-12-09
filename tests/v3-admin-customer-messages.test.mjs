import test from 'node:test';
import assert from 'node:assert/strict';
import {customerMessageSuggestions} from '../public/js/admin-v3-customer-messages.js';
const b={customer:{name:'Ana Silva',whatsapp:'5511999999999'},services:[],orderStatus:'awaiting_payment',paymentAttempts:[],locked:true};
test('mensagem de recuperação não solicita novo pagamento',()=>{const [m]=customerMessageSuggestions(b);assert.equal(m.kind,'recovery');assert.match(m.url,/^https:\/\/wa.me\//);assert.doesNotMatch(m.message,/pague|pix/i);});
test('pagamento em análise não gera recuperação',()=>assert.equal(customerMessageSuggestions({...b,paymentAttempts:[{status:'pending'}]})[0].kind,'payment'));
test('pós venda apenas após entrega real, sem autorização de divulgação',()=>{const [m]=customerMessageSuggestions({...b,locked:false,services:[{productionStatus:'delivered',delivery:{delivered:true}}]});assert.equal(m.kind,'feedback');assert.doesNotMatch(m.message,/autoriza|publica|divulga/i);assert.equal(customerMessageSuggestions({...b,cancellation:{status:'review'}}).length,0);});
