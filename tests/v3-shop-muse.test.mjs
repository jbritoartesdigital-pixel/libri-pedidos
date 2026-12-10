import test from 'node:test';
import assert from 'node:assert/strict';
import {museClipRegistry,loadMuseClips} from '../public/js/client-v3-shop-muse.js';
test('Muse gallery only returns approved ids with public local paths and no private originals',async()=>{
 assert.equal(museClipRegistry.length,21);
 assert.equal(new Set(museClipRegistry.map(x=>x.id)).size,21);
 const id=museClipRegistry[0].id;
 const clips=await loadMuseClips(async path=>{assert.equal(path,'/images/store-gallery/manifest.json');return {ok:true,json:async()=>({ids:[id,'unapproved'],dimensions:{[id]:{width:1920,height:1080}}})};});
 assert.equal(clips.length,1);assert.equal(clips[0].url,'/images/store-gallery/'+id+'.mp4');assert.equal(clips[0].preview,'');assert.equal(clips[0].video,clips[0].url);assert.equal(clips[0].type,'clip');assert.equal(clips[0].ratio,16/9);
 assert.deepEqual(await loadMuseClips(async()=>({ok:false})),[]);
 assert.deepEqual(await loadMuseClips(async()=>{throw Error('offline');}),[]);
});

import {approvedCover,shopHome,shopPortfolio} from '../public/js/client-v3-shop.js';
test('home artwork remains original; Muse gallery renders videos without posters',()=>{
 for(const family of ['invitation','identity','retrospective'])assert.equal(approvedCover('birthday','collection_'+family,family,false),'');
 const home=shopHome(()=> 'R$ 89');
 for(const name of ['convites','identidade','retrospectiva'])assert.ok(home.includes('/images/libri-colecao-'+name+'.webp'));
 const video='/images/store-gallery/'+museClipRegistry[0].id+'.mp4';
 const markup=shopPortfolio([{...museClipRegistry[0],type:'clip',video,url:video,preview:''}]);
 assert.ok(markup.includes('<video data-muse-src="'+video+'" muted loop playsinline preload="none"'));
 assert.ok(!markup.includes('poster='));
 assert.ok(markup.includes('shop-muse-sound')&&markup.includes('<svg')&&markup.includes('shop-gallery-next'));
 assert.ok(!markup.includes('target="_blank"')&&!markup.includes('Som desligado')&&!markup.includes('shop-portfolio-link'));
});

test('Wedding examples distinguish an approved real work from a model',async()=>{const ids=museClipRegistry.filter(x=>x.event==='wedding').map(x=>x.id);const entries=await loadMuseClips(async()=>({ok:true,json:async()=>({ids})}));assert.equal(entries.find(x=>x.id.includes('-real-livro')).real,true);assert.equal(entries.find(x=>x.id.includes('-casamento-demo')).real,false);assert.equal(entries.find(x=>x.id.includes('-modelo-envelope')).real,false);});

import {museGalleryClips} from '../public/js/client-v3-shop-muse.js';
test('storefront curation retains source registry but excludes unsuitable excerpts',()=>{const visible=museGalleryClips(museClipRegistry);assert.equal(visible.length,16);for(const id of ['06-manuella-boiadeira-abertura','09-clara-e-henrique-casamento-demo','16-casa-nova-barbara-e-luiz-abertura','19-cha-casa-nova-infinito','20-infinito-minnie-modelo'])assert.ok(!visible.some(x=>x.id===id));assert.equal(museClipRegistry.length,21);});
