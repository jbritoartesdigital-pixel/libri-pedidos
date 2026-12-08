import test from 'node:test';
import assert from 'node:assert/strict';
import {renderMomentsUpgrades} from '../public/js/client-v2-area-v3.js';
const area={locked:false,momentsUpgrades:[{photoLimit:400,availabilityDays:60,differenceCents:4000,requestUrl:'https://wa.me/5561999999999?text=Pedido%20LIBRI-TEST'}]};
test('private album expansion is a request, not an unverified checkout',()=>{
 const html=renderMomentsUpgrades(area);
 assert.match(html,/400 fotos/);assert.match(html,/60 dias/);assert.match(html,/40,00/);
 assert.match(html,/Solicitar ampliação/);assert.match(html,/antes da cobrança/);
 assert.equal(renderMomentsUpgrades({...area,locked:true}),'');
 assert.equal(renderMomentsUpgrades({...area,cancellation:{}}),'');
 assert.equal(renderMomentsUpgrades({momentsUpgrades:[{...area.momentsUpgrades[0],requestUrl:'https://example.org'}]}),'');
});
