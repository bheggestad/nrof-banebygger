// Utskrift / PDF: A4-brief med baneskisse, og skåringsskjema for nivå 3.
import { CATALOG, PENALTY, isScored, isNoShoot } from '../core/catalog.js';
import { BRIEF_FIELDS, totals, targetSummaryText, scoringTargets } from '../core/stage.js';
import { checkStage } from '../core/rules.js';
import { h, esc, modal, $ } from './dom.js';

const MODE = { rifle: 'Rifle', pistol: 'Pistol', combined: 'Kombinert – rifle før pistol' };
const WEAPON = { rifle: 'Rifle', pistol: 'Pistol', both: 'Rifle og pistol', optional: 'Valgfritt', '': 'Ikke valgt' };

export function briefHtml(stage, planSvg, opts = {}) {
  const t = totals(stage);
  const title = [stage.meta.stageNo ? 'Øvelse ' + stage.meta.stageNo : '', stage.meta.title].filter(Boolean).join(' – ') || 'Uten navn';
  const sub = [stage.meta.facility, stage.meta.range ? 'Bane ' + stage.meta.range : '', MODE[stage.mode], 'NROF nivå 3'].filter(Boolean).join(' · ');
  const row = (l, v, cls = '') => (v && String(v).trim() ? `<div class="brow ${cls}"><strong>${esc(l)}</strong><span>${esc(v)}</span></div>` : '');
  const min = `Rifle: ${t.rifle} · Pistol: ${t.pistol}${t.optional ? ' · Valgfritt våpen: ' + t.optional : ''} · Totalt: ${t.total}`;
  let rows = '';
  for (const [k, label] of BRIEF_FIELDS) {
    if (k === 'targets') { rows += row(label, targetSummaryText(stage) + (stage.brief.targets ? '\n' + stage.brief.targets : ''), 'key'); continue; }
    rows += row(label, stage.brief[k] || '— ikke angitt —', stage.brief[k] ? '' : 'missing');
  }
  rows += row('Rekkefølgekrav', stage.brief.sequence) + row('Magasinbytte / begrensninger', [stage.brief.magazine, stage.rules.forcedMagChange ? 'Tvungent magasinbytte (etter første og før siste skudd).' : '', stage.rules.allMagsCarried ? 'Alle magasiner skal medbringes gjennom hele øvelsen.' : ''].filter(Boolean).join('\n'));
  const isTask = (o) => o.type === 'transport' || o.type === 'ammo' || !!CATALOG[o.type]?.taskPoint;
  const tasks = stage.items.filter(isTask).map((o) => {
    const c = stage.items.find((x) => x.id === o.carried);
    return o.label + (o.type === 'transport' ? ' (A → B)' : '') + (c ? ' – ' + c.label : '') + (o.note ? ': ' + o.note : '') + (o.penalty > 0 ? ` (ikke utført: +${o.penalty} s)` : '');
  });
  rows += row('Oppgaver / forflytning', tasks.join('\n'));
  rows += row('Gjennomføring / øvrige opplysninger', stage.brief.extra, 'wide');
  const notes = stage.items.filter((o) => o.note && !isTask(o)).map((o) => `${o.label}: ${o.note}`);
  const moving = stage.items.filter((o) => CATALOG[o.type]?.moving && o.link).map((o) => `${o.label} utløses av ${stage.items.find((x) => x.id === o.link)?.label || '?'}`);
  const barr = stage.items.filter((o) => o.type === 'barricade' && o.openings?.length).map((o) => `${o.label}: pålagte åpninger ${o.openings.join(', ')}`);
  const legend = [...notes, ...moving, ...barr];
  const targetRows = stage.items.filter((o) => isScored(o.type) || isNoShoot(o.type)).map((o) => {
    const c = CATALOG[o.type];
    const hits = !c.scoring ? 'Ikke skyt' : o.weapon === 'both' ? `Rifle ${o.rifleHits} + pistol ${o.pistolHits}` : o.weapon === 'rifle' ? `Rifle ${o.rifleHits}` : o.weapon === 'pistol' ? `Pistol ${o.pistolHits}` : o.weapon === 'optional' ? `Valgfritt ${o.optionalHits}` : 'Velg våpen';
    return `<tr><td>${esc(o.label)}</td><td>${esc(c.name)}${o.parent ? ' (overlegg)' : ''}</td><td>${esc(hits)}</td></tr>`;
  }).join('');
  const issues = checkStage(stage).filter((r) => r.level === 'error');
  return `<article class="sheet brief">
    <header><h1>${esc(title)}</h1><p>${esc(sub)}</p></header>
    ${opts.mapOnly ? '' : `<div class="minshots"><strong>Minimum antall skudd:</strong> ${esc(min)}</div>`}
    <div class="map">${planSvg}</div>
    ${opts.view3d ? `<img class="snap3d" src="${opts.view3d}" alt="3D-visning av stagen">` : ''}
    ${opts.mapOnly ? '' : `<div class="bgrid">${rows}</div>
    ${opts.targets && targetRows ? `<table class="ttable"><thead><tr><th>Mål</th><th>Type</th><th>Våpen / treffkrav</th></tr></thead><tbody>${targetRows}</tbody></table>` : ''}
    ${legend.length ? `<div class="legend"><strong>Forklaringer:</strong> ${esc(legend.join(' · '))}</div>` : ''}
    ${issues.length ? `<p class="draft">Utkast – regelkontrollen har ${issues.length} feil.</p>` : ''}`}
    <footer>NROF Banebygger · Skytereglement 2026 del II nivå 3 · ${new Date().toLocaleDateString('nb-NO')}</footer>
  </article>`;
}

export function scoreSheetHtml(stage, competitors = [], blankRows = 14) {
  const targets = scoringTargets(stage);
  const head = targets.map((t) => {
    const zones = t.scoring === 'ns' ? ['NS'] : t.scoring === 'self' ? ['Falt'] : t.scoring === 'task' ? ['Ikke utf.'] : PENALTY[t.scoring].zones;
    return { t, zones };
  });
  const title = [stage.meta.stageNo ? 'Øvelse ' + stage.meta.stageNo : '', stage.meta.title].filter(Boolean).join(' – ');
  const th1 = head.map(({ t, zones }) => `<th colspan="${zones.length}" class="tg">${esc(t.label)}<small>${t.scoring === 'ns' ? 'NS' : t.scoring === 'task' ? '+' + t.penalty + ' s' : t.required + ' tr'}</small></th>`).join('');
  const tasks = targets.filter((t) => t.scoring === 'task').map((t) => `${t.label} ikke utført = ${t.penalty} s`);
  const th2 = head.map(({ zones }) => zones.map((z) => `<th class="z">${z}</th>`).join('')).join('');
  const names = competitors.length ? competitors : Array.from({ length: blankRows }, () => ({ name: '', cls: '' }));
  const cells = head.reduce((n, x) => n + x.zones.length, 0);
  const body = names.map((c) => `<tr><td class="nm">${esc(c.name)}</td><td>${esc(c.cls || '')}</td><td class="tm"></td>${'<td></td>'.repeat(cells)}<td></td><td></td><td></td><td></td></tr>`).join('');
  const t = totals(stage);
  return `<article class="sheet score">
    <header><h1>Skåringsskjema · ${esc(title || 'Stage')}</h1><p>${esc([stage.meta.facility, stage.meta.range ? 'Bane ' + stage.meta.range : '', MODE[stage.mode]].filter(Boolean).join(' · '))} · Minimum ${t.total} skudd</p></header>
    <table class="stable"><thead><tr><th rowspan="2">Skytter</th><th rowspan="2">Klasse</th><th rowspan="2">Tid (s)</th>${th1}<th rowspan="2">PF</th><th rowspan="2">Tillegg (s)</th><th rowspan="2">Totaltid</th><th rowspan="2">Sign.</th></tr><tr>${th2}</tr></thead><tbody>${body}</tbody></table>
    <p class="key">Tidstillegg per skudd (6.2): A = 0 · B = 1 · C = 3 · bom = 10 s. To beste treff teller per pappskive, maks to bom per skive (5.3). Stål/selvanviser som ikke faller = 10 s. NS truffet = 10 s per figur. Prosedyrefeil (PF) = 10 s.${tasks.length ? ' Oppgaver (stagens krav): ' + esc(tasks.join(' · ')) + '.' : ''}</p>
    <footer>NROF Banebygger · ${new Date().toLocaleDateString('nb-NO')}</footer>
  </article>`;
}

/** Forhåndsvisning med valg, deretter nettleserens utskrift (velg «Lagre som PDF» for PDF). */
export function openPrint({ stage, planSvg, view3d }) {
  const opts = { targets: true, map2: false, view3d: false, score: false };
  const preview = h('div.print-preview');
  const render = () => {
    let html = briefHtml(stage, planSvg, { targets: opts.targets, view3d: opts.view3d ? view3d?.() : null });
    if (opts.map2) html += briefHtml(stage, planSvg, { mapOnly: true });
    if (opts.score) html += scoreSheetHtml(stage);
    preview.innerHTML = html;
  };
  const chk = (k, l) => { const i = h('input', { type: 'checkbox' }); i.checked = opts[k]; i.addEventListener('change', () => { opts[k] = i.checked; render(); }); return h('label.check', {}, i, ' ' + l); };
  const body = h('div.print-dialog', {},
    h('div.print-opts', {}, chk('targets', 'Måloversikt'), chk('map2', 'Ekstra side med stor baneskisse'), view3d ? chk('view3d', '3D-bilde') : null, chk('score', 'Skåringsskjema (liggende)'),
      h('button.primary', { type: 'button', text: '🖨 Skriv ut / lagre PDF', onclick: () => doPrint(preview.innerHTML) })),
    preview);
  render();
  modal('Utskrift / PDF – A4', body, { wide: true });
}

export function doPrint(html) {
  let root = $('#printRoot');
  if (!root) { root = h('div#printRoot'); document.body.append(root); }
  root.innerHTML = html;
  document.body.classList.add('printing');
  const done = () => { document.body.classList.remove('printing'); root.innerHTML = ''; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  setTimeout(() => window.print(), 50);
}
