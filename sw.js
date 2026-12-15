// Service worker: appen kan åpnes uten nett når den har vært åpnet med nett før (også fra hjemskjermen).
// Appens egne filer: nettet først (så du alltid får nyeste versjon), lagret kopi hvis nettet er borte eller svarer for tregt.
// Biblioteker fra CDN (versjonerte adresser): lagret kopi først. Supabase (data og innlogging) går rett til nettet.
const CACHE = 'banebygger-v1';
const CDN = 'https://cdn.jsdelivr.net/';
const SHELL = ['./', './index.html', './css/app.css', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-180.png'];
const SLOW_MS = 4000;

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('banebygger-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) e.respondWith(networkFirst(req));
  else if (url.href.startsWith(CDN)) e.respondWith(cacheFirst(req));
});

async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  const net = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; });
  net.catch(() => {}); // feilen håndteres nedenfor
  const fromCache = async () => (await cache.match(req, { ignoreSearch: true }))
    || (req.mode === 'navigate' ? await cache.match(new URL('./', self.registration.scope).href) : undefined);
  try {
    return await Promise.race([net, new Promise((_, reject) => setTimeout(() => reject(new Error('treg')), SLOW_MS))]);
  } catch {
    const hit = await fromCache();
    return hit || net; // ingen kopi: vent på nettet (eller feilen derfra)
  }
}

async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}
