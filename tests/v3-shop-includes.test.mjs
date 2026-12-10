import test from 'node:test';import assert from 'node:assert/strict';
import {INVITATION_INCLUDES,groupShopIncludes} from '../public/js/client-v3-shop-includes.js';
test('each invitation has its own differentiated approved deliverables',()=>{
 const entries=Object.entries(INVITATION_INCLUDES);assert.equal(entries.length,8);assert.equal(new Set(entries.map(([,v])=>v.join('|'))).size,8);
 assert.ok(INVITATION_INCLUDES.cinematic_video.some(x=>x.includes('Vídeo digital pronto')));
 assert.ok(INVITATION_INCLUDES.cinematic_interactive.some(x=>x.includes('botões interativos')));
 assert.ok(INVITATION_INCLUDES.book.some(x=>x.includes('seis páginas internas')));
 assert.ok(INVITATION_INCLUDES.infinite.some(x=>x.includes('seis seções')));
 assert.ok(INVITATION_INCLUDES.premium.some(x=>x.includes('Monograma')));
});
test('grouping retains every server-defined item verbatim including unknown items',()=>{
 for(const [family,items] of [['identity',['1 brasão principal','3 poses','1 estampa','1 apresentação em PDF','1 rodada de ajustes','Outro item']],['retrospective',['Abertura','Full HD','1 rodada de ajustes','Outro item']]]){
 const result=groupShopIncludes(family,items);assert.deepEqual(result.flatMap(g=>g.items).sort(),[...items].sort());
 assert.equal(result.flatMap(g=>g.items).length,items.length);
 }
});
