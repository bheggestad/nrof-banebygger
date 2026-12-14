// Utskrift / PDF: A4-brief med baneskisse, og skåringsskjema for nivå 3.
import { CATALOG, PENALTY, isScored, isNoShoot } from '../core/catalog.js';
import { BRIEF_FIELDS, totals, targetSummaryText, targetBreakdown } from '../core/stage.js';
import { checkStage } from '../core/rules.js';
import { h, esc, modal, $ } from './dom.js';

const MODE = { rifle: 'Rifle', pistol: 'Pistol', combined: 'Kombinert' };
const WEAPON = { rifle: 'Rifle', pistol: 'Pistol', both: 'Rifle og pistol', optional: 'Valgfritt', '': 'Ikke valgt' };

/** Sammendrag: antall blinker av hver type (også NS og stål) og minimum antall skudd med rifle og pistol. */
export function summaryHtml(stage) {
  const rows = targetBreakdown(stage), t = totals(stage);
  const opt = rows.some((r) => r.optional);
  const n = (v) => (v ? String(v) : '–');
  const body = rows.map((r) => `<tr${r.ns ? ' class="ns"' : ''}><td>${esc(r.name)}</td><td>${r.count}</td>${r.ns ? `<td colspan="${opt ? 3 : 2}">Ikke skyt</td>` : `<td>${n(r.rifle)}</td><td>${n(r.pistol)}</td>${opt ? `<td>${n(r.optional)}</td>` : ''}`}</tr>`).join('');
  const blinks = rows.filter((r) => !r.ns).reduce((s, r) => s + r.count, 0), ns = rows.filter((r) => r.ns).reduce((s, r) => s + r.count, 0);
  return `<div class="summary"><strong>Minimum antall skudd: ${t.total}</strong> <span>(rifle ${t.rifle} · pistol ${t.pistol}${t.optional ? ' · valgfritt våpen ' + t.optional : ''})</span>
    <table class="sumtable"><thead><tr><th>Måltype</th><th>Antall</th><th>Rifle (min.)</th><th>Pistol (min.)</th>${opt ? '<th>Valgfritt (min.)</th>' : ''}</tr></thead>
    <tbody>${body || `<tr><td colspan="${opt ? 5 : 4}">Ingen mål satt inn</td></tr>`}</tbody>
    <tfoot><tr><td>Totalt</td><td>${blinks} mål${ns ? ' + ' + ns + ' NS' : ''}</td><td>${t.rifle}</td><td>${t.pistol}</td>${opt ? `<td>${t.optional}</td>` : ''}</tr></tfoot></table></div>`;
}

/** Skal baneskissen skrives ut liggende? «auto» velger liggende når banen er tydelig bredere enn den er dyp. */
export function landscapeFor(orient, aspect) { return orient === 'landscape' || (orient === 'auto' && aspect >= 1.3); }

export function briefHtml(stage, planSvg, opts = {}) {
  const t = totals(stage);
  const title = [stage.meta.stageNo ? 'Øvelse ' + stage.meta.stageNo : '', stage.meta.title].filter(Boolean).join(' – ') || 'Uten navn';
  const sub = [stage.meta.facility, stage.meta.range ? 'Bane ' + stage.meta.range : '', MODE[stage.mode], 'NROF nivå 3'].filter(Boolean).join(' · ');
  const row = (l, v, cls = '') => (v && String(v).trim() ? `<div class="brow ${cls}"><strong>${esc(l)}</strong><span>${esc(v)}</span></div>` : '');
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
  rows += row('Gjennomføring / stagebrief', stage.brief.extra, 'wide');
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
  const cls = ['sheet', 'brief', opts.land ? 'land' : '', opts.mapOnly ? 'map-page' : ''].filter(Boolean).join(' ');
  return `<article class="${cls}">
    <header><h1>${esc(title)}</h1><p>${esc(sub)}</p></header>
    ${opts.mapOnly ? '' : summaryHtml(stage)}
    <div class="map">${planSvg}</div>
    ${opts.view3d ? `<img class="snap3d" src="${opts.view3d}" alt="3D-visning av stagen">` : ''}
    ${opts.mapOnly ? '' : `<div class="bgrid">${rows}</div>
    ${opts.targets && targetRows ? `<table class="ttable"><thead><tr><th>Mål</th><th>Type</th><th>Våpen / treffkrav</th></tr></thead><tbody>${targetRows}</tbody></table>` : ''}
    ${legend.length ? `<div class="legend"><strong>Forklaringer:</strong> ${esc(legend.join(' · '))}</div>` : ''}
    ${issues.length ? `<p class="draft">Utkast – regelkontrollen har ${issues.length} feil.</p>` : ''}`}
    <footer>NROF Banebygger · Skytereglement 2026 del II nivå 3 · ${new Date().toLocaleDateString('nb-NO')}</footer>
  </article>`;
}

/** Skåringsskjema (stående A4): per skytter bare tid, sekunder i tillegg og prosedyrefeil – ikke skår per blink. */
export function scoreSheetHtml(stage, competitors = [], blankRows = 20) {
  const title = [stage.meta.stageNo ? 'Øvelse ' + stage.meta.stageNo : '', stage.meta.title].filter(Boolean).join(' – ');
  const tasks = stage.items.filter((o) => CATALOG[o.type]?.taskPoint && o.penalty > 0).map((o) => `${o.label || CATALOG[o.type].name} ikke utført = ${o.penalty} s`);
  const names = competitors.length ? competitors : Array.from({ length: blankRows }, () => ({ name: '', cls: '' }));
  const body = names.map((c) => `<tr><td class="nm">${esc(c.name)}</td><td>${esc(c.cls || '')}</td><td class="tm"></td><td class="tm"></td><td class="tm"></td><td class="tm"></td><td class="sg"></td></tr>`).join('');
  return `<article class="sheet score">
    <header><h1>Skåringsskjema · ${esc(title || 'Stage')}</h1><p>${esc([stage.meta.facility, stage.meta.range ? 'Bane ' + stage.meta.range : '', MODE[stage.mode]].filter(Boolean).join(' · '))}</p></header>
    ${summaryHtml(stage)}
    <table class="stable"><thead><tr><th>Skytter</th><th>Klasse</th><th>Tid (s)</th><th>Tillegg (s)</th><th>Prosedyrefeil (antall)</th><th>Totaltid (s)</th><th>Sign.</th></tr></thead><tbody>${body}</tbody></table>
    <p class="key">Tillegg (6.2): B = 1 s · C = 3 s · bom = 10 s per skudd. To beste treff teller per pappskive (5.3). Stål/selvanviser som ikke faller = 10 s. NS truffet = 10 s per figur. Prosedyrefeil = 10 s hver. Totaltid = tid + tillegg + prosedyrefeil × 10 s.${tasks.length ? ' Oppgaver: ' + esc(tasks.join(' · ')) + '.' : ''}</p>
    <footer>NROF Banebygger · ${new Date().toLocaleDateString('nb-NO')}</footer>
  </article>`;
}

/** Forhåndsvisning med valg, deretter nettleserens utskrift (velg «Lagre som PDF» for PDF). */
export function openPrint({ stage, planSvg, aspect = 1, view3d }) {
  const opts = { targets: false, map2: false, view3d: false, score: false, orient: 'auto' };
  const preview = h('div.print-preview');
  const render = () => {
    const land = landscapeFor(opts.orient, aspect);
    autoOpt.textContent = 'Auto (' + (landscapeFor('auto', aspect) ? 'liggende' : 'stående') + ')';
    let html = briefHtml(stage, planSvg, { targets: opts.targets, land, view3d: opts.view3d ? view3d?.() : null });
    if (opts.map2) html += briefHtml(stage, planSvg, { mapOnly: true, land });
    if (opts.score) html += scoreSheetHtml(stage);
    preview.innerHTML = html;
  };
  const chk = (k, l) => { const i = h('input', { type: 'checkbox' }); i.checked = opts[k]; i.addEventListener('change', () => { opts[k] = i.checked; render(); }); return h('label.check', {}, i, ' ' + l); };
  const autoOpt = h('option', { value: 'auto', text: 'Auto' });
  const orient = h('select#printOrient', { onchange: () => { opts.orient = orient.value; render(); } }, autoOpt, h('option', { value: 'portrait', text: 'Stående' }), h('option', { value: 'landscape', text: 'Liggende' }));
  const body = h('div.print-dialog', {},
    h('div.print-opts', {}, h('div.field', {}, h('label', { for: 'printOrient', text: '2D-skisse / side' }), orient),
      chk('targets', 'Måloversikt (tillegg)'), chk('map2', 'Ekstra side med stor baneskisse'), view3d ? chk('view3d', '3D-bilde') : null, chk('score', 'Skåringsskjema'),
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
