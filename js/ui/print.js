// Utskrift / PDF: A4-brief (stående), sider med stor 2D-skisse og 3D-bilde, og skåringsskjema for nivå 3.
import { CATALOG, isScored, isNoShoot } from '../core/catalog.js';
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

const titleOf = (stage) => [stage.meta.stageNo ? 'Øvelse ' + stage.meta.stageNo : '', stage.meta.title].filter(Boolean).join(' – ') || 'Uten navn';
const subOf = (stage, extra = []) => [stage.meta.facility, stage.meta.range ? 'Bane ' + stage.meta.range : '', MODE[stage.mode], ...extra].filter(Boolean).join(' · ');
const footer = (text = 'NROF Banebygger · Skytereglement 2026 del II nivå 3') => `<footer>${esc(text)} · ${new Date().toLocaleDateString('nb-NO')}</footer>`;
const isTask = (o) => o.type === 'transport' || o.type === 'ammo' || !!CATALOG[o.type]?.taskPoint;

/** Forklaringer til skissen: notater, hva som utløser bevegelige mål, pålagte åpninger. */
export function legendHtml(stage) {
  const notes = stage.items.filter((o) => o.note && !isTask(o)).map((o) => `${o.label}: ${o.note}`);
  const moving = stage.items.filter((o) => CATALOG[o.type]?.moving && o.link).map((o) => `${o.label} utløses av ${stage.items.find((x) => x.id === o.link)?.label || '?'}`);
  const barr = stage.items.filter((o) => o.type === 'barricade' && o.openings?.length).map((o) => `${o.label}: pålagte åpninger ${o.openings.join(', ')}`);
  const legend = [...notes, ...moving, ...barr];
  return legend.length ? `<div class="legend"><strong>Forklaringer:</strong> ${esc(legend.join(' · '))}</div>` : '';
}

/**
 * Briefsiden (stående A4): sammendrag og alle opplysningene. Baneskissen (planSvg) og et lite 3D-bilde
 * (opts.view3d) tas bare med når de ikke skrives ut på egne sider.
 */
export function briefHtml(stage, planSvg, opts = {}) {
  const row = (l, v, cls = '') => (v && String(v).trim() ? `<div class="brow ${cls}"><strong>${esc(l)}</strong><span>${esc(v)}</span></div>` : '');
  let rows = '';
  for (const [k, label] of BRIEF_FIELDS) {
    if (k === 'targets') { rows += row(label, targetSummaryText(stage) + (stage.brief.targets ? '\n' + stage.brief.targets : ''), 'key'); continue; }
    rows += row(label, stage.brief[k] || '— ikke angitt —', stage.brief[k] ? '' : 'missing');
  }
  rows += row('Rekkefølgekrav', stage.brief.sequence) + row('Magasinbytte / begrensninger', [stage.brief.magazine, stage.rules.forcedMagChange ? 'Tvungent magasinbytte (etter første og før siste skudd).' : '', stage.rules.allMagsCarried ? 'Alle magasiner skal medbringes gjennom hele øvelsen.' : ''].filter(Boolean).join('\n'));
  const tasks = stage.items.filter(isTask).map((o) => {
    const c = stage.items.find((x) => x.id === o.carried);
    return o.label + (o.type === 'transport' ? ' (A → B)' : '') + (c ? ' – ' + c.label : '') + (o.note ? ': ' + o.note : '') + (o.penalty > 0 ? ` (ikke utført: +${o.penalty} s)` : '');
  });
  rows += row('Oppgaver / forflytning', tasks.join('\n'));
  rows += row('Gjennomføring / stagebrief', stage.brief.extra, 'wide');
  const targetRows = stage.items.filter((o) => isScored(o.type) || isNoShoot(o.type)).map((o) => {
    const c = CATALOG[o.type];
    const hits = !c.scoring ? 'Ikke skyt' : o.weapon === 'both' ? `Rifle ${o.rifleHits} + pistol ${o.pistolHits}` : o.weapon === 'rifle' ? `Rifle ${o.rifleHits}` : o.weapon === 'pistol' ? `Pistol ${o.pistolHits}` : o.weapon === 'optional' ? `Valgfritt ${o.optionalHits}` : 'Velg våpen';
    return `<tr><td>${esc(o.label)}</td><td>${esc(c.name)}${o.parent ? ' (overlegg)' : ''}</td><td>${esc(hits)}</td></tr>`;
  }).join('');
  const issues = checkStage(stage).filter((r) => r.level === 'error');
  return `<article class="sheet brief${opts.qr ? ' has-qr' : ''}">
    <header><h1>${esc(titleOf(stage))}</h1><p>${esc(subOf(stage, ['NROF nivå 3']))}</p>${opts.qr ? `<div class="qr">${opts.qr}<span>Skann: 2D og 3D på mobil</span></div>` : ''}</header>
    ${summaryHtml(stage)}
    ${planSvg ? `<div class="map">${planSvg}</div>` : ''}
    ${opts.view3d ? `<img class="snap3d" src="${opts.view3d}" alt="3D-visning av stagen">` : ''}
    <div class="bgrid">${rows}</div>
    ${opts.targets && targetRows ? `<table class="ttable"><thead><tr><th>Mål</th><th>Type</th><th>Våpen / treffkrav</th></tr></thead><tbody>${targetRows}</tbody></table>` : ''}
    ${planSvg ? legendHtml(stage) : ''}
    ${issues.length ? `<p class="draft">Utkast – regelkontrollen har ${issues.length} feil.</p>` : ''}
    ${footer()}
  </article>`;
}

/** Egen side med stor 2D-baneskisse, stående eller liggende. */
export function mapPageHtml(stage, planSvg, opts = {}) {
  return `<article class="sheet map-page${opts.land ? ' land' : ''}">
    <header><h1>${esc(titleOf(stage))}</h1><p>${esc(subOf(stage, ['Baneskisse']))}</p></header>
    <div class="map">${planSvg}</div>
    ${legendHtml(stage)}
    ${footer()}
  </article>`;
}

/** Egen side med stort 3D-bilde, stående eller liggende. */
export function view3dPageHtml(stage, img, opts = {}) {
  return `<article class="sheet view3d-page${opts.land ? ' land' : ''}">
    <header><h1>${esc(titleOf(stage))}</h1><p>${esc(subOf(stage, ['3D-visning']))}</p></header>
    ${img ? `<img class="snap3d" src="${img}" alt="3D-visning av stagen">` : '<p class="muted">3D-bildet kunne ikke lages.</p>'}
    ${footer()}
  </article>`;
}

/**
 * Skåringsskjema: per skytter tid, sekunder i tillegg og prosedyrefeil i sekunder – ikke skår per blink.
 * opts.land: liggende A4. opts.rows: antall tomme linjer når det ikke er skyttere.
 */
export function scoreSheetHtml(stage, competitors = [], opts = {}) {
  const tasks = stage.items.filter((o) => CATALOG[o.type]?.taskPoint && o.penalty > 0).map((o) => `${o.label || CATALOG[o.type].name} ikke utført = ${o.penalty} s`);
  // Tomme linjer: så mange som får plass på siden under sammendraget (hver måltype tar ca. 0,6 linje).
  const types = Math.max(1, targetBreakdown(stage).length);
  const blank = opts.rows || Math.max(6, (opts.land ? 12 : 22) - Math.ceil(types * 0.6));
  const names = competitors.length ? competitors : Array.from({ length: blank }, () => ({ name: '', cls: '' }));
  const body = names.map((c) => `<tr><td class="nm">${esc(c.name || '')}</td><td class="cls">${c.cls ? esc(c.cls) : '<span class="cls-opt">T1 · T2 · Åpen</span>'}</td><td class="tm"></td><td class="tm"></td><td class="tm"></td><td class="tm"></td></tr>`).join('');
  return `<article class="sheet score${opts.land ? ' land' : ''}">
    <header><h1>Skåringsskjema · ${esc(titleOf(stage))}</h1><p>${esc(subOf(stage, opts.extra || []))}</p></header>
    ${opts.noSummary ? '<p class="key">Øvelsen er ikke tegnet i banebyggeren. Før tillegg for treff, bom og NS i «Tillegg».</p>' : summaryHtml(stage)}
    <table class="stable"><thead><tr><th>Skytter</th><th>Klasse</th><th>Tid (s)</th><th>Tillegg (s)</th><th>Prosedyrefeil (s)</th><th>Totaltid (s)</th></tr></thead><tbody>${body}</tbody></table>
    <p class="key">Tillegg (6.2): B = 1 s · C = 3 s · bom = 10 s per skudd. To beste treff teller per pappskive (5.3). Stål/selvanviser som ikke faller = 10 s. NS truffet = 10 s per figur. Prosedyrefeil: før tidstillegget i sekunder (10 s per feil). Totaltid = tid + tillegg + prosedyrefeil.${tasks.length ? ' Oppgaver: ' + esc(tasks.join(' · ')) + '.' : ''}</p>
    ${footer('NROF Banebygger')}
  </article>`;
}

/** Gjør skriften på briefsiden mindre til alt får plass på én stående A4 (så langt det går). */
export function fitBrief(root) {
  const el = root.querySelector('.sheet.brief');
  if (!el?.isConnected) return;
  const over = () => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height / r.width > 297 / 210 + 0.004; };
  el.classList.remove('fit1', 'fit2');
  if (!over()) return;
  el.classList.add('fit1');
  if (!over()) return;
  el.classList.replace('fit1', 'fit2');
}

/**
 * Forhåndsvisning med valg, deretter nettleserens utskrift (velg «Lagre som PDF» for PDF).
 * Rekkefølge: briefside (stående) → 2D-skisse → 3D-bilde → skåringsskjema.
 * view3d(w, h): lager 3D-bilde (bare når 3D-visningen er lastet).
 */
export function openPrint({ stage, planSvg, aspect = 1, view3d, qrUrl = null, qrNote = '' }) {
  const opts = { map: 'page', orient: 'auto', img3d: 'none', orient3d: 'auto', targets: false, score: false, scoreOrient: 'portrait', qr: !!qrUrl };
  // QR-kode til stagen (lenke som åpner visningen med brief, 2D og 3D på mobil). Lastes når den trengs.
  let qrSvg = null;
  if (qrUrl) qrCode(qrUrl).then((s) => { qrSvg = s; render(); }).catch(() => {});
  const shots = {};
  const shot = (land) => (shots[land] ??= view3d?.(land ? 1600 : 1200, land ? 1000 : 1500) || null);
  const preview = h('div.print-preview');
  const sel = (id, key, options) => {
    const s = h('select#' + id, { onchange: () => { opts[key] = s.value; render(); } }, ...options.map(([v, t]) => h('option', { value: v, text: t, selected: opts[key] === v })));
    return s;
  };
  const field = (id, label, control, hidden = false) => { const f = h('div.field', {}, h('label', { for: id, text: label }), control); f.hidden = hidden; return f; };
  const autoOpt = () => 'Auto (' + (landscapeFor('auto', aspect) ? 'liggende' : 'stående') + ')';
  const mapSel = sel('printMap', 'map', [['page', 'Egen side (etter briefen)'], ['brief', 'Liten skisse på briefsiden']]);
  const orientSel = sel('printOrient', 'orient', [['auto', autoOpt()], ['portrait', 'Stående'], ['landscape', 'Liggende']]);
  const img3dSel = sel('print3d', 'img3d', [['none', 'Ikke med'], ['page', 'Egen side med stort 3D-bilde'], ['brief', 'Lite bilde på briefsiden']]);
  const orient3dSel = sel('printOrient3d', 'orient3d', [['auto', 'Auto (liggende)'], ['portrait', 'Stående'], ['landscape', 'Liggende']]);
  const scoreSel = sel('printScoreOrient', 'scoreOrient', [['portrait', 'Stående'], ['landscape', 'Liggende']]);
  const orientField = field('printOrient', '2D-skissens side', orientSel), orient3dField = field('printOrient3d', '3D-sidens retning', orient3dSel), scoreField = field('printScoreOrient', 'Skåringsskjemaets retning', scoreSel);
  const chk = (k, l) => { const i = h('input', { type: 'checkbox' }); i.checked = opts[k]; i.addEventListener('change', () => { opts[k] = i.checked; render(); }); return h('label.check', {}, i, ' ' + l); };
  const render = () => {
    orientField.hidden = opts.map !== 'page';
    orient3dField.hidden = opts.img3d !== 'page';
    scoreField.hidden = !opts.score;
    let html = briefHtml(stage, opts.map === 'brief' ? planSvg : null, { targets: opts.targets, view3d: opts.img3d === 'brief' ? shot(true) : null, qr: opts.qr ? qrSvg : null });
    if (opts.map === 'page') html += mapPageHtml(stage, planSvg, { land: landscapeFor(opts.orient, aspect) });
    if (opts.img3d === 'page') { const land = opts.orient3d !== 'portrait'; html += view3dPageHtml(stage, shot(land), { land }); }
    if (opts.score) html += scoreSheetHtml(stage, [], { land: opts.scoreOrient === 'landscape' });
    preview.innerHTML = html;
    fitBrief(preview);
  };
  const body = h('div.print-dialog', {},
    h('div.print-opts', {},
      field('printMap', '2D-skisse', mapSel), orientField,
      view3d ? field('print3d', '3D-bilde', img3dSel) : h('p.muted.small', { text: '3D-bilde: åpne 3D eller delt visning først, så kan det tas med.' }),
      view3d ? orient3dField : null,
      chk('targets', 'Måloversikt (tillegg)'),
      qrUrl ? chk('qr', 'QR-kode til stagen (skann med mobil)') : h('p.muted.small', { text: 'QR-kode: lagre stagen først, så kan den skannes og åpnes på mobil.' }),
      qrUrl && qrNote ? h('p.muted.small', { text: qrNote }) : null,
      chk('score', 'Skåringsskjema (til slutt)'), scoreField,
      h('button.primary', { type: 'button', text: '🖨 Skriv ut / lagre PDF', onclick: () => { fitBrief(preview); doPrint(preview.innerHTML); } })),
    preview);
  modal('Utskrift / PDF – A4', body, { wide: true });
  render();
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

/**
 * QR-kode som SVG (svart på hvitt, med marg). Biblioteket (qrcode-generator) hentes fra CDN første gang
 * og lagres av service workeren som resten av appen.
 */
export async function qrCode(text) {
  const mod = await import('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/+esm');
  const qrcode = mod.default || mod.qrcode || mod;
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount(), m = 4;
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + m} ${r + m}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2 * m} ${n + 2 * m}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}