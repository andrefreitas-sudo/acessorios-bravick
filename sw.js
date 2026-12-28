// Guarda só a interface e as fotos. Estoque, preços e pedidos vêm sempre do banco.
const V='acessorios-v1',BASE=['./','index.html','estilo.css','app.js','config.js','manifest.webmanifest','vendor/supabase.js','icons/icon-192.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>Promise.allSettled(BASE.map(a=>c.add(a)))).then(()=>self.skipWaiting())));
// apaga só versões antigas deste app: os outros sistemas dividem o mesmo endereço
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('acessorios-')&&x!=V).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request,u=new URL(r.url);if(r.method!='GET'||u.origin!=location.origin)return;
const rede=o=>fetch(r,o).then(x=>{if(x.ok){const c=x.clone();caches.open(V).then(k=>k.put(r,c))}return x});
if(/\/(fotos|vendor|icons)\//.test(u.pathname))return e.respondWith(caches.match(r).then(x=>x||rede()));
e.respondWith(rede({cache:'no-cache'}).catch(()=>caches.match(r).then(x=>x||caches.match('index.html'))))});
