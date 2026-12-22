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
/** Skytebaneleder (SBL) og assisterende SBL – bare det som er fylt ut. */
const staffOf = (stage) => [['Skytebaneleder', stage.meta.rso], ['Ass. SBL', stage.meta.rsoAss]].filter(([, v]) => String(v || '').trim());
const staffHtml = (stage) => { const l = staffOf(stage); return l.length ? `<p class="staff">${l.map(([k, v]) => `<span><strong>${k}:</strong> ${esc(v)}</span>`).join(' ')}</p>` : ''; };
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
    <header><h1>${esc(titleOf(stage))}</h1><p>${esc(subOf(stage, ['NROF nivå 3']))}</p>${staffHtml(stage)}${opts.qr ? `<div class="qr">${opts.qr}<span>Skann: 2D og 3D på mobil</span></div>` : ''}</header>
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
 * Skåringsskjema: per skytter tid, sekunder i tillegg, prosedyrefeil i sekunder og advarsler – ikke skår per blink.
 * opts.land: liggende A4. opts.rows: antall tomme linjer når det ikke er skyttere.
 */
export function scoreSheetHtml(stage, competitors = [], opts = {}) {
  const tasks = stage.items.filter((o) => CATALOG[o.type]?.taskPoint && o.penalty > 0).map((o) => `${o.label || CATALOG[o.type].name} ikke utført = ${o.penalty} s`);
  // Tomme linjer: så mange som får plass på siden under sammendraget (hver måltype tar ca. 0,6 linje).
  const types = Math.max(1, targetBreakdown(stage).length);
  const blank = opts.rows || Math.max(6, (opts.land ? 12 : 22) - Math.ceil(types * 0.6));
  const names = competitors.length ? competitors : Array.from({ length: blank }, () => ({ name: '', cls: '' }));
  const body = names.map((c) => `<tr><td class="nm">${esc(c.name || '')}</td><td class="cls">${c.cls ? esc(c.cls) : '<span class="cls-opt">T1 · T2 · Åpen</span>'}</td><td class="tm"></td><td class="tm"></td><td class="tm"></td><td class="tm"></td><td class="wn"></td></tr>`).join('');
  return `<article class="sheet score${opts.land ? ' land' : ''}">
    <header><h1>Skåringsskjema · ${esc(titleOf(stage))}</h1><p>${esc(subOf(stage, opts.extra || []))}</p>${staffHtml(stage)}</header>
    ${opts.noSummary ? '<p class="key">Øvelsen er ikke tegnet i banebyggeren. Før tillegg for treff, bom og NS i «Tillegg».</p>' : summaryHtml(stage)}
    <table class="stable"><thead><tr><th>Skytter</th><th>Klasse</th><th>Tid (s)</th><th>Tillegg (s)</th><th>Prosedyrefeil (s)</th><th>Totaltid (s)</th><th>Advarsler</th></tr></thead><tbody>${body}</tbody></table>
    <p class="key">Tillegg (6.2): B = 1 s · C = 3 s · bom = 10 s per skudd. To beste treff teller per pappskive (5.3). Stål/selvanviser som ikke faller = 10 s. NS truffet = 10 s per figur. Prosedyrefeil: før tidstillegget i sekunder (10 s per feil). Totaltid = tid + tillegg + prosedyrefeil. Brutt øvelse eller DQ skrives i totaltiden. Advarsler føres med årsak (7.2).${tasks.length ? ' Oppgaver: ' + esc(tasks.join(' · ')) + '.' : ''}</p>
    ${footer('NROF Banebygger')}
  </article>`;
}

/**
 * Skriften på briefsiden: så stor som mulig mens alt får plass på én stående A4. Er det god plass, blir den
 * større (grow1–3, lettere å lese på avstand); er det trangt, mindre (fit1–2).
 */
export const FIT_STEPS = ['grow3', 'grow2', 'grow1', '', 'fit1', 'fit2'];
export function fitBrief(root) {
  const el = root.querySelector('.sheet.brief');
  if (!el?.isConnected) return;
  const over = () => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height / r.width > 297 / 210 + 0.004; };
  el.classList.remove(...FIT_STEPS.filter(Boolean));
  for (const c of FIT_STEPS) {
    if (c) el.classList.add(c);
    if (!over() || c === 'fit2') return;
    if (c) el.classList.remove(c);
  }
}

// Valgene huskes til neste utskrift: de generelle for alle stager, utsnitt og 3D-perspektiv bare for samme stage.
let MEMO = { general: {}, key: null, view: {} };
const VIEW_KEYS = ['crop2d', 'cam3d', 'preset3d'];

/**
 * Forhåndsvisning med valg, deretter nettleserens utskrift (velg «Lagre som PDF» for PDF).
 * Rekkefølge: briefside (stående) → 2D-skisse → 3D-bilde → skåringsskjema.
 * plan2d({ berm, crop }): lager 2D-skissen ({ svg, aspect, box }). planSvg/aspect brukes hvis plan2d mangler.
 * view3d: { shot(w, h, cam), cam(preset) } – bare når 3D-visningen er lastet.
 * key: hvilken stage (for å huske utsnittet).
 */
export function openPrint({ stage, plan2d = null, planSvg = '', aspect = 1, view3d = null, qrUrl = null, qrNote = '', key = null }) {
  const opts = { map: 'page', orient: 'auto', berm: false, img3d: 'none', orient3d: 'auto', preset3d: 'view', targets: false, score: false, scoreOrient: 'portrait', ...MEMO.general, qr: !!qrUrl,
    ...(key && MEMO.key === key ? MEMO.view : {}) };
  const remember = () => {
    const general = {}, view = {};
    for (const [k, v] of Object.entries(opts)) (VIEW_KEYS.includes(k) ? view : general)[k] = v;
    delete general.qr;
    MEMO = { general, key, view };
  };
  // QR-kode til stagen (lenke som åpner visningen med brief, 2D og 3D på mobil). Lastes når den trengs.
  let qrSvg = null;
  if (qrUrl) qrCode(qrUrl).then((s) => { qrSvg = s; render(); }).catch(() => {});

  // 2D-skissen: med eller uten voll, hele banen eller eget utsnitt.
  let plan = null;
  const makePlan = () => { plan = plan2d ? plan2d({ berm: opts.berm, crop: opts.crop2d || null }) : { svg: planSvg, aspect }; };
  makePlan();

  // 3D-bildet: eget utskriftskamera (forhåndsvalg + dra/rull i bildet). 3D-vinduet påvirkes ikke.
  if (view3d && !opts.cam3d) opts.cam3d = view3d.cam(opts.preset3d);
  let shots = new Map();
  const shot = (land) => {
    if (!view3d) return null;
    const k = land + JSON.stringify(opts.cam3d);
    if (!shots.has(k)) { if (shots.size > 6) shots = new Map(); shots.set(k, view3d.shot(land ? 1600 : 1200, land ? 1000 : 1500, opts.cam3d) || null); }
    return shots.get(k);
  };

  const preview = h('div.print-preview');
  const sel = (id, key, options, after) => {
    const s = h('select#' + id, { onchange: () => { opts[key] = s.value; after?.(); render(); } }, ...options.map(([v, t]) => h('option', { value: v, text: t, selected: opts[key] === v })));
    return s;
  };
  const field = (id, label, control, hidden = false) => { const f = h('div.field', {}, h('label', { for: id, text: label }), control); f.hidden = hidden; return f; };
  const mapSel = sel('printMap', 'map', [['page', 'Egen side (etter briefen)'], ['brief', 'Liten skisse på briefsiden']]);
  const orientSel = sel('printOrient', 'orient', [['auto', 'Auto'], ['portrait', 'Stående'], ['landscape', 'Liggende']]);
  const img3dSel = sel('print3d', 'img3d', [['none', 'Ikke med'], ['page', 'Egen side med stort 3D-bilde'], ['brief', 'Lite bilde på briefsiden']]);
  const orient3dSel = sel('printOrient3d', 'orient3d', [['auto', 'Auto (liggende)'], ['portrait', 'Stående'], ['landscape', 'Liggende']]);
  const preset3dSel = sel('printPreset3d', 'preset3d', [['view', 'Som i 3D-vinduet nå'], ['overview', 'Oversikt skrått bakfra'], ['top', 'Rett ovenfra'], ['shooter', 'Fra startposisjonen']], () => { opts.cam3d = view3d.cam(opts.preset3d); });
  const scoreSel = sel('printScoreOrient', 'scoreOrient', [['portrait', 'Stående'], ['landscape', 'Liggende']]);
  const orientField = field('printOrient', '2D-skissens side', orientSel), orient3dField = field('printOrient3d', '3D-sidens retning', orient3dSel), scoreField = field('printScoreOrient', 'Skåringsskjemaets retning', scoreSel);
  const chk = (k, l, after) => { const i = h('input', { type: 'checkbox' }); i.checked = opts[k]; i.addEventListener('change', () => { opts[k] = i.checked; after?.(); render(); }); return h('label.check', {}, i, ' ' + l); };
  const bermChk = plan2d ? chk('berm', 'Vis vollen i skissen', () => { opts.crop2d = null; makePlan(); }) : null;
  const reset2d = h('button.small', { type: 'button', text: '↺ Hele banen', title: 'Tilbakestill utsnittet av 2D-skissen', onclick: () => { opts.crop2d = null; makePlan(); render(); } });
  const reset3d = h('button.small', { type: 'button', text: '↺ Tilbakestill', title: 'Tilbake til valgt perspektiv', onclick: () => { opts.cam3d = view3d.cam(opts.preset3d); render(); } });
  const crop2dBox = h('div.print-crop', {}, h('p.muted.small', { text: 'Utsnitt: dra i skissen for å flytte, rull for å zoome.' }), reset2d);
  const cam3dBox = h('div.print-crop', {}, field('printPreset3d', '3D-perspektiv', preset3dSel), h('p.muted.small', { text: 'Dra i 3D-bildet for å snu, Shift+dra (eller høyre museknapp) for å flytte, rull for å zoome.' }), reset3d);

  const render = () => {
    orientField.hidden = opts.map !== 'page';
    orient3dField.hidden = opts.img3d !== 'page';
    cam3dBox.hidden = opts.img3d === 'none';
    reset2d.hidden = !opts.crop2d;
    scoreField.hidden = !opts.score;
    orientSel.options[0].text = 'Auto (' + (landscapeFor('auto', plan.aspect) ? 'liggende' : 'stående') + ')';
    let html = briefHtml(stage, opts.map === 'brief' ? plan.svg : null, { targets: opts.targets, view3d: opts.img3d === 'brief' ? shot(true) : null, qr: opts.qr ? qrSvg : null });
    if (opts.map === 'page') html += mapPageHtml(stage, plan.svg, { land: landscapeFor(opts.orient, plan.aspect) });
    if (opts.img3d === 'page') { const land = opts.orient3d !== 'portrait'; html += view3dPageHtml(stage, shot(land), { land }); }
    if (opts.score) html += scoreSheetHtml(stage, [], { land: opts.scoreOrient === 'landscape' });
    const scroll = preview.scrollTop;
    preview.innerHTML = html;
    preview.scrollTop = scroll;
    fitBrief(preview);
    if (plan2d) for (const svg of preview.querySelectorAll('.map svg')) bindCrop(svg);
    if (view3d) for (const img of preview.querySelectorAll('img.snap3d')) bindCam(img);
    remember();
  };

  // ----- Utsnitt i 2D: dra = flytt, rull = zoom. viewBox endres med en gang, skissen tegnes på nytt etterpå. -----
  let redraw = 0;
  const later2d = (box) => { opts.crop2d = box; clearTimeout(redraw); redraw = setTimeout(() => { makePlan(); render(); }, 350); };
  function bindCrop(svg) {
    svg.classList.add('croppable');
    const vb = () => { const [x, y, w, hh] = svg.getAttribute('viewBox').split(/\s+/).map(Number); return { x, y, w, h: hh }; };
    const set = (b) => svg.setAttribute('viewBox', `${b.x} ${b.y} ${b.w} ${b.h}`);
    const metersPerPx = (b) => { const r = svg.getBoundingClientRect(); return 1 / Math.min(r.width / b.w, r.height / b.h); };
    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const b = vb(), r = svg.getBoundingClientRect(), k = metersPerPx(b), f = Math.exp(Math.sign(e.deltaY) * 0.15);
      const p = { x: b.x + b.w / 2 + (e.clientX - r.left - r.width / 2) * k, y: b.y + b.h / 2 + (e.clientY - r.top - r.height / 2) * k };
      const w = Math.max(2, Math.min(2000, b.w * f)), s = w / b.w;
      const nb = { x: p.x - (p.x - b.x) * s, y: p.y - (p.y - b.y) * s, w, h: b.h * s };
      set(nb); later2d(nb);
    }, { passive: false });
    svg.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      svg.setPointerCapture(e.pointerId);
      const b0 = vb(), k = metersPerPx(b0), x0 = e.clientX, y0 = e.clientY;
      clearTimeout(redraw);
      const move = (ev) => set({ ...b0, x: b0.x - (ev.clientX - x0) * k, y: b0.y - (ev.clientY - y0) * k });
      const up = () => { svg.removeEventListener('pointermove', move); svg.removeEventListener('pointerup', up); svg.removeEventListener('pointercancel', up); if (vb().x !== b0.x || vb().y !== b0.y) later2d(vb()); };
      svg.addEventListener('pointermove', move); svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
    });
  }

  // ----- Perspektiv i 3D: dra = snu rundt punktet, Shift/høyre knapp = flytt, rull = nærmere/lenger unna. -----
  function bindCam(img) {
    img.classList.add('croppable');
    img.draggable = false;
    const land = !img.closest('.view3d-page') || img.closest('.land');
    let raf = 0;
    const live = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; const u = view3d.shot(land ? 800 : 600, land ? 500 : 750, opts.cam3d); if (u) img.src = u; }); };
    const done = () => { clearTimeout(redraw); redraw = setTimeout(render, 300); };
    const clampCam = (c) => { c.pitch = Math.max(Math.asin(Math.max(-1, Math.min(1, (0.15 - c.t[1]) / c.dist))), Math.min(89.5 * Math.PI / 180, c.pitch)); return c; };
    img.addEventListener('contextmenu', (e) => e.preventDefault());
    img.addEventListener('wheel', (e) => {
      e.preventDefault();
      const c = { ...opts.cam3d, t: [...opts.cam3d.t] };
      c.dist = Math.max(0.5, Math.min(900, c.dist * Math.exp(Math.sign(e.deltaY) * 0.12)));
      opts.cam3d = clampCam(c); live(); done();
    }, { passive: false });
    img.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      img.setPointerCapture(e.pointerId);
      const pan = e.shiftKey || e.button === 2 || e.button === 1;
      const c0 = { ...opts.cam3d, t: [...opts.cam3d.t] }, x0 = e.clientX, y0 = e.clientY;
      clearTimeout(redraw);
      const move = (ev) => {
        const dx = ev.clientX - x0, dy = ev.clientY - y0, c = { ...c0, t: [...c0.t] };
        if (pan) {
          const k = c0.dist * 0.0025, sy = Math.sin(c0.yaw), cy = Math.cos(c0.yaw);
          c.t[0] += -cy * dx * k - sy * dy * k;
          c.t[2] += sy * dx * k - cy * dy * k;
        } else { c.yaw = c0.yaw - dx * 0.008; c.pitch = c0.pitch + dy * 0.008; }
        opts.cam3d = clampCam(c); live();
      };
      const up = () => { img.removeEventListener('pointermove', move); img.removeEventListener('pointerup', up); img.removeEventListener('pointercancel', up); done(); };
      img.addEventListener('pointermove', move); img.addEventListener('pointerup', up); img.addEventListener('pointercancel', up);
    });
  }

  const body = h('div.print-dialog', {},
    h('div.print-opts', {},
      field('printMap', '2D-skisse', mapSel), orientField,
      bermChk, plan2d ? crop2dBox : null,
      view3d ? field('print3d', '3D-bilde', img3dSel) : h('p.muted.small', { text: '3D-bilde: åpne 3D eller delt visning først, så kan det tas med.' }),
      view3d ? orient3dField : null, view3d ? cam3dBox : null,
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