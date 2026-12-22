// Service worker: appen lagres på enheten, så den starter raskt og virker uten nett (også fra hjemskjermen).
// Filer fra to versjoner blandes aldri: en ny versjon lastes ned i bakgrunnen, kontrolleres mot lista under og gjelder fra
// neste gang appen åpnes. En side som alt er åpen, får filene fra versjonen den startet med, til den lastes på nytt.
// Hver fil er lagret med innholdets kontrollsum i adressen, så bare filer som er endret, lastes ned på nytt.
// Biblioteker fra jsdelivr (adresser med versjonsnummer): lagret kopi først. Supabase (data og innlogging) går rett til nettet.
// Lista lages av tools/versjon.py, som må kjøres før hver publisering.
// <filer>
const VERSION = '22.12.2026-f42179';
const FILES = {
  'css/app.css': 'bd5f1c4e9e76af72',
  'icons/icon-180.png': 'f1d23bf0e50a632f',
  'icons/icon-192.png': '98de8bd0740b3709',
  'icons/icon-512.png': 'a328fd03a8925174',
  'index.html': '54622485e65d4407',
  'js/app.js': 'e7bd07a64de26080',
  'js/config.js': 'a25b8b0196868171',
  'js/core/branches.js': 'fa953a6956b16d3f',
  'js/core/catalog.js': '8b61d12107876f80',
  'js/core/facilities.js': '1330960f639c76c7',
  'js/core/figures.js': '664e86ddf214b98b',
  'js/core/geometry.js': 'ea9cefd1b2dce4f2',
  'js/core/legacy.js': 'fa4834fcca330872',
  'js/core/matchaccess.js': 'faea054d2255ae50',
  'js/core/matchmerge.js': '00a0330a3729c247',
  'js/core/matchplan.js': 'bbeb9681d45896f2',
  'js/core/restore.js': '6b61169a9ea64185',
  'js/core/rules.js': '65b50d2e99cb76fd',
  'js/core/scoring.js': 'd909d9d5ea5ee591',
  'js/core/shapes.js': '8eda54c37b0d0004',
  'js/core/site.js': 'ffd6bb8b9478222f',
  'js/core/snap.js': '99ed83ddf34aab5c',
  'js/core/stage.js': 'db8a13afd53ce28c',
  'js/core/stagemerge.js': '1888d3b03d75d688',
  'js/core/store.js': '229793fc455c596c',
  'js/core/thumb.js': '50255163ce1b7d47',
  'js/core/time.js': '033cdc32dd0f58be',
  'js/core/track.js': '7eebe6c2b4f80fd9',
  'js/core/xlsx.js': '4d06ff0555850a23',
  'js/data/api.js': 'dd05630bbb3e519a',
  'js/data/demo.js': 'a55c292237a6373d',
  'js/data/drafts.js': '816a7c1e13c1aeea',
  'js/data/errorlog.js': '289a761a0ea70b9e',
  'js/data/outbox.js': 'dc1e0373eb9d7450',
  'js/data/perms.js': 'e696eebabf746b76',
  'js/data/updates.js': '72cb1a384c19106e',
  'js/editor.js': '4ac4f0017f4caaa6',
  'js/ui/admin.js': 'a3cd7180c92e96bf',
  'js/ui/dom.js': '6612f9936e6bffc6',
  'js/ui/feedback.js': '2da257656e32145c',
  'js/ui/icons.js': '3690b19af1cda3ab',
  'js/ui/library.js': '4c3dc98f68f62713',
  'js/ui/liveresults.js': '35bca5fbbf8f25b0',
  'js/ui/login.js': 'f3554f57ae3bfe9c',
  'js/ui/match.js': '43bda0f9611fda7d',
  'js/ui/notice.js': '5239c375f20741bb',
  'js/ui/panels.js': '862930a57c58219f',
  'js/ui/print.js': '866fe7116d4c0454',
  'js/ui/restore.js': '72e75c218bc30bb3',
  'js/ui/resulttable.js': 'de7d26587582e1c9',
  'js/ui/stageview.js': '793699f12f27748b',
  'js/ui/tour.js': '89e42e52eb192f0f',
  'js/version.js': 'b424ed982561fc81',
  'js/view/merge3d.js': '87796fed8ea06891',
  'js/view/models3d.js': '204c0064f56ef14a',
  'js/view/photo.js': '6fbe797bd53a7ce5',
  'js/view/plan2d.js': '95f9bf49fbd1f4de',
  'js/view/scenery.js': 'c4f7f7d616b9592f',
  'js/view/view3d.js': '8b4b3e595ff19110',
  'manifest.webmanifest': 'e90f627a22581d95',
  'textures/betong.webp': '0b7660f0ec8ae7ba',
  'textures/bord-n.webp': 'ec143f64710195bf',
  'textures/bord.webp': 'fd2db2fb6f28555d',
  'textures/finer.webp': 'fda89739cc867974',
  'textures/gran.webp': '847a482ea2f45ac7',
  'textures/granbar.webp': 'c87b5b29b6e28d97',
  'textures/grus-n.webp': '72e5224aa9a66acc',
  'textures/grus.webp': '2828bdd13dabc453',
  'textures/himmel.webp': '6fcafe270f376109',
  'textures/lekt.webp': '2fef3dd0f434207c',
  'textures/skogbunn.webp': 'edcd37c9169346e5',
};
// </filer>
const OWN = 'banebygger-filer', LIBS = 'banebygger-cdn', META = 'banebygger-meta', OLD = 'banebygger-v1';
const CDN = 'https://cdn.jsdelivr.net/';
const OPTIONAL = /^(textures|icons)\//; // appen virker uten, hentes når de trengs
const APP = /^(js|css|icons|textures)\/|^manifest\.webmanifest$/;
const SCOPE = new URL('./', self.location).href;
const keyOf = (path, files = FILES) => `${SCOPE}${path}?v=${files[path]}`;

// Det workeren må huske mellom hver gang nettleseren starter den: 'aktiv' = versjonen i bruk, 'versjon/<nr>' = fillista,
// 'klient/<id>' = versjonen en åpen side startet med.
const metaKey = (k) => `${SCOPE}__${k}`;
const getMeta = async (k) => { const r = await (await caches.open(META)).match(metaKey(k)); return r ? r.json() : null; };
const setMeta = async (k, v) => (await caches.open(META)).put(metaKey(k), new Response(JSON.stringify(v)));
const versionOf = new Map(), lists = new Map([[VERSION, FILES]]);

/** Henter en fil og kontrollerer at innholdet er det som hører til versjonen. */
async function download(path, files = FILES) {
  const res = await fetch(keyOf(path, files), { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  const buf = await res.arrayBuffer();
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
  if (hash !== files[path]) throw new Error(`${path}: feil versjon`);
  return new Response(buf, { headers: { 'Content-Type': res.headers.get('Content-Type') || 'application/octet-stream' } });
}
async function store(cache, path) { if (!(await cache.match(keyOf(path)))) await cache.put(keyOf(path), await download(path)); }

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(OWN), paths = Object.keys(FILES);
    // Feiler én av filene, forkastes installasjonen, og versjonen som er i bruk, fortsetter. Nettleseren prøver igjen senere.
    await Promise.all(paths.filter((p) => !OPTIONAL.test(p)).map((p) => store(cache, p)));
    await Promise.all(paths.filter((p) => OPTIONAL.test(p)).map((p) => store(cache, p).catch(() => {})));
    await setMeta('versjon/' + VERSION, FILES);
    await self.skipWaiting(); // trygt: åpne sider beholder sin versjon
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    if ((await caches.keys()).includes(OLD)) { // fra den gamle måten å lagre på: bibliotekene beholdes, så appen virker uten nett med en gang
      const old = await caches.open(OLD), libs = await caches.open(LIBS);
      for (const req of await old.keys()) if (req.url.startsWith(CDN)) await libs.put(req, await old.match(req));
      await caches.delete(OLD);
    }
    const prev = await getMeta('aktiv'), open = new Set(), used = new Set([VERSION, prev]);
    for (const c of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) {
      open.add(c.id);
      const k = await getMeta('klient/' + c.id);
      if (!k) await setMeta('klient/' + c.id, { v: prev || VERSION, t: Date.now() });
      used.add(k?.v || prev || VERSION);
    }
    await setMeta('aktiv', VERSION);
    // Rydder: sider som er lukket, versjoner ingen bruker, og filene deres. Forrige versjon beholdes alltid.
    const meta = await caches.open(META), keep = new Set();
    for (const req of await meta.keys()) {
      const k = req.url.slice(metaKey('').length);
      if (k.startsWith('klient/') && !open.has(k.slice(7)) && Date.now() - ((await getMeta(k))?.t || 0) > 3600e3) await meta.delete(req);
      if (k.startsWith('versjon/')) { if (used.has(k.slice(8))) { const f = await getMeta(k); for (const p of Object.keys(f)) keep.add(keyOf(p, f)); } else await meta.delete(req); }
    }
    const own = await caches.open(OWN);
    for (const req of await own.keys()) if (!keep.has(req.url)) await own.delete(req);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url), base = url.origin + url.pathname;
  if (base.startsWith(SCOPE)) {
    const path = base.slice(SCOPE.length) || 'index.html';
    if (path === 'index.html') e.respondWith(openPage(e));
    else if (APP.test(path)) e.respondWith(filesFor(e.clientId).then((files) => (path in files ? own(path, files, req) : fetch(req))));
  } else if (url.href.startsWith(CDN)) e.respondWith(lib(req));
});

/** Appen åpnes: siden får denne versjonen, og workeren husker det. */
async function openPage(e) {
  const id = e.resultingClientId;
  if (id) { versionOf.set(id, VERSION); await setMeta('klient/' + id, { v: VERSION, t: Date.now() }).catch(() => {}); }
  return own('index.html', FILES, e.request);
}
async function filesFor(id) {
  if (!id) return FILES;
  if (!versionOf.has(id)) versionOf.set(id, (await getMeta('klient/' + id).catch(() => null))?.v || VERSION);
  const v = versionOf.get(id);
  if (!lists.has(v)) lists.set(v, (await getMeta('versjon/' + v).catch(() => null)) || FILES);
  return lists.get(v);
}
async function own(path, files, req) {
  const cache = await caches.open(OWN), hit = await cache.match(keyOf(path, files));
  if (hit) return hit;
  try { const res = await download(path, files); await cache.put(keyOf(path, files), res.clone()); return res; } catch { return fetch(req); }
}
async function lib(req) {
  const cache = await caches.open(LIBS), hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) await cache.put(req, res.clone()).catch(() => {});
  return res;
}
