import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSharedOrderFields} from '../public/js/admin-v3-share-parser.js';
test('shared WhatsApp data only imports explicit labels with valid data',()=>{
 assert.deepEqual(parseSharedOrderFields('Nome da cliente: Ana\nWhatsApp: +55 (61) 99999-9999\nHomenageada: Clara\nData da festa: 09/01/2027\nPix: 50%'),{customer:{name:'Ana',whatsapp:'+5561999999999'},event:{honoreeName:'Clara',date:'09/01/2027'}});
 assert.deepEqual(parseSharedOrderFields('Cliente: Ana\nCliente: Bia\nTelefone: 61999999999\nData do evento: 30/02/2027'),{customer:{},event:{}});
});