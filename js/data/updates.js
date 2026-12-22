// Nye versjoner av appen (sw.js). En ny versjon lastes ned i bakgrunnen og gjelder neste gang appen åpnes. Er appen åpen,
// får brukeren beskjed og kan laste den inn med en gang. Siden som er åpen, bruker filene fra sin egen versjon så lenge.
import { VERSION } from '../version.js';

const EVERY = 30 * 60e3;

/** onReady: en nyere versjon enn denne siden er klar til bruk. */
export async function watchUpdates(onReady) {
  const sw = navigator.serviceWorker;
  let last = Date.now();
  const check = async () => {
    if (window.nrofReloading) return;
    try {
      const r = await caches.match(new URL('./__aktiv', document.baseURI).href, { cacheName: 'banebygger-meta' });
      const v = r && await r.json();
      if (v && v !== VERSION) onReady(v);
    } catch { /* ingen lagring i nettleseren */ }
  };
  // Nettleseren melder fra idet den nye versjonen begynner å ta over. Den er klar først når den er ferdig aktivert.
  sw.addEventListener('controllerchange', () => {
    const w = sw.controller;
    if (!w || w.state === 'activated') check();
    else w.addEventListener('statechange', () => { if (w.state === 'activated') check(); });
  });
  const reg = await sw.register('sw.js');
  const look = () => { if (navigator.onLine === false) return; last = Date.now(); reg.update().catch(() => {}); };
  setInterval(look, EVERY);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 5 * 60e3) look(); });
}

/** Laster siden på nytt med versjonen som er klar. */
export function applyUpdate() { window.nrofReloading = true; location.reload(); }
