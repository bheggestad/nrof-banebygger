// Nivå 3-skåring: tid + tidstillegg (Skytereglement 2026 del II nivå 3, 5.3 og 6.2–6.4).
import { PENALTY } from './catalog.js';
import { sameData } from './restore.js';

export const MAX_MISS_PER_TARGET = 2; // 5.3: ikke mer enn to bom per skive

/**
 * Regner ut tidstillegg for én skytter på én stage.
 * targets: fra scoringTargets(stage). entry: { time, hits: { [key]: {A,B,C} | {down} | {ns} | {notDone} }, pe, extra, dnf, dqStage, dq, warnings, note }
 * dnf = brutt øvelse, dqStage = diskvalifisert fra øvelsen, dq = diskvalifisert fra stevnet.
 */
export function scoreEntry(targets, entry) {
  const lines = [];
  let penalty = 0;
  for (const t of targets) {
    const h = entry.hits?.[t.key] || {};
    if (t.scoring === 'ns') {
      const hit = h.ns ? 1 : 0;
      if (hit) { penalty += PENALTY.ns; lines.push({ key: t.key, label: t.label, text: 'NS truffet', sec: PENALTY.ns }); }
      continue;
    }
    if (t.scoring === 'task') {
      if (h.notDone) { penalty += t.penalty || 0; lines.push({ key: t.key, label: t.label, text: 'Ikke utført', sec: t.penalty || 0 }); }
      continue;
    }
    if (t.scoring === 'self') {
      const need = t.required || 1;
      const down = Math.min(need, Math.max(0, Number(h.down ?? 0)));
      const miss = Math.min(need - down, MAX_MISS_PER_TARGET);
      const sec = miss * PENALTY.self.values.M;
      penalty += sec;
      lines.push({ key: t.key, label: t.label, text: `${down}/${need} falt`, sec });
      continue;
    }
    const table = PENALTY[t.scoring];
    if (!table) continue;
    const need = t.required || 2;
    // De beste treffene teller (5.3). Rekkefølge: A, B, C.
    let left = need, sec = 0;
    const used = {};
    for (const z of table.zones) {
      const n = Math.max(0, Math.round(Number(h[z] || 0)));
      const take = Math.min(left, n);
      used[z] = take;
      sec += take * table.values[z];
      left -= take;
    }
    const miss = Math.min(left, MAX_MISS_PER_TARGET);
    sec += miss * table.values.M;
    penalty += sec;
    lines.push({ key: t.key, label: t.label, text: table.zones.map((z) => z + used[z]).join(' ') + (miss ? ' M' + miss : ''), sec });
  }
  const pe = Math.max(0, Math.round(Number(entry.pe || 0)));
  if (pe) { penalty += pe * PENALTY.pe; lines.push({ key: 'pe', label: 'Prosedyrefeil', text: String(pe), sec: pe * PENALTY.pe }); }
  // Øvelse som ikke er tegnet: tillegget for treff, bom og NS føres samlet fra skåringsskjemaet.
  const extra = Math.max(0, Number(entry.extra || 0));
  if (extra) { penalty += extra; lines.push({ key: 'extra', label: 'Tillegg', text: String(extra), sec: extra }); }
  const time = Number(entry.time);
  const valid = Number.isFinite(time) && time > 0 && !entry.dnf && !entry.dq && !entry.dqStage;
  return { time: valid ? time : null, penalty, total: valid ? round2(time + penalty) : null, lines, dnf: !!entry.dnf, dqStage: !!entry.dqStage, dq: !!entry.dq };
}

/** Hvem er diskvalifisert fra stevnet? DQ fra stevnet på én øvelse, eller DQ fra øvelsen to ganger (nivå 3, 2.5). */
export function matchDq(entries) {
  const out = new Set(), once = new Set();
  for (const e of entries) {
    if (e.dq || (e.dqStage && once.has(e.competitorId))) out.add(e.competitorId);
    if (e.dqStage) once.add(e.competitorId);
  }
  return out;
}

/**
 * Resultatliste for et stevne. stages: [{ id, minShots, targets }], entries: [{ competitorId, stageId, ...entry }]
 * 6.2: brutt øvelse = lengste totaltid blant øvrige + 5 s. DQ fra øvelsen får det samme (reglementet sier ikke hvilken tid).
 * 15.9: den som er diskvalifisert fra stevnet, tas ikke med i beregningen for de andre, men delresultatene vises.
 * 6.3: kortest totaltid vinner. 6.4: likhet avgjøres på tyngste øvelse.
 * Uten resultat på alle øvelsene: flest øvelser først, så kortest tid. flags: { [øvelse]: 'dnf' | 'dqStage' | 'dq' }.
 */
export function results(stages, competitors, entries) {
  const byStage = new Map(), out = matchDq(entries.filter((e) => stages.some((s) => s.id === e.stageId)));
  for (const s of stages) {
    const rows = entries.filter((e) => e.stageId === s.id).map((e) => ({ ...e, score: scoreEntry(s.targets, e) }));
    const worst = Math.max(0, ...rows.filter((r) => r.score.total != null && !out.has(r.competitorId)).map((r) => r.score.total));
    for (const r of rows) if ((r.score.dnf || r.score.dqStage) && !r.score.dq) r.score.total = round2(worst + 5);
    byStage.set(s.id, rows);
  }
  const heavy = stages.slice().sort((a, b) => (b.minShots || 0) - (a.minShots || 0));
  const list = competitors.map((c) => {
    let sum = 0, done = 0;
    const per = {}, flags = {};
    for (const s of stages) {
      const r = byStage.get(s.id).find((e) => e.competitorId === c.id);
      per[s.id] = r ? r.score.total : null;
      if (!r) continue;
      if (r.score.dq) flags[s.id] = 'dq'; else if (r.score.dqStage) flags[s.id] = 'dqStage'; else if (r.score.dnf) flags[s.id] = 'dnf';
      if (r.score.total != null) { sum += r.score.total; done++; }
    }
    return { competitor: c, total: round2(sum), per, flags, done, complete: done === stages.length, dq: out.has(c.id) };
  });
  list.sort((a, b) => {
    if (a.dq !== b.dq) return a.dq ? 1 : -1;
    if (a.complete !== b.complete) return a.complete ? -1 : 1;
    if (a.done !== b.done) return b.done - a.done;
    if (a.total !== b.total) return a.total - b.total;
    for (const s of heavy) {
      const x = a.per[s.id] ?? Infinity, y = b.per[s.id] ?? Infinity;
      if (x !== y) return x - y;
    }
    return 0;
  });
  return list;
}

/** Resultatene på én øvelse, kortest totaltid først. De som er diskvalifisert fra stevnet, står sist uten plassering. */
export function stageResults(list, stageId) {
  return list.filter((r) => r.per[stageId] != null || r.flags[stageId]).sort((a, b) => (a.dq === b.dq ? (a.per[stageId] ?? Infinity) - (b.per[stageId] ?? Infinity) : a.dq ? 1 : -1));
}

/** Årsaker til advarsel (nivå 3: 7.2, 3.4, 4.4 og 5.2), til nedtrekkslista i skåringen. */
export const WARNING_REASONS = [
  'Finger på avtrekker under forflytning', 'Fulgte ikke øvelsesbeskrivelse eller ordre', 'Ga eller fikk veiledning', 'Siktet eller tørrtrente før startsignalet',
  'Hjelpemiddel under besiktigelse', 'Inn i øvelsesområdet uten tillatelse', 'Usportslig opptreden', 'Tyvstart', 'Ikke klar da det var sin tur', 'Berørte skivene før skåring',
];

/** Et tomt resultat. */
export const blankEntry = () => ({ time: null, hits: {}, pe: 0, dnf: false, dqStage: false, dq: false, warnings: [], note: '' });

/** Bare det som faktisk er ført (uten nuller og tomme felt), så to resultater kan sammenlignes. */
export function cleanEntry(d) {
  const out = {};
  for (const [k, v] of Object.entries(d || {})) {
    if (k === 'hits') {
      const h = {};
      for (const [t, z] of Object.entries(v || {})) { const q = Object.fromEntries(Object.entries(z || {}).filter(([, n]) => n)); if (Object.keys(q).length) h[t] = q; }
      if (Object.keys(h).length) out.hits = h;
    } else if (Array.isArray(v) ? v.length : v) out[k] = v;
  }
  return out;
}
export const sameEntry = (a, b) => sameData(cleanEntry(a), cleanEntry(b));

const round2 = (n) => Math.round(n * 100) / 100;
