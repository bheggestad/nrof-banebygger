// Skåring uten nett: resultater som ikke kom fram til serveren, lagres på enheten (localStorage)
// og sendes automatisk når nettet er tilbake. Ett resultat per skytter og øvelse – det nyeste gjelder.
const KEY = 'nrof-outbox-v1';
const MAX = 2000;
const listeners = new Set();

const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const write = (list) => {
  try { if (list.length) localStorage.setItem(KEY, JSON.stringify(list.slice(-MAX))); else localStorage.removeItem(KEY); } catch { /* fullt lager – beholdes i minnet til siden lukkes */ }
  for (const fn of listeners) { try { fn(); } catch { /* ignorer */ } }
};
const same = (a, b) => a.match_id === b.match_id && a.competitor_id === b.competitor_id && a.stage_id === b.stage_id;

/** Nettverksfeil (ingen kontakt eller tidsavbrudd) – i motsetning til feil fra serveren (f.eks. manglende tilgang). */
export const isNetworkError = (e) => !!e?.network || /Failed to fetch|NetworkError|Load failed|fetch failed|Får ikke kontakt|Tidsavbrudd/i.test(String(e?.raw || e?.message || e));

/** Avbryter (med nettverksfeil) hvis svaret ikke kommer innen ms – dårlig dekning henger ofte i stedet for å feile. */
export function withTimeout(promise, ms) {
  let t;
  return Promise.race([promise, new Promise((_, reject) => { t = setTimeout(() => { const e = new Error('Tidsavbrudd – serveren svarte ikke.'); e.network = true; reject(e); }, ms); })]).finally(() => clearTimeout(t));
}

let flushing = null;
let started = false;

export const outbox = {
  list: read,
  forMatch: (matchId) => read().filter((e) => e.match_id === matchId),
  count: (matchId) => (matchId ? read().filter((e) => e.match_id === matchId) : read()).length,
  /** Legger resultatet i køen (erstatter et eldre for samme skytter og øvelse). */
  add(row) {
    const list = read().filter((x) => !same(x, row));
    list.push({ match_id: row.match_id, competitor_id: row.competitor_id, stage_id: row.stage_id, data: row.data, queued_at: new Date().toISOString() });
    write(list);
  },
  remove(row) { const list = read(); const next = list.filter((x) => !same(x, row)); if (next.length !== list.length) write(next); },
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  isFlushing: () => !!flushing,
  /**
   * Sender det som ligger i køen. Stopper ved nettverksfeil (prøves igjen senere). Avviser serveren et resultat
   * (f.eks. tilgang), blir det liggende med feilmeldingen, så det ikke går tapt. Returnerer de lagrede radene.
   */
  flush(api) {
    if (flushing) return flushing;
    flushing = (async () => {
      const sent = [];
      for (const item of read()) {
        try {
          const saved = await withTimeout(api.saveEntry(item), 15000);
          // Bare fjern hvis det ikke er lagt inn et nyere resultat for samme skytter mens vi sendte.
          const cur = read().find((x) => same(x, item));
          if (cur && cur.queued_at === item.queued_at) outbox.remove(item);
          sent.push(saved);
        } catch (e) {
          if (isNetworkError(e)) break;
          write(read().map((x) => (same(x, item) ? { ...x, error: e.message } : x)));
        }
      }
      return sent;
    })().finally(() => { flushing = null; for (const fn of listeners) { try { fn(); } catch { /* ignorer */ } } });
    return flushing;
  },
  /** Prøver å sende når nettet kommer tilbake, og jevnlig så lenge noe venter. */
  start(api) {
    if (started) return;
    started = true;
    const tryFlush = () => { if (read().length && navigator.onLine !== false) outbox.flush(api).catch(() => {}); };
    window.addEventListener('online', tryFlush);
    setInterval(tryFlush, 30000);
    tryFlush();
  },
};
