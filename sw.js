// Guarda só a interface, a fonte e as fotos. Estoque, preços e pedidos vêm sempre do banco.
// Ao publicar uma mudança, aumente o número da versão.
const V = 'acessorios-v10';
const BASE = ['./', 'index.html', 'ui.css', 'app.css', 'config.js', 'manifest.webmanifest', 'vendor/supabase.js', 'icons/icon-192.png',
  'vendor/fonts/mona-sans-latin.woff2', 'vendor/fonts/mona-sans-pdf-regular.ttf', 'vendor/fonts/mona-sans-pdf-semibold.ttf', 'vendor/jspdf.js', 'vendor/autotable.js',
  ...['acessos', 'avisos', 'banco', 'busca', 'catalogo', 'dados', 'detalhe', 'estado', 'estoque', 'icones', 'main', 'nomes', 'orcamento', 'orcamentos', 'pdf', 'pedidos', 'projecao', 'reposicao', 'solicitacoes', 'ui', 'util', 'valores'].map(n => `js/${n}.js`)];

self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => Promise.allSettled(BASE.map(a => c.add(a)))).then(() => self.skipWaiting())));

// Apaga só versões antigas deste app: os outros sistemas dividem o mesmo endereço.
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(x => x.startsWith('acessorios-') && x != V).map(x => caches.delete(x))))
  .then(() => self.clients.claim())));

self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method != 'GET' || u.origin != location.origin) return;
  const rede = o => fetch(r, o).then(x => { if (x.ok) { const c = x.clone(); caches.open(V).then(k => k.put(r, c)) } return x });
  // fotos, bibliotecas e ícones não mudam: primeiro o que está guardado
  if (/\/(fotos|vendor|icons)\//.test(u.pathname)) return e.respondWith(caches.match(r).then(x => x || rede()));
  // o resto: rede primeiro; sem internet, usa a cópia (a página inicial só vale para navegação)
  e.respondWith(rede({ cache: 'no-cache' }).catch(async () => await caches.match(r, { ignoreSearch: true }) || (r.mode == 'navigate' ? caches.match('index.html') : Response.error())));
});
