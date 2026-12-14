// Nivå 3-skåring: tid + tidstillegg (Skytereglement 2026 del II nivå 3, 5.3 og 6.2–6.4).
import { PENALTY } from './catalog.js';

export const MAX_MISS_PER_TARGET = 2; // 5.3: ikke mer enn to bom per skive

/**
 * Regner ut tidstillegg for én skytter på én stage.
 * targets: fra scoringTargets(stage). entry: { time, hits: { [key]: {A,B,C} | {down} | {ns} | {notDone} }, pe, extra, dnf, dq }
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
  const valid = Number.isFinite(time) && time > 0 && !entry.dnf && !entry.dq;
  return { time: valid ? time : null, penalty, total: valid ? round2(time + penalty) : null, lines, dnf: !!entry.dnf, dq: !!entry.dq };
}

/**
 * Resultatliste for et stevne. stages: [{ id, minShots, targets }], entries: [{ competitorId, stageId, ...entry }]
 * 6.2: brutt øvelse = lengste totaltid blant øvrige + 5 s. 6.3: kortest totaltid vinner. 6.4: likhet avgjøres på tyngste øvelse.
 */
export function results(stages, competitors, entries) {
  const byStage = new Map();
  for (const s of stages) {
    const rows = entries.filter((e) => e.stageId === s.id).map((e) => ({ ...e, score: scoreEntry(s.targets, e) }));
    const worst = Math.max(0, ...rows.filter((r) => r.score.total != null).map((r) => r.score.total));
    for (const r of rows) if (r.score.dnf) r.score.total = round2(worst + 5);
    byStage.set(s.id, rows);
  }
  const heavy = stages.slice().sort((a, b) => (b.minShots || 0) - (a.minShots || 0));
  const list = competitors.map((c) => {
    let sum = 0, complete = true, dq = false;
    const per = {};
    for (const s of stages) {
      const r = byStage.get(s.id).find((e) => e.competitorId === c.id);
      if (!r) { complete = false; per[s.id] = null; continue; }
      if (r.score.dq) dq = true;
      per[s.id] = r.score.total;
      if (r.score.total == null) complete = false; else sum += r.score.total;
    }
    return { competitor: c, total: round2(sum), per, complete, dq };
  });
  list.sort((a, b) => {
    if (a.dq !== b.dq) return a.dq ? 1 : -1;
    if (a.complete !== b.complete) return a.complete ? -1 : 1;
    if (a.total !== b.total) return a.total - b.total;
    for (const s of heavy) {
      const x = a.per[s.id] ?? Infinity, y = b.per[s.id] ?? Infinity;
      if (x !== y) return x - y;
    }
    return 0;
  });
  return list;
}

const round2 = (n) => Math.round(n * 100) / 100;
