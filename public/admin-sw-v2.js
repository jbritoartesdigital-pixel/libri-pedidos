self.addEventListener(
  'push',
  (event) => {
    let payload = {};

    try {
      payload =
        event.data
          ? event.data.json()
          : {};
    } catch {
      payload = {
        title:
          'Libri Pedidos',

        body:
          'Você recebeu uma nova notificação.',
      };
    }

    const title =
      payload.title
      || 'Libri Pedidos';

    const options = {
      icon: '/libri-pwa-192.png',
      // Let Android choose the monochrome status icon, as in Libri Agenda.
      body:
        payload.body
        || '',

      tag:
        payload.tag
        || undefined,

      data: {
        url:
          payload.url
          || '/admin-v2',
      },
    };

    event.waitUntil(
      self.registration
        .showNotification(
          title,
          options,
        ),
    );
  },
);

self.addEventListener(
  'notificationclick',
  (event) => {
    event.notification
      .close();

    const path =
      event.notification
        .data
        ?.url
      || '/admin-v2';

    const target =
      new URL(
        path,
        self.location
          .origin,
      )
        .href;

    if(new URL(target).origin!==self.location.origin)return;
    event.waitUntil(
      self.clients
        .matchAll({
          type:
            'window',

          includeUncontrolled:
            true,
        })
        .then(
          async (
            clients,
          ) => {
            const existing =
              clients.find(
                (client) => {
                  try {
                    return new URL(
                      client.url,
                    )
                      .pathname
                      === new URL(
                        target,
                      )
                        .pathname;
                  } catch {
                    return false;
                  }
                },
              );

            if (
              existing
            ) {
              await existing
                .focus();

              return existing
                .navigate(
                  target,
                );
            }

            return self.clients
              .openWindow(
                target,
              );
          },
        ),
    );
  },
);

// Network-only: never cache private data.
self.addEventListener("fetch", event => {
 const r=event.request,u=new URL(r.url);
 if(r.method==="GET" && r.mode==="navigate" && u.origin===self.location.origin && (u.pathname==="/admin-v2" || u.pathname.startsWith("/admin-v2/"))) event.respondWith(fetch(r));
});

// Incoming Android Web Share Target: temporary, device-local text only.
// The share body never reaches the server or appears in a URL.
const shareCacheName='libri-admin-incoming-share-v1';
const shareTTL=5*60*1000;
const sharePath=id=>new URL('/admin-v2?share-local='+id,self.location.origin).href;
async function purgeIncomingShares(cache){
 for(const key of await cache.keys()){
  const response=await cache.match(key);
  if(!response||Date.now()-Number(response.headers.get('x-share-created')||0)>shareTTL)await cache.delete(key);
 }
}
self.addEventListener('fetch',event=>{
 const r=event.request,u=new URL(r.url);
 if(r.method!=='POST'||u.origin!==self.location.origin||u.pathname!=='/admin-v2'||u.searchParams.get('share-target')!=='1')return;
 event.respondWith((async()=>{
  try{
   if(Number(r.headers.get('content-length')||0)>65536)throw Error('share too large');
   const raw=await r.text();if(raw.length>65536)throw Error('share too large');
   const fields=new URLSearchParams(raw);
   const text=[fields.get('title'),fields.get('text'),fields.get('url')].filter(Boolean).join('\n').slice(0,12000);
   if(!text.trim())throw Error('empty share');
   const id=crypto.randomUUID(),cache=await caches.open(shareCacheName);
   await purgeIncomingShares(cache);
   await cache.put(sharePath(id),new Response(text,{headers:{'x-share-created':String(Date.now()),'cache-control':'no-store'}}));
   return Response.redirect(new URL('/admin-v2?view=manual&incoming='+id,self.location.origin).href,303);
  }catch{return Response.redirect(new URL('/admin-v2?view=manual&incoming=error',self.location.origin).href,303);}
 })());
});
self.addEventListener('message',event=>{
 const id=event.data?.incomingShare,port=event.ports?.[0];
 if(!port||typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))return;
 const u=new URL(event.source?.url||self.location.origin);
 if(u.origin!==self.location.origin||u.pathname!=='/admin-v2'||u.searchParams.get('incoming')!==id)return;
 event.waitUntil((async()=>{
  try{
   const cache=await caches.open(shareCacheName);await purgeIncomingShares(cache);
   const response=await cache.match(sharePath(id));
   if(response)await cache.delete(sharePath(id));
   port.postMessage({text:response?await response.text():''});
  }catch{port.postMessage({text:''});}
 })());
});
