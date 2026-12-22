// Feil som oppstår i appen, meldes til utvikleren uten at brukeren må gjøre noe (Admin → Tilbakemeldinger).
// Nettverksfeil og feil fra nettleserutvidelser tas ikke med. Feil under oppstarten legges i samme kø av index.html.
import { VERSION } from '../version.js';

const KEY = 'nrof-errors', MAX_QUEUE = 10, MAX_SENT = 5;
const IGNORE = /ResizeObserver|^Script error|Failed to fetch|NetworkError|Load failed|fetch failed|Importing a module script failed|error loading dynamically|Tidsavbrudd|Får ikke kontakt|AbortError|aborted/i;
const FOREIGN = /(chrome|moz|safari-web|safari)-extension:/i;

let api = null, sent = 0, busy = false;
const seen = new Set();
const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const write = (list) => { try { if (list.length) localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX_QUEUE))); else localStorage.removeItem(KEY); } catch { /* fullt lager */ } };

/** Det tekniske som følger med en melding: versjon, side, nettleser og skjermstørrelse. Ingen navn eller innhold fra stagene. */
export function techInfo() {
  const page = document.querySelector('#app')?.hidden ? 'innlogging' : document.body.classList.contains('on-match') ? 'stevne' : 'bygger';
  return { versjon: VERSION, side: page, nettleser: navigator.userAgent, skjerm: `${innerWidth}×${innerHeight}`, nett: navigator.onLine !== false };
}

/** Melder en feil. where: hva appen holdt på med (valgfritt). */
export function reportError(err, where = '') {
  const msg = String(err?.message || err || 'Ukjent feil').slice(0, 300), stack = String(err?.stack || '');
  if (IGNORE.test(msg) || err?.network || FOREIGN.test(stack)) return false;
  const id = msg + '|' + (stack.split('\n')[1] || '');
  if (seen.has(id)) return false; // samme feil meldes én gang per økt
  seen.add(id);
  write([...read(), { m: (where ? where + ': ' : '') + msg, c: { ...techInfo(), sted: stack.split(location.origin).join('').split('\n').slice(0, 7).join('\n').slice(0, 1200), tid: new Date().toISOString() } }]);
  flush();
  return true;
}

async function flush() {
  if (busy || !api?.user?.active || navigator.onLine === false) return;
  busy = true;
  try {
    for (const x of read()) {
      if (sent >= MAX_SENT) break;
      try { await api.sendFeedback({ kind: 'auto', message: String(x.m || 'Ukjent feil').slice(0, 4000), context: x.c || {} }); sent++; }
      catch (e) { if (e.notReady) write([]); break; } // databasen er ikke oppdatert, eller nettet er borte: prøves neste gang
      write(read().slice(1));
    }
  } finally { busy = false; }
}

/** Starter overvåkingen. Kalles én gang når appen starter. */
export function watchErrors(a) {
  api = a;
  window.addEventListener('error', (e) => { if (e.error || e.message) reportError(e.error || e.message); });
  window.addEventListener('unhandledrejection', (e) => reportError(e.reason));
  window.addEventListener('online', () => setTimeout(flush, 3000));
}
/** Sender det som ligger i køen (kalles når noen er logget inn). */
export const sendErrors = flush;
