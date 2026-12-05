import test from 'node:test';
import assert from 'node:assert/strict';
import {commercialEntryCode,commercialEventAllowed} from '../public/js/client-v3-commercial-entry.js';
import {readFileSync} from 'node:fs';
test('commercial links only select live invitation products, never prices or hidden items',()=>{
 const rows=[{code:'cinematic_video',variants:[{code:'cinematic_video_1'}]},{code:'book',variants:[]},{code:'atelie_essencia',variants:[{}]}];
 assert.equal(commercialEntryCode('cinematic_video',rows),'cinematic_video');
 for(const c of ['book','atelie_essencia','cinematic_video_1','<script>',null])assert.equal(commercialEntryCode(c,rows),'');
});
test('commercial links respect existing event restrictions',()=>{
 assert.equal(commercialEventAllowed('book','birthday'),false);
 assert.equal(commercialEventAllowed('book','wedding'),true);
 assert.equal(commercialEventAllowed('infinite','15_years'),true);
 assert.equal(commercialEventAllowed('infinite','celebration'),false);
 assert.equal(commercialEventAllowed('cinematic_video','birthday'),true);
 assert.equal(commercialEventAllowed('cinematic_video','invalid'),false);
});
test('commercial projection is read-only and allows only the institutional origins',()=>{
 const s=readFileSync(new URL('../src/routes/public-v2.js',import.meta.url),'utf8');
 const code=s.slice(s.indexOf("path === '/api/v2/commercial-catalog'"),s.indexOf('CATÁLOGO V2',s.indexOf("path === '/api/v2/commercial-catalog'")));
 assert.match(code,/loadV2Catalog\(env.DB\)/);
 assert.match(code,/priceCents:v.priceCents/);
 assert.match(code,/https:\/\/libriconvites\.com\.br/);
 assert.doesNotMatch(code,/pointsUnits|INSERT|UPDATE|DELETE|Access-Control-Allow-Credentials/);
});
