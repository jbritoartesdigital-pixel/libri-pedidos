import test from 'node:test';
import assert from 'node:assert/strict';
import {publicProductAllowed,publicSelectionIssue} from '../public/js/libri-public-assortment.js';
import {storeEventAllowed} from '../public/js/client-v3-commercial-entry.js';
import {buildV3ModuleSchema} from '../public/js/briefing-schema-v3.v119.js';
test('Infantil sem idade e adulto explícito',()=>{for(const code of ['interactive_essential','interactive_animated']){assert.equal(publicProductAllowed(code,'birthday'),false);assert.equal(publicProductAllowed(code,'birthday','Aniversário adulto'),true);assert.equal(publicProductAllowed(code,'wedding'),true);assert.equal(storeEventAllowed(code,'birthday'),false)}assert.equal(publicProductAllowed('cinematic_interactive','birthday'),true);assert.equal(publicProductAllowed('interactive_gif','birthday'),false);});
test('Não duplicar produto e adicional',()=>assert.ok(publicSelectionIssue([{productCode:'interactive_gif',addonCodes:['reminder_animated']}],'birthday')));
test('Novo briefing específico sem mecânicas, GIF anterior intacto',()=>{const order={event_type:'birthday'};const make=version=>buildV3ModuleSchema(order,[{family:'convite',product_code:'interactive_gif',snapshot:{product:{code:'interactive_gif'},variant:{config:{libriProductVersion:version}},addons:[]}}],'convite',{}).sections.flatMap(s=>s.fields).map(f=>f.key);assert.ok(make('animated_reminder_v1').includes('reminder_prior_invite'));assert.ok(!make('animated_reminder_v1').includes('animation_detail'));assert.ok(make(undefined).includes('animation_detail'));});
