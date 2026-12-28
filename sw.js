// Fa funzionare l'app anche senza Wi‑Fi e senza Mac: tutti i file restano salvati nel tablet.
// Quando il Mac è raggiungibile prende la versione nuova; altrimenti usa quella salvata.
const CACHE = 'luci-dmx';
const FILES = ['./', 'index.html', 'styles.css', 'manifest.json', 'icon.svg',
  'js/app.js', 'js/dmx.js', 'js/engine.js', 'js/fixtures.js', 'js/presets.js', 'js/viz.js', 'js/beat.js', 'js/shows.js', 'js/quiz.js', 'js/clock.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  // solo i file dell'app: niente flussi del quiz (/events) né altre pagine dello stesso server
  if (!url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // la pagina ha una sola copia salvata, sempre l'ultima, qualunque cosa ci sia dopo il "?"
    const key = req.mode === 'navigate' ? self.registration.scope : req;
    try {
      // il Mac risponde in pochi ms; se non c'è (niente Wi‑Fi) non aspettiamo più di 1,5 s
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 1500);
      const res = await fetch(req, { signal: ctl.signal, cache: 'no-store' });
      clearTimeout(timer);
      if (res.ok) cache.put(key, res.clone());
      return res;
    } catch {
      // prima la copia della versione giusta (?v=…): senza, tornerebbe fuori quella più vecchia
      const exact = await cache.match(key);
      if (exact) return exact;
      // versione nuova mai salvata: con internet lento la aspettiamo, per non mischiare file vecchi e nuovi
      if (url.search) {
        try {
          const res = await fetch(req, { cache: 'no-store' });
          if (res.ok) { cache.put(req, res.clone()); return res; }
        } catch {}
      }
      return (await cache.match(req, { ignoreSearch: true })) ||
        (req.mode === 'navigate' && (await cache.match('index.html'))) ||
        Response.error();
    }
  })());
});
