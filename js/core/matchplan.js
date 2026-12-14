// Stevneoppsett: rekkefølge på skytterne per øvelse, sum av skudd og kontroll av stevnet som helhet
// (Skytereglement 2026 del II nivå 3: 2.3 magasiner, 8.1 vekting, 8.12 begrensninger), og innlesing av deltakerlister.
import { totals } from './stage.js';
import { checkStage } from './rules.js';

/** Øvelse som er lagt inn i stevnet, men ikke tegnet i banebyggeren ennå. */
export const isPlanned = (s) => !!s.planned || !s.stage;

/** Øvelsens krav til magasiner: fra stagen når den er tegnet, ellers fra planen. */
export const stageRules = (s) => (isPlanned(s) ? s.rules : s.stage?.rules) || {};
export const stageMode = (s) => (isPlanned(s) ? s.mode : s.stage?.mode) || 'combined';

/**
 * Rekkefølgen skytterne går i på øvelse nr. i (0, 1, 2 …) av n.
 * Øvelse 1 som lista, øvelse 2 omvendt, øvelse 3 delt i midten (andre halvdel først), øvelse 4 omvendt av den osv.
 * Med flere øvelser forskyves lista i like store steg, så alle får en ny plass.
 */
export function stageOrder(list, i, n, same = false) {
  if (same || list.length < 2) return list.slice();
  const K = Math.max(1, Math.ceil(n / 2)), j = Math.floor(i / 2) % K;
  const off = Math.round((j * list.length) / K);
  const rot = [...list.slice(off), ...list.slice(0, off)];
  return i % 2 ? rot.reverse() : rot;
}

/** Kort forklaring av rekkefølgen på øvelse nr. i: «som lista», «omvendt», «delt i midten (fra nr. 5)» … */
export function orderLabel(list, i, n, same = false) {
  if (same || list.length < 2 || i === 0) return 'som lista';
  const K = Math.max(1, Math.ceil(n / 2)), j = Math.floor(i / 2) % K;
  const rev = i % 2 === 1;
  if (!j) return rev ? 'omvendt' : 'som lista';
  const first = list.indexOf(stageOrder(list, i, n)[0]) + 1;
  return (rev ? 'omvendt, ' : '') + (K === 2 ? 'delt i midten' : 'forskjøvet') + ` (fra nr. ${first})`;
}

/**
 * Sum og kontroll for stevnet. stages: stevnets øvelser ({ planned, title, stage, rules, mode, rso }).
 * Gir { rifle, pistol, optional, total, built, planned, findings: [{ level: 'error'|'warn'|'info'|'ok', ref, text }] }.
 */
export function matchSummary(stages) {
  const sum = { rifle: 0, pistol: 0, optional: 0, total: 0, built: 0, planned: 0, findings: [] };
  const add = (level, ref, text) => sum.findings.push({ level, ref, text });
  const nums = (list) => list.map((x) => x.n).join(', ');
  const all = stages.map((s, i) => ({ s, n: i + 1 }));
  for (const { s } of all) {
    if (isPlanned(s)) { sum.planned++; continue; }
    const t = totals(s.stage);
    sum.rifle += t.rifle; sum.pistol += t.pistol; sum.optional += t.optional; sum.total += t.total; sum.built++;
  }
  if (!stages.length) return sum;

  // 2.3: minst én øvelse der alle magasiner skal medbringes.
  const carried = all.filter(({ s }) => stageRules(s).allMagsCarried);
  if (carried.length) add('ok', '2.3', `Alle magasiner skal medbringes i øvelse ${nums(carried)}.`);
  else add('error', '2.3', 'Ingen øvelse krever at alle magasiner medbringes. Minst én øvelse i stevnet skal ha det.');
  // 8.12: tvungent magasinbytte er valgfritt, men vises så man ser hvor det er lagt inn.
  const forced = all.filter(({ s }) => stageRules(s).forcedMagChange);
  if (forced.length) add('ok', '8.12', `Tvungent magasinbytte i øvelse ${nums(forced)} (etter første og før siste skudd).`);
  else add('info', '8.12', 'Ingen øvelse har tvungent magasinbytte (valgfritt).');
  // 8.1: lik vekting mellom rifle og pistol i kombinasjonskonkurranser.
  if (sum.rifle && sum.pistol && Math.min(sum.rifle, sum.pistol) / Math.max(sum.rifle, sum.pistol) < 0.8) {
    add('warn', '8.1', `Rifle ${sum.rifle} og pistol ${sum.pistol} skudd. Det skal tilstrebes lik vekting mellom rifle og pistol.`);
  }
  // Feil i de enkelte stagene (regelkontrollen i byggeren).
  for (const { s, n } of all) {
    if (isPlanned(s)) continue;
    const errs = checkStage(s.stage).filter((r) => r.level === 'error').length;
    if (errs) add('warn', '', `Øvelse ${n} har ${errs} feil i regelkontrollen. Åpne den i byggeren og se Kontroll-fanen.`);
  }
  const notDrawn = all.filter(({ s }) => isPlanned(s));
  if (notDrawn.length) add('info', '', `Øvelse ${nums(notDrawn)} er ikke tegnet ennå. Skuddtallet gjelder bare de tegnede øvelsene.`);
  const noRso = all.filter(({ s }) => !String(s.rso || '').trim());
  if (noRso.length) add('info', '', `Mangler skytebaneleder: øvelse ${nums(noRso)}.`);
  return sum;
}

const norm = (v) => String(v ?? '').trim().toLowerCase();

/**
 * Navn fra en deltakerliste (rader fra Excel/CSV). Finner overskriftsraden med «Fornavn»/«Etternavn» (eller «Navn»)
 * og gir «Fornavn Etternavn». Uten overskrift brukes første kolonne. Andre kolonner (e-post, mobil …) tas ikke med.
 */
export function participantsFromRows(rows) {
  const hi = rows.findIndex((r) => r.some((c) => ['fornavn', 'etternavn', 'navn'].includes(norm(c))));
  let names;
  if (hi < 0) names = rows.map((r) => String(r.find((c) => String(c ?? '').trim()) ?? ''));
  else {
    const head = rows[hi].map(norm), fn = head.indexOf('fornavn'), en = head.indexOf('etternavn'), nv = head.indexOf('navn');
    names = rows.slice(hi + 1).map((r) => (fn >= 0 || en >= 0 ? [r[fn], r[en]] : [r[nv]]).map((x) => String(x ?? '').trim()).filter(Boolean).join(' '));
  }
  const seen = new Set();
  return names.map((n) => n.replace(/\s+/g, ' ').trim().slice(0, 80)).filter((n) => n && !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase()));
}

/** Rader fra CSV/tekst (semikolon, tabulator eller komma mellom kolonnene). */
export function rowsFromText(text) {
  const lines = String(text).replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  const sep = [';', '\t', ','].find((c) => lines.some((l) => l.includes(c)));
  return lines.map((l) => (sep ? l.split(sep) : [l]).map((c) => c.replace(/^"|"$/g, '').trim()));
}
