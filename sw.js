/* Offline: eerst het netwerk (zodat updates direct doorkomen), anders de bewaarde kopie. */
const CACHE = 'huishoudboekje-2';
const BESTANDEN = ['./', 'index.html', 'app.css', 'calc.js', 'store.js', 'scenario.js', 'app.js', 'manifest.webmanifest',
  'bitter.woff', 'sourcesans.woff', 'icon-192.png', 'icon-512.png', 'icon-maskable.png', 'apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(BESTANDEN.map(u => new Request(u, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(k => Promise.all(k.filter(n => n.startsWith('huishoudboekje-') && n !== CACHE).map(n => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const net = fetch(req.url, { cache: 'no-cache' }).then(async res => {
      if (res.ok) await cache.put(req, res.clone()).catch(() => {});
      return res;
    });
    e.waitUntil(net.catch(() => {}));
    const bewaard = () => cache.match(req, { ignoreSearch: true })
      .then(r => r || (req.mode === 'navigate' ? cache.match('index.html') : undefined));
    try {
      // Bij een trage verbinding niet blijven wachten.
      const res = await Promise.race([net, new Promise((_, nee) => setTimeout(nee, 3000))]);
      if (res.ok) return res;
      return (await bewaard()) || res;
    } catch (_) {
      return (await bewaard()) || net;
    }
  })());
});
