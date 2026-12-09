// Diagnostic formerly run by verify-album-production.yml; read-only, does not create orders or charges.
import assert from 'node:assert/strict';
const base='https://pedidos.libriconvites.com.br';
const results=[];
for(const path of ['/api/v2/catalog','/api/v2/catalog?verify='+Date.now()]){
  const r=await fetch(base+path,{headers:{'cache-control':'no-cache'},signal:AbortSignal.timeout(20000)});
  assert.equal(r.status,200);
  const {catalog}=await r.json();
  const albums=catalog.addons.filter(a=>a.code.startsWith('moments_')).map(a=>({code:a.code,priceCents:a.priceCents}));
  console.log(JSON.stringify({path,albums,cache:r.headers.get('cf-cache-status'),age:r.headers.get('age'),ray:r.headers.get('cf-ray')}));
  results.push(albums.map(a=>a.code));
}
for(const result of results)assert.deepEqual(result,['moments_festa']);
