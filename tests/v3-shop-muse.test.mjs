import test from 'node:test';
import assert from 'node:assert/strict';
import {museClipRegistry,loadMuseClips} from '../public/js/client-v3-shop-muse.js';
test('Muse gallery only returns approved ids with public local paths and no private originals',async()=>{
 assert.equal(museClipRegistry.length,21);
 assert.equal(new Set(museClipRegistry.map(x=>x.id)).size,21);
 const id=museClipRegistry[0].id;
 const clips=await loadMuseClips(async path=>{assert.equal(path,'/images/store-gallery/manifest.json');return {ok:true,json:async()=>({ids:[id,'unapproved']})};});
 assert.equal(clips.length,1);assert.equal(clips[0].url,'/images/store-gallery/'+id+'.mp4');assert.equal(clips[0].preview,'/images/store-gallery/'+id+'.webp');assert.equal(clips[0].type,'clip');
 assert.deepEqual(await loadMuseClips(async()=>({ok:false})),[]);
 assert.deepEqual(await loadMuseClips(async()=>{throw Error('offline');}),[]);
});
