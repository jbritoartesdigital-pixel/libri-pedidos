import test from 'node:test';
import assert from 'node:assert/strict';
import {database} from './helpers.mjs';
import worker from '../src/index.js';
import {loadV2Catalog} from '../src/lib/v2-catalog.js';
import {restrictPublicMomentsCatalog,containsPrivateMomentsAddon} from '../src/lib/public-moments-catalog.js';
test('public storefront sells only Festa while internal catalogue retains existing plans',async()=>{
 const DB=database(), internal=await loadV2Catalog(DB);
 const restricted=restrictPublicMomentsCatalog(internal);
 assert.deepEqual(restricted.addons.filter(a=>a.code.startsWith('moments_')).map(a=>a.code),['moments_festa']);
 assert.ok(internal.addons.some(a=>a.code==='moments_premium'));
 assert.ok(internal.addons.some(a=>a.code==='moments_exclusive'));
 assert.equal(restricted.addons.find(a=>a.code==='moments_festa').priceCents,internal.addons.find(a=>a.code==='moments_festa').priceCents);
 assert.equal(containsPrivateMomentsAddon({addonCodes:['moments_festa']}),false);
 for(const code of ['moments_premium','moments_exclusive','moments_extra_100'])assert.equal(containsPrivateMomentsAddon({addonCodes:[code]}),true);
 const response=await worker.fetch(new Request('https://test/api/v2/catalog'),{DB},{waitUntil(){}});
 assert.equal(response.status,200);
 assert.deepEqual((await response.json()).catalog.addons.filter(a=>a.code.startsWith('moments_')).map(a=>a.code),['moments_festa']);
});
