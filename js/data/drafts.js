// Skåring som er påbegynt, men ikke lagret: huskes på enheten til den lagres eller forkastes. Da går ingenting tapt
// om man bytter skytter, øvelse eller fane, eller om mobilen lukker siden.
const KEY = 'nrof-score-drafts-v1';
const MAX_AGE = 30 * 864e5;
const listeners = new Set();
const id = (m, s, c) => `${m}|${s}|${c}`;

const read = () => {
  let o; try { o = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { o = {}; }
  for (const [k, v] of Object.entries(o)) if (!v?.data || Date.now() - v.at > MAX_AGE) delete o[k];
  return o;
};
const write = (o) => {
  try { if (Object.keys(o).length) localStorage.setItem(KEY, JSON.stringify(o)); else localStorage.removeItem(KEY); } catch { /* fullt lager */ }
  for (const fn of listeners) { try { fn(); } catch { /* ignorer */ } }
};

export const drafts = {
  /** { data, time (teksten i tidsfeltet), base (det som lå på serveren da føringen startet), at } eller null. */
  get: (matchId, stageId, compId) => read()[id(matchId, stageId, compId)] || null,
  set(matchId, stageId, compId, { data, time, base }) { write({ ...read(), [id(matchId, stageId, compId)]: { data, time, base: base ?? null, at: Date.now() } }); },
  remove(matchId, stageId, compId) { const o = read(), k = id(matchId, stageId, compId); if (k in o) { delete o[k]; write(o); } },
  /** Alle påbegynte i stevnet: [{ stageId, compId, at }]. */
  forMatch: (matchId) => Object.entries(read()).filter(([k]) => k.startsWith(matchId + '|')).map(([k, v]) => { const [, stageId, compId] = k.split('|'); return { stageId, compId, at: v.at }; }),
  onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
};
