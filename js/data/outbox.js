// Skåring uten nett: resultater som ikke kom fram til serveren, lagres på enheten (localStorage)
// og sendes automatisk når nettet er tilbake. Ett resultat per skytter og øvelse – det nyeste gjelder.
import { merge3 } from '../core/matchmerge.js';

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

// Endringer i selve stevnet (f.eks. klasse) som ikke kom fram: { [matchId]: { base, local, queued_at } }.
// Sendes ved å slå sammen med det som ligger på serveren da (core/matchmerge.js), så ingen andres endringer går tapt.
const MKEY = 'nrof-outbox-match-v1';
const readM = () => { try { return JSON.parse(localStorage.getItem(MKEY) || '{}') || {}; } catch { return {}; } };
const writeM = (o) => {
  try { if (Object.keys(o).length) localStorage.setItem(MKEY, JSON.stringify(o)); else localStorage.removeItem(MKEY); } catch { /* fullt lager */ }
  for (const fn of listeners) { try { fn(); } catch { /* ignorer */ } }
};

// Klasse satt av en skårer uten nett: { '<stevne>|<skytter>': { match_id, competitor_id, cls, queued_at } }. En skårer kan ikke
// lagre selve stevnet, bare klassen (set_competitor_class i databasen).
const CKEY = 'nrof-outbox-class-v1';
const readC = () => { try { return JSON.parse(localStorage.getItem(CKEY) || '{}') || {}; } catch { return {}; } };
const writeC = (o) => {
  try { if (Object.keys(o).length) localStorage.setItem(CKEY, JSON.stringify(o)); else localStorage.removeItem(CKEY); } catch { /* fullt lager */ }
  for (const fn of listeners) { try { fn(); } catch { /* ignorer */ } }
};

let flushing = null;
let started = false;

export const outbox = {
  list: read,
  forMatch: (matchId) => read().filter((e) => e.match_id === matchId),
  count: (matchId) => (matchId ? read().filter((e) => e.match_id === matchId) : read()).length,
  /** Legger resultatet i køen (erstatter et eldre for samme skytter og øvelse). */
  add(row) {
    const list = read().filter((x) => !same(x, row));
    // base = det som lå på serveren da resultatet ble ført (null = ingenting), så vi ser om noen andre har ført noe siden.
    list.push({ match_id: row.match_id, competitor_id: row.competitor_id, stage_id: row.stage_id, data: row.data, base: row.base ?? null, queued_at: new Date().toISOString() });
    write(list);
  },
  remove(row) { const list = read(); const next = list.filter((x) => !same(x, row)); if (next.length !== list.length) write(next); },
  /** Samme skytter ført på to enheter: bruk vårt resultat (sendes på nytt) eller behold det som ligger på serveren. */
  resolve(row, useOurs) {
    if (!useOurs) return this.remove(row);
    write(read().map((x) => { if (!same(x, row) || !x.conflict) return x; const { conflict, error, ...rest } = x; return { ...rest, base: conflict.updated_at, queued_at: new Date().toISOString() }; }));
  },
  /** Stevneendring som venter (base = serverens versjon vi endret fra, local = med våre endringer). */
  pendingMatch: (matchId) => readM()[matchId] || null,
  queueMatch(matchId, base, local) {
    const o = readM(), old = o[matchId];
    // Står det allerede noe i kø, er det den eldste basen som gjelder (alle våre endringer siden da skal med).
    o[matchId] = { base: old ? old.base : base, local, queued_at: new Date().toISOString() };
    writeM(o);
  },
  dropMatch(matchId, queuedAt = null) { const o = readM(); if (o[matchId] && (!queuedAt || o[matchId].queued_at === queuedAt)) { delete o[matchId]; writeM(o); } },
  matchCount: () => Object.keys(readM()).length,
  queueClass(matchId, competitorId, cls) { writeC({ ...readC(), [matchId + '|' + competitorId]: { match_id: matchId, competitor_id: competitorId, cls, queued_at: new Date().toISOString() } }); },
  pendingClasses: (matchId) => Object.values(readC()).filter((x) => !matchId || x.match_id === matchId),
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
      // Først stevneendringene (klasse o.l.), slått sammen med det som ligger på serveren nå.
      for (const [id, p] of Object.entries(readM())) {
        try {
          const remote = await withTimeout(api.getMatch(id), 15000);
          if (remote.fromCache) break; // fortsatt uten nett
          await withTimeout(api.saveMatch({ ...remote, ...merge3(p.base, p.local, remote) }, remote.updated_at), 15000);
          outbox.dropMatch(id, p.queued_at);
        } catch (e) {
          if (isNetworkError(e)) break;
          if (e.code === 'CONFLICT') continue; // noen lagret akkurat nå – prøves igjen neste runde
          writeM({ ...readM(), [id]: { ...p, error: e.message } });
        }
      }
      for (const [k, x] of Object.entries(readC())) {
        const drop = () => { const o = readC(); if (o[k]?.queued_at === x.queued_at) { delete o[k]; writeC(o); } };
        try { await withTimeout(api.setClass(x.match_id, x.competitor_id, x.cls), 15000); drop(); }
        catch (e) { if (isNetworkError(e)) break; drop(); } // avvist (f.eks. ikke skårer lenger): det er ikke mer å gjøre
      }
      for (const item of read()) {
        try {
          const saved = await withTimeout(api.saveEntry(item, item.base ?? null), 15000);
          // Bare fjern hvis det ikke er lagt inn et nyere resultat for samme skytter mens vi sendte.
          const cur = read().find((x) => same(x, item));
          if (cur && cur.queued_at === item.queued_at) outbox.remove(item);
          sent.push(saved);
        } catch (e) {
          if (isNetworkError(e)) break;
          // Ført på en annen enhet i mellomtiden: ikke overskriv – brukeren velger (meldingen øverst i stevnet).
          const extra = e.code === 'ENTRY_CONFLICT' ? { conflict: e.current, error: undefined } : { error: e.message, conflict: undefined };
          write(read().map((x) => (same(x, item) && x.queued_at === item.queued_at ? { ...x, ...extra } : x)));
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
    const tryFlush = () => { if ((read().length || outbox.matchCount() || outbox.pendingClasses().length) && navigator.onLine !== false) outbox.flush(api).catch(() => {}); };
    window.addEventListener('online', tryFlush);
    setInterval(tryFlush, 30000);
    tryFlush();
  },
};
